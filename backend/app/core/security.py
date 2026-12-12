from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import get_db

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Principal:
    id: int
    role: str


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


def staff_user(user: Principal | None = Depends(optional_user)) -> Principal:
    if user is None:
        raise HTTPException(401, "Authentication required", headers={"WWW-Authenticate": "Bearer"})
    if user.role not in {"librarian", "admin"}:
        raise HTTPException(403, "Staff access required")
    return user
