from datetime import date, datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session

VN_TZ = timezone(timedelta(hours=7))


def _escape_like(val: str) -> str:
    return val.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_staff(db: Session) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT u.id, u.full_name, COALESCE(u.email, '') AS email, r.name AS role, u.is_active, u.created_at
            FROM users u
            JOIN roles r ON r.id = u.role_id
            WHERE r.name IN ('librarian', 'admin')
            ORDER BY
                CASE r.name WHEN 'admin' THEN 0 ELSE 1 END,
                u.is_active DESC,
                u.id ASC
            """
        )
    ).mappings().all()
    return [dict(r) for r in rows]


def get_staff_by_id(db: Session, user_id: int, *, for_update: bool = False) -> dict | None:
    lock = "FOR UPDATE OF u" if for_update else ""
    row = db.execute(
        text(
            f"""
            SELECT u.id, u.full_name, COALESCE(u.email, '') AS email, r.name AS role, u.is_active, u.created_at
            FROM users u
            JOIN roles r ON r.id = u.role_id
            WHERE u.id = :id AND r.name IN ('librarian', 'admin')
            {lock}
            """
        ),
        {"id": user_id},
    ).mappings().first()
    return dict(row) if row else None


def lock_active_admin_ids(db: Session) -> list[int]:
    rows = db.execute(
        text(
            """
            SELECT u.id
            FROM users u
            JOIN roles r ON r.id = u.role_id
            WHERE r.name = 'admin' AND u.is_active
            ORDER BY u.id ASC
            FOR UPDATE OF u
            """
        )
    ).scalars().all()
    return [int(r) for r in rows]


def list_reader_types(db: Session) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT
                id, code, name, max_items, loan_days, max_renewals, renew_days,
                max_reservations, hold_days, fine_per_day, lost_fee, card_fee, max_debt, updated_at
            FROM reader_types
            ORDER BY id ASC
            """
        )
    ).mappings().all()
    return [dict(r) for r in rows]


def get_reader_type_by_id(db: Session, type_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT
                id, code, name, max_items, loan_days, max_renewals, renew_days,
                max_reservations, hold_days, fine_per_day, lost_fee, card_fee, max_debt, updated_at
            FROM reader_types
            WHERE id = :id
            """
        ),
        {"id": type_id},
    ).mappings().first()
    return dict(row) if row else None


def list_audit_logs(
    db: Session,
    *,
    q: str | None = None,
    source_table: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = 200,
) -> list[dict]:
    clauses = ["1=1"]
    params: dict[str, object] = {"limit": limit}

    if source_table:
        clauses.append("source_table = :src")
        params["src"] = source_table
    if q and q.strip():
        params["pat"] = f"%{_escape_like(q.strip())}%"
        clauses.append("(COALESCE(actor_name, '') ILIKE :pat ESCAPE '\\' OR summary ILIKE :pat ESCAPE '\\')")
    if date_from is not None:
        params["dt_from"] = datetime(date_from.year, date_from.month, date_from.day, 0, 0, 0, tzinfo=VN_TZ)
        clauses.append("created_at >= :dt_from")
    if date_to is not None:
        next_day = date_to + timedelta(days=1)
        params["dt_to"] = datetime(next_day.year, next_day.month, next_day.day, 0, 0, 0, tzinfo=VN_TZ)
        clauses.append("created_at < :dt_to")

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            WITH combined AS (
                SELECT
                    'ce-' || ce.id::TEXT AS id,
                    ce.edited_at AS created_at,
                    u.full_name AS actor_name,
                    'catalog_edits'::TEXT AS source_table,
                    (
                        'Sửa ' || ce.entity_type || ' #' || ce.entity_id::TEXT
                        || ' (' || ce.field_name || '): '
                        || COALESCE(ce.old_value, '∅') || ' -> ' || COALESCE(ce.new_value, '∅')
                    ) AS summary
                FROM catalog_edits ce
                LEFT JOIN users u ON u.id = ce.edited_by

                UNION ALL

                SELECT
                    'csh-' || csh.id::TEXT AS id,
                    csh.changed_at AS created_at,
                    u.full_name AS actor_name,
                    'copy_status_history'::TEXT AS source_table,
                    (
                        'Bản sao ' || COALESCE(bc.barcode, '#' || csh.copy_id::TEXT)
                        || ': ' || COALESCE(csh.from_status, 'mới') || ' -> ' || csh.to_status
                        || CASE WHEN csh.reason IS NOT NULL AND length(trim(csh.reason)) > 0
                                THEN ' (' || csh.reason || ')' ELSE '' END
                    ) AS summary
                FROM copy_status_history csh
                LEFT JOIN book_copies bc ON bc.id = csh.copy_id
                LEFT JOIN users u ON u.id = csh.changed_by

                UNION ALL

                SELECT
                    'rsh-' || rsh.id::TEXT AS id,
                    rsh.changed_at AS created_at,
                    u.full_name AS actor_name,
                    'reader_status_history'::TEXT AS source_table,
                    (
                        'Thẻ ' || COALESCE(rsh.new_card_no, rd.card_no, rd.student_code, '#' || rsh.reader_id::TEXT)
                        || ' [' || rsh.action || ']: '
                        || COALESCE(rsh.from_status, 'mới') || ' -> ' || rsh.to_status
                        || CASE WHEN rsh.reason IS NOT NULL AND length(trim(rsh.reason)) > 0
                                THEN ' (' || rsh.reason || ')' ELSE '' END
                    ) AS summary
                FROM reader_status_history rsh
                LEFT JOIN readers rd ON rd.id = rsh.reader_id
                LEFT JOIN users u ON u.id = rsh.changed_by
            )
            SELECT id, created_at, actor_name, source_table, summary
            FROM combined
            WHERE {where_sql}
            ORDER BY created_at DESC, id DESC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows]
