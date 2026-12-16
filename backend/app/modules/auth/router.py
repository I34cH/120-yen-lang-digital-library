from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, current_user
from backend.app.modules.auth import service
from backend.app.modules.auth.schemas import (
    ChangePasswordRequest,
    LoginRequest,
    LoginResponse,
    MessageResponse,
    RegisterRequest,
    RegisterResponse,
    UserProfileResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=RegisterResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> RegisterResponse:
    return service.register_reader(db, payload)


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> LoginResponse:
    return service.login_user(db, payload)


@router.get("/me", response_model=UserProfileResponse)
def get_me(
    user: Principal = Depends(current_user),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    return service.get_current_profile(db, user.id)


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    user: Principal = Depends(current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    return service.change_password(db, user.id, payload)
