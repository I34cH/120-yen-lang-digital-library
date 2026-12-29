from datetime import date, datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session

VN_TZ = timezone(timedelta(hours=7))


def insert_copy_status_history(
    db: Session,
    *,
    copy_id: int,
    from_status: str | None,
    to_status: str,
    reason: str,
    changed_by: int,
) -> None:
    db.execute(
        text(
            """
            INSERT INTO copy_status_history (copy_id, from_status, to_status, reason, changed_by)
            VALUES (:copy_id, :from_status, :to_status, :reason, :changed_by)
            """
        ),
        {
            "copy_id": copy_id,
            "from_status": from_status,
            "to_status": to_status,
            "reason": reason,
            "changed_by": changed_by,
        },
    )


def insert_notification_dedup(
    db: Session,
    *,
    reader_id: int,
    notif_type: str,
    ref_id: int,
    message: str,
) -> None:
    db.execute(
        text(
            """
            INSERT INTO notifications (reader_id, type, ref_id, message)
            VALUES (:reader_id, :type, :ref_id, :message)
            ON CONFLICT DO NOTHING
            """
        ),
        {
            "reader_id": reader_id,
            "type": notif_type,
            "ref_id": ref_id,
            "message": message,
        },
    )


def assign_copy_to_next_waiting_reservation(
    db: Session,
    *,
    copy_id: int,
    title_id: int,
    current_copy_status: str,
    circulation_type: str,
    actor_id: int,
    now_utc: datetime,
    reason_prefix: str,
) -> tuple[str, int | None]:
    """Assign a returned/freed lend copy to the first eligible waiting reservation using FOR UPDATE SKIP LOCKED.

    Returns (next_copy_status, assigned_reservation_id).
    """
    today_vn: date = now_utc.astimezone(VN_TZ).date()

    if circulation_type == "lend":
        next_res = db.execute(
            text(
                """
                SELECT
                    r.id,
                    r.reader_id,
                    rt.hold_days,
                    t.title
                FROM reservations r
                JOIN readers rd ON rd.id = r.reader_id
                JOIN reader_types rt ON rt.id = rd.reader_type_id
                JOIN titles t ON t.id = r.title_id
                WHERE r.title_id = :title_id
                  AND r.status = 'waiting'
                  AND rd.status = 'active'
                  AND (rd.card_expiry IS NULL OR rd.card_expiry >= :today_vn)
                ORDER BY r.requested_at ASC, r.id ASC
                LIMIT 1
                FOR UPDATE OF r SKIP LOCKED
                """
            ),
            {"title_id": title_id, "today_vn": today_vn},
        ).mappings().first()

        if next_res is not None:
            exp_date = today_vn + timedelta(days=int(next_res["hold_days"]))
            expires_at = datetime(exp_date.year, exp_date.month, exp_date.day, 17, 0, 0, tzinfo=VN_TZ)
            if expires_at <= now_utc:
                expires_at = now_utc + timedelta(days=int(next_res["hold_days"]))

            db.execute(
                text(
                    """
                    UPDATE reservations
                    SET status = 'ready',
                        assigned_copy_id = :copy_id,
                        ready_at = :ready_at,
                        expires_at = :expires_at
                    WHERE id = :res_id
                    """
                ),
                {
                    "copy_id": copy_id,
                    "ready_at": now_utc,
                    "expires_at": expires_at,
                    "res_id": next_res["id"],
                },
            )
            db.execute(
                text("UPDATE book_copies SET status = 'on_hold' WHERE id = :copy_id"),
                {"copy_id": copy_id},
            )
            insert_copy_status_history(
                db,
                copy_id=copy_id,
                from_status=current_copy_status,
                to_status="on_hold",
                reason=f"{reason_prefix} — gán giữ chỗ #{next_res['id']}",
                changed_by=actor_id,
            )
            insert_notification_dedup(
                db,
                reader_id=next_res["reader_id"],
                notif_type="hold_ready",
                ref_id=next_res["id"],
                message=(
                    f"Tài liệu \"{next_res['title']}\" đã sẵn sàng tại quầy. "
                    f"Vui lòng đến nhận trước ngày {exp_date.strftime('%d/%m/%Y')}."
                ),
            )
            return "on_hold", int(next_res["id"])

    db.execute(
        text("UPDATE book_copies SET status = 'available' WHERE id = :copy_id"),
        {"copy_id": copy_id},
    )
    insert_copy_status_history(
        db,
        copy_id=copy_id,
        from_status=current_copy_status,
        to_status="available",
        reason=reason_prefix,
        changed_by=actor_id,
    )
    return "available", None


def list_reservations(
    db: Session,
    *,
    status: str | None = None,
    q: str | None = None,
    limit: int = 200,
) -> list[dict]:
    clauses = ["1=1"]
    params: dict[str, object] = {"limit": limit}
    if status:
        clauses.append("r.status = :status")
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
                OR t.title ILIKE :pat ESCAPE '\\'
                OR COALESCE(bc.barcode, '') ILIKE :pat ESCAPE '\\'
            )
            """
        )

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            SELECT
                r.id,
                r.reader_id,
                u.full_name AS reader_name,
                rd.card_no,
                rd.student_code,
                r.title_id,
                t.title,
                r.assigned_copy_id,
                bc.barcode AS copy_barcode,
                r.status,
                r.requested_at,
                r.ready_at,
                r.expires_at
            FROM reservations r
            JOIN readers rd ON rd.id = r.reader_id
            JOIN users u ON u.id = rd.user_id
            JOIN titles t ON t.id = r.title_id
            LEFT JOIN book_copies bc ON bc.id = r.assigned_copy_id
            WHERE {where_sql}
            ORDER BY
                CASE r.status
                    WHEN 'ready' THEN 0
                    WHEN 'waiting' THEN 1
                    ELSE 2
                END,
                r.requested_at ASC,
                r.id ASC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return [dict(row) for row in rows]


def get_reservation_snapshot(db: Session, reservation_id: int) -> dict | None:
    """Unlocked metadata read so callers can lock in strict global order: readers -> book_copies -> reservations."""
    row = db.execute(
        text(
            """
            SELECT
                r.id,
                r.reader_id,
                r.title_id,
                r.assigned_copy_id,
                r.status,
                r.requested_at,
                r.ready_at,
                r.expires_at,
                rd.card_no,
                rd.student_code,
                rd.status AS reader_status,
                t.title,
                bc.barcode AS copy_barcode,
                bc.status AS copy_status,
                bc.circulation_type AS copy_circulation_type
            FROM reservations r
            JOIN readers rd ON rd.id = r.reader_id
            JOIN titles t ON t.id = r.title_id
            LEFT JOIN book_copies bc ON bc.id = r.assigned_copy_id
            WHERE r.id = :res_id
            """
        ),
        {"res_id": reservation_id},
    ).mappings().first()
    return dict(row) if row else None


def get_reservation_for_update(db: Session, reservation_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT
                r.id,
                r.reader_id,
                r.title_id,
                r.assigned_copy_id,
                r.status,
                r.requested_at,
                r.ready_at,
                r.expires_at,
                rd.card_no,
                rd.student_code,
                rd.status AS reader_status,
                t.title,
                bc.barcode AS copy_barcode,
                bc.status AS copy_status,
                bc.circulation_type AS copy_circulation_type
            FROM reservations r
            JOIN readers rd ON rd.id = r.reader_id
            JOIN titles t ON t.id = r.title_id
            LEFT JOIN book_copies bc ON bc.id = r.assigned_copy_id
            WHERE r.id = :res_id
            FOR UPDATE OF r
            """
        ),
        {"res_id": reservation_id},
    ).mappings().first()
    return dict(row) if row else None


def lock_reservation_and_copy_in_order(db: Session, reservation_id: int) -> tuple[dict | None, dict | None]:
    """Acquire locks in strict global order: book_copies -> reservations (prevents AB-BA deadlocks)."""
    for _ in range(3):
        snap = get_reservation_snapshot(db, reservation_id)
        if snap is None:
            return None, None
        snap_copy_id = snap["assigned_copy_id"]
        locked_copy: dict | None = None
        if snap_copy_id is not None:
            row = db.execute(
                text(
                    "SELECT id, title_id, status, circulation_type FROM book_copies "
                    "WHERE id = :cid FOR UPDATE"
                ),
                {"cid": snap_copy_id},
            ).mappings().first()
            locked_copy = dict(row) if row else None

        res = get_reservation_for_update(db, reservation_id)
        if res is None:
            return None, None
        if res["assigned_copy_id"] == snap_copy_id:
            return res, locked_copy
        # Copy assignment changed concurrently between unlocked read and lock: release and retry cleanly.
        db.rollback()

    res = get_reservation_for_update(db, reservation_id)
    if res is None:
        return None, None
    return res, None
