from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, reader_user
from backend.app.modules.borrowing.schemas import RenewResponse
from backend.app.modules.reader import service
from backend.app.modules.reader.schemas import (
    CreateBookmarkRequest,
    CreateBookmarkResponse,
    CreateReaderPurchaseRequestPayload,
    CreateReaderReservationRequest,
    CreateReaderReservationResponse,
    HistoryStatusFilter,
    ReadAllNotificationsResponse,
    ReaderActiveLoansResponse,
    ReaderBookmarksResponse,
    ReaderFinesResponse,
    ReaderLoanHistoryResponse,
    ReaderNotificationItemOut,
    ReaderNotificationsResponse,
    ReaderPurchaseRequestOut,
    ReaderPurchaseRequestsResponse,
    ReaderReservationsResponse,
)
from backend.app.modules.reservations.schemas import ReservationActionResponse

router = APIRouter(prefix="/reader", tags=["reader"])
MAX_BIGINT = 9_223_372_036_854_775_807


@router.get("/loans", response_model=ReaderActiveLoansResponse)
def get_own_loans(
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderActiveLoansResponse:
    return service.list_own_loans(db, user_id=user.id)


@router.get("/loan-history", response_model=ReaderLoanHistoryResponse)
def get_own_loan_history(
    status: HistoryStatusFilter | None = None,
    page: Annotated[int, Query(ge=1, le=10000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 10,
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderLoanHistoryResponse:
    return service.list_own_loan_history(db, user_id=user.id, status=status, page=page, page_size=page_size)


@router.post("/loan-items/{item_id}/renew", response_model=RenewResponse)
def renew_own_loan(
    item_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> RenewResponse:
    return service.renew_own_loan(db, user_id=user.id, loan_item_id=item_id)


@router.get("/reservations", response_model=ReaderReservationsResponse)
def get_own_reservations(
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderReservationsResponse:
    return service.list_own_reservations(db, user_id=user.id)


@router.post("/reservations", response_model=CreateReaderReservationResponse, status_code=201)
def create_own_reservation(
    payload: CreateReaderReservationRequest,
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> CreateReaderReservationResponse:
    return service.create_own_reservation(db, user_id=user.id, title_id=payload.title_id)


@router.delete("/reservations/{reservation_id}", response_model=ReservationActionResponse)
def cancel_own_reservation(
    reservation_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReservationActionResponse:
    return service.cancel_own_reservation(db, user_id=user.id, reservation_id=reservation_id)


@router.get("/fines", response_model=ReaderFinesResponse)
def get_own_fines(
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderFinesResponse:
    return service.list_own_fines(db, user_id=user.id)


@router.get("/bookmarks", response_model=ReaderBookmarksResponse)
def get_own_bookmarks(
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderBookmarksResponse:
    return service.list_own_bookmarks(db, user_id=user.id)


@router.post("/bookmarks", response_model=CreateBookmarkResponse, status_code=201)
def create_own_bookmark(
    payload: CreateBookmarkRequest,
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> CreateBookmarkResponse:
    return service.create_own_bookmark(db, user_id=user.id, title_id=payload.title_id)


@router.delete("/bookmarks/{title_id}", status_code=204)
def delete_own_bookmark(
    title_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> Response:
    service.delete_own_bookmark(db, user_id=user.id, title_id=title_id)
    return Response(status_code=204)


@router.get("/purchase-requests", response_model=ReaderPurchaseRequestsResponse)
def get_own_purchase_requests(
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderPurchaseRequestsResponse:
    return service.list_own_purchase_requests(db, user_id=user.id)


@router.post("/purchase-requests", response_model=ReaderPurchaseRequestOut, status_code=201)
def create_own_purchase_request(
    payload: CreateReaderPurchaseRequestPayload,
    response: Response,
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderPurchaseRequestOut:
    item, merged = service.create_own_purchase_request(db, user_id=user.id, payload=payload)
    response.status_code = 200 if merged else 201
    return item


@router.get("/notifications", response_model=ReaderNotificationsResponse)
def get_own_notifications(
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderNotificationsResponse:
    return service.list_own_notifications(db, user_id=user.id)


@router.post("/notifications/{notification_id}/read", response_model=ReaderNotificationItemOut)
def mark_own_notification_read(
    notification_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReaderNotificationItemOut:
    return service.mark_own_notification_read(db, user_id=user.id, notification_id=notification_id)


@router.post("/notifications/read-all", response_model=ReadAllNotificationsResponse)
def mark_all_own_notifications_read(
    user: Principal = Depends(reader_user),
    db: Session = Depends(get_db),
) -> ReadAllNotificationsResponse:
    return service.mark_all_own_notifications_read(db, user_id=user.id)
