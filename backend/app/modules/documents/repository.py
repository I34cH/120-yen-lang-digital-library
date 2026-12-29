from sqlalchemy import text

PUBLIC_COLUMNS = "id, title_id, kind, access_level, original_name, mime, size, sha256, uploaded_by, uploaded_at"


def lock_title(db, title_id):
    return db.execute(text("SELECT id FROM titles WHERE id = :id FOR UPDATE"), {"id": title_id}).first()


def duplicate(db, sha256):
    return db.execute(text(
        f"SELECT {PUBLIC_COLUMNS} FROM title_files WHERE sha256 = :sha AND deleted_at IS NULL"
    ), {"sha": sha256}).mappings().first()


def get_file(db, file_id):
    return db.execute(text(
        f"SELECT {PUBLIC_COLUMNS}, storage_key FROM title_files WHERE id = :id AND deleted_at IS NULL"
    ), {"id": file_id}).mappings().first()


def insert_file(db, values):
    if values["kind"] == "cover":
        db.execute(text(
            "UPDATE title_files SET deleted_at = clock_timestamp() "
            "WHERE title_id = :title_id AND kind = 'cover' AND deleted_at IS NULL"
        ), {"title_id": values["title_id"]})
    return dict(db.execute(text(
        "INSERT INTO title_files (id, title_id, kind, access_level, original_name, storage_key, mime, size, sha256, uploaded_by) "
        "VALUES (:id, :title_id, :kind, :access_level, :original_name, :storage_key, :mime, :size, :sha256, :uploaded_by) "
        f"RETURNING {PUBLIC_COLUMNS}"
    ), values).mappings().one())


def soft_delete_file(db, title_id: int, file_id) -> bool:
    res = db.execute(
        text(
            "UPDATE title_files SET deleted_at = clock_timestamp() "
            "WHERE id = :file_id AND title_id = :title_id AND deleted_at IS NULL"
        ),
        {"file_id": file_id, "title_id": title_id},
    )
    return (res.rowcount or 0) > 0
