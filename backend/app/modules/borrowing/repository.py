from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import text
from sqlalchemy.orm import Session


def get_reader_by_identifier(db: Session, identifier: str, *, for_update: bool = False) -> dict | None:
    cleaned = identifier.strip()
    if not cleaned:
        return None
    lock_clause = "FOR UPDATE OF rd" if for_update else ""
    row = db.execute(
        text(
            f"""
            SELECT
                rd.id AS reader_id,
                rd.user_id,
                u.full_name,
                u.email,
                rd.card_no,
                rd.student_code,
                rd.status AS card_status,
                rd.card_expiry,
                rd.reader_type_id,
                rt.name AS reader_type,
                COALESCE(rt.max_items, 0) AS max_items,
                COALESCE(rt.loan_days, 14) AS loan_days,
                COALESCE(rt.max_renewals, 0) AS max_renewals,
                COALESCE(rt.renew_days, 7) AS renew_days,
                COALESCE(rt.max_reservations, 0) AS max_reservations,
                COALESCE(rt.hold_days, 3) AS hold_days,
                COALESCE(rt.fine_per_day, 0) AS fine_per_day,
                COALESCE(rt.lost_fee, 0) AS lost_fee,
                COALESCE(rt.max_debt, 0) AS max_debt,
                f.name AS faculty_name
            FROM readers rd
            JOIN users u ON u.id = rd.user_id
            LEFT JOIN reader_types rt ON rt.id = rd.reader_type_id
            LEFT JOIN faculties f ON f.id = rd.faculty_id
            WHERE (rd.card_no IS NOT NULL AND lower(rd.card_no) = lower(:ident))
               OR lower(rd.student_code) = lower(:ident)
            ORDER BY
                CASE
                    WHEN rd.card_no IS NOT NULL AND lower(rd.card_no) = lower(:ident) THEN 1
                    ELSE 2
                END,
                rd.id ASC
            LIMIT 1
            {lock_clause}
            """
        ),
        {"ident": cleaned},
    ).mappings().first()
    return dict(row) if row else None


def get_reader_by_id(db: Session, reader_id: int, *, for_update: bool = False) -> dict | None:
    lock_clause = "FOR UPDATE OF rd" if for_update else ""
    row = db.execute(
        text(
            f"""
            SELECT
                rd.id AS reader_id,
                rd.user_id,
                u.full_name,
                u.email,
                rd.card_no,
                rd.student_code,
                rd.status AS card_status,
                rd.card_expiry,
                rd.reader_type_id,
                rt.name AS reader_type,
                COALESCE(rt.max_items, 0) AS max_items,
                COALESCE(rt.loan_days, 14) AS loan_days,
                COALESCE(rt.max_renewals, 0) AS max_renewals,
                COALESCE(rt.renew_days, 7) AS renew_days,
                COALESCE(rt.max_reservations, 0) AS max_reservations,
                COALESCE(rt.hold_days, 3) AS hold_days,
                COALESCE(rt.fine_per_day, 0) AS fine_per_day,
                COALESCE(rt.lost_fee, 0) AS lost_fee,
                COALESCE(rt.max_debt, 0) AS max_debt,
                f.name AS faculty_name
            FROM readers rd
            JOIN users u ON u.id = rd.user_id
            LEFT JOIN reader_types rt ON rt.id = rd.reader_type_id
            LEFT JOIN faculties f ON f.id = rd.faculty_id
            WHERE rd.id = :rid
            {lock_clause}
            """
        ),
        {"rid": reader_id},
    ).mappings().first()
    return dict(row) if row else None


def get_reader_debt_total(db: Session, reader_id: int) -> Decimal:
    val = db.execute(
        text("SELECT COALESCE(debt_total, 0) FROM v_reader_debt WHERE reader_id = :rid"),
        {"rid": reader_id},
    ).scalar_one_or_none()
    return Decimal(str(val)) if val is not None else Decimal("0")


def list_active_loans_for_reader(db: Session, reader_id: int, now_utc: datetime) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT
                li.id,
                li.loan_id,
                li.copy_id,
                bc.title_id,
                bc.barcode,
                t.title,
                l.loan_type,
                li.borrowed_at,
                li.due_at,
                li.renewal_count,
                (li.due_at < :now_utc) AS is_overdue
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN book_copies bc ON bc.id = li.copy_id
            JOIN titles t ON t.id = bc.title_id
            WHERE l.reader_id = :rid
              AND li.status = 'borrowed'
            ORDER BY li.due_at ASC, li.id ASC
            """
        ),
        {"rid": reader_id, "now_utc": now_utc},
    ).mappings().all()
    return [dict(r) for r in rows]


def list_unpaid_fines_for_reader(db: Session, reader_id: int) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT
                f.id,
                f.loan_item_id,
                f.type,
                f.amount,
                COALESCE(SUM(fp.amount) FILTER (WHERE fp.kind = 'payment'), 0) AS paid_amount,
                GREATEST(f.amount - COALESCE(SUM(fp.amount) FILTER (WHERE fp.kind = 'payment'), 0), 0) AS remaining_amount,
                f.status,
                f.created_at
            FROM fines f
            LEFT JOIN fine_payments fp ON fp.fine_id = f.id
            WHERE f.reader_id = :rid
              AND f.status IN ('unpaid', 'partial')
            GROUP BY f.id
            ORDER BY f.created_at ASC, f.id ASC
            """
        ),
        {"rid": reader_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def lock_copies_by_barcodes(db: Session, barcodes_lower: list[str]) -> list[dict]:
    """Lock requested copies in deterministic id ASC order to prevent deadlocks."""
    rows = db.execute(
        text(
            """
            SELECT
                bc.id,
                bc.title_id,
                bc.barcode,
                bc.circulation_type,
                bc.status,
                bc.price,
                t.title
            FROM book_copies bc
            JOIN titles t ON t.id = bc.title_id
            WHERE lower(bc.barcode) = ANY(:codes)
            ORDER BY bc.id ASC
            FOR UPDATE OF bc
            """
        ),
        {"codes": barcodes_lower},
    ).mappings().all()
    return [dict(r) for r in rows]


def get_reservation_by_id_for_update(db: Session, reservation_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT id, reader_id, title_id, assigned_copy_id, status, expires_at
            FROM reservations
            WHERE id = :rid
            FOR UPDATE
            """
        ),
        {"rid": reservation_id},
    ).mappings().first()
    return dict(row) if row else None


def get_ready_reservation_for_copy(db: Session, copy_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT id, reader_id, title_id, assigned_copy_id, status, expires_at
            FROM reservations
            WHERE assigned_copy_id = :cid
              AND status = 'ready'
            ORDER BY id ASC
            LIMIT 1
            FOR UPDATE
            """
        ),
        {"cid": copy_id},
    ).mappings().first()
    return dict(row) if row else None


def compute_next_due_date(db: Session, start_date: date, loan_days: int, card_expiry: date | None) -> date:
    return db.execute(
        text("SELECT fn_next_due_date(:start_date, :loan_days, :card_expiry)"),
        {"start_date": start_date, "loan_days": loan_days, "card_expiry": card_expiry},
    ).scalar_one()


def lock_copy_by_barcode(db: Session, barcode: str) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT
                bc.id,
                bc.title_id,
                bc.barcode,
                bc.circulation_type,
                bc.status,
                bc.price,
                t.title
            FROM book_copies bc
            JOIN titles t ON t.id = bc.title_id
            WHERE lower(bc.barcode) = lower(:barcode)
            LIMIT 1
            FOR UPDATE OF bc
            """
        ),
        {"barcode": barcode.strip()},
    ).mappings().first()
    return dict(row) if row else None


def lock_open_loan_item_for_copy(db: Session, copy_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT
                li.id,
                li.loan_id,
                li.copy_id,
                li.borrowed_at,
                li.due_at,
                li.status,
                li.renewal_count,
                l.reader_id,
                l.loan_type,
                rt.fine_per_day,
                rt.lost_fee
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN readers rd ON rd.id = l.reader_id
            JOIN reader_types rt ON rt.id = rd.reader_type_id
            WHERE li.copy_id = :cid
              AND li.status = 'borrowed'
            LIMIT 1
            FOR UPDATE OF li
            """
        ),
        {"cid": copy_id},
    ).mappings().first()
    return dict(row) if row else None


def get_latest_closed_loan_item_for_copy(db: Session, copy_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT id, status, returned_at
            FROM loan_items
            WHERE copy_id = :cid
              AND status IN ('returned', 'lost')
            ORDER BY returned_at DESC NULLS LAST, id DESC
            LIMIT 1
            """
        ),
        {"cid": copy_id},
    ).mappings().first()
    return dict(row) if row else None


def lock_loan_item_for_update(db: Session, loan_item_id: int) -> dict | None:
    """Acquire locks in strict global order: readers -> book_copies -> loan_items."""
    keys = db.execute(
        text(
            """
            SELECT l.reader_id, li.copy_id
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            WHERE li.id = :item_id
            """
        ),
        {"item_id": loan_item_id},
    ).mappings().first()
    if keys is None:
        return None

    # Enforce global lock hierarchy: readers -> book_copies -> loan_items
    db.execute(text("SELECT id FROM readers WHERE id = :rid FOR UPDATE"), {"rid": keys["reader_id"]})
    db.execute(text("SELECT id FROM book_copies WHERE id = :cid FOR UPDATE"), {"cid": keys["copy_id"]})

    row = db.execute(
        text(
            """
            SELECT
                li.id,
                li.loan_id,
                li.copy_id,
                li.borrowed_at,
                li.due_at,
                li.returned_at,
                li.status,
                li.renewal_count,
                l.reader_id,
                l.loan_type,
                rd.status AS card_status,
                rd.card_expiry,
                rt.max_renewals,
                rt.renew_days,
                rt.lost_fee,
                bc.title_id,
                bc.barcode,
                bc.price,
                bc.status AS copy_status,
                t.title
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN readers rd ON rd.id = l.reader_id
            JOIN reader_types rt ON rt.id = rd.reader_type_id
            JOIN book_copies bc ON bc.id = li.copy_id
            JOIN titles t ON t.id = bc.title_id
            WHERE li.id = :item_id
            FOR UPDATE OF li
            """
        ),
        {"item_id": loan_item_id},
    ).mappings().first()
    return dict(row) if row else None


def has_active_reservation_for_title(db: Session, title_id: int) -> bool:
    cnt = db.execute(
        text(
            """
            SELECT COUNT(*)
            FROM reservations
            WHERE title_id = :tid
              AND status IN ('waiting', 'ready')
            """
        ),
        {"tid": title_id},
    ).scalar_one()
    return int(cnt) > 0
