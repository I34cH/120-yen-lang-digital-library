from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, optional_user
from backend.app.modules.catalog import service
from backend.app.modules.catalog.schemas import (
    DocType,
    DocumentDetailResponse,
    DocumentListResponse,
    SortOption,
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
