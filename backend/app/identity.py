"""Who is signing in: one person can have a login name, an email and a mobile number, and any of them works."""

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import User
from .otp import normalize_mobile

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def looks_like_email(s: str) -> bool:
    return bool(_EMAIL.match(s.strip()))


def normalize_email(raw: str | None) -> str | None:
    """Lower-case address, or None when it is not one."""
    s = (raw or "").strip().lower()
    if len(s) > 200 or not _EMAIL.match(s):
        return None
    try:
        from email_validator import EmailNotValidError, validate_email

        return validate_email(s, check_deliverability=False).normalized.lower()
    except EmailNotValidError:
        return None


def identity_key(raw: str) -> str:
    """The same person typing the same account in different ways gets the same key (for rate limits)."""
    s = (raw or "").strip().lower()
    return normalize_mobile(s) or s[:150]


def find_login_user(db: Session, raw: str) -> User | None:
    """Matches a login name, a confirmed email, or a mobile number (typed with or without +977)."""
    s = (raw or "").strip().lower()
    if not s:
        return None
    user = db.scalar(select(User).where(User.login == s))
    if user is None and "@" in s:
        user = db.scalar(select(User).where(User.email == s, User.email_verified_at.is_not(None)))
    if user is None and (m := normalize_mobile(s)):
        user = db.scalar(select(User).where(User.mobile == m))
    return user


def contact_email(user: User | None) -> str | None:
    """Where backups, warnings and reset links go: the confirmed email, else an email-style login."""
    if user is None:
        return None
    if user.email and user.email_verified_at:
        return user.email
    return user.login if "@" in user.login else None


def find_owner_by_email(db: Session, raw: str) -> User | None:
    s = (raw or "").strip().lower()
    if not s:
        return None
    u = db.scalar(select(User).where(User.email == s, User.email_verified_at.is_not(None), User.role == "owner"))
    return u or db.scalar(select(User).where(User.login == s, User.role == "owner"))
