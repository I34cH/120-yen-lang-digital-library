from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

LoanType = Literal["home", "in_library"]
HistoryStatusFilter = Literal["returned", "lost"]
MAX_BIGINT = 9_223_372_036_854_775_807


class ReaderActiveLoanOut(BaseModel):
    id: int
    loan_id: int
    title_id: int
    title: str
    call_number: str
    barcode: str
    loan_type: LoanType
    borrowed_at: datetime
    due_at: datetime
    status: Literal["borrowed"]
    is_overdue: bool
    renewal_count: int
    max_renewals: int
    has_waiting_holds: bool
    can_renew: bool


class ReaderActiveLoansResponse(BaseModel):
    items: list[ReaderActiveLoanOut]


class ReaderLoanHistoryItemOut(BaseModel):
    id: int
    loan_id: int
    title_id: int
    title: str
    call_number: str
    barcode: str
    loan_type: LoanType
    borrowed_at: datetime
    due_at: datetime
    returned_at: datetime | None
    status: HistoryStatusFilter
    return_condition: str | None
    renewal_count: int


class ReaderLoanHistoryResponse(BaseModel):
    items: list[ReaderLoanHistoryItemOut]
    total: int
    page: int
    page_size: int


class ReaderReservationItemOut(BaseModel):
    id: int
    title_id: int
    title: str
    call_number: str
    status: str
    requested_at: datetime
    ready_at: datetime | None
    expires_at: datetime | None
    queue_position: int | None


class ReaderReservationsResponse(BaseModel):
    items: list[ReaderReservationItemOut]


class CreateReaderReservationRequest(BaseModel):
    title_id: int = Field(gt=0, le=MAX_BIGINT)


class CreateReaderReservationResponse(BaseModel):
    id: int
    title_id: int
    title: str
    status: Literal["waiting"]
    requested_at: datetime
    queue_position: int


class ReaderFineItemOut(BaseModel):
    id: int
    loan_item_id: int | None
    title: str | None
    type: str
    amount: float
    paid_amount: float
    remaining_amount: float
    status: str
    waive_reason: str | None
    created_at: datetime


class ReaderFinePaymentOut(BaseModel):
    id: int
    fine_id: int
    kind: Literal["payment", "refund"]
    amount: float
    method: Literal["cash", "transfer"]
    receipt_no: str
    paid_at: datetime


class ReaderFinesResponse(BaseModel):
    total_debt: float
    items: list[ReaderFineItemOut]
    payments: list[ReaderFinePaymentOut]


class ReaderBookmarkItemOut(BaseModel):
    reader_id: int
    title_id: int
    title: str
    call_number: str
    doc_type: str | None
    created_at: datetime


class ReaderBookmarksResponse(BaseModel):
    items: list[ReaderBookmarkItemOut]


class CreateBookmarkRequest(BaseModel):
    title_id: int = Field(gt=0, le=MAX_BIGINT)


class CreateBookmarkResponse(BaseModel):
    reader_id: int
    title_id: int
    created_at: datetime


class ReaderPurchaseRequestOut(BaseModel):
    id: int
    source_type: str
    requested_title: str
    requested_author: str | None
    reason: str | None
    supporter_count: int
    status: str
    reject_reason: str | None
    linked_title_id: int | None
    created_at: datetime
    updated_at: datetime
    merged: bool = False


class ReaderPurchaseRequestsResponse(BaseModel):
    items: list[ReaderPurchaseRequestOut]


class CreateReaderPurchaseRequestPayload(BaseModel):
    title: str | None = Field(default=None, max_length=300)
    requested_title: str | None = Field(default=None, max_length=300)
    author: str | None = Field(default=None, max_length=200)
    requested_author: str | None = Field(default=None, max_length=200)
    reason: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _validate_title_present(self) -> "CreateReaderPurchaseRequestPayload":
        raw_title = self.requested_title if self.requested_title is not None else self.title
        if not raw_title or not raw_title.strip():
            raise ValueError("Tên tài liệu đề xuất không được để trống.")
        return self

    @property
    def resolved_title(self) -> str:
        raw = self.requested_title if self.requested_title is not None else (self.title or "")
        return raw.strip()

    @property
    def resolved_author(self) -> str | None:
        raw = self.requested_author if self.requested_author is not None else self.author
        return raw.strip() if raw and raw.strip() else None


class ReaderNotificationItemOut(BaseModel):
    id: int
    type: str
    ref_id: int
    message: str
    is_read: bool
    created_at: datetime


class ReaderNotificationsResponse(BaseModel):
    items: list[ReaderNotificationItemOut]
    unread_count: int


class ReadAllNotificationsResponse(BaseModel):
    updated: int
