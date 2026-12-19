from typing import Annotated

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, staff_user
from backend.app.modules.borrowing import service
from backend.app.modules.borrowing.schemas import (
    CheckoutRequest,
    CheckoutResponse,
    ReaderBorrowingProfileResponse,
    RenewResponse,
    ReportLostResponse,
    ReturnRequest,
    ReturnResponse,
)

router = APIRouter(prefix="/borrowing", tags=["borrowing"])


@router.get("/readers/{card_no}", response_model=ReaderBorrowingProfileResponse)
def lookup_reader_for_borrowing(
    card_no: Annotated[str, Path(min_length=1, max_length=64)],
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReaderBorrowingProfileResponse:
    return service.get_reader_borrowing_profile(db, card_no)


@router.post("/checkout", response_model=CheckoutResponse, status_code=201)
def checkout_loans(
    payload: CheckoutRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CheckoutResponse:
    return service.checkout_loans(
        db,
        card_no=payload.card_no,
        barcodes=payload.barcodes,
        loan_type=payload.loan_type,
        staff_id=user.id,
    )


@router.post("/return", response_model=ReturnResponse)
def return_copy(
    payload: ReturnRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReturnResponse:
    return service.return_copy(
        db,
        barcode=payload.barcode,
        condition=payload.condition,
        staff_id=user.id,
    )


@router.post("/loan-items/{item_id}/renew", response_model=RenewResponse)
def renew_loan_item(
    item_id: Annotated[int, Path(gt=0)],
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> RenewResponse:
    return service.renew_loan_item(db, loan_item_id=item_id, actor_user_id=user.id)


@router.post("/loan-items/{item_id}/report-lost", response_model=ReportLostResponse)
def report_lost_loan_item(
    item_id: Annotated[int, Path(gt=0)],
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReportLostResponse:
    return service.report_lost_loan_item(db, loan_item_id=item_id, staff_id=user.id)
