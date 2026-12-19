import hashlib
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_ph = PasswordHasher()


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _ph.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


_DUMMY: str | None = None


def dummy_verify(password: str) -> None:
    """Spends the same time as a real password check (used when the login does not exist)."""
    global _DUMMY
    if _DUMMY is None:
        _DUMMY = _ph.hash("not-a-real-password")
    verify_password(_DUMMY, password)
