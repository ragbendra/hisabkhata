"""Forgot password with the mobile number: send a code, then set a new password.
Needs a real SMS provider. Refused while only the fixed first-users code is on, because a fixed code would let
anyone who knows it reset any owner's password."""

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import sms
from ..db import get_db
from ..models import User, UserSession
from ..otp import check_code, issue_code, normalize_mobile
from ..ratelimit import client_ip, limiter, too_many
from ..security import hash_password
from ..timeutil import utcnow

router = APIRouter(prefix="/public/reset", tags=["reset"])


def _ready() -> None:
    if sms.mode() != "provider":
        raise HTTPException(400, "Password reset by SMS is not available yet. Please contact Hisab support.")


def _mobile(raw: str) -> str:
    m = normalize_mobile(raw)
    if m is None:
        raise HTTPException(422, "Enter a 10-digit Nepal mobile number")
    return m


class StartIn(BaseModel):
    mobile: str = Field(max_length=30)


class ConfirmIn(BaseModel):
    mobile: str = Field(max_length=30)
    code: str = Field(min_length=6, max_length=6)
    password: str = Field(min_length=8, max_length=200)


@router.post("/start")
def start(body: StartIn, request: Request, db: Session = Depends(get_db)):
    """Always answers ok, so it does not show which numbers have a login."""
    _ready()
    mobile = _mobile(body.mobile)
    ip = client_ip(request)
    if limiter.blocked(f"rst-ip:{ip}", 10, 3600) or limiter.blocked(f"rst:{mobile}", 5, 3600) or limiter.blocked(f"rst-gap:{mobile}", 1, 60):
        raise too_many("Too many codes asked for. Please try again later.")
    for key, window in ((f"rst-ip:{ip}", 3600), (f"rst:{mobile}", 3600), (f"rst-gap:{mobile}", 60)):
        limiter.add(key, window)
    user = db.scalar(select(User).where(User.mobile == mobile, User.role == "owner"))
    if user is not None and user.disabled_at is None:
        issue_code(db, mobile, "reset")
    return {"ok": True}


@router.post("/confirm")
def confirm(body: ConfirmIn, request: Request, db: Session = Depends(get_db)):
    _ready()
    mobile = _mobile(body.mobile)
    key = f"rst-try:{client_ip(request)}"
    if limiter.blocked(key, 30, 3600):
        raise too_many()
    limiter.add(key, 3600)
    user = db.scalar(select(User).where(User.mobile == mobile, User.role == "owner"))
    if user is None or user.disabled_at is not None:
        raise HTTPException(400, "That code is not right")
    row = check_code(db, mobile, body.code, "reset")
    row.consumed_at = utcnow()
    user.password_hash = hash_password(body.password)
    for s in db.scalars(select(UserSession).where(UserSession.user_id == user.id)):  # sign out everywhere
        db.delete(s)
    db.commit()
    return {"ok": True}
