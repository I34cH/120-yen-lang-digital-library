from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, staff_user
from backend.app.modules.purchase_requests import service
from backend.app.modules.purchase_requests.schemas import (
    CreatePurchaseRequestPayload,
    MergePurchaseRequestsPayload,
    MergePurchaseRequestsResponse,
    PurchaseRequestItemOut,
    PurchaseRequestListResponse,
    PurchaseRequestStatus,
    UpdatePurchaseStatusPayload,
)

router = APIRouter(prefix="/purchase-requests", tags=["purchase-requests"])


@router.get("", response_model=PurchaseRequestListResponse)
def list_purchase_requests(
    status: PurchaseRequestStatus | None = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> PurchaseRequestListResponse:
    return service.list_purchase_requests(db, status=status, q=q)


@router.post("", response_model=PurchaseRequestItemOut, status_code=201)
def create_purchase_request(
    payload: CreatePurchaseRequestPayload,
    response: Response,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> PurchaseRequestItemOut:
    item, was_merged = service.create_staff_purchase_request(db, payload, staff_id=user.id)
    response.status_code = 200 if was_merged else 201
    return item


@router.post("/merge", response_model=MergePurchaseRequestsResponse)
def merge_purchase_requests(
    payload: MergePurchaseRequestsPayload,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> MergePurchaseRequestsResponse:
    return service.merge_purchase_requests(db, payload, staff_id=user.id)


@router.post("/{request_id}/status", response_model=PurchaseRequestItemOut)
def update_purchase_request_status(
    request_id: Annotated[int, Path(gt=0)],
    payload: UpdatePurchaseStatusPayload,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> PurchaseRequestItemOut:
    return service.update_purchase_request_status(db, request_id, payload, staff_id=user.id)
