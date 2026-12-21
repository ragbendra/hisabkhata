"""Payment claims ("I paid"), confirming them, the price list, and deleting a shop for good."""

import pytest
from conftest import Api, entry
from sqlalchemy import func, select

from app.db import Base, SessionLocal
from app.models import AuditLog, Customer, PaymentClaim, PlatformAdmin, Shop, SubscriptionPayment, User
from app.security import hash_password

ADMIN = ("boss@example.com", "a-long-admin-pass")


@pytest.fixture
def admin():
    with SessionLocal() as db:
        db.add(PlatformAdmin(email=ADMIN[0], name="Boss", password_hash=hash_password(ADMIN[1])))
        db.commit()
    a = Api()
    assert a.post("/admin/login", {"email": ADMIN[0], "password": ADMIN[1]}).status_code == 200
    return a


def set_prices(admin, monthly=500, yearly=5000, info="eSewa 98XXXXXXXX (Hisab)"):
    r = admin.put("/admin/settings", {"price_monthly": monthly, "price_yearly": yearly, "pay_info": info})
    assert r.status_code == 200, r.text


def shop_id():
    with SessionLocal() as db:
        return db.scalar(select(Shop.id).where(Shop.name == "Test Fruits"))


def test_overview_hides_plans_until_a_price_is_set(owner, admin):
    r = owner.get("/billing").json()
    assert r["plans"] == [] and r["claims"] == []
    set_prices(admin)
    r = owner.get("/billing").json()
    assert [p["id"] for p in r["plans"]] == ["monthly", "yearly"] and r["pay_info"].startswith("eSewa")


def test_only_the_owner_sees_billing(owner, helper):
    assert helper.get("/billing").status_code == 403
    assert helper.post("/billing/claims", {"plan": "monthly", "mode": "esewa", "reference": "ABC123"}).status_code == 403


def test_claim_amount_comes_from_the_server_and_needs_a_price(owner, admin):
    body = {"plan": "monthly", "mode": "esewa", "reference": "TXN12345"}
    assert owner.post("/billing/claims", body).status_code == 409  # price not set
    set_prices(admin)
    r = owner.post("/billing/claims", {**body, "amount": "1"})  # an amount from the browser is ignored
    assert r.status_code == 201 and r.json()["amount"] == "500.00" and r.json()["status"] == "pending"
    assert owner.post("/billing/claims", body).status_code == 409  # same reference twice


def test_claim_changes_nothing_until_confirmed(owner, admin):
    set_prices(admin)
    owner.post("/billing/claims", {"plan": "yearly", "mode": "khalti", "reference": "KH-998877"})
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(SubscriptionPayment)) == 0
    pend = admin.get("/admin/payments").json()["pending"]
    assert len(pend) == 1 and pend[0]["shop_name"] == "Test Fruits"
    r = admin.post(f"/admin/claims/{pend[0]['id']}/confirm", {})
    assert r.status_code == 200 and r.json()["status"] == "confirmed"
    with SessionLocal() as db:
        pay = db.scalar(select(SubscriptionPayment))
        assert pay.amount == 5000 and pay.extended_to is not None
    mine = owner.get("/billing").json()
    assert mine["subscription"]["days_left"] >= 364 and len(mine["payments"]) == 1
    assert admin.post(f"/admin/claims/{pend[0]['id']}/confirm", {}).status_code == 409  # not twice


def test_reject_keeps_access_as_it_was(owner, admin):
    set_prices(admin)
    owner.post("/billing/claims", {"plan": "monthly", "mode": "bank", "reference": "BANK-0001"})
    cid = admin.get("/admin/payments").json()["pending"][0]["id"]
    assert admin.post(f"/admin/claims/{cid}/reject", {"note": "money not received"}).status_code == 200
    c = owner.get("/billing").json()["claims"][0]
    assert c["status"] == "rejected" and c["decision_note"] == "money not received"
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(SubscriptionPayment)) == 0


def test_expired_shop_can_still_send_a_claim(owner, admin):
    set_prices(admin)
    sid = shop_id()
    admin.patch(f"/admin/shops/{sid}", {"status": "active", "access_until": "2020-01-01"})
    assert owner.post("/entries", entry(new="X", lines=[("Apple", 1, 10)])).status_code == 402
    assert owner.post("/billing/claims", {"plan": "monthly", "mode": "esewa", "reference": "LATE-1234"}).status_code == 201


# ---------------------------------------------------------------- deleting a shop


def make_second_shop():
    with SessionLocal() as db:
        s = Shop(name="Other Traders")
        db.add(s)
        db.flush()
        db.add(User(shop_id=s.id, name="O2", login="o2@example.com", password_hash=hash_password("ownerpass2"), role="owner"))
        db.commit()
    return Api().login("o2@example.com", "ownerpass2")


def test_delete_shop_needs_the_typed_name(owner, admin):
    sid = shop_id()
    assert admin.post(f"/admin/shops/{sid}/delete", {"confirm_name": "wrong"}).status_code == 422
    with SessionLocal() as db:
        assert db.get(Shop, sid) is not None


def test_delete_shop_removes_everything_of_that_shop_only(owner, admin):
    other = make_second_shop()
    for who, name in ((owner, "Ram"), (other, "Sita")):
        r = who.post("/entries", entry(new=name, lines=[("Apple", 10, 100)], received=300))
        assert r.status_code in (200, 201), r.text
    owner.post("/billing/claims", {"plan": "monthly", "mode": "esewa", "reference": "ZZZ-1111"})  # price unset -> 409, fine
    sid = shop_id()
    r = admin.post(f"/admin/shops/{sid}/delete", {"confirm_name": "Test Fruits"})
    assert r.status_code == 200, r.text
    with SessionLocal() as db:
        assert db.get(Shop, sid) is None
        assert db.scalar(select(func.count()).select_from(User).where(User.shop_id == sid)) == 0
        assert db.scalar(select(func.count()).select_from(Customer).where(Customer.shop_id == sid)) == 0
        assert db.scalar(select(func.count()).select_from(Customer)) == 1  # the other shop keeps its customer
        log = db.scalars(select(AuditLog).where(AuditLog.shop_id == sid)).all()
        assert [x.action for x in log] == ["admin_shop_deleted"]
    assert Api().post("/auth/login", {"login": "owner@example.com", "password": "ownerpass1"}).status_code == 401
    assert other.get("/khata").status_code == 200  # the other shop is untouched
