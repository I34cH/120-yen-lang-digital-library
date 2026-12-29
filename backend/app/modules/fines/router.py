from typing import Annotated

from fastapi import APIRouter, Body, Depends, Path, Query
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, admin_user, staff_user
from backend.app.modules.fines import service
from backend.app.modules.fines.schemas import (
    FineListResponse,
    FinePaymentCreateRequest,
    FinePaymentResponse,
    FineRefundRequest,
    FineRefundResponse,
    FineStatus,
    FineWaiveRequest,
    FineWaiveResponse,
)

router = APIRouter(prefix="/fines", tags=["fines"])


@router.get("", response_model=FineListResponse)
def list_fines(
    status: FineStatus | None = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> FineListResponse:
    return service.list_fines(db, status=status, q=q)


@router.post("/{fine_id}/payments", response_model=FinePaymentResponse, status_code=201)
def collect_fine_payment(
    fine_id: Annotated[int, Path(gt=0)],
    payload: FinePaymentCreateRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> FinePaymentResponse:
    return service.collect_fine_payment(
        db,
        fine_id=fine_id,
        amount=payload.amount,
        method=payload.method,
        receipt_no=payload.receipt_no,
        staff_id=user.id,
    )


@router.post("/{fine_id}/waive", response_model=FineWaiveResponse)
def waive_fine(
    fine_id: Annotated[int, Path(gt=0)],
    payload: FineWaiveRequest,
    user: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> FineWaiveResponse:
    return service.waive_fine(
        db,
        fine_id=fine_id,
        reason=payload.reason,
        admin_id=user.id,
    )


@router.post("/{fine_id}/refund", response_model=FineRefundResponse)
def refund_fine(
    fine_id: Annotated[int, Path(gt=0)],
    payload: FineRefundRequest | None = Body(default=None),
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> FineRefundResponse:
    opts = payload or FineRefundRequest()
    return service.refund_fine(
        db,
        fine_id=fine_id,
        method=opts.method,
        receipt_no=opts.receipt_no,
        staff_id=user.id,
    )
