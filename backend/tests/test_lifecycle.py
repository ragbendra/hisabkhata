"""Trial reminders, the SMS log, the admin audit feed, public contact, and owner-requested shop deletion."""

from datetime import timedelta

import pytest
from conftest import Api, entry
from sqlalchemy import func, select

from app import jobs, otp
from app.db import SessionLocal
from app.models import AuditLog, Customer, PlatformAdmin, Shop, SmsLog, User
from app.security import hash_password
from app.timeutil import utcnow

ADMIN = ("boss@example.com", "a-long-admin-pass")


@pytest.fixture
def admin():
    with SessionLocal() as db:
        db.add(PlatformAdmin(email=ADMIN[0], name="Boss", password_hash=hash_password(ADMIN[1])))
        db.commit()
    a = Api()
    assert a.post("/admin/login", {"email": ADMIN[0], "password": ADMIN[1]}).status_code == 200
    return a


@pytest.fixture
def mails(monkeypatch):
    sent = []
    monkeypatch.setattr(jobs, "send_email", lambda to, subject, body, **kw: sent.append((to, subject, body)))
    return sent


def set_access(delta, status="trial"):
    with SessionLocal() as db:
        s = db.scalar(select(Shop).where(Shop.name == "Test Fruits"))
        s.status = status
        s.access_until = utcnow() + delta
        db.commit()


def test_public_status_carries_support_contact():
    r = Api().get("/public/status").json()
    assert r["support"]["email"] == "raghabendrashah.dev@gmail.com" and r["support"]["whatsapp"] == "+9779861568555"


def test_reminder_sent_once_then_rearmed_by_renewal(owner, mails):
    set_access(timedelta(days=2))
    assert jobs.run_reminders() == 1
    assert jobs.run_reminders() == 0  # same period: not repeated
    assert len(mails) == 1 and "ends on" in mails[0][1] and "raghabendrashah.dev@gmail.com" in mails[0][2]
    set_access(timedelta(days=2, hours=1))  # renewed to a new date
    assert jobs.run_reminders() == 1


def test_no_reminder_when_far_off_or_suspended(owner, mails):
    set_access(timedelta(days=10))
    assert jobs.run_reminders() == 0
    set_access(timedelta(days=1), status="suspended")
    assert jobs.run_reminders() == 0 and mails == []


def test_ended_notice_once_and_not_for_old_periods(owner, mails):
    set_access(-timedelta(hours=2))
    assert jobs.run_reminders() == 1 and "ended" in mails[0][1]
    assert jobs.run_reminders() == 0
    set_access(-timedelta(days=60))
    assert jobs.run_reminders() == 0


def test_failed_mail_is_retried(owner, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("smtp down")

    monkeypatch.setattr(jobs, "send_email", boom)
    set_access(timedelta(days=1))
    assert jobs.run_reminders() == 0
    sent = []
    monkeypatch.setattr(jobs, "send_email", lambda *a, **k: sent.append(a))
    assert jobs.run_reminders() == 1 and len(sent) == 1


def test_sms_log_masks_number_and_records_failure(admin, monkeypatch):
    from app import sms

    monkeypatch.setattr(sms, "provider_configured", lambda: True)
    monkeypatch.setattr(sms, "provider_name", lambda: "http")
    monkeypatch.setattr(sms, "dev_code", lambda: None)
    calls = {"n": 0}

    def fake(mobile, text):
        calls["n"] += 1
        if calls["n"] == 2:
            raise sms.SmsError(f"provider answered 500 for {mobile}")

    monkeypatch.setattr(otp, "send_sms", fake)
    with SessionLocal() as db:
        otp.issue_code(db, "+9779861568555", "signup")
        with pytest.raises(Exception):
            otp.issue_code(db, "+9779861568555", "signup")
    d = admin.get("/admin/sms-log").json()
    assert d["sent_24h"] == 1 and d["failed_24h"] == 1
    blob = str(d["items"])
    assert "9861568555" not in blob and all(i["mobile"].startswith("+9779") for i in d["items"])
    assert any(not i["ok"] and i["error"] for i in d["items"])


def test_sms_log_needs_admin(owner):
    assert owner.get("/admin/sms-log").status_code in (401, 403)
    assert owner.get("/admin/audit").status_code in (401, 403)


def test_audit_feed_lists_only_platform_actions(owner, admin):
    owner.post("/entries", entry(new="Ram", lines=[("Apple", 1, 10)]))  # customer-level audit must not show
    with SessionLocal() as db:
        sid = db.scalar(select(Shop.id))
    admin.patch(f"/admin/shops/{sid}", {"admin_notes": "called him"})
    items = admin.get("/admin/audit").json()["items"]
    assert items and all(i["action"].startswith(("admin_", "owner_")) for i in items)
    assert items[0]["shop_name"] == "Test Fruits" and items[0]["actor"] == ADMIN[0]


def test_owner_delete_needs_password_and_name(owner):
    bad = owner.post("/account/delete-request", {"password": "wrong-pass-1", "confirm_name": "Test Fruits"})
    assert bad.status_code == 403
    bad = owner.post("/account/delete-request", {"password": "ownerpass1", "confirm_name": "Nope"})
    assert bad.status_code == 422
    with SessionLocal() as db:
        assert db.scalar(select(Shop.deletion_requested_at)) is None


def test_helper_cannot_request_deletion(owner, helper):
    r = helper.post("/account/delete-request", {"password": "helperpass", "confirm_name": "Test Fruits"})
    assert r.status_code == 403


def test_request_cancel_and_nothing_is_deleted(owner, admin):
    assert owner.post("/entries", entry(new="Ram", lines=[("Apple", 1, 10)])).status_code == 200
    r = owner.post("/account/delete-request", {"password": "ownerpass1", "confirm_name": "Test Fruits"})
    assert r.status_code == 200 and r.json()["requested_at"]
    assert owner.get("/auth/me").json()["subscription"]["deletion_requested_at"]
    assert admin.get("/admin/shops").json()["shops"][0]["deletion_requested_at"]
    with SessionLocal() as db:  # the owner's request never removes data, however long it waits
        s = db.scalar(select(Shop))
        s.deletion_requested_at = utcnow() - timedelta(days=60)
        db.commit()
        assert db.scalar(select(func.count()).select_from(Customer)) == 1
    assert owner.post("/account/delete-cancel", {}).json()["requested_at"] is None
    assert owner.get("/auth/me").json()["subscription"]["deletion_requested_at"] is None


def test_admin_deletes_a_requested_shop(owner, admin):
    owner.post("/account/delete-request", {"password": "ownerpass1", "confirm_name": "Test Fruits"})
    with SessionLocal() as db:
        sid = db.scalar(select(Shop.id))
    assert admin.post(f"/admin/shops/{sid}/delete", {"confirm_name": "Test Fruits"}).status_code == 200
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Shop)) == 0


def test_expired_owner_can_still_delete(owner):
    set_access(-timedelta(days=3))
    r = owner.post("/account/delete-request", {"password": "ownerpass1", "confirm_name": "Test Fruits"})
    assert r.status_code == 200
