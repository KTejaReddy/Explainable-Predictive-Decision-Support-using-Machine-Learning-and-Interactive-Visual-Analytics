"""Security primitives: password hashing, JWT, symmetric secret encryption."""
from __future__ import annotations

import base64
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from cryptography.fernet import Fernet
from passlib.context import CryptContext

from .config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Fernet requires a 32-byte urlsafe-b64 key; normalise whatever is provided.
def _fernet() -> Fernet:
    raw = settings.ENCRYPTION_KEY
    try:
        # Already a valid 32-byte urlsafe-b64 token
        Fernet(raw.encode() if isinstance(raw, str) else raw)
        return Fernet(raw if isinstance(raw, bytes) else raw.encode())
    except Exception:
        key = base64.urlsafe_b64encode(hashlib_sha256(settings.ENCRYPTION_KEY)).rstrip(b"=")
        # pad back to Fernet's expected length
        key = key + b"=" * (-len(key) % 4)
        return Fernet(key)


def hashlib_sha256(value: str) -> bytes:
    import hashlib

    return hashlib.sha256(value.encode()).digest()


# --------------------------------------------------------------------------
# Passwords
# --------------------------------------------------------------------------
def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return pwd_context.verify(plain, hashed)
    except Exception:
        return False


# --------------------------------------------------------------------------
# JWT
# --------------------------------------------------------------------------
def create_access_token(subject: str | int, role: str, extra: dict[str, Any] | None = None) -> str:
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": str(subject),
        "role": role,
        "iat": now,
        "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])


# --------------------------------------------------------------------------
# Encrypted storage of secrets (API keys, provider tokens)
# --------------------------------------------------------------------------
def encrypt_secret(plaintext: str) -> str:
    return _fernet().encrypt(plaintext.encode()).decode()


def decrypt_secret(token: str) -> str:
    return _fernet().decrypt(token.encode()).decode()


def mask_secret(token: str) -> str:
    """Return a display-safe mask like `sk-••••••••abcd`."""
    plain = decrypt_secret(token)
    if len(plain) <= 8:
        return "••••••••"
    return f"{plain[:3]}••••••••{plain[-4:]}"
