from pathlib import Path as FilePath
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Path, Query, UploadFile
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, optional_user, staff_user
from backend.app.modules.catalog import excel_importer, service, translation_service
from backend.app.modules.catalog.schemas import (
    DocType,
    DocumentDetailResponse,
    DocumentListResponse,
    DocumentTranslationResponse,
    ImportBatchCreateResponse,
    ImportBatchListResponse,
    SortOption,
    TranslateTargetLang,
)

router = APIRouter(tags=["catalog"])


@router.get("/documents", response_model=DocumentListResponse)
def list_documents(
    q: Annotated[str | None, Query(max_length=200)] = None,
    doc_type: DocType | None = None,
    category_id: Annotated[int | None, Query(ge=1)] = None,
    year_from: Annotated[int | None, Query(ge=1800, le=2100)] = None,
    year_to: Annotated[int | None, Query(ge=1800, le=2100)] = None,
    available_only: bool = False,
    sort: SortOption = "relevance",
    page: Annotated[int, Query(ge=1, le=10000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 10,
    user: Principal | None = Depends(optional_user),
    db: Session = Depends(get_db),
) -> DocumentListResponse:
    return service.list_public_documents(
        db,
        q=q,
        doc_type=doc_type,
        category_id=category_id,
        year_from=year_from,
        year_to=year_to,
        available_only=available_only,
        sort=sort,
        page=page,
        page_size=page_size,
        user=user,
    )


@router.get("/documents/{title_id}", response_model=DocumentDetailResponse)
def get_document_detail(
    title_id: Annotated[int, Path(gt=0)],
    user: Principal | None = Depends(optional_user),
    db: Session = Depends(get_db),
) -> DocumentDetailResponse:
    return service.get_public_document_detail(db, title_id=title_id, user=user)


@router.get("/documents/{title_id}/translation", response_model=DocumentTranslationResponse)
def get_document_translation(
    title_id: Annotated[int, Path(gt=0)],
    target_lang: TranslateTargetLang = "en",
    db: Session = Depends(get_db),
) -> DocumentTranslationResponse:
    result = translation_service.translate_document_record(
        db,
        title_id=title_id,
        target_lang=target_lang,
    )
    return DocumentTranslationResponse(**result)


@router.post("/catalog/imports", response_model=ImportBatchCreateResponse, status_code=201)
def create_catalog_import(
    file: UploadFile = File(...),
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ImportBatchCreateResponse:
    raw_name = FilePath(file.filename or "").name.strip()
    if not raw_name or any(ord(ch) < 32 for ch in raw_name):
        raise HTTPException(422, "Tên tệp không hợp lệ.")
    data = file.file.read(excel_importer.MAX_IMPORT_FILE_SIZE + 1)
    if len(data) > excel_importer.MAX_IMPORT_FILE_SIZE:
        raise HTTPException(413, "Dung lượng tệp vượt quá giới hạn 5 MB.")
    result = excel_importer.execute_catalog_import(
        db,
        file_name=raw_name,
        data=data,
        uploaded_by=user.id,
        create_copies=True,
        allow_duplicate_batch=False,
    )
    return ImportBatchCreateResponse(**result)


@router.get("/catalog/imports", response_model=ImportBatchListResponse)
def list_catalog_imports(
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ImportBatchListResponse:
    items = excel_importer.list_import_batches(db, limit=limit)
    return ImportBatchListResponse(items=items)
