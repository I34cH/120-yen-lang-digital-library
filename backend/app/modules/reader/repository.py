from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import text
from sqlalchemy.orm import Session

VN_TZ = timezone(timedelta(hours=7))


def get_reader_by_user_id(db: Session, user_id: int, *, for_update: bool = False) -> dict | None:
    lock = "FOR UPDATE OF rd" if for_update else ""
    row = db.execute(
        text(
            f"""
            SELECT
                rd.id AS reader_id,
                rd.user_id,
                rd.status AS card_status,
                rd.card_no,
                rd.student_code,
                rd.card_expiry,
                rd.locked_until,
                rd.reader_type_id,
                COALESCE(rt.max_items, 0) AS max_items,
                COALESCE(rt.max_renewals, 0) AS max_renewals,
                COALESCE(rt.renew_days, 7) AS renew_days,
                COALESCE(rt.max_reservations, 0) AS max_reservations
            FROM readers rd
            LEFT JOIN reader_types rt ON rt.id = rd.reader_type_id
            WHERE rd.user_id = :uid
            {lock}
            """
        ),
        {"uid": user_id},
    ).mappings().first()
    return dict(row) if row else None


def list_active_loans(db: Session, reader: dict, now_utc: datetime) -> list[dict]:
    today_vn: date = now_utc.astimezone(VN_TZ).date()
    card_active = reader["card_status"] == "active" and (
        reader["card_expiry"] is None or reader["card_expiry"] >= today_vn
    )
    rows = db.execute(
        text(
            """
            SELECT
                li.id,
                li.loan_id,
                bc.title_id,
                t.title,
                t.call_number,
                bc.barcode,
                l.loan_type,
                li.borrowed_at,
                li.due_at,
                li.status,
                (li.due_at < :now_utc) AS is_overdue,
                li.renewal_count,
                EXISTS (
                    SELECT 1
                    FROM reservations r
                    WHERE r.title_id = bc.title_id
                      AND r.status IN ('waiting', 'ready')
                ) AS has_waiting_holds,
                fn_next_due_date(
                    (li.due_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
                    :renew_days,
                    :card_expiry
                ) AS next_due_date
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN book_copies bc ON bc.id = li.copy_id
            JOIN titles t ON t.id = bc.title_id
            WHERE l.reader_id = :rid
              AND li.status = 'borrowed'
            ORDER BY li.due_at ASC, li.id ASC
            """
        ),
        {
            "rid": reader["reader_id"],
            "now_utc": now_utc,
            "renew_days": int(reader["renew_days"]),
            "card_expiry": reader["card_expiry"],
        },
    ).mappings().all()

    max_renewals = int(reader["max_renewals"])
    items: list[dict] = []
    for r in rows:
        next_due_date: date = r["next_due_date"]
        next_due_at = datetime(next_due_date.year, next_due_date.month, next_due_date.day, 17, 0, 0, tzinfo=VN_TZ)
        can_renew = (
            card_active
            and r["loan_type"] == "home"
            and not bool(r["is_overdue"])
            and int(r["renewal_count"]) < max_renewals
            and not bool(r["has_waiting_holds"])
            and next_due_at > r["due_at"]
        )
        items.append(
            {
                "id": int(r["id"]),
                "loan_id": int(r["loan_id"]),
                "title_id": int(r["title_id"]),
                "title": r["title"],
                "call_number": r["call_number"],
                "barcode": r["barcode"],
                "loan_type": r["loan_type"],
                "borrowed_at": r["borrowed_at"],
                "due_at": r["due_at"],
                "status": "borrowed",
                "is_overdue": bool(r["is_overdue"]),
                "renewal_count": int(r["renewal_count"]),
                "max_renewals": max_renewals,
                "has_waiting_holds": bool(r["has_waiting_holds"]),
                "can_renew": can_renew,
            }
        )
    return items


def list_loan_history(
    db: Session,
    reader_id: int,
    *,
    status: str | None = None,
    page: int = 1,
    page_size: int = 10,
) -> tuple[list[dict], int]:
    clauses = ["l.reader_id = :rid"]
    params: dict[str, object] = {
        "rid": reader_id,
        "limit": page_size,
        "offset": (page - 1) * page_size,
    }
    if status in ("returned", "lost"):
        clauses.append("li.status = :status")
        params["status"] = status
    else:
        clauses.append("li.status IN ('returned', 'lost')")

    where_sql = " AND ".join(clauses)
    total = int(
        db.execute(
            text(
                f"""
                SELECT COUNT(*)::INTEGER
                FROM loan_items li
                JOIN loans l ON l.id = li.loan_id
                WHERE {where_sql}
                """
            ),
            params,
        ).scalar_one()
    )
    rows = db.execute(
        text(
            f"""
            SELECT
                li.id,
                li.loan_id,
                bc.title_id,
                t.title,
                t.call_number,
                bc.barcode,
                l.loan_type,
                li.borrowed_at,
                li.due_at,
                li.returned_at,
                li.status,
                li.return_condition,
                li.renewal_count
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN book_copies bc ON bc.id = li.copy_id
            JOIN titles t ON t.id = bc.title_id
            WHERE {where_sql}
            ORDER BY COALESCE(li.returned_at, li.due_at) DESC, li.id DESC
            LIMIT :limit OFFSET :offset
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows], total


def list_reader_reservations(db: Session, reader_id: int) -> list[dict]:
    rows = db.execute(
        text(
            """
            WITH waiting_ranks AS (
                SELECT
                    id,
                    ROW_NUMBER() OVER (PARTITION BY title_id ORDER BY requested_at ASC, id ASC)::INTEGER AS qpos
                FROM reservations
                WHERE status = 'waiting'
            )
            SELECT
                r.id,
                r.title_id,
                t.title,
                t.call_number,
                r.status,
                r.requested_at,
                r.ready_at,
                r.expires_at,
                wr.qpos AS queue_position
            FROM reservations r
            JOIN titles t ON t.id = r.title_id
            LEFT JOIN waiting_ranks wr ON wr.id = r.id
            WHERE r.reader_id = :rid
            ORDER BY
                CASE r.status
                    WHEN 'ready' THEN 0
                    WHEN 'waiting' THEN 1
                    ELSE 2
                END,
                r.requested_at DESC,
                r.id DESC
            LIMIT 200
            """
        ),
        {"rid": reader_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def get_title_and_availability_for_update(db: Session, title_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT
                t.id,
                t.title,
                t.call_number,
                COALESCE(va.lend_total, 0)::INTEGER AS lend_total,
                COALESCE(va.lend_available, 0)::INTEGER AS lend_available
            FROM titles t
            LEFT JOIN v_title_availability va ON va.title_id = t.id
            WHERE t.id = :tid
            FOR UPDATE OF t
            """
        ),
        {"tid": title_id},
    ).mappings().first()
    return dict(row) if row else None


def reader_has_active_loan_for_title(db: Session, reader_id: int, title_id: int) -> bool:
    exists = db.execute(
        text(
            """
            SELECT 1
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN book_copies bc ON bc.id = li.copy_id
            WHERE l.reader_id = :rid
              AND bc.title_id = :tid
              AND li.status = 'borrowed'
            LIMIT 1
            """
        ),
        {"rid": reader_id, "tid": title_id},
    ).first()
    return exists is not None


def reader_has_active_reservation_for_title(db: Session, reader_id: int, title_id: int) -> bool:
    exists = db.execute(
        text(
            """
            SELECT 1
            FROM reservations
            WHERE reader_id = :rid
              AND title_id = :tid
              AND status IN ('waiting', 'ready')
            LIMIT 1
            """
        ),
        {"rid": reader_id, "tid": title_id},
    ).first()
    return exists is not None


def count_active_reservations_for_reader(db: Session, reader_id: int) -> int:
    return int(
        db.execute(
            text(
                """
                SELECT COUNT(*)::INTEGER
                FROM reservations
                WHERE reader_id = :rid
                  AND status IN ('waiting', 'ready')
                """
            ),
            {"rid": reader_id},
        ).scalar_one()
    )


def get_waiting_queue_position(db: Session, title_id: int, reservation_id: int) -> int:
    pos = db.execute(
        text(
            """
            WITH ranked AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY requested_at ASC, id ASC)::INTEGER AS pos
                FROM reservations
                WHERE title_id = :tid
                  AND status = 'waiting'
            )
            SELECT pos FROM ranked WHERE id = :res_id
            """
        ),
        {"tid": title_id, "res_id": reservation_id},
    ).scalar_one_or_none()
    return int(pos) if pos is not None else 1


def list_reader_fines_and_payments(db: Session, reader_id: int) -> dict:
    debt_val = db.execute(
        text("SELECT COALESCE(debt_total, 0) FROM v_reader_debt WHERE reader_id = :rid"),
        {"rid": reader_id},
    ).scalar_one_or_none()
    total_debt = float(Decimal(str(debt_val))) if debt_val is not None else 0.0

    fines = db.execute(
        text(
            """
            SELECT
                f.id,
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
            LEFT JOIN loan_items li ON li.id = f.loan_item_id
            LEFT JOIN book_copies bc ON bc.id = li.copy_id
            LEFT JOIN titles t ON t.id = bc.title_id
            LEFT JOIN fine_payments fp ON fp.fine_id = f.id
            WHERE f.reader_id = :rid
            GROUP BY f.id, t.title
            ORDER BY
                CASE f.status
                    WHEN 'unpaid' THEN 0
                    WHEN 'partial' THEN 1
                    ELSE 2
                END,
                f.created_at DESC,
                f.id DESC
            LIMIT 200
            """
        ),
        {"rid": reader_id},
    ).mappings().all()

    payments = db.execute(
        text(
            """
            SELECT
                fp.id,
                fp.fine_id,
                fp.kind,
                fp.amount,
                fp.method,
                fp.receipt_no,
                fp.paid_at
            FROM fine_payments fp
            JOIN fines f ON f.id = fp.fine_id
            WHERE f.reader_id = :rid
            ORDER BY fp.paid_at DESC, fp.id DESC
            LIMIT 200
            """
        ),
        {"rid": reader_id},
    ).mappings().all()

    return {
        "total_debt": total_debt,
        "items": [
            {
                "id": int(r["id"]),
                "loan_item_id": r["loan_item_id"],
                "title": r["title"],
                "type": r["type"],
                "amount": float(r["amount"]),
                "paid_amount": float(r["paid_amount"]),
                "remaining_amount": float(r["remaining_amount"]),
                "status": r["status"],
                "waive_reason": r["waive_reason"],
                "created_at": r["created_at"],
            }
            for r in fines
        ],
        "payments": [
            {
                "id": int(p["id"]),
                "fine_id": int(p["fine_id"]),
                "kind": p["kind"],
                "amount": float(p["amount"]),
                "method": p["method"],
                "receipt_no": p["receipt_no"],
                "paid_at": p["paid_at"],
            }
            for p in payments
        ],
    }


def list_bookmarks(db: Session, reader_id: int) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT
                b.reader_id,
                b.title_id,
                t.title,
                t.call_number,
                t.doc_type,
                b.created_at
            FROM bookmarks b
            JOIN titles t ON t.id = b.title_id
            WHERE b.reader_id = :rid
            ORDER BY b.created_at DESC, b.title_id DESC
            LIMIT 200
            """
        ),
        {"rid": reader_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def list_reader_purchase_requests(db: Session, reader_id: int) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT
                id,
                source_type,
                requested_title,
                requested_author,
                reason,
                supporter_count,
                status,
                reject_reason,
                linked_title_id,
                created_at,
                updated_at
            FROM purchase_requests
            WHERE reader_id = :rid
            ORDER BY created_at DESC, id DESC
            LIMIT 200
            """
        ),
        {"rid": reader_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def list_notifications(db: Session, reader_id: int) -> tuple[list[dict], int]:
    rows = db.execute(
        text(
            """
            SELECT id, type, ref_id, message, is_read, created_at
            FROM notifications
            WHERE reader_id = :rid
            ORDER BY created_at DESC, id DESC
            LIMIT 200
            """
        ),
        {"rid": reader_id},
    ).mappings().all()
    unread = int(
        db.execute(
            text("SELECT COUNT(*)::INTEGER FROM notifications WHERE reader_id = :rid AND NOT is_read"),
            {"rid": reader_id},
        ).scalar_one()
    )
    return [dict(r) for r in rows], unread
