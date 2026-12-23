from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

FineStatus = Literal["unpaid", "partial", "paid", "waived", "refunded"]
FineType = Literal["late", "damaged", "lost", "card_fee"]
PaymentMethod = Literal["cash", "transfer"]


class FineItemOut(BaseModel):
    id: int
    reader_id: int
    reader_name: str
    card_no: str | None
    student_code: str
    loan_item_id: int | None
    title: str | None
    type: FineType
    amount: float
    paid_amount: float
    remaining_amount: float
    status: FineStatus
    waive_reason: str | None
    created_at: datetime


class FineListResponse(BaseModel):
    items: list[FineItemOut]


MAX_FINE_AMOUNT = Decimal("9999999999.99")


class FinePaymentCreateRequest(BaseModel):
    amount: Decimal = Field(gt=0, le=MAX_FINE_AMOUNT, allow_inf_nan=False)
    method: PaymentMethod = "cash"
    receipt_no: str | None = Field(default=None, max_length=64)


class FinePaymentResponse(BaseModel):
    payment_id: int
    fine_id: int
    kind: Literal["payment", "refund"]
    amount: float
    method: PaymentMethod
    receipt_no: str
    paid_at: datetime
    fine_status: FineStatus
    paid_amount: float
    remaining_amount: float


class FineWaiveRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class FineWaiveResponse(BaseModel):
    id: int
    status: Literal["waived"]
    waive_reason: str
    waived_by: int
    waived_at: datetime


class FineRefundRequest(BaseModel):
    method: PaymentMethod = "cash"
    receipt_no: str | None = Field(default=None, max_length=64)


class FineRefundResponse(BaseModel):
    payment_id: int
    fine_id: int
    kind: Literal["refund"]
    amount: float
    method: PaymentMethod
    receipt_no: str
    paid_at: datetime
    fine_status: Literal["refunded"]
    copy_restored_to_available: bool
