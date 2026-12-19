"""The owner's own login details: add or change the mobile number (needs an SMS code) and add an email
(needs a confirmation link). Either one can then be used to sign in, and the email receives backups and reset links.
Both ask for the current password first, so a phone left unlocked cannot be used to take over the account."""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .. import sms
from ..config import settings
from ..db import get_db
from ..deps import owner_only
from ..emailer import send_email
from ..identity import normalize_email
from ..models import EmailVerification, User
from ..otp import check_code, issue_code, normalize_mobile
from ..ratelimit import client_ip, limiter, too_many
from ..security import hash_token, new_token, verify_password
from ..security_log import record
from ..timeutil import aware, utcnow

router = APIRouter(prefix="/account", tags=["account"])

EMAIL_LINK_HOURS = 24


class MobileStartIn(BaseModel):
    mobile: str = Field(max_length=30)
    password: str = Field(max_length=200)


class MobileConfirmIn(BaseModel):
    mobile: str = Field(max_length=30)
    code: str = Field(min_length=6, max_length=6)


class EmailStartIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class EmailVerifyIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)


def _check_password(user: User, password: str) -> None:
    """Wrong guesses are counted, so this box cannot be used to guess the owner's password."""
    key = f"acct-pw:{user.id}"
    if limiter.blocked(key, 5, 900):
        raise too_many("Too many wrong passwords. Wait 15 minutes.")
    if not verify_password(user.password_hash, password):
        limiter.add(key, 900)
        raise HTTPException(403, "Wrong password")


def _mobile(raw: str) -> str:
    m = normalize_mobile(raw)
    if m is None:
        raise HTTPException(422, "Enter a 10-digit Nepal mobile number")
    return m


def _taken_by_other(db: Session, user: User, *, mobile: str | None = None, email: str | None = None) -> bool:
    if mobile:
        return db.scalar(select(User.id).where(User.id != user.id, (User.mobile == mobile) | (User.login == mobile))) is not None
    return db.scalar(select(User.id).where(User.id != user.id, (User.email == email) | (User.login == email))) is not None


# ---------------------------------------------------------------- mobile number


@router.post("/mobile/start")
def mobile_start(body: MobileStartIn, request: Request, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    """Sends a code to the NEW number. Nothing changes until the code is entered."""
    mobile = _mobile(body.mobile)
    ip = client_ip(request)
    if limiter.blocked(f"mob-ip:{ip}", 10, 3600) or limiter.blocked(f"mob-user:{user.id}", 5, 3600) or limiter.blocked(f"mob:{mobile}", 5, 3600) or limiter.blocked(f"mob-gap:{mobile}", 1, 60):
        raise too_many("Too many codes asked for. Please try again in an hour.")
    _check_password(user, body.password)
    if user.mobile == mobile:
        raise HTTPException(400, "This is already your number.")
    if _taken_by_other(db, user, mobile=mobile):
        raise HTTPException(409, "This number already has a Hisab login.")
    for key, window in ((f"mob-ip:{ip}", 3600), (f"mob-user:{user.id}", 3600), (f"mob:{mobile}", 3600), (f"mob-gap:{mobile}", 60)):
        limiter.add(key, window)
    issue_code(db, mobile, "mobile")
    return {"ok": True, "mobile": mobile}


@router.post("/mobile/confirm")
def mobile_confirm(body: MobileConfirmIn, request: Request, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    mobile = _mobile(body.mobile)
    key = f"mob-try:{user.id}"
    if limiter.blocked(key, 20, 3600):
        raise too_many()
    limiter.add(key, 3600)
    row = check_code(db, mobile, body.code, "mobile")
    if _taken_by_other(db, user, mobile=mobile):
        raise HTTPException(409, "This number already has a Hisab login.")
    old = user.mobile
    row.consumed_at = utcnow()
    if user.login == old or (old is None and user.login.startswith("+977")):
        user.login = mobile  # an account whose login IS the number keeps it in step
    user.mobile = mobile
    record(db, "mobile_changed", request, user=user, detail=f"{old or 'none'} -> {mobile}")
    db.commit()
    return {"ok": True, "mobile": mobile}


# ---------------------------------------------------------------- email


@router.post("/email/start")
def email_start(body: EmailStartIn, request: Request, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    """Emails a confirmation link to the new address. The address is used only after the link is opened."""
    email = normalize_email(body.email)
    if email is None:
        raise HTTPException(422, "Enter a valid email address")
    if not settings.smtp_host:
        raise HTTPException(503, "Email is not set up on this server yet. Please contact Hisab support.")
    ip = client_ip(request)
    if limiter.blocked(f"em-ip:{ip}", 10, 3600) or limiter.blocked(f"em-user:{user.id}", 5, 3600) or limiter.blocked(f"em:{email}", 3, 3600):
        raise too_many("Too many emails asked for. Please try again in an hour.")
    _check_password(user, body.password)
    if user.email == email and user.email_verified_at:
        raise HTTPException(400, "This is already your email.")
    if _taken_by_other(db, user, email=email):
        raise HTTPException(409, "This email already has a Hisab login.")
    for key in (f"em-ip:{ip}", f"em-user:{user.id}", f"em:{email}"):
        limiter.add(key, 3600)
    token = new_token()
    db.execute(delete(EmailVerification).where(EmailVerification.user_id == user.id, EmailVerification.used_at.is_(None)))
    db.add(EmailVerification(user_id=user.id, email=email, token_hash=hash_token(token), expires_at=utcnow() + timedelta(hours=EMAIL_LINK_HOURS)))
    db.commit()
    link = f"{settings.app_base_url}/verify-email?token={token}"
    try:
        send_email(email, "Confirm your email for Hisab", f"Open this link to confirm this email for your Hisab login (valid {EMAIL_LINK_HOURS} hours):\n\n{link}\n\nIf you did not ask for this, ignore this email.\n")
    except Exception:
        raise HTTPException(503, "We could not send the email. Please check the address and try again.") from None
    return {"ok": True, "email": email}


@router.post("/email/verify")
def email_verify(body: EmailVerifyIn, request: Request, db: Session = Depends(get_db)):
    """Opened from the link in the email, on any device, so it needs no sign-in: the link itself is the proof."""
    ip = client_ip(request)
    if limiter.blocked(f"emv-ip:{ip}", 30, 3600):
        raise too_many()
    limiter.add(f"emv-ip:{ip}", 3600)
    row = db.scalar(select(EmailVerification).where(EmailVerification.token_hash == hash_token(body.token)))
    if row is None or row.used_at is not None or aware(row.expires_at) < utcnow():
        raise HTTPException(400, "This link is not valid any more. Ask for a new one in Settings.")
    user = db.get(User, row.user_id)
    if user is None or user.disabled_at is not None:
        raise HTTPException(400, "This link is not valid any more. Ask for a new one in Settings.")
    if _taken_by_other(db, user, email=row.email):
        raise HTTPException(409, "This email already has a Hisab login.")
    user.email = row.email
    user.email_verified_at = utcnow()
    row.used_at = utcnow()
    record(db, "email_confirmed", request, user=user, detail=row.email)
    db.commit()
    return {"ok": True, "email": row.email}


@router.get("/contact")
def contact(user: User = Depends(owner_only)):
    """What the Settings page shows. Also says whether this server can send SMS and email at all."""
    return {
        "mobile": user.mobile,
        "email": user.email,
        "email_confirmed": bool(user.email and user.email_verified_at),
        "login": user.login,
        "sms_ready": sms.ready(),
        "email_ready": bool(settings.smtp_host),
    }
