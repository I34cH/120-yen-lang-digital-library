from sqlalchemy import text
from sqlalchemy.orm import Session


def _escape_like(val: str) -> str:
    return val.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_purchase_requests(
    db: Session,
    *,
    status: str | None = None,
    q: str | None = None,
    limit: int = 200,
) -> list[dict]:
    clauses = ["1=1"]
    params: dict[str, object] = {"limit": limit}
    if status:
        clauses.append("pr.status = :status")
        params["status"] = status
    if q and q.strip():
        params["pat"] = f"%{_escape_like(q.strip())}%"
        clauses.append(
            """
            (
                pr.requested_title ILIKE :pat ESCAPE '\\'
                OR COALESCE(pr.requested_author, '') ILIKE :pat ESCAPE '\\'
                OR COALESCE(pr.reason, '') ILIKE :pat ESCAPE '\\'
                OR COALESCE(u.full_name, '') ILIKE :pat ESCAPE '\\'
            )
            """
        )

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            SELECT
                pr.id,
                pr.reader_id,
                u.full_name AS reader_name,
                pr.source_type,
                pr.requested_title,
                pr.requested_author,
                pr.reason,
                pr.supporter_count,
                pr.status,
                pr.reject_reason,
                pr.linked_title_id,
                pr.created_at,
                pr.updated_at
            FROM purchase_requests pr
            LEFT JOIN readers rd ON rd.id = pr.reader_id
            LEFT JOIN users u ON u.id = rd.user_id
            WHERE {where_sql}
            ORDER BY
                CASE pr.status
                    WHEN 'new' THEN 0
                    WHEN 'approved' THEN 1
                    WHEN 'ordered' THEN 2
                    WHEN 'received' THEN 3
                    ELSE 4
                END,
                pr.supporter_count DESC,
                pr.created_at DESC,
                pr.id DESC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows]


def get_purchase_request_by_id(db: Session, request_id: int, *, for_update: bool = False) -> dict | None:
    lock = "FOR UPDATE OF pr" if for_update else ""
    row = db.execute(
        text(
            f"""
            SELECT
                pr.id,
                pr.reader_id,
                u.full_name AS reader_name,
                pr.source_type,
                pr.requested_title,
                pr.requested_author,
                pr.reason,
                pr.supporter_count,
                pr.status,
                pr.reject_reason,
                pr.linked_title_id,
                pr.created_at,
                pr.updated_at
            FROM purchase_requests pr
            LEFT JOIN readers rd ON rd.id = pr.reader_id
            LEFT JOIN users u ON u.id = rd.user_id
            WHERE pr.id = :id
            {lock}
            """
        ),
        {"id": request_id},
    ).mappings().first()
    return dict(row) if row else None


def find_open_duplicate_request(db: Session, requested_title: str) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT id, supporter_count
            FROM purchase_requests
            WHERE status IN ('new', 'approved')
              AND fn_normalize_vi_text(requested_title) = fn_normalize_vi_text(:title)
            ORDER BY id ASC
            LIMIT 1
            FOR UPDATE
            """
        ),
        {"title": requested_title},
    ).mappings().first()
    return dict(row) if row else None
