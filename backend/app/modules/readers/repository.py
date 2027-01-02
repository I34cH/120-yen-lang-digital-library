from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import text
from sqlalchemy.orm import Session

VN_TZ = timezone(timedelta(hours=7))


def _escape_like(val: str) -> str:
    return val.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def auto_unlock_expired_readers(db: Session, *, reader_id: int | None = None) -> int:
    """Spec M2: automatically unlock cards whose temporary lock period (locked_until) has expired."""
    clauses = ["status = 'locked'", "locked_until IS NOT NULL", "locked_until <= CURRENT_TIMESTAMP"]
    params: dict[str, object] = {}
    if reader_id is not None:
        clauses.append("id = :rid")
        params["rid"] = reader_id
    rows = db.execute(
        text(
            f"""
            SELECT id, card_no
            FROM readers
            WHERE {' AND '.join(clauses)}
            ORDER BY id ASC
            FOR UPDATE SKIP LOCKED
            """
        ),
        params,
    ).mappings().all()
    if not rows:
        return 0

    for row in rows:
        db.execute(
            text("UPDATE readers SET status = 'active', locked_until = NULL WHERE id = :id"),
            {"id": row["id"]},
        )
        insert_reader_status_history(
            db,
            reader_id=int(row["id"]),
            from_status="locked",
            to_status="active",
            action="unlock",
            reason="Tự động mở thẻ khi hết thời hạn khoá",
            old_card_no=row["card_no"],
            new_card_no=row["card_no"],
            changed_by=None,
        )
    return len(rows)


def list_readers(
    db: Session,
    *,
    q: str | None = None,
    status: str | None = None,
    faculty: str | None = None,
    limit: int = 200,
) -> list[dict]:
    clauses = ["1=1"]
    params: dict[str, object] = {"limit": limit}
    if status:
        clauses.append("rd.status = :status")
        params["status"] = status
    if q and q.strip():
        params["pat"] = f"%{_escape_like(q.strip())}%"
        clauses.append(
            """
            (
                u.full_name ILIKE :pat ESCAPE '\\'
                OR COALESCE(u.email, '') ILIKE :pat ESCAPE '\\'
                OR COALESCE(rd.card_no, '') ILIKE :pat ESCAPE '\\'
                OR rd.student_code ILIKE :pat ESCAPE '\\'
            )
            """
        )
    if faculty and faculty.strip():
        params["fac_pat"] = f"%{_escape_like(faculty.strip())}%"
        clauses.append(
            "(COALESCE(f.name, '') ILIKE :fac_pat ESCAPE '\\' OR COALESCE(f.code, '') ILIKE :fac_pat ESCAPE '\\')"
        )

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            SELECT
                rd.id,
                rd.user_id,
                u.full_name,
                COALESCE(u.email, '') AS email,
                rd.student_code,
                rd.card_no,
                rd.status,
                rd.reader_type_id,
                rt.code AS reader_type,
                rd.faculty_id,
                f.name AS faculty_name,
                rd.card_expiry,
                rd.locked_until,
                rd.created_at,
                COALESCE(al.active_loans_count, 0)::INTEGER AS active_loans_count,
                COALESCE(vd.debt_total, 0) AS total_debt
            FROM readers rd
            JOIN users u ON u.id = rd.user_id
            LEFT JOIN reader_types rt ON rt.id = rd.reader_type_id
            LEFT JOIN faculties f ON f.id = rd.faculty_id
            LEFT JOIN v_reader_debt vd ON vd.reader_id = rd.id
            LEFT JOIN (
                SELECT l.reader_id, COUNT(li.id) AS active_loans_count
                FROM loan_items li
                JOIN loans l ON l.id = li.loan_id
                WHERE li.status = 'borrowed'
                GROUP BY l.reader_id
            ) al ON al.reader_id = rd.id
            WHERE {where_sql}
            ORDER BY
                CASE rd.status
                    WHEN 'pending' THEN 0
                    WHEN 'active' THEN 1
                    WHEN 'locked' THEN 2
                    ELSE 3
                END,
                rd.created_at DESC,
                rd.id DESC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows]


def get_reader_by_id(db: Session, reader_id: int, *, for_update: bool = False, no_key: bool = False) -> dict | None:
    # no_key: không đổi cột khoá (card_no...), nên không chặn KEY SHARE của FK (vd. INSERT notifications).
    lock = f"FOR {'NO KEY ' if no_key else ''}UPDATE OF rd" if for_update else ""
    row = db.execute(
        text(
            f"""
            SELECT
                rd.id,
                rd.user_id,
                u.full_name,
                COALESCE(u.email, '') AS email,
                rd.student_code,
                rd.card_no,
                rd.status,
                rd.reader_type_id,
                rt.code AS reader_type,
                COALESCE(rt.card_fee, 0) AS card_fee,
                rd.faculty_id,
                f.name AS faculty_name,
                rd.card_expiry,
                rd.locked_until,
                rd.created_at
            FROM readers rd
            JOIN users u ON u.id = rd.user_id
            LEFT JOIN reader_types rt ON rt.id = rd.reader_type_id
            LEFT JOIN faculties f ON f.id = rd.faculty_id
            WHERE rd.id = :rid
            {lock}
            """
        ),
        {"rid": reader_id},
    ).mappings().first()
    return dict(row) if row else None


def resolve_reader_type(db: Session, *, reader_type_id: int | None, reader_type: str | None) -> dict | None:
    if reader_type_id is not None:
        row = db.execute(
            text("SELECT id, code, name FROM reader_types WHERE id = :id"),
            {"id": reader_type_id},
        ).mappings().first()
        return dict(row) if row else None
    code_or_name = (reader_type or "student").strip()
    row = db.execute(
        text(
            "SELECT id, code, name FROM reader_types "
            "WHERE lower(code) = lower(:q) OR lower(name) = lower(:q) LIMIT 1"
        ),
        {"q": code_or_name},
    ).mappings().first()
    return dict(row) if row else None


def resolve_faculty(
    db: Session,
    *,
    faculty_id: int | None,
    faculty: str | None,
    fallback_faculty_id: int | None = None,
) -> dict | None:
    if faculty_id is not None:
        row = db.execute(
            text("SELECT id, code, name FROM faculties WHERE id = :id"),
            {"id": faculty_id},
        ).mappings().first()
        return dict(row) if row else None
    if faculty and faculty.strip():
        q = faculty.strip()
        row = db.execute(
            text(
                "SELECT id, code, name FROM faculties "
                "WHERE lower(code) = lower(:q) OR lower(name) = lower(:q) "
                "OR fn_normalize_vi_text(name) = fn_normalize_vi_text(:q) "
                "LIMIT 1"
            ),
            {"q": q},
        ).mappings().first()
        return dict(row) if row else None
    if fallback_faculty_id is not None:
        row = db.execute(
            text("SELECT id, code, name FROM faculties WHERE id = :id"),
            {"id": fallback_faculty_id},
        ).mappings().first()
        if row:
            return dict(row)
    row = db.execute(text("SELECT id, code, name FROM faculties ORDER BY id LIMIT 1")).mappings().first()
    return dict(row) if row else None


def insert_reader_status_history(
    db: Session,
    *,
    reader_id: int,
    from_status: str | None,
    to_status: str,
    action: str,
    reason: str | None = None,
    old_card_no: str | None = None,
    new_card_no: str | None = None,
    changed_by: int | None = None,
) -> None:
    db.execute(
        text(
            """
            INSERT INTO reader_status_history
                (reader_id, from_status, to_status, action, reason, old_card_no, new_card_no, changed_by)
            VALUES (:rid, :from_st, :to_st, :action, :reason, :old_card, :new_card, :actor)
            """
        ),
        {
            "rid": reader_id,
            "from_st": from_status,
            "to_st": to_status,
            "action": action,
            "reason": reason,
            "old_card": old_card_no,
            "new_card": new_card_no,
            "actor": changed_by,
        },
    )


def cancel_active_reservations_for_reader(
    db: Session,
    *,
    reader_id: int,
    actor_id: int,
    reason_prefix: str,
    now_utc: datetime,
) -> int | None:
    """Cancel all waiting/ready reservations for a reader being locked or closed, releasing/reassigning any on_hold copy.

    Caller already holds the reader row. Returns None if the holds kept changing while locking.
    """
    today_vn: date = now_utc.astimezone(VN_TZ).date()
    # Thứ tự khoá chung: readers -> book_copies (id tăng dần) -> reservations.
    for _ in range(3):
        copy_ids = db.execute(
            text(
                "SELECT assigned_copy_id FROM reservations "
                "WHERE reader_id = :rid AND status = 'ready' AND assigned_copy_id IS NOT NULL"
            ),
            {"rid": reader_id},
        ).scalars().all()
        savepoint = db.begin_nested()
        copies = {
            row["id"]: dict(row)
            for row in db.execute(
                text(
                    "SELECT id, title_id, status, circulation_type FROM book_copies "
                    "WHERE id = ANY(:ids) ORDER BY id ASC FOR UPDATE"
                ),
                {"ids": list(copy_ids)},
            ).mappings()
        }
        active_holds = db.execute(
            text(
                """
                SELECT r.id, r.title_id, r.assigned_copy_id, r.status, t.title
                FROM reservations r
                JOIN titles t ON t.id = r.title_id
                WHERE r.reader_id = :rid
                  AND r.status IN ('waiting', 'ready')
                ORDER BY r.id ASC
                FOR UPDATE OF r
                """
            ),
            {"rid": reader_id},
        ).mappings().all()
        if all(
            h["assigned_copy_id"] in copies
            for h in active_holds
            if h["status"] == "ready" and h["assigned_copy_id"] is not None
        ):
            savepoint.commit()
            break
        # Một phiếu vừa được gán bản sao chưa khoá: nhả khoá trong savepoint rồi khoá lại đúng thứ tự.
        savepoint.rollback()
    else:
        return None

    for hold in active_holds:
        db.execute(
            text("UPDATE reservations SET status = 'cancelled' WHERE id = :id"),
            {"id": hold["id"]},
        )
        db.execute(
            text(
                """
                INSERT INTO notifications (reader_id, type, ref_id, message)
                VALUES (:rid, 'hold_expired', :ref_id, :msg)
                ON CONFLICT DO NOTHING
                """
            ),
            {
                "rid": reader_id,
                "ref_id": hold["id"],
                "msg": f"Phiếu giữ chỗ cho tài liệu \"{hold['title']}\" đã bị huỷ ({reason_prefix}).",
            },
        )
        if hold["status"] == "ready" and hold["assigned_copy_id"] is not None:
            copy = copies.get(hold["assigned_copy_id"])
            if copy is None or copy["status"] != "on_hold":
                continue

            next_res = None
            if copy["circulation_type"] == "lend":
                next_res = db.execute(
                    text(
                        """
                        SELECT r.id, r.reader_id, rt.hold_days, t.title
                        FROM reservations r
                        JOIN readers rd ON rd.id = r.reader_id
                        JOIN reader_types rt ON rt.id = rd.reader_type_id
                        JOIN titles t ON t.id = r.title_id
                        WHERE r.title_id = :tid
                          AND r.status = 'waiting'
                          AND r.reader_id <> :excluded_rid
                          AND rd.status = 'active'
                          AND (rd.card_expiry IS NULL OR rd.card_expiry >= :today_vn)
                        ORDER BY r.requested_at ASC, r.id ASC
                        LIMIT 1
                        FOR UPDATE OF r SKIP LOCKED
                        """
                    ),
                    {"tid": copy["title_id"], "excluded_rid": reader_id, "today_vn": today_vn},
                ).mappings().first()

            if next_res is not None:
                exp_date = today_vn + timedelta(days=int(next_res["hold_days"]))
                expires_at = datetime(exp_date.year, exp_date.month, exp_date.day, 17, 0, 0, tzinfo=VN_TZ)
                db.execute(
                    text(
                        """
                        UPDATE reservations
                        SET status = 'ready', assigned_copy_id = :cid, ready_at = :now_utc, expires_at = :exp
                        WHERE id = :nid
                        """
                    ),
                    {"cid": copy["id"], "now_utc": now_utc, "exp": expires_at, "nid": next_res["id"]},
                )
                db.execute(
                    text(
                        """
                        INSERT INTO copy_status_history (copy_id, from_status, to_status, reason, changed_by)
                        VALUES (:cid, 'on_hold', 'on_hold', :reason, :actor)
                        """
                    ),
                    {
                        "cid": copy["id"],
                        "reason": f"{reason_prefix} — chuyển giữ chỗ sang #{next_res['id']}",
                        "actor": actor_id,
                    },
                )
                db.execute(
                    text(
                        """
                        INSERT INTO notifications (reader_id, type, ref_id, message)
                        VALUES (:rid, 'hold_ready', :ref_id, :msg)
                        ON CONFLICT DO NOTHING
                        """
                    ),
                    {
                        "rid": next_res["reader_id"],
                        "ref_id": next_res["id"],
                        "msg": (
                            f"Tài liệu \"{next_res['title']}\" đã sẵn sàng tại quầy. "
                            f"Vui lòng đến nhận trước ngày {exp_date.strftime('%d/%m/%Y')}."
                        ),
                    },
                )
            else:
                db.execute(
                    text("UPDATE book_copies SET status = 'available' WHERE id = :cid"),
                    {"cid": copy["id"]},
                )
                db.execute(
                    text(
                        """
                        INSERT INTO copy_status_history (copy_id, from_status, to_status, reason, changed_by)
                        VALUES (:cid, 'on_hold', 'available', :reason, :actor)
                        """
                    ),
                    {
                        "cid": copy["id"],
                        "reason": f"{reason_prefix} — huỷ giữ chỗ #{hold['id']}",
                        "actor": actor_id,
                    },
                )

    return len(active_holds)


def get_reader_debt_total(db: Session, reader_id: int) -> Decimal:
    val = db.execute(
        text("SELECT COALESCE(debt_total, 0) FROM v_reader_debt WHERE reader_id = :rid"),
        {"rid": reader_id},
    ).scalar_one_or_none()
    return Decimal(str(val)) if val is not None else Decimal("0")


def count_active_loans(db: Session, reader_id: int) -> int:
    return int(
        db.execute(
            text(
                """
                SELECT COUNT(li.id)
                FROM loan_items li
                JOIN loans l ON l.id = li.loan_id
                WHERE l.reader_id = :rid AND li.status = 'borrowed'
                """
            ),
            {"rid": reader_id},
        ).scalar_one()
    )


def get_reader_profile_details(db: Session, reader_id: int, now_utc: datetime) -> dict:
    loans = db.execute(
        text(
            """
            SELECT
                li.id,
                li.loan_id,
                bc.title_id,
                t.title,
                bc.barcode,
                l.loan_type,
                li.borrowed_at,
                li.due_at,
                li.returned_at,
                li.status,
                li.return_condition
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN book_copies bc ON bc.id = li.copy_id
            JOIN titles t ON t.id = bc.title_id
            WHERE l.reader_id = :rid
            ORDER BY li.borrowed_at DESC, li.id DESC
            LIMIT 100
            """
        ),
        {"rid": reader_id},
    ).mappings().all()
    active_loans = [dict(r) for r in loans if r["status"] == "borrowed"]
    loan_history = [dict(r) for r in loans if r["status"] != "borrowed"]

    fines = db.execute(
        text(
            """
            SELECT
                f.id,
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
            LEFT JOIN fine_payments fp ON fp.fine_id = f.id
            WHERE f.reader_id = :rid
            GROUP BY f.id
            ORDER BY f.created_at DESC, f.id DESC
            LIMIT 100
            """
        ),
        {"rid": reader_id},
    ).mappings().all()

    reservations = db.execute(
        text(
            """
            SELECT r.id, r.title_id, t.title, r.status, r.requested_at, r.expires_at
            FROM reservations r
            JOIN titles t ON t.id = r.title_id
            WHERE r.reader_id = :rid
            ORDER BY r.requested_at DESC, r.id DESC
            LIMIT 100
            """
        ),
        {"rid": reader_id},
    ).mappings().all()

    status_history = db.execute(
        text(
            """
            SELECT
                h.id,
                h.from_status,
                h.to_status,
                h.action,
                h.reason,
                h.old_card_no,
                h.new_card_no,
                u.full_name AS actor_name,
                h.changed_at
            FROM reader_status_history h
            LEFT JOIN users u ON u.id = h.changed_by
            WHERE h.reader_id = :rid
            ORDER BY h.changed_at DESC, h.id DESC
            LIMIT 100
            """
        ),
        {"rid": reader_id},
    ).mappings().all()

    # B5 reader behavior stats
    top_categories = db.execute(
        text(
            """
            SELECT c.name, COUNT(*)::INTEGER AS count
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN book_copies bc ON bc.id = li.copy_id
            JOIN titles t ON t.id = bc.title_id
            JOIN categories c ON c.id = t.category_id
            WHERE l.reader_id = :rid
            GROUP BY c.id, c.name
            ORDER BY count DESC, c.name ASC
            LIMIT 5
            """
        ),
        {"rid": reader_id},
    ).mappings().all()

    late_stats = db.execute(
        text(
            """
            SELECT
                COUNT(*)::INTEGER AS late_count,
                COALESCE(
                    ROUND(
                        AVG(
                            GREATEST(
                                EXTRACT(EPOCH FROM (COALESCE(li.returned_at, :now_utc) - li.due_at)) / 86400.0,
                                1.0
                            )
                        )::NUMERIC,
                        1
                    ),
                    0
                ) AS avg_late_days
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            WHERE l.reader_id = :rid
              AND (
                  (li.returned_at IS NOT NULL AND li.returned_at > li.due_at)
                  OR (li.status = 'borrowed' AND li.due_at < :now_utc)
              )
            """
        ),
        {"rid": reader_id, "now_utc": now_utc},
    ).mappings().one()

    total_fines = db.execute(
        text(
            "SELECT COALESCE(SUM(amount), 0) FROM fines WHERE reader_id = :rid AND status <> 'waived'"
        ),
        {"rid": reader_id},
    ).scalar_one()

    return {
        "active_loans": active_loans,
        "loan_history": loan_history,
        "fines": [dict(f) for f in fines],
        "reservations": [dict(r) for r in reservations],
        "status_history": [dict(h) for h in status_history],
        "behavior": {
            "top_categories": [dict(c) for c in top_categories],
            "late_count": int(late_stats["late_count"]),
            "avg_late_days": float(late_stats["avg_late_days"]),
            "total_fines": float(total_fines),
        },
    }
