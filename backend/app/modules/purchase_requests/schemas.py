from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

PurchaseRequestStatus = Literal["new", "approved", "rejected", "ordered", "received"]
PurchaseSourceType = Literal["reader", "report_b2", "report_s7"]


class PurchaseRequestItemOut(BaseModel):
    id: int
    reader_id: int | None
    reader_name: str | None
    source_type: PurchaseSourceType
    requested_title: str
    requested_author: str | None
    reason: str | None
    supporter_count: int
    status: PurchaseRequestStatus
    reject_reason: str | None
    linked_title_id: int | None
    created_at: datetime
    updated_at: datetime
    merged: bool = False


class PurchaseRequestListResponse(BaseModel):
    items: list[PurchaseRequestItemOut]


class CreatePurchaseRequestPayload(BaseModel):
    source_type: PurchaseSourceType = "report_b2"
    requested_title: str = Field(min_length=1, max_length=300)
    requested_author: str | None = Field(default=None, max_length=200)
    reason: str | None = Field(default=None, max_length=1000)
    linked_title_id: int | None = Field(default=None, gt=0)


class UpdatePurchaseStatusPayload(BaseModel):
    status: Literal["approved", "rejected", "ordered", "received"]
    reject_reason: str | None = Field(default=None, max_length=500)
    linked_title_id: int | None = Field(default=None, gt=0)


class MergePurchaseRequestsPayload(BaseModel):
    primary_id: int = Field(gt=0)
    duplicate_ids: list[int] = Field(min_length=1, max_length=50)


class MergePurchaseRequestsResponse(BaseModel):
    primary_id: int
    merged_count: int
    supporter_count: int
