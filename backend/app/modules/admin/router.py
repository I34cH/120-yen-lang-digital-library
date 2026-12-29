from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, admin_user
from backend.app.modules.admin import service
from backend.app.modules.admin.schemas import (
    AuditLogListResponse,
    AuditSourceTable,
    CreateStaffRequest,
    DuplicateEntity,
    DuplicateListResponse,
    MergeDuplicatesRequest,
    MergeDuplicatesResponse,
    ReaderTypeListResponse,
    ReaderTypePolicyOut,
    StaffItemOut,
    StaffListResponse,
    UpdateReaderTypeRequest,
    UpdateStaffStatusRequest,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/staff", response_model=StaffListResponse)
def list_staff(
    _admin: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> StaffListResponse:
    return service.list_staff(db)


@router.post("/staff", response_model=StaffItemOut, status_code=201)
def create_staff(
    payload: CreateStaffRequest,
    _admin: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> StaffItemOut:
    return service.create_staff(db, payload)


@router.patch("/staff/{staff_id}/status", response_model=StaffItemOut)
def update_staff_status(
    staff_id: Annotated[int, Path(gt=0)],
    payload: UpdateStaffStatusRequest,
    admin: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> StaffItemOut:
    return service.update_staff_status(
        db,
        staff_id,
        is_active=payload.is_active,
        current_admin_id=admin.id,
    )


@router.get("/reader-types", response_model=ReaderTypeListResponse)
def list_reader_types(
    _admin: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> ReaderTypeListResponse:
    return service.list_reader_types(db)


@router.patch("/reader-types/{type_id}", response_model=ReaderTypePolicyOut)
def update_reader_type(
    type_id: Annotated[int, Path(gt=0)],
    payload: UpdateReaderTypeRequest,
    _admin: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> ReaderTypePolicyOut:
    return service.update_reader_type(db, type_id, payload)


@router.get("/audit-logs", response_model=AuditLogListResponse)
def list_audit_logs(
    q: Annotated[str | None, Query(max_length=200)] = None,
    source_table: AuditSourceTable | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    _admin: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> AuditLogListResponse:
    return service.list_audit_logs(
        db,
        q=q,
        source_table=source_table,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/duplicates", response_model=DuplicateListResponse)
def list_duplicates(
    entity: DuplicateEntity = "authors",
    _admin: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> DuplicateListResponse:
    return service.list_duplicates(db, entity=entity)


@router.post("/duplicates/merge", response_model=MergeDuplicatesResponse)
def merge_duplicates(
    payload: MergeDuplicatesRequest,
    admin: Principal = Depends(admin_user),
    db: Session = Depends(get_db),
) -> MergeDuplicatesResponse:
    return service.merge_duplicates(db, payload, admin_id=admin.id)
