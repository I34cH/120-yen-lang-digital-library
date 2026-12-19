from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

ReaderStatus = Literal["pending", "active", "locked", "closed"]


class ReaderListItemOut(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    student_code: str
    card_no: str | None
    status: ReaderStatus
    reader_type_id: int | None
    reader_type: str | None
    faculty_id: int | None
    faculty_name: str | None
    card_expiry: date | None
    is_expired: bool
    locked_until: datetime | None
    active_loans_count: int
    total_debt: float
    created_at: datetime


class ReaderListResponse(BaseModel):
    items: list[ReaderListItemOut]


class CreateReaderRequest(BaseModel):
    student_code: str = Field(min_length=1, max_length=64)
    full_name: str = Field(min_length=1, max_length=200)
    email: str = Field(min_length=3, max_length=255)
    reader_type: str | None = Field(default="student", max_length=64)
    reader_type_id: int | None = Field(default=None, gt=0)
    faculty: str | None = Field(default=None, max_length=200)
    faculty_id: int | None = Field(default=None, gt=0)
    card_expiry: date


class CreateReaderResponse(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    student_code: str
    card_no: str
    status: Literal["active"]
    reader_type_id: int
    reader_type: str
    faculty_id: int
    faculty_name: str
    card_expiry: date
    temp_password: str


class ApproveReaderRequest(BaseModel):
    reader_type: str | None = Field(default="student", max_length=64)
    reader_type_id: int | None = Field(default=None, gt=0)
    faculty: str | None = Field(default=None, max_length=200)
    faculty_id: int | None = Field(default=None, gt=0)
    card_expiry: date


class RenewCardRequest(BaseModel):
    extend_months: int | None = Field(default=12, ge=1, le=60)
    card_expiry: date | None = None


class LockCardRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)
    locked_until: date | datetime | None = None


class ReissueCardRequest(BaseModel):
    charge_fee: bool = True
    reason: str | None = Field(default=None, max_length=500)


class CardActionResponse(BaseModel):
    id: int
    status: ReaderStatus
    card_no: str | None
    card_expiry: date | None
    locked_until: datetime | None = None
    cancelled_reservations: int = 0
    fine_id: int | None = None
    fine_amount: float = 0.0


class ResetPasswordResponse(BaseModel):
    reader_id: int
    temp_password: str


class BehaviorCategoryOut(BaseModel):
    name: str
    count: int


class ReaderBehaviorOut(BaseModel):
    top_categories: list[BehaviorCategoryOut]
    late_count: int
    avg_late_days: float
    total_fines: float


class ReaderLoanOut(BaseModel):
    id: int
    loan_id: int
    title_id: int
    title: str
    barcode: str
    loan_type: str
    borrowed_at: datetime
    due_at: datetime
    returned_at: datetime | None
    status: str
    return_condition: str | None


class ReaderFineOut(BaseModel):
    id: int
    type: str
    amount: float
    paid_amount: float
    remaining_amount: float
    status: str
    waive_reason: str | None
    created_at: datetime


class ReaderReservationOut(BaseModel):
    id: int
    title_id: int
    title: str
    status: str
    requested_at: datetime
    expires_at: datetime | None


class ReaderStatusHistoryOut(BaseModel):
    id: int
    from_status: str | None
    to_status: str
    action: str
    reason: str | None
    old_card_no: str | None
    new_card_no: str | None
    actor_name: str | None
    changed_at: datetime


class ReaderProfileResponse(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    student_code: str
    card_no: str | None
    status: ReaderStatus
    reader_type_id: int | None
    reader_type: str | None
    faculty_id: int | None
    faculty_name: str | None
    card_expiry: date | None
    is_expired: bool
    locked_until: datetime | None
    total_debt: float
    active_loans: list[ReaderLoanOut]
    loan_history: list[ReaderLoanOut]
    fines: list[ReaderFineOut]
    reservations: list[ReaderReservationOut]
    status_history: list[ReaderStatusHistoryOut]
    behavior: ReaderBehaviorOut
