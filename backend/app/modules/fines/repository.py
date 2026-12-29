from decimal import Decimal

from sqlalchemy import text
from sqlalchemy.orm import Session


def list_fines(
    db: Session,
    *,
    status: str | None = None,
    q: str | None = None,
    limit: int = 200,
) -> list[dict]:
    clauses = ["1=1"]
    params: dict[str, object] = {"limit": limit}
    if status:
        clauses.append("f.status = :status")
        params["status"] = status
    if q and q.strip():
        escaped = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        params["pat"] = f"%{escaped}%"
        clauses.append(
            """
            (
                u.full_name ILIKE :pat ESCAPE '\\'
                OR COALESCE(rd.card_no, '') ILIKE :pat ESCAPE '\\'
                OR rd.student_code ILIKE :pat ESCAPE '\\'
                OR COALESCE(t.title, '') ILIKE :pat ESCAPE '\\'
            )
            """
        )

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            SELECT
                f.id,
                f.reader_id,
                u.full_name AS reader_name,
                rd.card_no,
                rd.student_code,
                f.loan_item_id,
                t.title,
                f.type,
                f.amount,
                COALESCE(SUM(fp.amount) FILTER (WHERE fp.kind = 'payment'), 0) AS paid_amount,
                CASE
                    WHEN f.status IN ('waived', 'refunded') THEN 0
                    ELSE GREATEST(f.amount - COALESCE(SUM(fp.amount) FILTER (WHERE fp.kind = 'payment'), 0), 0)
                END AS remaining_amount,
                f.status,
                f.waive_reason,
                f.created_at
            FROM fines f
            JOIN readers rd ON rd.id = f.reader_id
            JOIN users u ON u.id = rd.user_id
            LEFT JOIN loan_items li ON li.id = f.loan_item_id
            LEFT JOIN book_copies bc ON bc.id = li.copy_id
            LEFT JOIN titles t ON t.id = bc.title_id
            LEFT JOIN fine_payments fp ON fp.fine_id = f.id
            WHERE {where_sql}
            GROUP BY f.id, u.full_name, rd.card_no, rd.student_code, t.title
            ORDER BY
                CASE f.status
                    WHEN 'unpaid' THEN 0
                    WHEN 'partial' THEN 1
                    ELSE 2
                END,
                f.created_at DESC,
                f.id DESC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows]


def lock_fine_for_update(db: Session, fine_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT
                f.id,
                f.reader_id,
                f.loan_item_id,
                f.type,
                f.amount,
                f.status,
                f.waive_reason,
                f.waived_by,
                f.waived_at,
                f.created_at
            FROM fines f
            WHERE f.id = :fid
            FOR UPDATE
            """
        ),
        {"fid": fine_id},
    ).mappings().first()
    return dict(row) if row else None


def get_paid_amount_for_fine(db: Session, fine_id: int) -> Decimal:
    val = db.execute(
        text(
            """
            SELECT COALESCE(SUM(amount), 0)
            FROM fine_payments
            WHERE fine_id = :fid AND kind = 'payment'
            """
        ),
        {"fid": fine_id},
    ).scalar_one()
    return Decimal(str(val))
