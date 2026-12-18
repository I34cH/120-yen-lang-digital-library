import logging
from dataclasses import asdict
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from backend.app.modules.documents import repository

logger = logging.getLogger(__name__)


def duplicate_error(row):
    return HTTPException(409, {"code": "duplicate_file", "existing_file_id": str(row["id"]),
                               "title_id": row["title_id"], "message": "File already exists; no new upload created"})


def upload_file(db, storage, title_id, kind, access_level, validated, data, user_id):
    if access_level not in {"public", "member"}:
        raise HTTPException(422, "Unknown access level")
    key = str(uuid4())
    put_attempted = False
    try:
        if repository.lock_title(db, title_id) is None:
            raise HTTPException(404, "Title not found")
        existing = repository.duplicate(db, validated.sha256)
        if existing:
            raise duplicate_error(existing)
        put_attempted = True
        storage.put(key, data, validated.mime)
        values = asdict(validated)
        values.pop("pages")
        values.update(id=uuid4(), storage_key=key, title_id=title_id, kind=kind,
                      access_level=access_level, uploaded_by=user_id)
        row = repository.insert_file(db, values)
        db.commit()
        return row
    except Exception as exc:
        db.rollback()
        if put_attempted:
            try:
                storage.delete(key)
            except Exception:
                # Do not conceal a failed compensation or leak the storage URL to clients.
                logger.exception("Upload cleanup failed for object %s; operator cleanup required", key)
        if isinstance(exc, HTTPException):
            raise
        if isinstance(exc, IntegrityError):
            existing = repository.duplicate(db, validated.sha256)
            if existing:
                raise duplicate_error(existing) from exc
            raise HTTPException(409, "Metadata constraint conflict") from exc
        if isinstance(exc, SQLAlchemyError):
            raise HTTPException(503, "Metadata unavailable; upload rolled back") from exc
        raise HTTPException(503, "Storage unavailable; upload rolled back") from exc
