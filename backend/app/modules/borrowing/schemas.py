from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

LoanType = Literal["home", "in_library"]
ReturnCondition = Literal["normal", "light_damage", "heavy_damage"]


class ActiveLoanItemOut(BaseModel):
    id: int
    loan_id: int
    copy_id: int
    title_id: int
    barcode: str
    title: str
    loan_type: LoanType
    borrowed_at: datetime
    due_at: datetime
    renewal_count: int
    is_overdue: bool


class UnpaidFineSummaryOut(BaseModel):
    id: int
    loan_item_id: int | None
    type: str
    amount: float
    paid_amount: float
    remaining_amount: float
    status: str
    created_at: datetime


class ReaderBorrowingProfileResponse(BaseModel):
    reader_id: int
    full_name: str
    card_no: str | None
    student_code: str
    reader_type: str | None
    faculty_name: str | None
    card_status: str
    card_expiry: date | None
    is_expired: bool
    overdue_count: int
    debt_total: float
    max_debt: float
    active_loans_count: int
    max_items: int
    active_loans: list[ActiveLoanItemOut]
    unpaid_fines: list[UnpaidFineSummaryOut]


class CheckoutRequest(BaseModel):
    card_no: str = Field(min_length=1, max_length=64)
    barcodes: list[str] = Field(min_length=1, max_length=50)
    loan_type: LoanType = "home"

    @field_validator("card_no")
    @classmethod
    def _validate_card_no_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Mã thẻ hoặc mã sinh viên không được để trống.")
        return cleaned


class CheckoutItemOut(BaseModel):
    loan_item_id: int
    copy_id: int
    barcode: str
    title_id: int
    title: str
    due_at: datetime


class CheckoutResponse(BaseModel):
    loan_id: int
    reader_id: int
    card_no: str
    loan_type: LoanType
    borrowed_at: datetime
    due_at: datetime
    items: list[CheckoutItemOut]


class ReturnRequest(BaseModel):
    barcode: str = Field(min_length=1, max_length=64)
    condition: ReturnCondition = "normal"

    @field_validator("barcode")
    @classmethod
    def _validate_barcode_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Mã vạch bản sao không được để trống.")
        return cleaned


class ReturnResponse(BaseModel):
    loan_item_id: int
    copy_id: int
    barcode: str
    title: str
    returned_at: datetime
    return_condition: ReturnCondition
    days_late: int
    fine_amount: float
    late_fine_amount: float
    damage_fine_amount: float
    next_copy_status: str
    hold_assigned: bool
    assigned_reservation_id: int | None = None


class RenewResponse(BaseModel):
    loan_item_id: int
    old_due_at: datetime
    new_due_at: datetime
    renewal_count: int


class ReportLostResponse(BaseModel):
    loan_item_id: int
    copy_id: int
    barcode: str
    status: Literal["lost"]
    fine_id: int | None
    fine_amount: float
