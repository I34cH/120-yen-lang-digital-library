from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import get_db

bearer = HTTPBearer(auto_error=False)
MAX_BCRYPT_BYTES = 72


@dataclass(frozen=True)
class Principal:
    id: int
    role: str


def hash_password(plain_password: str) -> str:
    encoded = plain_password.encode("utf-8")
    if len(encoded) > MAX_BCRYPT_BYTES:
        raise ValueError("Password exceeds bcrypt 72-byte limit")
    return bcrypt.hashpw(encoded, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, password_hash: str | None) -> bool:
    if not plain_password or not password_hash:
        return False
    encoded = plain_password.encode("utf-8")
    if len(encoded) > MAX_BCRYPT_BYTES:
        return False
    try:
        return bcrypt.checkpw(encoded, password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user_id: int) -> str:
    if len(settings.jwt_secret.encode()) < 32:
        raise HTTPException(503, "Authentication is not configured")
    now = datetime.now(timezone.utc)
    expire_minutes = max(1, settings.jwt_expire_minutes)
    payload = {
        "sub": str(user_id),
        "iat": now,
        "exp": now + timedelta(minutes=expire_minutes),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> Principal | None:
    if credentials is None:
        return None
    if len(settings.jwt_secret.encode()) < 32:
        raise HTTPException(503, "Authentication is not configured")
    try:
        claims = jwt.decode(
            credentials.credentials,
            settings.jwt_secret,
            algorithms=["HS256"],
            issuer=settings.jwt_issuer,
            audience=settings.jwt_audience,
            options={"require": ["sub", "exp", "iat", "iss", "aud"]},
        )
        user_id = int(claims["sub"])
        if user_id < 1:
            raise ValueError("Invalid subject")
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise HTTPException(401, "Invalid or expired token", headers={"WWW-Authenticate": "Bearer"})
    row = db.execute(text(
        "SELECT u.id, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id "
        "WHERE u.id = :id AND u.is_active"
    ), {"id": user_id}).mappings().first()
    if row is None:
        raise HTTPException(401, "Account unavailable")
    return Principal(row["id"], row["role"])


def current_user(user: Principal | None = Depends(optional_user)) -> Principal:
    if user is None:
        raise HTTPException(401, "Authentication required", headers={"WWW-Authenticate": "Bearer"})
    return user


def reader_user(user: Principal = Depends(current_user)) -> Principal:
    if user.role != "reader":
        raise HTTPException(403, "Reader access required")
    return user


def staff_user(user: Principal = Depends(current_user)) -> Principal:
    if user.role not in {"librarian", "admin"}:
        raise HTTPException(403, "Staff access required")
    return user


def admin_user(user: Principal = Depends(current_user)) -> Principal:
    if user.role != "admin":
        raise HTTPException(403, "Admin access required")
    return user
