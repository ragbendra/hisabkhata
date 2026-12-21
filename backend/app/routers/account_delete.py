"""An owner asking for their shop to be deleted. They cannot delete it themselves: this only records the request
and tells the platform admin, who deletes the shop from the admin page after checking. Needs the password again and
the shop name typed. The owner can withdraw the request until the admin acts. Works after the trial ended too."""

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import user_even_if_expired
from ..emailer import send_email
from ..identity import contact_email
from ..ledger import audit
from ..models import Shop, User
from ..ratelimit import limiter, too_many
from ..security import verify_password
from ..security_log import record
from ..timeutil import aware, utcnow

router = APIRouter(prefix="/account", tags=["account"])


def _owner(user: User = Depends(user_even_if_expired)) -> User:
    if user.role != "owner":
        raise HTTPException(403, "Only the owner can do this")
    return user


class DeleteIn(BaseModel):
    password: str
    confirm_name: str


def _state(shop: Shop) -> dict:
    return {"requested_at": aware(shop.deletion_requested_at).isoformat() if shop.deletion_requested_at else None}


def _mail(to: str | None, subject: str, body: str) -> None:
    if not to:
        return
    try:
        send_email(to, subject, body)
    except Exception:
        pass  # the request is saved; the banner and the admin page are the main notices


@router.get("/deletion")
def deletion_state(owner: User = Depends(_owner), db: Session = Depends(get_db)):
    return _state(db.get(Shop, owner.shop_id))


@router.post("/delete-request")
def request_deletion(body: DeleteIn, request: Request, owner: User = Depends(_owner), db: Session = Depends(get_db)):
    key = f"shop-delete:{owner.id}"
    if limiter.blocked(key, 5, 3600):
        raise too_many("Too many tries. Please wait an hour.")
    shop = db.get(Shop, owner.shop_id)
    if not verify_password(owner.password_hash, body.password):
        limiter.add(key, 3600)
        raise HTTPException(403, "The password is not right.")
    if body.confirm_name.strip() != shop.name.strip():
        raise HTTPException(422, "The shop name does not match. Nothing was changed.")
    if shop.deletion_requested_at is None:
        shop.deletion_requested_at = utcnow()
        audit(db, shop.id, "shop", shop.id, "owner_delete_requested", {}, {"by": owner.login}, owner.id)
        record(db, "delete_requested", request, user=owner)
        db.commit()
        _mail(settings.admin_notify_email or None, f"Hisab: delete request from {shop.name}",
              f"{owner.name} ({owner.login}) asked to delete the shop {shop.name}. Open the admin page, check, and delete it there.")
        _mail(contact_email(owner), "We got your request to delete your Hisab shop",
              f"We received your request to delete {shop.name}. It has not been deleted yet. We will confirm and delete it "
              f"shortly. To change your mind, sign in and press Cancel. If this was not you, sign in, cancel, and change "
              f"your password. Contact: {settings.support_email}\n")
    return _state(shop)


@router.post("/delete-cancel")
def cancel_deletion(owner: User = Depends(_owner), db: Session = Depends(get_db)):
    shop = db.get(Shop, owner.shop_id)
    if shop.deletion_requested_at is not None:
        shop.deletion_requested_at = None
        audit(db, shop.id, "shop", shop.id, "owner_delete_cancelled", {}, {"by": owner.login}, owner.id)
        db.commit()
    return _state(shop)
