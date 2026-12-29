from datetime import datetime
from typing import Literal

from pydantic import BaseModel

ReservationStatus = Literal["waiting", "ready", "fulfilled", "cancelled", "expired"]


class ReservationItemOut(BaseModel):
    id: int
    reader_id: int
    reader_name: str
    card_no: str | None
    student_code: str
    title_id: int
    title: str
    assigned_copy_id: int | None
    copy_barcode: str | None
    status: ReservationStatus
    requested_at: datetime
    ready_at: datetime | None
    expires_at: datetime | None


class ReservationListResponse(BaseModel):
    items: list[ReservationItemOut]


class ReservationActionResponse(BaseModel):
    id: int
    status: ReservationStatus
    assigned_copy_id: int | None = None
    loan_id: int | None = None
    next_copy_status: str | None = None
    reassigned_reservation_id: int | None = None
