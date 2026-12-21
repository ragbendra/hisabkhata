from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .devices import is_live, touch
from .models import AdminSession, PlatformAdmin, Shop, User, UserSession
from .ratelimit import client_ip
from .security import hash_token
from .subscription import shop_state
from .timeutil import aware, utcnow


def _signed_in(request: Request, db: Session) -> tuple[User, str]:
    token = request.cookies.get(settings.cookie_name)
    if not token:
        raise HTTPException(401, "Not signed in")
    sess = db.scalar(select(UserSession).where(UserSession.token_hash == hash_token(token)))
    if sess is None or not is_live(sess):
        raise HTTPException(401, "Session expired")
    user = db.get(User, sess.user_id)
    if user is None or user.disabled_at is not None:
        raise HTTPException(401, "Account disabled")
    touch(db, sess, client_ip(request))
    request.state.session_id = sess.id
    state = shop_state(db.get(Shop, user.shop_id))
    if state == "suspended":
        raise HTTPException(403, "This shop is suspended. Please contact Hisab support.")
    return user, state


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    user, state = _signed_in(request, db)
    if state == "expired" and request.method not in ("GET", "HEAD", "OPTIONS"):
        raise HTTPException(402, "The subscription has ended. You can still view and export, but not add or change entries.")
    return user


def user_even_if_expired(request: Request, db: Session = Depends(get_db)) -> User:
    """For the feedback form: a shop whose trial ended must still be able to write to us."""
    return _signed_in(request, db)[0]


def owner_only(user: User = Depends(current_user)) -> User:
    if user.role != "owner":
        raise HTTPException(403, "Owner only")
    return user


def admin_ip_allowed(request: Request) -> bool:
    allowed = {x.strip() for x in settings.admin_allowed_ips.split(",") if x.strip()}
    return not allowed or client_ip(request) in allowed


def admin_gate(request: Request) -> None:
    """Optional allow-list for everything under /api/admin. A caller who is not listed gets a plain 404."""
    if not admin_ip_allowed(request):
        raise HTTPException(404, "Not found")


def current_admin(request: Request, db: Session = Depends(get_db)) -> PlatformAdmin:
    token = request.cookies.get(settings.admin_cookie_name)
    if not token:
        raise HTTPException(401, "Not signed in")
    sess = db.scalar(select(AdminSession).where(AdminSession.token_hash == hash_token(token)))
    if sess is None or aware(sess.expires_at) < utcnow():
        raise HTTPException(401, "Session expired")
    admin = db.get(PlatformAdmin, sess.admin_id)
    if admin is None or admin.disabled_at is not None:
        raise HTTPException(401, "Account disabled")
    return admin
