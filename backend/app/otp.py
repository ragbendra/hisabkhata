"""Mobile numbers and the 6-digit sign-up code."""

import hmac
import re
import secrets
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import delete
from sqlalchemy.orm import Session

from .config import settings
from .models import OtpCode
from .security import hash_token
from .sms import send_sms
from .timeutil import aware, utcnow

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


def issue_code(db: Session, mobile: str) -> None:
    """Saves a new code for this number (older ones are dropped) and sends it by SMS."""
    db.execute(delete(OtpCode).where(OtpCode.mobile == mobile, OtpCode.consumed_at.is_(None)))
    code = settings.otp_dev_code or f"{secrets.randbelow(10**6):06d}"
    db.add(OtpCode(mobile=mobile, code_hash=_hash(mobile, code), expires_at=utcnow() + timedelta(minutes=settings.otp_minutes)))
    db.commit()
    if not settings.otp_dev_code:  # testing mode sends nothing
        send_sms(mobile, f"Your Hisab code is {code}. It works for {settings.otp_minutes} minutes.")


def check_code(db: Session, mobile: str, code: str) -> OtpCode:
    """Returns the row when the code is right. Five wrong tries burn the code."""
    row = db.query(OtpCode).filter(OtpCode.mobile == mobile, OtpCode.consumed_at.is_(None)).order_by(OtpCode.created_at.desc()).first()
    if row is None or row.verified_at is not None or aware(row.expires_at) < utcnow():
        raise HTTPException(400, "This code is not valid any more. Ask for a new one.")
    if row.attempts >= MAX_WRONG_CODES:
        raise HTTPException(429, "Too many wrong codes. Ask for a new one.")
    if not hmac.compare_digest(row.code_hash, _hash(mobile, code.strip())):
        row.attempts += 1
        db.commit()
        raise HTTPException(400, "That code is not right")
    return row
