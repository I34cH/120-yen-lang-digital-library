from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, staff_user
from backend.app.modules.catalog import admin_service as service
from backend.app.modules.catalog.admin_schemas import (
    MAX_BIGINT,
    BatchUpdateRequest,
    BatchUpdateResponse,
    CopyAdminOut,
    CreateCopiesBatchRequest,
    CreateCopiesBatchResponse,
    CreateTitleRequest,
    FlagTitleFieldRequest,
    QualityQueueResponse,
    ReferenceEntity,
    ReferenceItemOut,
    ReferenceItemPayload,
    ReferenceListResponse,
    TitleAdminOut,
    TitleEditsListResponse,
    TitleFieldFlagOut,
    UndoBatchEditResponse,
    UndoEditResponse,
    UpdateCopyRequest,
    UpdateTitleRequest,
)
from backend.app.modules.catalog.schemas import DocType

router = APIRouter(prefix="/catalog", tags=["catalog-admin"])


# --- M3a: Titles & Edit History ---


@router.post("/titles", response_model=TitleAdminOut, status_code=201)
def create_title(
    payload: CreateTitleRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> TitleAdminOut:
    return service.create_title(db, payload, staff_id=user.id)


@router.patch("/titles/{title_id}", response_model=TitleAdminOut)
def update_title(
    title_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    payload: UpdateTitleRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> TitleAdminOut:
    return service.update_title(db, title_id, payload, staff_id=user.id)


@router.delete("/titles/{title_id}", status_code=204)
def delete_title(
    title_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> Response:
    service.delete_title(db, title_id)
    return Response(status_code=204)


@router.get("/titles/{title_id}/edits", response_model=TitleEditsListResponse)
def get_title_edits(
    title_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> TitleEditsListResponse:
    return service.list_title_edits(db, title_id)


@router.post("/edits/{edit_id}/undo", response_model=UndoEditResponse)
def undo_catalog_edit(
    edit_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> UndoEditResponse:
    return service.undo_catalog_edit(db, edit_id, staff_id=user.id)


# --- M3b: Book Copies & Lifecycle (Spec 5.1) ---


@router.post("/titles/{title_id}/copies", response_model=CreateCopiesBatchResponse, status_code=201)
def add_copies_batch(
    title_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    payload: CreateCopiesBatchRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CreateCopiesBatchResponse:
    return service.add_copies_batch(db, title_id, payload, staff_id=user.id)


@router.patch("/copies/{copy_id}", response_model=CopyAdminOut)
def update_copy(
    copy_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    payload: UpdateCopyRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CopyAdminOut:
    return service.update_copy(db, copy_id, payload, staff_id=user.id)


# --- M4a: Quality Queue, Field Flags & Atomic Batch Update ---


@router.get("/quality-queue", response_model=QualityQueueResponse)
def get_quality_queue(
    doc_type: DocType | None = None,
    source_sheet: Annotated[str | None, Query(max_length=100)] = None,
    missing_field: Annotated[str | None, Query(max_length=60)] = None,
    max_score: Annotated[float | None, Query(ge=0, le=100)] = None,
    page: Annotated[int, Query(ge=1, le=10000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> QualityQueueResponse:
    return service.get_quality_queue(
        db,
        doc_type=doc_type,
        source_sheet=source_sheet,
        missing_field=missing_field,
        max_score=max_score,
        limit=page_size,
        offset=(page - 1) * page_size,
    )


@router.post("/titles/{title_id}/flags", response_model=TitleFieldFlagOut)
def flag_title_field(
    title_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    payload: FlagTitleFieldRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> TitleFieldFlagOut:
    return service.flag_title_field(db, title_id, payload, staff_id=user.id)


@router.patch("/batch-update", response_model=BatchUpdateResponse)
def batch_update_titles(
    payload: BatchUpdateRequest,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> BatchUpdateResponse:
    return service.batch_update_titles(db, payload, staff_id=user.id)


@router.post("/batch-edits/{batch_edit_id}/undo", response_model=UndoBatchEditResponse)
def undo_batch_edit(
    batch_edit_id: UUID,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> UndoBatchEditResponse:
    return service.undo_batch_edit(db, batch_edit_id, staff_id=user.id)


# --- M3d: Reference Data CRUD (placed AFTER static /catalog/* paths!) ---


@router.get("/{entity}", response_model=ReferenceListResponse)
def list_reference_items(
    entity: ReferenceEntity,
    q: Annotated[str | None, Query(max_length=200)] = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReferenceListResponse:
    return service.list_reference_items(db, entity, q=q)


@router.post("/{entity}", response_model=ReferenceItemOut, status_code=201)
def create_reference_item(
    entity: ReferenceEntity,
    payload: ReferenceItemPayload,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReferenceItemOut:
    return service.create_reference_item(db, entity, payload)


@router.patch("/{entity}/{item_id}", response_model=ReferenceItemOut)
def update_reference_item(
    entity: ReferenceEntity,
    item_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    payload: ReferenceItemPayload,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReferenceItemOut:
    return service.update_reference_item(db, entity, item_id, payload)


@router.delete("/{entity}/{item_id}", status_code=204)
def delete_reference_item(
    entity: ReferenceEntity,
    item_id: Annotated[int, Path(gt=0, le=MAX_BIGINT)],
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> Response:
    usage = service.delete_reference_item(db, entity, item_id)
    if usage is not None:
        return JSONResponse(
            status_code=409,
            content={
                "detail": (
                    f"Không thể xoá mục danh mục này vì đang được {usage} bản ghi tham chiếu. "
                    "Vui lòng dùng chức năng Gộp trùng (M4c) nếu muốn hợp nhất."
                ),
                "usage_count": usage,
            },
        )
    return Response(status_code=204)
