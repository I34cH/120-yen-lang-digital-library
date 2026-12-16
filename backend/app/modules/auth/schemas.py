import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from backend.app.core.security import MAX_BCRYPT_BYTES

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _validate_new_password(value: str) -> str:
    if len(value) < 8 or not value.strip():
        raise ValueError("Mật khẩu phải có ít nhất 8 ký tự và không chỉ chứa khoảng trắng.")
    if len(value.encode("utf-8")) > MAX_BCRYPT_BYTES:
        raise ValueError("Mật khẩu vượt quá giới hạn 72 byte của bcrypt.")
    return value


class RegisterRequest(BaseModel):
    student_code: str = Field(..., min_length=1, max_length=64)
    full_name: str = Field(..., min_length=1, max_length=150)
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=8)

    @field_validator("student_code", "full_name")
    @classmethod
    def _strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Trường này không được để trống.")
        return cleaned

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Địa chỉ email không hợp lệ.")
        return cleaned

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: str) -> str:
        return _validate_new_password(value)


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=1, max_length=255)
    password: str = Field(..., min_length=1)

    @field_validator("identifier")
    @classmethod
    def _strip_identifier(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Vui lòng nhập email hoặc mã sinh viên.")
        return cleaned


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8)

    @field_validator("new_password")
    @classmethod
    def _validate_password(cls, value: str) -> str:
        return _validate_new_password(value)

    @model_validator(mode="after")
    def _ensure_distinct_password(self) -> "ChangePasswordRequest":
        if self.new_password == self.current_password:
            raise ValueError("Mật khẩu mới phải khác mật khẩu hiện tại.")
        return self


class UserProfileResponse(BaseModel):
    id: int
    email: str | None = None
    full_name: str
    role: Literal["reader", "librarian", "admin"]
    reader_status: Literal["pending", "active", "locked", "closed"] | None = None
    student_code: str | None = None
    card_no: str | None = None
    card_expiry: date | None = None
    is_expired: bool = False
    must_change_password: bool = False


class RegisterResponse(BaseModel):
    user: UserProfileResponse


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserProfileResponse


class MessageResponse(BaseModel):
    message: str
