from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, staff_user
from backend.app.modules.reservations import service
from backend.app.modules.reservations.schemas import (
    ReservationActionResponse,
    ReservationListResponse,
    ReservationStatus,
)

router = APIRouter(prefix="/reservations", tags=["reservations"])


@router.get("", response_model=ReservationListResponse)
def list_reservations(
    status: ReservationStatus | None = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReservationListResponse:
    return service.list_reservations(db, status=status, q=q)


@router.post("/{reservation_id}/fulfill", response_model=ReservationActionResponse)
def fulfill_reservation(
    reservation_id: Annotated[int, Path(gt=0)],
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReservationActionResponse:
    return service.fulfill_reservation(db, reservation_id=reservation_id, staff_id=user.id)


@router.post("/{reservation_id}/expire", response_model=ReservationActionResponse)
def expire_reservation(
    reservation_id: Annotated[int, Path(gt=0)],
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReservationActionResponse:
    return service.expire_reservation(db, reservation_id=reservation_id, staff_id=user.id)


@router.post("/{reservation_id}/cancel", response_model=ReservationActionResponse)
def cancel_reservation(
    reservation_id: Annotated[int, Path(gt=0)],
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReservationActionResponse:
    return service.cancel_reservation(db, reservation_id=reservation_id, actor_user_id=user.id)
