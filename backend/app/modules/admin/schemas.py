from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator

MAX_MONEY = Decimal("9999999999.99")
MAX_BIGINT = 9_223_372_036_854_775_807

StaffRole = Literal["librarian", "admin"]
AuditSourceTable = Literal["catalog_edits", "copy_status_history", "reader_status_history"]
DuplicateEntity = Literal["authors", "publishers", "categories"]


class StaffItemOut(BaseModel):
    id: int
    full_name: str
    email: str
    role: StaffRole
    is_active: bool
    created_at: datetime


class StaffListResponse(BaseModel):
    items: list[StaffItemOut]


class CreateStaffRequest(BaseModel):
    full_name: str = Field(min_length=1, max_length=200)
    email: str = Field(min_length=3, max_length=255)
    role: StaffRole
    password: str = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def _validate_full_name_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Họ tên nhân viên không được để trống.")
        return value

    @field_validator("password")
    @classmethod
    def _validate_password_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Mật khẩu không được chỉ gồm khoảng trắng.")
        return value


class UpdateStaffStatusRequest(BaseModel):
    is_active: bool


class ReaderTypePolicyOut(BaseModel):
    id: int
    code: str
    name: str
    max_items: int
    loan_days: int
    max_renewals: int
    renew_days: int
    max_reservations: int
    hold_days: int
    fine_per_day: float
    lost_fee: float
    card_fee: float
    max_debt: float
    updated_at: datetime


class ReaderTypeListResponse(BaseModel):
    items: list[ReaderTypePolicyOut]


class UpdateReaderTypeRequest(BaseModel):
    max_items: int = Field(gt=0, le=1000)
    loan_days: int = Field(gt=0, le=3650)
    max_renewals: int = Field(ge=0, le=100)
    renew_days: int = Field(gt=0, le=3650)
    max_reservations: int = Field(gt=0, le=1000)
    hold_days: int = Field(gt=0, le=365)
    fine_per_day: Decimal = Field(ge=0, le=MAX_MONEY, decimal_places=2, allow_inf_nan=False)
    lost_fee: Decimal = Field(ge=0, le=MAX_MONEY, decimal_places=2, allow_inf_nan=False)
    card_fee: Decimal | None = Field(default=None, ge=0, le=MAX_MONEY, decimal_places=2, allow_inf_nan=False)
    max_debt: Decimal = Field(ge=0, le=MAX_MONEY, decimal_places=2, allow_inf_nan=False)


class AuditLogItemOut(BaseModel):
    id: str
    created_at: datetime
    actor_name: str | None
    source_table: AuditSourceTable
    summary: str


class AuditLogListResponse(BaseModel):
    items: list[AuditLogItemOut]


class DuplicatePairOut(BaseModel):
    source_id: int
    source_name: str
    source_count: int
    target_id: int
    target_name: str
    target_count: int
    similarity: float
    overlap_count: int = 0
    sample_titles: list[str] = []


class DuplicateListResponse(BaseModel):
    items: list[DuplicatePairOut]


class MergeDuplicatesRequest(BaseModel):
    entity: DuplicateEntity
    source_id: int = Field(gt=0, le=MAX_BIGINT)
    target_id: int = Field(gt=0, le=MAX_BIGINT)


class MergeDuplicatesResponse(BaseModel):
    merged_references: int
    deduplicated_rows: int
