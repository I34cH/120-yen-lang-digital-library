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
    params: dict[str, object] = {"limit": limit}
    dt_from: datetime | None = None
    dt_to: datetime | None = None
    if date_from is not None:
        dt_from = datetime(date_from.year, date_from.month, date_from.day, 0, 0, 0, tzinfo=VN_TZ)
        params["dt_from"] = dt_from
    if date_to is not None:
        next_day = date_to + timedelta(days=1)
        dt_to = datetime(next_day.year, next_day.month, next_day.day, 0, 0, 0, tzinfo=VN_TZ)
        params["dt_to"] = dt_to

    def _date_clauses(col: str) -> str:
        parts = ["1=1"]
        if dt_from is not None:
            parts.append(f"{col} >= :dt_from")
        if dt_to is not None:
            parts.append(f"{col} < :dt_to")
        return " AND ".join(parts)

    branches: list[str] = []
    if source_table in (None, "catalog_edits"):
        branches.append(
            f"""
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
            WHERE {_date_clauses('ce.edited_at')}
            """
        )
    if source_table in (None, "copy_status_history"):
        branches.append(
            f"""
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
            WHERE {_date_clauses('csh.changed_at')}
            """
        )
    if source_table in (None, "reader_status_history"):
        branches.append(
            f"""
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
            WHERE {_date_clauses('rsh.changed_at')}
            """
        )

    outer_clauses = ["1=1"]
    if q and q.strip():
        params["pat"] = f"%{_escape_like(q.strip())}%"
        outer_clauses.append("(COALESCE(actor_name, '') ILIKE :pat ESCAPE '\\' OR summary ILIKE :pat ESCAPE '\\')")

    union_sql = "\nUNION ALL\n".join(branches)
    rows = db.execute(
        text(
            f"""
            WITH combined AS (
                {union_sql}
            )
            SELECT id, created_at, actor_name, source_table, summary
            FROM combined
            WHERE {' AND '.join(outer_clauses)}
            ORDER BY created_at DESC, id DESC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows]


def list_duplicate_pairs(db: Session, entity: str, *, limit: int = 100) -> list[dict]:
    """Spec M4c: find near-duplicate authors/publishers/categories via pg_trgm after stripping honorifics."""
    db.execute(text("SET LOCAL pg_trgm.similarity_threshold = 0.6"))

    if entity == "authors":
        normalized_cte = r"""
            SELECT
                a.id,
                a.full_name AS name,
                trim(regexp_replace(
                    a.normalized_name,
                    '^((pgs|gs|tskh|ts|ths|gvc|gvcc|ks|cn|bsck|bs|ngnd|ngut)[\.\-\,\;\s]+)+',
                    '',
                    'g'
                )) AS clean_name,
                COUNT(DISTINCT tc.title_id)::INTEGER AS usage_count
            FROM authors a
            LEFT JOIN title_contributors tc ON tc.author_id = a.id
            GROUP BY a.id
        """
        overlap_sql = """
            (
                SELECT COUNT(*)::INTEGER
                FROM title_contributors tc1
                JOIN title_contributors tc2
                  ON tc2.title_id = tc1.title_id
                 AND tc2.role = tc1.role
                WHERE tc1.author_id = p.source_id
                  AND tc2.author_id = p.target_id
            )
        """
        sample_sql = """
            ARRAY(
                SELECT DISTINCT t.title
                FROM title_contributors tc
                JOIN titles t ON t.id = tc.title_id
                WHERE tc.author_id = p.source_id
                ORDER BY t.title
                LIMIT 3
            )
        """
    elif entity == "publishers":
        normalized_cte = r"""
            SELECT
                p.id,
                p.name,
                trim(regexp_replace(
                    p.normalized_name,
                    '^(nha xuat ban|nxb)[\.\-\,\;\s]+',
                    '',
                    'g'
                )) AS clean_name,
                COUNT(t.id)::INTEGER AS usage_count
            FROM publishers p
            LEFT JOIN titles t ON t.publisher_id = p.id
            GROUP BY p.id
        """
        overlap_sql = "0::INTEGER"
        sample_sql = """
            ARRAY(
                SELECT t.title
                FROM titles t
                WHERE t.publisher_id = p.source_id
                ORDER BY t.title
                LIMIT 3
            )
        """
    elif entity == "categories":
        normalized_cte = """
            SELECT
                c.id,
                c.name,
                fn_normalize_vi_text(c.name) AS clean_name,
                COUNT(t.id)::INTEGER AS usage_count
            FROM categories c
            LEFT JOIN titles t ON t.category_id = c.id
            GROUP BY c.id
        """
        overlap_sql = "0::INTEGER"
        sample_sql = """
            ARRAY(
                SELECT t.title
                FROM titles t
                WHERE t.category_id = p.source_id
                ORDER BY t.title
                LIMIT 3
            )
        """
    else:
        raise ValueError(f"Unsupported duplicate entity: {entity}")

    sql = f"""
        WITH normalized AS (
            {normalized_cte}
        ),
        pairs AS (
            SELECT
                CASE
                    WHEN a.usage_count < b.usage_count OR (a.usage_count = b.usage_count AND a.id > b.id) THEN a.id
                    ELSE b.id
                END AS source_id,
                CASE
                    WHEN a.usage_count < b.usage_count OR (a.usage_count = b.usage_count AND a.id > b.id) THEN a.name
                    ELSE b.name
                END AS source_name,
                CASE
                    WHEN a.usage_count < b.usage_count OR (a.usage_count = b.usage_count AND a.id > b.id) THEN a.usage_count
                    ELSE b.usage_count
                END AS source_count,
                CASE
                    WHEN a.usage_count < b.usage_count OR (a.usage_count = b.usage_count AND a.id > b.id) THEN b.id
                    ELSE a.id
                END AS target_id,
                CASE
                    WHEN a.usage_count < b.usage_count OR (a.usage_count = b.usage_count AND a.id > b.id) THEN b.name
                    ELSE a.name
                END AS target_name,
                CASE
                    WHEN a.usage_count < b.usage_count OR (a.usage_count = b.usage_count AND a.id > b.id) THEN b.usage_count
                    ELSE a.usage_count
                END AS target_count,
                ROUND(
                    CASE
                        WHEN a.clean_name = b.clean_name THEN 1.0::NUMERIC
                        ELSE similarity(a.clean_name, b.clean_name)::NUMERIC
                    END,
                    4
                )::FLOAT AS similarity
            FROM normalized a
            JOIN normalized b ON a.id < b.id
            WHERE length(a.clean_name) >= 2
              AND length(b.clean_name) >= 2
              AND (a.clean_name = b.clean_name OR a.clean_name % b.clean_name)
            ORDER BY similarity DESC, (a.usage_count + b.usage_count) DESC, a.id ASC
            LIMIT :limit
        )
        SELECT
            p.source_id,
            p.source_name,
            p.source_count,
            p.target_id,
            p.target_name,
            p.target_count,
            p.similarity,
            {overlap_sql} AS overlap_count,
            COALESCE({sample_sql}, ARRAY[]::TEXT[]) AS sample_titles
        FROM pairs p
        ORDER BY p.similarity DESC, (p.source_count + p.target_count) DESC, p.target_id ASC
    """
    rows = db.execute(text(sql), {"limit": limit}).mappings().all()
    return [dict(r) for r in rows]
