"""Open sign-up with a mobile number: code, shop creation, login, limits."""

import pytest
from conftest import Api

from app import otp
from app.config import settings
from app.otp import normalize_mobile

CODE = "246810"  # test value only


@pytest.fixture(autouse=True)
def open_signup(monkeypatch):
    monkeypatch.setattr(settings, "mobile_signup", True)
    monkeypatch.setattr(settings, "otp_dev_code", CODE)


def _start(api, mobile="9812345678"):
    return api.post("/public/signup/start", {"mobile": mobile})


def _verify(api, mobile="9812345678", code=CODE):
    return api.post("/public/signup/verify", {"mobile": mobile, "code": code})


def _complete(api, token, **kw):
    body = {"token": token, "shop_name": "Sita Fruits", "owner_name": "Sita", "password": "sitapass123"}
    body.update(kw)
    return api.post("/public/signup/complete", body)


def test_normalize_mobile():
    assert normalize_mobile("9812345678") == "+9779812345678"
    assert normalize_mobile("+977 981-234-5678") == "+9779812345678"
    assert normalize_mobile("9779812345678") == "+9779812345678"
    assert normalize_mobile("12345") is None
    assert normalize_mobile("+919812345678") is None
    assert normalize_mobile("9012345678") is None


def test_full_signup_then_login_with_the_number():
    api = Api()
    assert _start(api).json() == {"ok": True, "mobile": "+9779812345678"}
    token = _verify(api).json()["token"]
    r = _complete(api, token, trade="vegetables")
    assert r.status_code == 201, r.text
    me = r.json()
    assert me["role"] == "owner" and me["login"] == "+9779812345678"
    assert me["subscription"]["state"] == "trial" and me["subscription"]["days_left"] in (13, 14)
    assert api.get("/auth/me").status_code == 200  # signed in right away

    # a later login works with the number typed in either way
    for typed in ("9812345678", "+9779812345678"):
        assert Api().post("/auth/login", {"login": typed, "password": "sitapass123"}).status_code == 200
    assert Api().post("/auth/login", {"login": "9812345678", "password": "wrong-pass"}).status_code == 401


def test_signup_is_off_unless_switched_on(monkeypatch):
    monkeypatch.setattr(settings, "mobile_signup", False)
    assert _start(Api()).status_code == 404
    assert Api().get("/public/signup/status").json() == {"open": False, "trial_days": 14}


def test_wrong_code_and_burned_after_five_tries():
    api = Api()
    _start(api)
    for _ in range(otp.MAX_WRONG_CODES):
        assert _verify(api, code="000000").status_code == 400
    assert _verify(api).status_code == 429  # even the right code is refused now
    assert _start(Api(), "9812345678").status_code == 429  # one code a minute


def test_token_works_once_and_not_without_a_code():
    api = Api()
    _start(api)
    token = _verify(api).json()["token"]
    assert _complete(api, "not-a-token").status_code == 400
    assert _complete(api, token).status_code == 201
    assert _complete(Api(), token, shop_name="Second shop").status_code == 400


def test_number_that_already_has_a_login_is_refused(owner):
    api = Api()
    token = (_start(api), _verify(api))[1].json()["token"]
    _complete(api, token)
    assert _start(Api(), "98 12345678").status_code == 409


def test_not_a_nepal_number_is_refused():
    assert _start(Api(), "12345").status_code == 422
    assert _start(Api(), "+919812345678").status_code == 422


def _provider(monkeypatch):
    """What the owner does on Render when the SMS provider is chosen: set the env vars. The dev code is then ignored."""
    monkeypatch.setattr(settings, "sms_provider", "sparrow")
    monkeypatch.setattr(settings, "sms_token", "tok")
    monkeypatch.setattr(settings, "sms_sender", "Hisab")


def test_a_real_code_is_random_and_sent_by_sms(monkeypatch):
    _provider(monkeypatch)
    sent = []
    monkeypatch.setattr(otp, "send_sms", lambda mobile, text: sent.append((mobile, text)))
    api = Api()
    assert _start(api).status_code == 200
    mobile, text = sent[0]
    code = text.split("code is ")[1][:6]
    assert mobile == "+9779812345678" and code.isdigit()
    assert _verify(api, code="000000" if code != "000000" else "111111").status_code == 400
    assert _verify(api, code=code).status_code == 200


# forgot password by SMS ------------------------------------------------------------------
def _signed_up_owner(mobile="9812345678", password="sitapass123"):
    api = Api()
    api.post("/public/signup/start", {"mobile": mobile})
    token = _verify(api, mobile).json()["token"]
    assert _complete(api, token, password=password).status_code == 201
    return api


def test_sms_reset_is_refused_while_the_test_code_is_on():
    _signed_up_owner()
    assert Api().post("/public/reset/start", {"mobile": "9812345678"}).status_code == 400
    assert Api().post("/public/reset/confirm", {"mobile": "9812345678", "code": CODE, "password": "newpass1234"}).status_code == 400


def test_sms_reset_with_a_real_code(monkeypatch):
    first = _signed_up_owner()
    _provider(monkeypatch)
    sent = []
    monkeypatch.setattr(otp, "send_sms", lambda mobile, text: sent.append(text))
    api = Api()
    assert api.post("/public/reset/start", {"mobile": "9812345678"}).json() == {"ok": True}
    assert api.post("/public/reset/start", {"mobile": "9899999999"}).json() == {"ok": True}  # unknown number looks the same
    assert len(sent) == 1
    code = sent[0].split("code is ")[1][:6]
    body = {"mobile": "9812345678", "password": "newpass1234"}
    wrong = "000000" if code != "000000" else "111111"
    assert api.post("/public/reset/confirm", {**body, "code": wrong}).status_code == 400
    assert api.post("/public/reset/confirm", {**body, "code": code}).status_code == 200
    assert api.post("/public/reset/confirm", {**body, "code": code}).status_code == 400  # one use
    assert Api().post("/auth/login", {"login": "9812345678", "password": "newpass1234"}).status_code == 200
    assert Api().post("/auth/login", {"login": "9812345678", "password": "sitapass123"}).status_code == 401
    assert first.get("/auth/me").status_code == 401  # signed out everywhere
