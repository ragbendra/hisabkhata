"""Rate limiter kept in the database, so every worker and every restart sees the same counts.

(The first version was a dictionary in memory: with two workers each had its own counts, and a restart or a
free-tier spin-down wiped them. For SMS limits that is not good enough.)

Use it like before: `blocked(key, limit, window_seconds)`, then `add(key, window_seconds)` for each counted attempt.
Call it BEFORE the request writes to the database, never in the middle of a write: it uses its own short
connection. If the limiter table cannot be reached, it lets the request through and logs the error: a broken
counter must not lock real shop owners out.
"""

import hashlib
import logging
import secrets
from datetime import timedelta

from fastapi import HTTPException, Request
from sqlalchemy import delete, func, select
from sqlalchemy.exc import SQLAlchemyError

from .config import settings
from .db import SessionLocal
from .models import RateHit
from .timeutil import utcnow

log = logging.getLogger("hisab.ratelimit")
KEEP = timedelta(days=2)  # longer than any window in use


def _key(key: str) -> str:
    return key if len(key) <= 190 else "h:" + hashlib.sha256(key.encode()).hexdigest()


class Limiter:
    def blocked(self, key: str, limit: int, window: float) -> bool:
        since = utcnow() - timedelta(seconds=window)
        try:
            with SessionLocal() as db:
                n = db.scalar(select(func.count()).select_from(RateHit).where(RateHit.key == _key(key), RateHit.at > since))
            return (n or 0) >= limit
        except SQLAlchemyError:
            log.exception("rate limiter read failed; letting the request through")
            return False

    def add(self, key: str, window: float = 0) -> None:
        try:
            with SessionLocal() as db:
                db.add(RateHit(key=_key(key)))
                if secrets.randbelow(100) == 0:  # tidy up now and then
                    db.execute(delete(RateHit).where(RateHit.at < utcnow() - KEEP))
                db.commit()
        except SQLAlchemyError:
            log.exception("rate limiter write failed")

    def clear(self, key: str) -> None:
        try:
            with SessionLocal() as db:
                db.execute(delete(RateHit).where(RateHit.key == _key(key)))
                db.commit()
        except SQLAlchemyError:
            log.exception("rate limiter clear failed")

    def reset(self) -> None:
        """Forgets everything (tests)."""
        try:
            with SessionLocal() as db:
                db.execute(delete(RateHit))
                db.commit()
        except SQLAlchemyError:
            pass  # table not created yet


limiter = Limiter()


def client_ip(request: Request) -> str:
    """The caller's address, in a way a caller cannot fake. See FK_CLIENT_IP_HEADER in config.py."""
    peer = request.client.host if request.client else "unknown"
    header = (settings.client_ip_header or "").strip().lower()
    if header:
        v = (request.headers.get(header) or "").strip()
        if v:
            return v.split(",")[0].strip()[:64]
    hops = settings.proxy_hops
    if hops > 0:
        parts = [p.strip() for p in (request.headers.get("x-forwarded-for") or "").split(",") if p.strip()]
        if len(parts) >= hops:
            return parts[-hops][:64]  # counted from the right: only what our own proxies wrote
    return peer[:64]


def too_many(msg: str = "Too many attempts. Try again later.") -> HTTPException:
    return HTTPException(429, msg)
