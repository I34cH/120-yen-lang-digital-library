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


@router.post("/documents/{title_id}/files", response_model=TitleFileResponse, status_code=201)
def upload(
    title_id: Annotated[int, Path(gt=0)],
    kind: Annotated[FileKind, Form()],
    file: Annotated[UploadFile, File()],
    access_level: Annotated[AccessLevel | None, Form()] = None,
    user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
    storage: ObjectStorage = Depends(get_storage),
):
    # Bound the read even if a multipart client supplies an incorrect Content-Length.
    data = file.file.read(MAX_FILE_SIZE + 1)
    validated = validate_file(data, file.filename or "", kind, file.content_type or "")
    access = access_level or ("member" if kind == "full_text" else "public")
    return upload_file(db, storage, title_id, kind, access, validated, data, user.id)


@router.get("/files/{file_id}/download")
def download(
    file_id: UUID,
    user: Principal | None = Depends(optional_user),
    db: Session = Depends(get_db),
    storage: ObjectStorage = Depends(get_storage),
):
    row = repository.get_file(db, file_id)
    if row is None:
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
