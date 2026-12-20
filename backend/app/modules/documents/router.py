from typing import Annotated
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Path, Response, UploadFile
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, optional_user, staff_user
from backend.app.modules.documents import repository
from backend.app.modules.documents.schemas import AccessLevel, FileKind, TitleFileResponse
from backend.app.modules.documents.service import upload_file
from backend.app.modules.documents.storage import ObjectStorage, get_storage
from backend.app.modules.documents.validation import MAX_FILE_SIZE, validate_file

router = APIRouter(tags=["documents"])


@router.post("/catalog/titles/{title_id}/files", response_model=TitleFileResponse, status_code=201)
@router.post("/documents/{title_id}/files", response_model=TitleFileResponse, status_code=201, deprecated=True)
def upload(
    title_id: Annotated[int, Path(gt=0)],
    kind: Annotated[FileKind, Form()],
    file: Annotated[UploadFile, File()],
    access_level: Annotated[AccessLevel | None, Form()] = None,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
    storage: ObjectStorage = Depends(get_storage),
):
    """Upload a digital file attached to a title (canonical catalog route + legacy M3c alias)."""
    # Bound the read even if a multipart client supplies an incorrect Content-Length.
    data = file.file.read(MAX_FILE_SIZE + 1)
    validated = validate_file(data, file.filename or "", kind, file.content_type or "")
    access = access_level or ("member" if kind == "full_text" else "public")
    return upload_file(db, storage, title_id, kind, access, validated, data, user.id)


@router.delete("/catalog/titles/{title_id}/files/{file_id}", status_code=204)
def soft_delete_title_file(
    title_id: Annotated[int, Path(gt=0, le=9_223_372_036_854_775_807)],
    file_id: UUID,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> Response:
    """Spec M3c: soft-delete a digital file attached to a title (sets deleted_at without removing object)."""
    deleted = repository.soft_delete_file(db, title_id, file_id)
    if not deleted:
        db.rollback()
        raise HTTPException(404, "Không tìm thấy tệp số cần xoá.")
    db.commit()
    return Response(status_code=204)


def _serve_file_download(
    file_id: UUID,
    expected_title_id: int | None,
    user: Principal | None,
    db: Session,
    storage: ObjectStorage,
) -> Response:
    row = repository.get_file(db, file_id)
    if row is None or (expected_title_id is not None and row["title_id"] != expected_title_id):
        raise HTTPException(404, "File not found")
    if row["access_level"] == "member" and user is None:
        raise HTTPException(401, "Authentication required", headers={"WWW-Authenticate": "Bearer"})
    try:
        data = storage.get(str(row["storage_key"]))
    except Exception as exc:
        raise HTTPException(503, "File storage unavailable") from exc
    db.execute(text("INSERT INTO title_views (title_id, user_id, action) VALUES (:title, :user, 'download')"),
               {"title": row["title_id"], "user": user.id if user else None})
    db.commit()
    return Response(data, media_type=row["mime"], headers={
        "Content-Disposition": "attachment; filename*=UTF-8''" + quote(row["original_name"], safe=""),
        "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    })


@router.get("/documents/{title_id}/files/{file_id}/download")
def download_by_title(
    title_id: Annotated[int, Path(gt=0)],
    file_id: UUID,
    user: Principal | None = Depends(optional_user),
    db: Session = Depends(get_db),
    storage: ObjectStorage = Depends(get_storage),
):
    """Download a title file via canonical document route, enforcing title ownership."""
    return _serve_file_download(file_id, title_id, user, db, storage)


@router.get("/files/{file_id}/download", deprecated=True)
def download(
    file_id: UUID,
    user: Principal | None = Depends(optional_user),
    db: Session = Depends(get_db),
    storage: ObjectStorage = Depends(get_storage),
):
    """Legacy download alias kept temporarily for Issue #22 demo compatibility."""
    return _serve_file_download(file_id, None, user, db, storage)
