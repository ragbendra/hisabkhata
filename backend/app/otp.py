"""Mobile numbers and the 6-digit codes sent by SMS (sign-up, password reset, adding a number)."""

import hmac
import logging
import re
import secrets
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import delete, update
from sqlalchemy.orm import Session

from . import sms
from .config import settings
from .models import OtpCode, SmsLog
from .ratelimit import limiter
from .security import hash_token
from .sms import SmsError, send_sms  # send_sms is looked up here, so tests can replace it
from .timeutil import aware, utcnow

log = logging.getLogger("hisab.otp")
MAX_WRONG_CODES = 5


def normalize_mobile(raw: str | None) -> str | None:
    """A Nepal mobile number as +977XXXXXXXXXX, or None when it is not one."""
    d = re.sub(r"[\s\-()]", "", raw or "")
    for prefix in ("+977", "00977"):
        if d.startswith(prefix):
            d = d[len(prefix):]
            break
    else:
        if d.startswith("977") and len(d) == 13:
            d = d[3:]
    return "+977" + d if re.fullmatch(r"9[678]\d{8}", d) else None


def _hash(mobile: str, code: str) -> str:
    return hash_token(f"{mobile}:{code}")


def issue_code(db: Session, mobile: str, purpose: str = "signup") -> None:
    """Saves a new code for this number (older ones are dropped) and sends it by SMS.

    With a provider configured a real random code is sent. With only the fixed test code, that code is stored and
    nothing is sent. With neither, or when the provider fails, nothing is kept and the caller gets a clear 503."""
    mode = sms.mode()
    if mode == "off":
        raise HTTPException(503, "SMS codes are not available yet. Please contact Hisab support.")
    if mode == "provider":
        # all numbers together: a bot asking for codes for many numbers cannot run up the bill
        if limiter.blocked("sms-day", settings.sms_daily_cap, 86400):
            log.error("Daily SMS cap (%s) reached; refusing new codes.", settings.sms_daily_cap)
            raise HTTPException(503, "We cannot send codes right now. Please try again tomorrow or contact Hisab support.")
    code = sms.dev_code() or f"{secrets.randbelow(10**6):06d}"
    db.execute(delete(OtpCode).where(OtpCode.mobile == mobile, OtpCode.purpose == purpose, OtpCode.consumed_at.is_(None)))
    row = OtpCode(mobile=mobile, purpose=purpose, code_hash=_hash(mobile, code), expires_at=utcnow() + timedelta(minutes=settings.otp_minutes))
    db.add(row)
    db.commit()
    if mode == "dev":
        return  # fixed code: nothing is sent
    limiter.add("sms-day", 86400)
    try:
        send_sms(mobile, f"Your Hisab code is {code}. It works for {settings.otp_minutes} minutes.")
        db.add(SmsLog(purpose=purpose[:20], mobile_masked=sms.mask(mobile), provider=sms.provider_name(), ok=True))
        db.commit()
    except SmsError as e:
        log.error("SMS to %s failed: %s", sms.mask(mobile), e)
        db.add(SmsLog(purpose=purpose[:20], mobile_masked=sms.mask(mobile), provider=sms.provider_name(), ok=False, error=str(e).replace(mobile, sms.mask(mobile))[:200]))
        db.delete(row)
        db.commit()
        raise HTTPException(503, "We could not send the SMS. Please try again in a few minutes.") from None


def check_code(db: Session, mobile: str, code: str, purpose: str = "signup") -> OtpCode:
    """Returns the row when the code is right. Five wrong tries burn the code."""
    row = db.query(OtpCode).filter(OtpCode.mobile == mobile, OtpCode.purpose == purpose, OtpCode.consumed_at.is_(None)).order_by(OtpCode.created_at.desc()).first()
    if row is None or row.verified_at is not None or aware(row.expires_at) < utcnow():
        raise HTTPException(400, "This code is not valid any more. Ask for a new one.")
    if row.attempts >= MAX_WRONG_CODES:
        raise HTTPException(429, "Too many wrong codes. Ask for a new one.")
    # the fixed test code is dead the moment a provider is configured, even for a code stored while it was alive
    stale_dev = sms.mode() == "provider" and bool((settings.otp_dev_code or "").strip()) and code.strip() == settings.otp_dev_code.strip()
    if stale_dev or not hmac.compare_digest(row.code_hash, _hash(mobile, code.strip())):
        # counted in the database in one step, so two guesses at the same moment are both counted
        db.execute(update(OtpCode).where(OtpCode.id == row.id).values(attempts=OtpCode.attempts + 1))
        db.commit()
        raise HTTPException(400, "That code is not right")
    return row
