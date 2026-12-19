from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

StaffRole = Literal["librarian", "admin"]
AuditSourceTable = Literal["catalog_edits", "copy_status_history", "reader_status_history"]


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
    max_items: int = Field(gt=0)
    loan_days: int = Field(gt=0)
    max_renewals: int = Field(ge=0)
    renew_days: int = Field(gt=0)
    max_reservations: int = Field(gt=0)
    hold_days: int = Field(gt=0)
    fine_per_day: Decimal = Field(ge=0)
    lost_fee: Decimal = Field(ge=0)
    card_fee: Decimal | None = Field(default=None, ge=0)
    max_debt: Decimal = Field(ge=0)


class AuditLogItemOut(BaseModel):
    id: str
    created_at: datetime
    actor_name: str | None
    source_table: AuditSourceTable
    summary: str


class AuditLogListResponse(BaseModel):
    items: list[AuditLogItemOut]
