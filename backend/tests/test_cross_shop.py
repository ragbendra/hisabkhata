"""A signed-in owner of one shop must not reach another shop's data through newer endpoints."""

import pytest
from conftest import Api, entry, uid

from app.db import SessionLocal
from app.models import Shop, User
from app.security import hash_password


@pytest.fixture
def other(owner):
    with SessionLocal() as db:
        shop = Shop(name="Other Fruits")
        db.add(shop)
        db.flush()
        db.add(User(shop_id=shop.id, name="Other", login="other@example.com",
                    password_hash=hash_password("otherpass1"), role="owner"))
        db.commit()
    return Api().login("other@example.com", "otherpass1")


def _customer_with_bill(api):
    r = api.post("/entries", entry(new="Ramesh", lines=[("Apple", 10, 100)], received=300))
    assert r.status_code == 200, r.text
    cid = r.json()["customer"]["id"]
    h = api.get(f"/customers/{cid}/history").json()
    return cid, next(e for e in h if e["type"] == "sale"), next(e for e in h if e["type"] == "payment")


def test_other_shop_cannot_bulk_delete_entries(owner, other):
    cid, bill, pay = _customer_with_bill(owner)
    assert other.post("/entries/bulk-delete", {"sales": [bill["id"]]}).status_code == 404
    assert other.post("/entries/bulk-delete", {"payments": [pay["id"]]}).status_code == 404
    assert len(owner.get(f"/customers/{cid}/history").json()) == 2


def test_other_shop_cannot_bulk_delete_customers(owner, other):
    cid, _, _ = _customer_with_bill(owner)
    assert other.post("/customers/bulk-delete", {"ids": [cid], "confirm": "DELETE"}).status_code == 404
    assert owner.get(f"/customers/{cid}/history").status_code == 200


def test_other_shop_cannot_read_statement_pdf(owner, other):
    cid, bill, _ = _customer_with_bill(owner)
    assert other.get(f"/customers/{cid}/statement.pdf").status_code == 404
    assert other.post(f"/customers/{cid}/statement.pdf", {"keys": [f"sale:{bill['id']}"]}).status_code == 404
    assert other.get(f"/sales/{bill['id']}/pdf").status_code == 404


def test_other_shop_cannot_sign_out_my_device(owner, other):
    mine = owner.get("/auth/devices").json()[0]["id"]
    assert other.delete(f"/auth/devices/{mine}").status_code == 404
    assert other.delete(f"/auth/devices/{uid()}").status_code == 404
    assert owner.get("/auth/me").status_code == 200
