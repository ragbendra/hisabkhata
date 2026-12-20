"""Open sign-up with a mobile number: send a code, check it, then create the shop.
Off unless FK_MOBILE_SIGNUP=1 and SMS is set up (a provider, or the fixed first-users code).
Nothing is created until the last step."""

from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import sms
from ..config import settings
from ..db import get_db
from ..models import OtpCode, Shop, User, UserSession
from ..otp import check_code, issue_code, normalize_mobile
from ..ratelimit import client_ip, limiter, too_many
from ..security import hash_password, hash_token, new_token
from ..subscription import all_settings
from ..timeutil import aware, utcnow
from .auth import me_payload

router = APIRouter(prefix="/public/signup", tags=["signup"])

TOKEN_MINUTES = 30  # time to finish steps 3 and 4 after the code was accepted


def is_open() -> bool:
    """Open only when switched on AND codes can be delivered: a sign-up page nobody can finish is worse than none."""
    return settings.mobile_signup and sms.ready()


def _open() -> None:
    if not is_open():
        raise HTTPException(404, "Sign-up is not open")


def _mobile(raw: str) -> str:
    m = normalize_mobile(raw)
    if m is None:
        raise HTTPException(422, "Enter a 10-digit Nepal mobile number")
    return m


class StartIn(BaseModel):
    mobile: str = Field(max_length=30)


class VerifyIn(BaseModel):
    mobile: str = Field(max_length=30)
    code: str = Field(min_length=6, max_length=6)


class CompleteIn(BaseModel):
    token: str
    shop_name: str = Field(min_length=2, max_length=200)
    owner_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=200)
    address: str | None = Field(default=None, max_length=300)
    trade: Literal["fruits", "general", "vegetables", "other"] | None = None


@router.get("/status")
def status(db: Session = Depends(get_db)):
    """Lets the login page decide whether to show the 'sign up' link."""
    return {"open": is_open(), "trial_days": all_settings(db)["trial_days"]}


@router.post("/start")
def start(body: StartIn, request: Request, db: Session = Depends(get_db)):
    _open()
    mobile = _mobile(body.mobile)
    ip = client_ip(request)
    if limiter.blocked(f"otp-ip:{ip}", 10, 3600):
        raise too_many("Too many codes asked for. Please try again in an hour.")
    if db.scalar(select(User.id).where((User.mobile == mobile) | (User.login == mobile))):
        raise HTTPException(409, "This number already has a Hisab login. Please log in.")
    if limiter.blocked(f"otp:{mobile}", 5, 3600):
        raise too_many("Too many codes asked for. Please try again in an hour.")
    if limiter.blocked(f"otp-gap:{mobile}", 1, 30):
        raise too_many("Please wait 30 seconds before asking for another code.")
    for key, window in ((f"otp-ip:{ip}", 3600), (f"otp:{mobile}", 3600), (f"otp-gap:{mobile}", 30)):
        limiter.add(key, window)
    issue_code(db, mobile)
    return {"ok": True, "mobile": mobile}


@router.post("/verify")
def verify(body: VerifyIn, request: Request, db: Session = Depends(get_db)):
    _open()
    mobile = _mobile(body.mobile)
    if limiter.blocked(f"otp-try:{client_ip(request)}", 30, 3600):
        raise too_many()
    limiter.add(f"otp-try:{client_ip(request)}", 3600)
    row = check_code(db, mobile, body.code)
    token = new_token()
    row.verified_at = utcnow()
    row.token_hash = hash_token(token)
    db.commit()
    return {"token": token, "mobile": mobile}


@router.post("/complete", status_code=201)
def complete(body: CompleteIn, request: Request, response: Response, db: Session = Depends(get_db)):
    _open()
    ip = client_ip(request)
    # Many phones on one mobile network share an address, so this is generous. It only stops a script
    # from opening shops (and free trials) in bulk.
    if limiter.blocked(f"signup-new:{ip}", 15, 86400):
        raise too_many("Too many new shops from this connection today. Please contact Hisab support.")
    row = db.scalar(select(OtpCode).where(OtpCode.token_hash == hash_token(body.token)))
    now = utcnow()
    if row is None or row.consumed_at is not None or row.verified_at is None or aware(row.verified_at) + timedelta(minutes=TOKEN_MINUTES) < now:
        raise HTTPException(400, "Please start again and enter a new code")
    mobile = row.mobile
    if db.scalar(select(User.id).where((User.mobile == mobile) | (User.login == mobile))):
        raise HTTPException(409, "This number already has a Hisab login. Please log in.")
    shop = Shop(
        name=body.shop_name.strip(),
        address=(body.address or "").strip() or None,
        trade=body.trade,
        phone=mobile[4:],  # printed on bills; the owner can change it in Settings
        status="trial",
        access_until=now + timedelta(days=all_settings(db)["trial_days"]),
        created_at=now,
    )
    db.add(shop)
    db.flush()
    user = User(
        shop_id=shop.id,
        name=body.owner_name.strip(),
        login=mobile,
        mobile=mobile,
        password_hash=hash_password(body.password),
        role="owner",
    )
    db.add(user)
    row.consumed_at = now
    token_value = new_token()
    try:
        db.flush()
        db.add(UserSession(user_id=user.id, token_hash=hash_token(token_value), expires_at=now + timedelta(days=settings.session_days), last_seen_at=now))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This number already has a Hisab login. Please log in.")
    limiter.add(f"signup-new:{ip}", 86400)
    response.set_cookie(
        settings.cookie_name,
        token_value,
        max_age=settings.session_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    return me_payload(user, db)
