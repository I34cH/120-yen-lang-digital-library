from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from psycopg.errors import UniqueViolation
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.security import create_access_token, hash_password, verify_password
from backend.app.modules.auth import repository
from backend.app.modules.readers import repository as readers_admin_repo
from backend.app.modules.auth.schemas import (
    ChangePasswordRequest,
    LoginRequest,
    LoginResponse,
    MessageResponse,
    RegisterRequest,
    RegisterResponse,
    UserProfileResponse,
)

MAX_FAILED_LOGIN_ATTEMPTS = 5
LOCKOUT_MINUTES = 15


def _to_user_profile(row: dict) -> UserProfileResponse:
    return UserProfileResponse(
        id=row["id"],
        email=row["email"],
        full_name=row["full_name"] or "",
        role=row["role"],
        reader_status=row["reader_status"],
        student_code=row["student_code"],
        card_no=row["card_no"],
        card_expiry=row["card_expiry"],
        is_expired=bool(row["is_expired"]),
        must_change_password=bool(row["must_change_password"]),
    )


def _locked_exception(locked_until: datetime) -> HTTPException:
    return HTTPException(
        status_code=423,
        detail={
            "code": "account_locked",
            "locked_until": locked_until.isoformat(),
            "message": "Tài khoản tạm khoá 15 phút do nhập sai mật khẩu quá 5 lần liên tiếp.",
        },
    )


def _is_unique_violation(exc: IntegrityError) -> bool:
    orig = getattr(exc, "orig", None)
    if isinstance(orig, UniqueViolation):
        return True
    return getattr(orig, "sqlstate", None) == "23505" or getattr(orig, "pgcode", None) == "23505"


def register_reader(db: Session, payload: RegisterRequest) -> RegisterResponse:
    if repository.email_or_student_code_exists(db, payload.email, payload.student_code):
        raise HTTPException(409, "Mã sinh viên hoặc email đã tồn tại trong hệ thống.")

    hashed = hash_password(payload.password)
    try:
        user_id = repository.insert_pending_reader_account(
            db,
            email=payload.email,
            full_name=payload.full_name,
            password_hash=hashed,
            student_code=payload.student_code,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if _is_unique_violation(exc):
            raise HTTPException(409, "Mã sinh viên hoặc email đã tồn tại trong hệ thống.") from exc
        raise

    profile = repository.get_user_profile_by_id(db, user_id)
    if profile is None:
        raise HTTPException(500, "Không thể đọc hồ sơ vừa tạo.")
    return RegisterResponse(user=_to_user_profile(profile))


def login_user(db: Session, payload: LoginRequest) -> LoginResponse:
    row = repository.find_user_for_login_locked(db, payload.identifier)
    if row is None:
        raise HTTPException(401, "Thông tin đăng nhập không chính xác.")

    now = datetime.now(timezone.utc)
    locked_until = row["locked_until"]
    if locked_until is not None and locked_until > now:
        raise _locked_exception(locked_until)

    if not verify_password(payload.password, row["password_hash"]):
        # Reset stale counter when a previous temporary lockout has already expired.
        base_attempts = 0 if (locked_until is not None and locked_until <= now) else int(row["failed_login_attempts"] or 0)
        next_attempts = base_attempts + 1
        if next_attempts >= MAX_FAILED_LOGIN_ATTEMPTS:
            new_lock = now + timedelta(minutes=LOCKOUT_MINUTES)
            repository.update_login_failure(
                db,
                row["id"],
                failed_attempts=next_attempts,
                locked_until=new_lock,
            )
            db.commit()
            raise _locked_exception(new_lock)

        repository.update_login_failure(
            db,
            row["id"],
            failed_attempts=next_attempts,
            locked_until=None,
        )
        db.commit()
        raise HTTPException(401, "Thông tin đăng nhập không chính xác.")

    if not row["is_active"]:
        raise HTTPException(403, "Tài khoản đã bị vô hiệu hoá.")

    repository.reset_login_failures(db, row["id"])
    db.commit()

    if (
        row.get("reader_id") is not None
        and row["reader_status"] == "locked"
        and row.get("reader_locked_until") is not None
    ):
        if readers_admin_repo.auto_unlock_expired_readers(db, reader_id=int(row["reader_id"])) > 0:
            db.commit()
            refreshed = repository.get_user_profile_by_id(db, row["id"])
            if refreshed is not None:
                row = refreshed

    token = create_access_token(row["id"])
    return LoginResponse(access_token=token, user=_to_user_profile(row))


def get_current_profile(db: Session, user_id: int) -> UserProfileResponse:
    row = repository.get_user_profile_by_id(db, user_id)
    if row is None or not row["is_active"]:
        raise HTTPException(401, "Account unavailable")
    if (
        row.get("reader_id") is not None
        and row["reader_status"] == "locked"
        and row.get("reader_locked_until") is not None
    ):
        if readers_admin_repo.auto_unlock_expired_readers(db, reader_id=int(row["reader_id"])) > 0:
            db.commit()
            refreshed = repository.get_user_profile_by_id(db, user_id)
            if refreshed is not None:
                row = refreshed
    return _to_user_profile(row)


def change_password(db: Session, user_id: int, payload: ChangePasswordRequest) -> MessageResponse:
    row = repository.get_user_for_password_change(db, user_id)
    if row is None or not row["is_active"]:
        raise HTTPException(401, "Account unavailable")
    if not verify_password(payload.current_password, row["password_hash"]):
        raise HTTPException(400, "Mật khẩu hiện tại không chính xác.")

    new_hash = hash_password(payload.new_password)
    repository.update_password_hash(db, user_id, new_hash)
    db.commit()
    return MessageResponse(message="Đổi mật khẩu thành công.")
