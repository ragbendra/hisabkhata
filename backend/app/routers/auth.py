import logging
from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import current_user
from ..devices import MAX_DEVICES, device_label, device_out, live_sessions
from ..emailer import send_email
from ..identity import contact_email, find_login_user, find_owner_by_email, identity_key
from ..models import PasswordReset, Shop, User, UserSession
from ..ratelimit import client_ip, limiter, too_many
from ..security_log import record
from ..subscription import shop_state, subscription_payload
from ..security import dummy_verify, hash_password, hash_token, new_token, verify_password
from ..timeutil import aware, utcnow

log = logging.getLogger("hisab.auth")
router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    login: str
    password: str
    # when the user is already on 3 devices: the one to sign out so this one can sign in
    replace_session_id: UUID | None = None


class ResetIn(BaseModel):
    email: str


class ResetConfirmIn(BaseModel):
    token: str
    password: str = Field(min_length=8)


def me_payload(user: User, db: Session) -> dict:
    shop = db.get(Shop, user.shop_id)
    return {
        "id": str(user.id),
        "name": user.name,
        "login": user.login,
        "role": user.role,
        "shop": {"id": str(shop.id), "name": shop.name, "date_system": shop.date_system, "track_crates": shop.track_crates},
        "subscription": subscription_payload(shop),
    }


# Wrong-password limits. Three counters, so guessing is slowed from every side:
#   this address on this account   8 in 15 minutes
#   this account from anywhere     40 in an hour   (stops guessing spread over many addresses)
#   this address on any account    60 in 15 minutes (stops one machine trying many accounts)
LOGIN_PAIR = (8, 900)
LOGIN_ACCOUNT = (40, 3600)
LOGIN_ADDRESS = (60, 900)


def _check_login(body: LoginIn, request: Request, db: Session) -> User:
    """Right password, account on, shop not suspended. Wrong guesses are rate limited."""
    ident = body.login.strip()[:200]
    ip = client_ip(request)
    who = identity_key(ident)
    k_pair, k_acct, k_ip = f"login:{ip}:{who}", f"login-acct:{who}", f"login-ip:{ip}"
    if limiter.blocked(k_pair, *LOGIN_PAIR) or limiter.blocked(k_ip, *LOGIN_ADDRESS):
        raise too_many("Too many wrong attempts. Wait 15 minutes.")
    if limiter.blocked(k_acct, *LOGIN_ACCOUNT):
        raise too_many("Too many wrong attempts on this login. Wait an hour, or reset your password.")
    user = find_login_user(db, ident)
    if user is None:
        dummy_verify(body.password)  # same time as a real check, so the answer does not tell which logins exist
    if user is None or user.disabled_at is not None or not verify_password(user.password_hash, body.password):
        limiter.add(k_pair, LOGIN_PAIR[1])
        limiter.add(k_acct, LOGIN_ACCOUNT[1])
        limiter.add(k_ip, LOGIN_ADDRESS[1])
        why = "unknown login" if user is None else ("account disabled" if user.disabled_at is not None else "wrong password")
        record(db, "login_failed", request, user=user, login=ident.lower(), detail=why)
        db.commit()
        raise HTTPException(401, "Wrong login or password")
    limiter.clear(k_pair)
    if shop_state(db.get(Shop, user.shop_id)) == "suspended":
        record(db, "login_failed", request, user=user, detail="shop suspended")
        db.commit()
        raise HTTPException(403, "This shop is suspended. Please contact Hisab support.")
    return user


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    user = _check_login(body, request, db)
    live = live_sessions(db, user.id)
    # signing in again on a browser that already has a session of this user does not use a second slot
    token_now = request.cookies.get(settings.cookie_name)
    mine = next((s for s in live if token_now and s.token_hash == hash_token(token_now)), None)
    others = [s for s in live if s is not mine]
    pick = None
    if len(others) >= MAX_DEVICES:
        pick = next((s for s in others if s.id == body.replace_session_id), None) if body.replace_session_id else None
        if pick is None:
            record(db, "device_limit", request, user=user)
            db.commit()  # records the refusal, and removes the expired devices
            raise HTTPException(409, f"You are signed in on {MAX_DEVICES} devices. Sign out one to continue.")
    if mine:
        db.delete(mine)
    if pick:
        db.delete(pick)
    token = new_token()
    now = utcnow()
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=hash_token(token),
            expires_at=now + timedelta(days=settings.session_days),
            last_seen_at=now,
            user_agent=(request.headers.get("user-agent") or "")[:300] or None,
            ip=client_ip(request)[:64],
        )
    )
    record(db, "login_ok", request, user=user, detail=f"replaced a device: {device_label(pick.user_agent)}" if pick else None)
    db.commit()
    response.set_cookie(
        settings.cookie_name,
        token,
        max_age=settings.session_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    return me_payload(user, db)


@router.post("/login/devices")
def login_devices(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    """Shown after a sign-in was refused because of 3 devices. Needs the right password, so it is safe to list them."""
    user = _check_login(body, request, db)
    out = [device_out(s) for s in live_sessions(db, user.id)]
    db.commit()
    return out


@router.get("/devices")
def my_devices(request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    here = getattr(request.state, "session_id", None)
    out = [device_out(s, here) for s in live_sessions(db, user.id)]
    db.commit()
    return out


@router.delete("/devices/{session_id}")
def sign_out_device(session_id: UUID, request: Request, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = db.get(UserSession, session_id)
    if s is None or s.user_id != user.id:
        raise HTTPException(404, "Not found")
    if s.id == getattr(request.state, "session_id", None):
        response.delete_cookie(settings.cookie_name, path="/")
    record(db, "device_signout", request, user=user, detail=device_label(s.user_agent))
    db.delete(s)
    db.commit()
    return {"ok": True}


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = request.cookies.get(settings.cookie_name)
    if token:
        sess = db.scalar(select(UserSession).where(UserSession.token_hash == hash_token(token)))
        if sess:
            db.delete(sess)
            db.commit()
    response.delete_cookie(settings.cookie_name, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return me_payload(user, db)


@router.post("/reset")
def request_reset(body: ResetIn, request: Request, db: Session = Depends(get_db)):
    """Emails a reset link to the owner. Always answers ok, so it does not reveal which emails exist.
    Limited per address, per email and per minute, so it cannot be used to flood someone's inbox."""
    email = body.email.strip().lower()[:200]
    ip = client_ip(request)
    if limiter.blocked(f"rse-ip:{ip}", 10, 3600) or limiter.blocked(f"rse:{email}", 3, 3600) or limiter.blocked(f"rse-gap:{email}", 1, 60):
        raise too_many("Too many reset requests. Please try again in an hour.")
    for key, window in ((f"rse-ip:{ip}", 3600), (f"rse:{email}", 3600), (f"rse-gap:{email}", 60)):
        limiter.add(key, window)
    user = find_owner_by_email(db, email)
    to = contact_email(user)
    if user and user.disabled_at is None and to:
        token = new_token()
        db.add(
            PasswordReset(
                user_id=user.id,
                token_hash=hash_token(token),
                expires_at=utcnow() + timedelta(minutes=settings.reset_minutes),
            )
        )
        db.commit()
        link = f"{settings.app_base_url}/reset?token={token}"
        try:
            send_email(
                to,
                "Hisab password reset",
                f"Open this link to choose a new password (valid {settings.reset_minutes} minutes):\n\n{link}\n",
            )
        except Exception:  # the answer must not change, or it would show which emails exist
            log.exception("could not send the reset email")
    return {"ok": True}


@router.post("/reset/confirm")
def confirm_reset(body: ResetConfirmIn, request: Request, db: Session = Depends(get_db)):
    key = f"rsc-try:{client_ip(request)}"
    if limiter.blocked(key, 30, 3600):
        raise too_many()
    limiter.add(key, 3600)
    pr = db.scalar(select(PasswordReset).where(PasswordReset.token_hash == hash_token(body.token)))
    if pr is None or pr.used_at is not None or aware(pr.expires_at) < utcnow():
        raise HTTPException(400, "This reset link is not valid any more")
    user = db.get(User, pr.user_id)
    user.password_hash = hash_password(body.password)
    pr.used_at = utcnow()
    # sign out everywhere
    for s in db.scalars(select(UserSession).where(UserSession.user_id == user.id)):
        db.delete(s)
    db.commit()
    return {"ok": True}
