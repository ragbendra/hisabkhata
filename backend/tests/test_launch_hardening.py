"""Launch hardening: SMS provider switch, rate limits that survive spoofed headers, email + mobile login, account contact."""

import urllib.parse

import pytest
from conftest import Api
from sqlalchemy import select

from app import otp, sms
from app.config import settings
from app.db import SessionLocal
from app.models import EmailVerification, PasswordReset, RateHit, User
from app.ratelimit import limiter
from app.timeutil import utcnow

DEV = "246810"


def _provider(monkeypatch, kind="sparrow"):
    monkeypatch.setattr(settings, "sms_provider", kind)
    monkeypatch.setattr(settings, "sms_token", "tok")
    monkeypatch.setattr(settings, "sms_sender", "Hisab")


def _signup(api, mobile="9812345678", code=DEV, password="sitapass123"):
    assert api.post("/public/signup/start", {"mobile": mobile}).status_code == 200
    tok = api.post("/public/signup/verify", {"mobile": mobile, "code": code}).json()["token"]
    r = api.post("/public/signup/complete", {"token": tok, "shop_name": "Sita Fruits", "owner_name": "Sita", "password": password})
    assert r.status_code == 201, r.text


# ---- SMS mode switching -----------------------------------------------------------------------------------------
def test_mode_off_dev_provider(monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "")
    monkeypatch.setattr(settings, "otp_dev_code", "")
    assert sms.mode() == "off" and not sms.ready()
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    assert sms.mode() == "dev"
    monkeypatch.setattr(settings, "otp_dev_code", "12345")  # not 6 digits: ignored
    assert sms.mode() == "off"
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    _provider(monkeypatch)
    assert sms.mode() == "provider"
    assert sms.dev_code() is None  # a provider always overrides the fixed code


def test_provider_missing_keys_is_not_ready(monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "sparrow")
    monkeypatch.setattr(settings, "sms_token", "")
    monkeypatch.setattr(settings, "otp_dev_code", "")
    assert sms.mode() == "off"


def test_signup_closed_when_sms_is_off(monkeypatch):
    monkeypatch.setattr(settings, "mobile_signup", True)
    monkeypatch.setattr(settings, "sms_provider", "")
    monkeypatch.setattr(settings, "otp_dev_code", "")
    assert Api().get("/public/signup/status").json()["open"] is False
    assert Api().post("/public/signup/start", {"mobile": "9812345678"}).status_code == 404


def test_dev_code_stops_working_when_provider_is_added(monkeypatch):
    monkeypatch.setattr(settings, "mobile_signup", True)
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    api = Api()
    assert api.post("/public/signup/start", {"mobile": "9812345678"}).status_code == 200  # dev mode, nothing sent
    _provider(monkeypatch)  # the owner sets the env vars and leaves the old code in place by mistake
    assert api.post("/public/signup/verify", {"mobile": "9812345678", "code": DEV}).status_code == 400


def test_provider_failure_keeps_nothing_and_says_503(monkeypatch):
    monkeypatch.setattr(settings, "mobile_signup", True)
    _provider(monkeypatch)

    def boom(mobile, text):
        raise sms.SmsError("down")

    monkeypatch.setattr(otp, "send_sms", boom)
    assert Api().post("/public/signup/start", {"mobile": "9812345678"}).status_code == 503


def test_daily_sms_cap(monkeypatch):
    monkeypatch.setattr(settings, "mobile_signup", True)
    _provider(monkeypatch)
    monkeypatch.setattr(settings, "sms_daily_cap", 2)
    monkeypatch.setattr(otp, "send_sms", lambda m, t: None)
    codes = [Api().post("/public/signup/start", {"mobile": f"98123456{n:02d}"}).status_code for n in range(4)]
    assert codes[:2] == [200, 200] and codes[-1] == 503


# ---- adapters ---------------------------------------------------------------------------------------------------
class _Resp:
    def __init__(self, status, body):
        self.status, self._b = status, body.encode()

    def read(self, n=-1):
        return self._b

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def test_sparrow_request_shape_and_errors(monkeypatch):
    _provider(monkeypatch)
    seen = {}

    def fake(req, timeout=None):
        seen["url"], seen["body"] = req.full_url, urllib.parse.parse_qs(req.data.decode())
        return _Resp(200, '{"count":1,"response_code":200,"response":"1 mesages has been queued"}')

    monkeypatch.setattr(sms.urllib.request, "urlopen", fake)
    sms.send_sms("+9779812345678", "hi")
    assert seen["url"] == sms.SPARROW_URL
    assert seen["body"] == {"token": ["tok"], "from": ["Hisab"], "to": ["9812345678"], "text": ["hi"]}

    monkeypatch.setattr(sms.urllib.request, "urlopen", lambda r, timeout=None: _Resp(200, '{"response_code":1002,"response":"Invalid Token"}'))
    with pytest.raises(sms.SmsError):
        sms.send_sms("+9779812345678", "hi")


def test_sparrow_http_403_is_an_error(monkeypatch):
    _provider(monkeypatch)
    import io
    import urllib.error

    def fake(req, timeout=None):
        raise urllib.error.HTTPError(req.full_url, 403, "Forbidden", {}, io.BytesIO(b'{"response_code":1001,"response":"Invalid IP Address"}'))

    monkeypatch.setattr(sms.urllib.request, "urlopen", fake)
    with pytest.raises(sms.SmsError, match="1001"):
        sms.send_sms("+9779812345678", "hi")


def test_generic_http_adapter(monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "http")
    monkeypatch.setattr(settings, "sms_url", "https://sms.example/send")
    monkeypatch.setattr(settings, "sms_fields", '{"auth_token":"{token}","to":"{to}","message":"{text}"}')
    monkeypatch.setattr(settings, "sms_token", "secret")
    monkeypatch.setattr(settings, "sms_body_format", "json")
    monkeypatch.setattr(settings, "sms_to_format", "intl")
    monkeypatch.setattr(settings, "sms_success_match", "queued")
    seen = {}

    def fake(req, timeout=None):
        import json

        seen["body"], seen["ct"] = json.loads(req.data), req.get_header("Content-type")
        return _Resp(200, '{"status":"queued"}')

    monkeypatch.setattr(sms.urllib.request, "urlopen", fake)
    sms.send_sms("+9779812345678", "hello")
    assert seen["body"] == {"auth_token": "secret", "to": "9779812345678", "message": "hello"}
    assert seen["ct"] == "application/json"
    monkeypatch.setattr(sms.urllib.request, "urlopen", lambda r, timeout=None: _Resp(200, '{"status":"rejected"}'))
    with pytest.raises(sms.SmsError):
        sms.send_sms("+9779812345678", "hello")


# ---- rate limits ------------------------------------------------------------------------------------------------
def _bad(ip_header, login="owner@example.com"):
    return Api().c.post("/api/auth/login", json={"login": login, "password": "nope-nope"}, headers=ip_header)


def test_rotating_forwarded_for_cannot_bypass_login_limit():
    # the attacker rotates the LEFT part of X-Forwarded-For; the proxy-appended right part is what counts
    codes = [_bad({"X-Forwarded-For": f"10.9.{i}.1, 203.0.113.7"}).status_code for i in range(12)]
    assert 429 in codes and codes.index(429) <= 8


def test_per_account_limit_holds_across_many_addresses():
    codes = [_bad({"cf-connecting-ip": f"198.51.100.{i}"}).status_code for i in range(1, 46)]
    assert codes[0] == 401 and codes[-1] == 429
    good = Api().c.post("/api/auth/login", json={"login": "owner@example.com", "password": "ownerpass1"}, headers={"cf-connecting-ip": "198.51.100.200"})
    assert good.status_code == 429  # even the right password waits: the account is being attacked


def test_reset_flood_is_limited():
    codes = [Api().post("/auth/reset", {"email": "owner@example.com"}).status_code for _ in range(8)]
    assert codes.count(200) < 8 and 429 in codes
    with SessionLocal() as db:
        assert len(list(db.scalars(select(PasswordReset)))) <= 3


def test_reset_for_unknown_email_looks_the_same():
    assert Api().post("/auth/reset", {"email": "nobody@example.com"}).status_code == 200


def test_limiter_is_shared_through_the_database():
    limiter.add("k1", 60)
    limiter.add("k1", 60)
    with SessionLocal() as db:
        assert len(list(db.scalars(select(RateHit).where(RateHit.key == "k1")))) == 2
    assert limiter.blocked("k1", 2, 60) and not limiter.blocked("k1", 3, 60)


# ---- identities -------------------------------------------------------------------------------------------------
def test_login_by_login_name_email_and_mobile(monkeypatch):
    monkeypatch.setattr(settings, "mobile_signup", True)
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    _signup(Api())
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.mobile == "+9779812345678"))
        u.email, u.email_verified_at = "sita@example.com", utcnow()
        db.commit()
    for ident in ("9812345678", "+977 9812345678", "sita@example.com", "SITA@Example.com", "+9779812345678"):
        a = Api()
        assert a.post("/auth/login", {"login": ident, "password": "sitapass123"}).status_code == 200, ident
        a.post("/auth/logout")  # each Api() is a new device and a shop may have only 3
    assert Api().post("/auth/login", {"login": "owner@example.com", "password": "ownerpass1"}).status_code == 200


def test_unverified_email_cannot_log_in_but_login_name_can(owner):
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.login == "owner@example.com"))
        u.email = "other@example.com"  # not verified
        db.commit()
    assert Api().post("/auth/login", {"login": "other@example.com", "password": "ownerpass1"}).status_code == 401
    assert Api().post("/auth/login", {"login": "owner@example.com", "password": "ownerpass1"}).status_code == 200


# ---- account: mobile --------------------------------------------------------------------------------------------
def test_add_mobile_to_an_email_owner(owner, monkeypatch):
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    assert owner.post("/account/mobile/start", {"mobile": "9811111111", "password": "wrong-pass"}).status_code == 403
    assert owner.post("/account/mobile/start", {"mobile": "123", "password": "ownerpass1"}).status_code == 422
    assert owner.post("/account/mobile/start", {"mobile": "9811111111", "password": "ownerpass1"}).status_code == 200
    assert owner.post("/account/mobile/confirm", {"mobile": "9811111111", "code": "000000"}).status_code == 400
    assert owner.post("/account/mobile/confirm", {"mobile": "9811111111", "code": DEV}).status_code == 200
    assert Api().post("/auth/login", {"login": "9811111111", "password": "ownerpass1"}).status_code == 200
    assert owner.get("/account/contact").json()["mobile"] == "+9779811111111"
    assert owner.get("/settings").json()["mobile"] == "+9779811111111"


def test_add_mobile_refused_for_helper_and_for_taken_number(owner, helper, monkeypatch):
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    assert helper.post("/account/mobile/start", {"mobile": "9811111111", "password": "helperpass"}).status_code == 403
    monkeypatch.setattr(settings, "mobile_signup", True)
    _signup(Api(), "9822222222")
    assert owner.post("/account/mobile/start", {"mobile": "9822222222", "password": "ownerpass1"}).status_code == 409


def test_mobile_login_name_follows_a_changed_number(monkeypatch):
    monkeypatch.setattr(settings, "mobile_signup", True)
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    api = Api()
    _signup(api)
    login_before = api.get("/auth/me").json()
    assert api.post("/account/mobile/start", {"mobile": "9833333333", "password": "sitapass123"}).status_code == 200
    assert api.post("/account/mobile/confirm", {"mobile": "9833333333", "code": DEV}).status_code == 200
    assert Api().post("/auth/login", {"login": "9833333333", "password": "sitapass123"}).status_code == 200
    assert Api().post("/auth/login", {"login": "9812345678", "password": "sitapass123"}).status_code == 401
    assert login_before


def test_wrong_password_guessing_on_account_page_is_limited(owner, monkeypatch):
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    codes = [owner.post("/account/mobile/start", {"mobile": "9811111111", "password": f"bad{i}"}).status_code for i in range(7)]
    assert codes[:5] == [403] * 5 and codes[5] == 429


# ---- account: email ---------------------------------------------------------------------------------------------
def test_email_verify_flow(owner, monkeypatch):
    sent = []
    monkeypatch.setattr("app.routers.account.send_email", lambda to, subj, body, **kw: sent.append((to, body)))
    assert owner.post("/account/email/start", {"email": "me@example.com", "password": "ownerpass1"}).status_code == 503  # no SMTP yet
    monkeypatch.setattr(settings, "smtp_host", "smtp.example")
    assert owner.post("/account/email/start", {"email": "not-an-email", "password": "ownerpass1"}).status_code == 422
    assert owner.post("/account/email/start", {"email": "me@example.com", "password": "bad-pass-x"}).status_code == 403
    assert owner.post("/account/email/start", {"email": "me@example.com", "password": "ownerpass1"}).status_code == 200
    to, body = sent[0]
    token = body.split("token=")[1].split()[0]
    assert to == "me@example.com"
    assert Api().post("/auth/login", {"login": "me@example.com", "password": "ownerpass1"}).status_code == 401  # not yet
    assert Api().post("/account/email/verify", {"token": "x" * 20}).status_code == 400
    assert Api().post("/account/email/verify", {"token": token}).status_code == 200
    assert Api().post("/account/email/verify", {"token": token}).status_code == 400  # one use
    assert Api().post("/auth/login", {"login": "me@example.com", "password": "ownerpass1"}).status_code == 200
    assert owner.get("/settings").json()["email_verified"] is True
    with SessionLocal() as db:
        assert db.scalar(select(EmailVerification).where(EmailVerification.used_at.is_not(None))) is not None


def test_expired_email_link_is_refused(owner, monkeypatch):
    from datetime import timedelta

    sent = []
    monkeypatch.setattr("app.routers.account.send_email", lambda to, subj, body, **kw: sent.append(body))
    monkeypatch.setattr(settings, "smtp_host", "smtp.example")
    owner.post("/account/email/start", {"email": "me@example.com", "password": "ownerpass1"})
    token = sent[0].split("token=")[1].split()[0]
    with SessionLocal() as db:
        row = db.scalar(select(EmailVerification))
        row.expires_at = row.expires_at - timedelta(days=3)
        db.commit()
    assert Api().post("/account/email/verify", {"token": token}).status_code == 400


# ---- who receives backups and resets -----------------------------------------------------------------------------
def test_contact_email_rules(monkeypatch):
    from app.identity import contact_email
    from app.timeutil import utcnow

    mobile_only = User(name="a", login="+9779812345678", mobile="+9779812345678", password_hash="x", role="owner")
    assert contact_email(mobile_only) is None
    mobile_only.email, mobile_only.email_verified_at = "a@example.com", None
    assert contact_email(mobile_only) is None  # unconfirmed
    mobile_only.email_verified_at = utcnow()
    assert contact_email(mobile_only) == "a@example.com"
    assert contact_email(User(name="b", login="b@example.com", password_hash="x", role="owner")) == "b@example.com"


def test_weekly_backup_goes_to_the_confirmed_email_not_the_phone(monkeypatch):
    from app import jobs
    from app.timeutil import utcnow

    monkeypatch.setattr(settings, "smtp_host", "smtp.example")
    sent = []
    monkeypatch.setattr(jobs, "send_email", lambda to, subj, body, attachments=None: sent.append(to))
    monkeypatch.setattr(settings, "mobile_signup", True)
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    _signup(Api())
    jobs.run_weekly_email(force=True)
    assert "+9779812345678" not in sent and "owner@example.com" in sent  # the seeded owner still gets it
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.mobile == "+9779812345678"))
        u.email, u.email_verified_at = "sita@example.com", utcnow()
        db.commit()
    sent.clear()
    jobs.run_weekly_email(force=True)
    assert "sita@example.com" in sent


def test_reset_link_goes_to_verified_email(monkeypatch):
    from app.timeutil import utcnow

    monkeypatch.setattr(settings, "mobile_signup", True)
    monkeypatch.setattr(settings, "otp_dev_code", DEV)
    _signup(Api())
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.mobile == "+9779812345678"))
        u.email, u.email_verified_at = "sita@example.com", utcnow()
        db.commit()
    sent = []
    monkeypatch.setattr("app.routers.auth.send_email", lambda to, subj, body, **kw: sent.append(to))
    assert Api().post("/auth/reset", {"email": "sita@example.com"}).status_code == 200
    assert sent == ["sita@example.com"]
