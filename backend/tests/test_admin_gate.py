import pytest
from conftest import Api

from app.config import settings


def test_admin_api_open_by_default():
    assert Api().get("/admin/me").status_code == 401  # needs a sign-in, but the door exists


def test_admin_api_hidden_from_other_addresses(monkeypatch):
    client = Api()
    monkeypatch.setattr(settings, "admin_allowed_ips", "203.0.113.9")
    assert client.get("/admin/me").status_code == 404
    assert client.post("/admin/login", {"email": "a@b.co", "password": "x"}).status_code == 404
    assert client.get("/admin/dashboard").status_code == 404


def test_admin_api_open_to_listed_address(monkeypatch):
    client = Api()
    monkeypatch.setattr(settings, "admin_allowed_ips", "testclient, 203.0.113.9")
    assert client.get("/admin/me").status_code == 401


def test_admin_path_is_validated():
    from app.config import Settings

    assert Settings(admin_path="/x7Kq-2mPz9/").admin_path == "x7Kq-2mPz9"
    with pytest.raises(ValueError):
        Settings(admin_path="a b")


def test_admin_door_says_yes_only_for_the_real_path(monkeypatch):
    monkeypatch.setattr(settings, "admin_path", "owner-door-7421")
    c = Api()
    assert c.get("/public/admin-door?slug=owner-door-7421").json() == {"admin": True}
    assert c.get("/public/admin-door?slug=admin").json() == {"admin": False}
    monkeypatch.setattr(settings, "admin_allowed_ips", "203.0.113.9")
    assert c.get("/public/admin-door?slug=owner-door-7421").json() == {"admin": False}


def test_admin_door_cannot_be_guessed_by_trying_many(monkeypatch):
    monkeypatch.setattr(settings, "admin_path", "owner-door-7421")
    c = Api()
    for i in range(30):
        c.get(f"/public/admin-door?slug=guess{i}")
    assert c.get("/public/admin-door?slug=owner-door-7421").json() == {"admin": False}  # limited, so even the right one is refused
