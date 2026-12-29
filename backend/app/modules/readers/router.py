from typing import Annotated

from fastapi import APIRouter, Body, Depends, Path, Query
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, staff_user
from backend.app.modules.readers import service
from backend.app.modules.readers.schemas import (
    ApproveReaderRequest,
    CardActionResponse,
    CreateReaderRequest,
    CreateReaderResponse,
    LockCardRequest,
    ReaderListResponse,
    ReaderProfileResponse,
    ReaderStatus,
    ReissueCardRequest,
    RenewCardRequest,
    ResetPasswordResponse,
)

router = APIRouter(prefix="/readers", tags=["readers"])


@router.get("", response_model=ReaderListResponse)
def list_readers(
    q: Annotated[str | None, Query(max_length=200)] = None,
    status: ReaderStatus | None = None,
    faculty: Annotated[str | None, Query(max_length=200)] = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReaderListResponse:
    return service.list_readers(db, q=q, status=status, faculty=faculty)


@router.post("", response_model=CreateReaderResponse, status_code=201)
def create_reader(
    payload: CreateReaderRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CreateReaderResponse:
    return service.create_desk_reader(db, payload, staff_id=user.id)


@router.get("/{reader_id}", response_model=ReaderProfileResponse)
def get_reader_profile(
    reader_id: Annotated[int, Path(gt=0)],
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReaderProfileResponse:
    return service.get_reader_profile(db, reader_id)


@router.post("/{reader_id}/approve", response_model=CardActionResponse)
def approve_reader(
    reader_id: Annotated[int, Path(gt=0)],
    payload: ApproveReaderRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CardActionResponse:
    return service.approve_reader(db, reader_id, payload, staff_id=user.id)


@router.post("/{reader_id}/renew-card", response_model=CardActionResponse)
def renew_card(
    reader_id: Annotated[int, Path(gt=0)],
    payload: RenewCardRequest | None = Body(default=None),
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CardActionResponse:
    return service.renew_card(db, reader_id, payload or RenewCardRequest(), staff_id=user.id)


@router.post("/{reader_id}/lock", response_model=CardActionResponse)
def lock_card(
    reader_id: Annotated[int, Path(gt=0)],
    payload: LockCardRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CardActionResponse:
    return service.lock_card(db, reader_id, payload, staff_id=user.id)


@router.post("/{reader_id}/unlock", response_model=CardActionResponse)
def unlock_card(
    reader_id: Annotated[int, Path(gt=0)],
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CardActionResponse:
    return service.unlock_card(db, reader_id, staff_id=user.id)


@router.post("/{reader_id}/reissue-card", response_model=CardActionResponse)
def reissue_card(
    reader_id: Annotated[int, Path(gt=0)],
    payload: ReissueCardRequest | None = Body(default=None),
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CardActionResponse:
    return service.reissue_card(db, reader_id, payload or ReissueCardRequest(), staff_id=user.id)


@router.post("/{reader_id}/close", response_model=CardActionResponse)
def close_card(
    reader_id: Annotated[int, Path(gt=0)],
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CardActionResponse:
    return service.close_card(db, reader_id, staff_id=user.id)


@router.post("/{reader_id}/reset-password", response_model=ResetPasswordResponse)
def reset_reader_password(
    reader_id: Annotated[int, Path(gt=0)],
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ResetPasswordResponse:
    return service.reset_reader_password(db, reader_id)
