from datetime import date, datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session

VN_TZ = timezone(timedelta(hours=7))
MAX_BIGINT = 9_223_372_036_854_775_807


def _escape_like(val: str) -> str:
    return val.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _list_options(db: Session, table: str) -> list[dict]:
    assert table in {"faculties", "categories", "reader_types"}
    rows = db.execute(text(f"SELECT id, name FROM {table} ORDER BY name ASC, id ASC")).mappings().all()
    return [{"id": int(r["id"]), "name": r["name"]} for r in rows]


def _date_bounds_vn(date_from: date | None, date_to: date | None) -> tuple[datetime | None, datetime | None]:
    dt_from = datetime(date_from.year, date_from.month, date_from.day, 0, 0, 0, tzinfo=VN_TZ) if date_from else None
    if date_to:
        nxt = date_to + timedelta(days=1)
        dt_to = datetime(nxt.year, nxt.month, nxt.day, 0, 0, 0, tzinfo=VN_TZ)
    else:
        dt_to = None
    return dt_from, dt_to


# ---------------------------------------------------------------------
# S1: Today's Backoffice Overview Dashboard (multiple COUNT ... FILTER)
# ---------------------------------------------------------------------
def get_dashboard(db: Session, now_utc: datetime) -> dict:
    today_vn = now_utc.astimezone(VN_TZ).date()
    day_start = datetime(today_vn.year, today_vn.month, today_vn.day, 0, 0, 0, tzinfo=VN_TZ)
    day_end = day_start + timedelta(days=1)

    loan_kpis = db.execute(
        text(
            """
            SELECT
                COUNT(*) FILTER (WHERE status = 'borrowed')::INTEGER AS active_loans,
                COUNT(*) FILTER (WHERE borrowed_at >= :day_start AND borrowed_at < :day_end)::INTEGER AS loans_today,
                COUNT(*) FILTER (WHERE status = 'returned' AND returned_at >= :day_start AND returned_at < :day_end)::INTEGER AS returns_today,
                COUNT(*) FILTER (WHERE status = 'borrowed' AND due_at < :now_utc)::INTEGER AS overdue_items
            FROM loan_items
            """
        ),
        {"day_start": day_start, "day_end": day_end, "now_utc": now_utc},
    ).mappings().one()

    unpaid_total = db.execute(
        text("SELECT COALESCE(SUM(debt_total), 0) FROM v_reader_debt")
    ).scalar_one()

    hold_kpis = db.execute(
        text(
            """
            SELECT
                COUNT(*) FILTER (WHERE status = 'ready')::INTEGER AS ready_holds,
                COUNT(*) FILTER (WHERE status = 'waiting')::INTEGER AS waiting_holds
            FROM reservations
            """
        )
    ).mappings().one()

    pending_readers = db.execute(
        text("SELECT COUNT(*)::INTEGER FROM readers WHERE status = 'pending'")
    ).scalar_one()

    new_requests = db.execute(
        text("SELECT COUNT(*)::INTEGER FROM purchase_requests WHERE status = 'new'")
    ).scalar_one()

    quality_kpis = db.execute(
        text(
            """
            SELECT
                COALESCE(ROUND(AVG(completeness_score), 1), 0) AS avg_quality_score,
                COUNT(*) FILTER (WHERE completeness_score < 100)::INTEGER AS incomplete_titles
            FROM v_title_quality
            """
        )
    ).mappings().one()

    return {
        "active_loans": int(loan_kpis["active_loans"]),
        "loans_today": int(loan_kpis["loans_today"]),
        "returns_today": int(loan_kpis["returns_today"]),
        "overdue_items": int(loan_kpis["overdue_items"]),
        "unpaid_fines_total": float(unpaid_total),
        "ready_holds": int(hold_kpis["ready_holds"]),
        "waiting_holds": int(hold_kpis["waiting_holds"]),
        "pending_readers": int(pending_readers),
        "new_purchase_requests": int(new_requests),
        "avg_quality_score": float(quality_kpis["avg_quality_score"]),
        "incomplete_titles": int(quality_kpis["incomplete_titles"]),
    }


# ---------------------------------------------------------------------
# S2: Loans by Month x DocType x Faculty (date_trunc + JOIN 5 tables)
# ---------------------------------------------------------------------
def get_loans_summary(
    db: Session,
    *,
    year: int | None = None,
    doc_type: str | None = None,
    faculty_id: int | None = None,
) -> dict:
    clauses = ["1=1"]
    params: dict[str, object] = {}
    if year is not None:
        clauses.append("li.borrowed_at >= :yr_start AND li.borrowed_at < :yr_end")
        params["yr_start"] = datetime(year, 1, 1, 0, 0, 0, tzinfo=VN_TZ)
        params["yr_end"] = datetime(year + 1, 1, 1, 0, 0, 0, tzinfo=VN_TZ)
    if doc_type:
        clauses.append("t.doc_type = :doc_type")
        params["doc_type"] = doc_type
    if faculty_id is not None:
        clauses.append("rd.faculty_id = :fid")
        params["fid"] = faculty_id

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            SELECT
                to_char(date_trunc('month', li.borrowed_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM') AS month,
                t.doc_type,
                f.name AS faculty_name,
                COUNT(li.id)::INTEGER AS loan_count
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            JOIN book_copies bc ON bc.id = li.copy_id
            JOIN titles t ON t.id = bc.title_id
            JOIN readers rd ON rd.id = l.reader_id
            LEFT JOIN faculties f ON f.id = rd.faculty_id
            WHERE {where_sql}
            GROUP BY 1, 2, 3
            ORDER BY 1 DESC, loan_count DESC, 2 ASC, 3 ASC
            """
        ),
        params,
    ).mappings().all()

    items = [dict(r) for r in rows]
    return {
        "items": items,
        "total_loans": sum(int(i["loan_count"]) for i in items),
        "faculties": _list_options(db, "faculties"),
    }


# ---------------------------------------------------------------------
# S3: Overdue Loans + Reader Debt (uses partial index idx_loan_items_due_at_borrowed)
# ---------------------------------------------------------------------
def get_overdue_debt(
    db: Session,
    *,
    faculty_id: int | None = None,
    min_days_late: int | None = None,
    page: int = 1,
    page_size: int = 10,
    now_utc: datetime,
) -> dict:
    clauses = ["li.status = 'borrowed'", "li.due_at < :now_utc"]
    params: dict[str, object] = {
        "now_utc": now_utc,
        "limit": page_size,
        "offset": (page - 1) * page_size,
    }
    if faculty_id is not None:
        clauses.append("rd.faculty_id = :fid")
        params["fid"] = faculty_id
    if min_days_late is not None:
        if min_days_late > 1:
            clauses.append("li.due_at <= :min_due_cutoff")
            params["min_due_cutoff"] = now_utc - timedelta(days=min_days_late)
        clauses.append("GREATEST(1, FLOOR(EXTRACT(EPOCH FROM (:now_utc - li.due_at)) / 86400.0))::INTEGER >= :min_days")
        params["min_days"] = min_days_late

    where_sql = " AND ".join(clauses)
    total = int(
        db.execute(
            text(
                f"""
                SELECT COUNT(*)::INTEGER
                FROM loan_items li
                JOIN loans l ON l.id = li.loan_id
                JOIN readers rd ON rd.id = l.reader_id
                WHERE {where_sql}
                """
            ),
            params,
        ).scalar_one()
    )

    rows = db.execute(
        text(
            f"""
            WITH paged AS (
                SELECT
                    li.id AS loan_item_id,
                    l.reader_id,
                    rd.card_no,
                    u.full_name AS reader_name,
                    f.name AS faculty_name,
                    t.title,
                    bc.barcode,
                    li.due_at,
                    GREATEST(1, FLOOR(EXTRACT(EPOCH FROM (:now_utc - li.due_at)) / 86400.0))::INTEGER AS days_overdue
                FROM loan_items li
                JOIN loans l ON l.id = li.loan_id
                JOIN readers rd ON rd.id = l.reader_id
                JOIN users u ON u.id = rd.user_id
                LEFT JOIN faculties f ON f.id = rd.faculty_id
                JOIN book_copies bc ON bc.id = li.copy_id
                JOIN titles t ON t.id = bc.title_id
                WHERE {where_sql}
                ORDER BY li.due_at ASC, li.id ASC
                LIMIT :limit OFFSET :offset
            )
            SELECT
                p.loan_item_id,
                p.card_no,
                p.reader_name,
                p.faculty_name,
                p.title,
                p.barcode,
                p.due_at,
                p.days_overdue,
                COALESCE(vd.debt_total, 0) AS reader_debt
            FROM paged p
            LEFT JOIN LATERAL (
                SELECT
                    GREATEST(
                        COALESCE(SUM(fi.amount) FILTER (WHERE fi.status <> 'waived'), 0)
                        - COALESCE((
                            SELECT SUM(fp.amount)
                            FROM fine_payments fp
                            JOIN fines fi2 ON fi2.id = fp.fine_id
                            WHERE fi2.reader_id = p.reader_id AND fp.kind = 'payment'
                        ), 0),
                        0
                    )::NUMERIC(12, 2) AS debt_total
                FROM fines fi
                WHERE fi.reader_id = p.reader_id
            ) vd ON TRUE
            ORDER BY p.due_at ASC, p.loan_item_id ASC
            """
        ),
        params,
    ).mappings().all()

    return {
        "items": [
            {
                "loan_item_id": int(r["loan_item_id"]),
                "card_no": r["card_no"],
                "reader_name": r["reader_name"],
                "faculty_name": r["faculty_name"],
                "title": r["title"],
                "barcode": r["barcode"],
                "due_at": r["due_at"],
                "days_overdue": int(r["days_overdue"]),
                "reader_debt": float(r["reader_debt"]),
            }
            for r in rows
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "faculties": _list_options(db, "faculties"),
    }


# ---------------------------------------------------------------------
# S4: Top Borrowed Titles per Category (RANK() OVER PARTITION BY category_id)
# ---------------------------------------------------------------------
def get_top_titles(
    db: Session,
    *,
    category_id: int | None = None,
    doc_type: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    top_n: int = 5,
) -> dict:
    clauses = ["t.category_id IS NOT NULL"]
    params: dict[str, object] = {"top_n": top_n}
    dt_from, dt_to = _date_bounds_vn(date_from, date_to)
    if category_id is not None:
        clauses.append("t.category_id = :cat_id")
        params["cat_id"] = category_id
    if doc_type:
        clauses.append("t.doc_type = :doc_type")
        params["doc_type"] = doc_type
    if dt_from is not None:
        clauses.append("li.borrowed_at >= :dt_from")
        params["dt_from"] = dt_from
    if dt_to is not None:
        clauses.append("li.borrowed_at < :dt_to")
        params["dt_to"] = dt_to

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            WITH title_loans AS (
                SELECT
                    t.category_id,
                    c.name AS category_name,
                    t.id AS title_id,
                    t.call_number,
                    t.title,
                    t.doc_type,
                    COUNT(li.id)::INTEGER AS loan_count
                FROM loan_items li
                JOIN book_copies bc ON bc.id = li.copy_id
                JOIN titles t ON t.id = bc.title_id
                JOIN categories c ON c.id = t.category_id
                WHERE {where_sql}
                GROUP BY t.category_id, c.name, t.id, t.call_number, t.title, t.doc_type
            ),
            ranked AS (
                SELECT
                    *,
                    RANK() OVER (PARTITION BY category_id ORDER BY loan_count DESC, title_id ASC)::INTEGER AS rank_in_category
                FROM title_loans
            )
            SELECT
                category_id, category_name, rank_in_category, title_id,
                call_number, title, doc_type, loan_count
            FROM ranked
            WHERE rank_in_category <= :top_n
            ORDER BY category_name ASC, rank_in_category ASC, loan_count DESC, title_id ASC
            """
        ),
        params,
    ).mappings().all()

    return {
        "items": [dict(r) for r in rows],
        "categories": _list_options(db, "categories"),
    }


# ---------------------------------------------------------------------
# S5: Inventory Status by Shelf and Copy Status (GROUP BY + FILTER)
# ---------------------------------------------------------------------
def get_inventory_status(
    db: Session,
    *,
    shelf_code: str | None = None,
    circulation_type: str | None = None,
) -> dict:
    shelf_clauses = ["1=1"]
    copy_join_extra = ""
    params: dict[str, object] = {}
    if shelf_code and shelf_code.strip():
        params["shelf_pat"] = f"%{_escape_like(shelf_code.strip())}%"
        shelf_clauses.append("(s.code ILIKE :shelf_pat ESCAPE '\\' OR s.location ILIKE :shelf_pat ESCAPE '\\')")
    if circulation_type:
        copy_join_extra = " AND bc.circulation_type = :circ"
        params["circ"] = circulation_type

    where_sql = " AND ".join(shelf_clauses)
    rows = db.execute(
        text(
            f"""
            SELECT
                s.id AS shelf_id,
                s.code AS shelf_code,
                s.location,
                COUNT(bc.id) FILTER (WHERE bc.status = 'available')::INTEGER AS available,
                COUNT(bc.id) FILTER (WHERE bc.status = 'on_loan')::INTEGER AS on_loan,
                COUNT(bc.id) FILTER (WHERE bc.status = 'on_hold')::INTEGER AS on_hold,
                COUNT(bc.id) FILTER (WHERE bc.status = 'in_repair')::INTEGER AS in_repair,
                COUNT(bc.id) FILTER (WHERE bc.status = 'lost')::INTEGER AS lost,
                COUNT(bc.id) FILTER (WHERE bc.status = 'withdrawn')::INTEGER AS withdrawn,
                COUNT(bc.id)::INTEGER AS total
            FROM shelves s
            LEFT JOIN book_copies bc ON bc.shelf_id = s.id {copy_join_extra}
            WHERE {where_sql}
            GROUP BY s.id, s.code, s.location
            ORDER BY s.code ASC
            """
        ),
        params,
    ).mappings().all()

    items = [dict(r) for r in rows]
    summary = {
        k: sum(int(r[k]) for r in items)
        for k in ("available", "on_loan", "on_hold", "in_repair", "lost", "withdrawn", "total")
    }
    return {"items": items, "summary": summary}


# ---------------------------------------------------------------------
# S6: Dormant Titles Not Borrowed in N Years (NOT EXISTS)
# ---------------------------------------------------------------------
def get_dormant_titles(
    db: Session,
    *,
    years: int = 2,
    doc_type: str | None = None,
    category_id: int | None = None,
    page: int = 1,
    page_size: int = 10,
    now_utc: datetime,
) -> dict:
    cutoff = now_utc - timedelta(days=years * 365)
    clauses = [
        "EXISTS (SELECT 1 FROM book_copies bc_act WHERE bc_act.title_id = t.id AND bc_act.status <> 'withdrawn')",
        """NOT EXISTS (
            SELECT 1
            FROM loan_items li
            JOIN book_copies bc2 ON bc2.id = li.copy_id
            WHERE bc2.title_id = t.id
              AND li.borrowed_at >= :cutoff
        )""",
    ]
    params: dict[str, object] = {
        "cutoff": cutoff,
        "limit": page_size,
        "offset": (page - 1) * page_size,
    }
    if doc_type:
        clauses.append("t.doc_type = :doc_type")
        params["doc_type"] = doc_type
    if category_id is not None:
        clauses.append("t.category_id = :cat_id")
        params["cat_id"] = category_id

    where_sql = " AND ".join(clauses)
    total = int(
        db.execute(text(f"SELECT COUNT(*)::INTEGER FROM titles t WHERE {where_sql}"), params).scalar_one()
    )

    rows = db.execute(
        text(
            f"""
            SELECT
                t.id AS title_id,
                t.call_number,
                t.title,
                t.doc_type,
                c.name AS category_name,
                t.pub_year,
                (
                    SELECT COUNT(*)::INTEGER
                    FROM book_copies bc_c
                    WHERE bc_c.title_id = t.id AND bc_c.status <> 'withdrawn'
                ) AS copy_count,
                (
                    SELECT MAX(li_last.borrowed_at)
                    FROM loan_items li_last
                    JOIN book_copies bc_l ON bc_l.id = li_last.copy_id
                    WHERE bc_l.title_id = t.id
                ) AS last_borrowed_at,
                COALESCE(
                    ARRAY(
                        SELECT DISTINCT s.code
                        FROM book_copies bc_s
                        JOIN shelves s ON s.id = bc_s.shelf_id
                        WHERE bc_s.title_id = t.id AND bc_s.status <> 'withdrawn'
                        ORDER BY s.code
                    ),
                    ARRAY[]::TEXT[]
                ) AS shelves
            FROM titles t
            LEFT JOIN categories c ON c.id = t.category_id
            WHERE {where_sql}
            ORDER BY last_borrowed_at ASC NULLS FIRST, t.pub_year ASC NULLS LAST, t.id ASC
            LIMIT :limit OFFSET :offset
            """
        ),
        params,
    ).mappings().all()

    return {
        "items": [dict(r) for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "categories": _list_options(db, "categories"),
    }


# ---------------------------------------------------------------------
# S7: High-Demand Titles (Multi-step CTE)
# ---------------------------------------------------------------------
def get_high_demand(
    db: Session,
    *,
    doc_type: str | None = None,
    category_id: int | None = None,
    min_ratio: float | None = None,
    limit: int = 20,
) -> dict:
    clauses = ["(d.loan_count + d.waiting_count + d.view_count) > 0"]
    params: dict[str, object] = {"limit": limit}
    if doc_type:
        clauses.append("d.doc_type = :doc_type")
        params["doc_type"] = doc_type
    if category_id is not None:
        clauses.append("d.category_id = :cat_id")
        params["cat_id"] = category_id
    if min_ratio is not None:
        clauses.append("d.demand_ratio >= :min_ratio")
        params["min_ratio"] = min_ratio

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            WITH copy_counts AS (
                SELECT title_id, COUNT(*)::INTEGER AS copy_count
                FROM book_copies
                WHERE status <> 'withdrawn'
                GROUP BY title_id
            ),
            loan_counts AS (
                SELECT bc.title_id, COUNT(li.id)::INTEGER AS loan_count
                FROM loan_items li
                JOIN book_copies bc ON bc.id = li.copy_id
                GROUP BY bc.title_id
            ),
            waiting_counts AS (
                SELECT title_id, COUNT(*)::INTEGER AS waiting_count
                FROM reservations
                WHERE status IN ('waiting', 'ready')
                GROUP BY title_id
            ),
            view_counts AS (
                SELECT title_id, COUNT(*)::INTEGER AS view_count
                FROM title_views
                GROUP BY title_id
            ),
            demand AS (
                SELECT
                    t.id AS title_id,
                    t.call_number,
                    t.title,
                    t.doc_type,
                    t.category_id,
                    c.name AS category_name,
                    COALESCE(lc.loan_count, 0)::INTEGER AS loan_count,
                    COALESCE(wc.waiting_count, 0)::INTEGER AS waiting_count,
                    COALESCE(vc.view_count, 0)::INTEGER AS view_count,
                    COALESCE(cc.copy_count, 0)::INTEGER AS copy_count,
                    ROUND(
                        (COALESCE(lc.loan_count, 0) + COALESCE(wc.waiting_count, 0) + COALESCE(vc.view_count, 0))::NUMERIC
                        / GREATEST(COALESCE(cc.copy_count, 0), 1),
                        2
                    ) AS demand_ratio
                FROM titles t
                LEFT JOIN categories c ON c.id = t.category_id
                LEFT JOIN copy_counts cc ON cc.title_id = t.id
                LEFT JOIN loan_counts lc ON lc.title_id = t.id
                LEFT JOIN waiting_counts wc ON wc.title_id = t.id
                LEFT JOIN view_counts vc ON vc.title_id = t.id
            )
            SELECT
                title_id, call_number, title, doc_type, category_name,
                loan_count, waiting_count, view_count, copy_count, demand_ratio
            FROM demand d
            WHERE {where_sql}
            ORDER BY d.demand_ratio DESC, d.loan_count DESC, d.title_id ASC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()

    return {
        "items": [
            {
                **dict(r),
                "demand_ratio": float(r["demand_ratio"]),
            }
            for r in rows
        ],
        "categories": _list_options(db, "categories"),
    }


# ---------------------------------------------------------------------
# B1: Top Search Keywords Compared to Previous Period (GROUP BY + LAG())
# ---------------------------------------------------------------------
def get_top_keywords(
    db: Session,
    *,
    period: str = "month",
    limit: int = 20,
    now_utc: datetime,
) -> dict:
    assert period in {"week", "month"}
    today_vn = now_utc.astimezone(VN_TZ).date()
    if period == "week":
        monday = today_vn - timedelta(days=today_vn.weekday())
        cur_start = datetime(monday.year, monday.month, monday.day, 0, 0, 0, tzinfo=VN_TZ)
        prev_start = cur_start - timedelta(days=7)
        next_start = cur_start + timedelta(days=7)
        interval_expr = "INTERVAL '7 days'"
    else:
        if today_vn.month == 1:
            prev_start = datetime(today_vn.year - 1, 12, 1, 0, 0, 0, tzinfo=VN_TZ)
        else:
            prev_start = datetime(today_vn.year, today_vn.month - 1, 1, 0, 0, 0, tzinfo=VN_TZ)
        if today_vn.month == 12:
            next_start = datetime(today_vn.year + 1, 1, 1, 0, 0, 0, tzinfo=VN_TZ)
        else:
            next_start = datetime(today_vn.year, today_vn.month + 1, 1, 0, 0, 0, tzinfo=VN_TZ)
        interval_expr = "INTERVAL '1 month'"

    rows = db.execute(
        text(
            f"""
            WITH target_period AS (
                SELECT date_trunc(:period, :now_utc AT TIME ZONE 'Asia/Ho_Chi_Minh') AS cur_bucket
            ),
            period_agg AS (
                SELECT
                    fn_normalize_vi_text(sl.query_text) AS norm_q,
                    MIN(trim(sl.query_text)) AS sample_q,
                    date_trunc(:period, sl.searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh') AS bucket,
                    COUNT(*)::INTEGER AS search_count,
                    ROUND(AVG(sl.result_count)::NUMERIC, 1) AS avg_results
                FROM search_logs sl
                WHERE sl.searched_at >= :prev_start
                  AND sl.searched_at < :next_start
                GROUP BY 1, 3
            ),
            with_lag AS (
                SELECT
                    pa.*,
                    LAG(pa.search_count) OVER (PARTITION BY pa.norm_q ORDER BY pa.bucket) AS lag_count,
                    LAG(pa.bucket) OVER (PARTITION BY pa.norm_q ORDER BY pa.bucket) AS lag_bucket
                FROM period_agg pa
            )
            SELECT
                wl.sample_q AS query_text,
                wl.search_count,
                CASE
                    WHEN wl.lag_bucket = (tp.cur_bucket - {interval_expr}) THEN COALESCE(wl.lag_count, 0)
                    ELSE 0
                END::INTEGER AS prev_count,
                wl.avg_results
            FROM with_lag wl
            CROSS JOIN target_period tp
            WHERE wl.bucket = tp.cur_bucket
            ORDER BY wl.search_count DESC, wl.sample_q ASC
            LIMIT :limit
            """
        ),
        {
            "period": period,
            "now_utc": now_utc,
            "prev_start": prev_start,
            "next_start": next_start,
            "limit": limit,
        },
    ).mappings().all()

    items: list[dict] = []
    for r in rows:
        cur = int(r["search_count"])
        prev = int(r["prev_count"])
        delta_pct = round(((cur - prev) / prev) * 100.0, 1) if prev > 0 else None
        items.append(
            {
                "query_text": r["query_text"],
                "search_count": cur,
                "prev_count": prev,
                "delta_pct": delta_pct,
                "avg_results": float(r["avg_results"]),
            }
        )
    return {"period": period, "items": items}


# ---------------------------------------------------------------------
# B2: Zero-Result Search Keywords (uses idx_search_logs_searched_at)
# ---------------------------------------------------------------------
def get_zero_result_keywords(
    db: Session,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    min_count: int = 1,
    limit: int = 20,
) -> dict:
    clauses = ["sl.result_count = 0"]
    params: dict[str, object] = {"min_count": min_count, "limit": limit}
    dt_from, dt_to = _date_bounds_vn(date_from, date_to)
    if dt_from is not None:
        clauses.append("sl.searched_at >= :dt_from")
        params["dt_from"] = dt_from
    if dt_to is not None:
        clauses.append("sl.searched_at < :dt_to")
        params["dt_to"] = dt_to

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            WITH grouped AS (
                SELECT
                    fn_normalize_vi_text(sl.query_text) AS norm_q,
                    MIN(trim(sl.query_text)) AS query_text,
                    COUNT(*)::INTEGER AS search_count,
                    MAX(sl.searched_at) AS last_searched_at
                FROM search_logs sl
                WHERE {where_sql}
                GROUP BY fn_normalize_vi_text(sl.query_text)
                HAVING COUNT(*) >= :min_count
            )
            SELECT
                g.query_text,
                g.search_count,
                g.last_searched_at,
                EXISTS (
                    SELECT 1
                    FROM purchase_requests pr
                    WHERE pr.status IN ('new', 'approved', 'ordered')
                      AND fn_normalize_vi_text(pr.requested_title) = g.norm_q
                ) AS has_purchase_request
            FROM grouped g
            ORDER BY g.search_count DESC, g.last_searched_at DESC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return {"items": [dict(r) for r in rows]}


# ---------------------------------------------------------------------
# B3: Category Interest by Faculty / Reader Type (CTE + UNION ALL)
# ---------------------------------------------------------------------
def get_category_interest(
    db: Session,
    *,
    faculty_id: int | None = None,
    reader_type_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> dict:
    dt_from, dt_to = _date_bounds_vn(date_from, date_to)
    params: dict[str, object] = {}
    loan_clauses = ["t.category_id IS NOT NULL"]
    view_clauses = ["t.category_id IS NOT NULL"]
    search_clauses = [
        "jsonb_typeof(sl.filters) = 'object'",
        "sl.filters ? 'category_id'",
        "(sl.filters->>'category_id') ~ '^[0-9]{1,18}$'",
    ]
    outer_clauses = ["1=1"]

    if dt_from is not None:
        params["dt_from"] = dt_from
        loan_clauses.append("li.borrowed_at >= :dt_from")
        view_clauses.append("tv.viewed_at >= :dt_from")
        search_clauses.append("sl.searched_at >= :dt_from")
    if dt_to is not None:
        params["dt_to"] = dt_to
        loan_clauses.append("li.borrowed_at < :dt_to")
        view_clauses.append("tv.viewed_at < :dt_to")
        search_clauses.append("sl.searched_at < :dt_to")
    if faculty_id is not None:
        params["fid"] = faculty_id
        outer_clauses.append("i.faculty_id = :fid")
    if reader_type_id is not None:
        params["rt_id"] = reader_type_id
        outer_clauses.append("i.reader_type_id = :rt_id")

    rows = db.execute(
        text(
            f"""
            WITH interactions AS (
                SELECT
                    t.category_id,
                    rd.faculty_id,
                    rd.reader_type_id,
                    0::INTEGER AS is_search,
                    0::INTEGER AS is_view,
                    1::INTEGER AS is_loan
                FROM loan_items li
                JOIN loans l ON l.id = li.loan_id
                JOIN book_copies bc ON bc.id = li.copy_id
                JOIN titles t ON t.id = bc.title_id
                JOIN readers rd ON rd.id = l.reader_id
                WHERE {' AND '.join(loan_clauses)}

                UNION ALL

                SELECT
                    t.category_id,
                    rd.faculty_id,
                    rd.reader_type_id,
                    0::INTEGER AS is_search,
                    1::INTEGER AS is_view,
                    0::INTEGER AS is_loan
                FROM title_views tv
                JOIN titles t ON t.id = tv.title_id
                LEFT JOIN readers rd ON rd.user_id = tv.user_id
                WHERE {' AND '.join(view_clauses)}

                UNION ALL

                SELECT
                    CASE
                        WHEN jsonb_typeof(sl.filters) = 'object'
                         AND (sl.filters->>'category_id') ~ '^[0-9]{{1,18}}$'
                        THEN (sl.filters->>'category_id')::BIGINT
                    END AS category_id,
                    rd.faculty_id,
                    rd.reader_type_id,
                    1::INTEGER AS is_search,
                    0::INTEGER AS is_view,
                    0::INTEGER AS is_loan
                FROM search_logs sl
                LEFT JOIN readers rd ON rd.id = sl.reader_id
                WHERE {' AND '.join(search_clauses)}
            )
            SELECT
                i.category_id,
                c.name AS category_name,
                f.name AS faculty_name,
                rt.name AS reader_type_name,
                SUM(i.is_search)::INTEGER AS search_count,
                SUM(i.is_view)::INTEGER AS view_count,
                SUM(i.is_loan)::INTEGER AS loan_count,
                COUNT(*)::INTEGER AS total_interactions
            FROM interactions i
            JOIN categories c ON c.id = i.category_id
            LEFT JOIN faculties f ON f.id = i.faculty_id
            LEFT JOIN reader_types rt ON rt.id = i.reader_type_id
            WHERE {' AND '.join(outer_clauses)}
            GROUP BY i.category_id, c.name, f.name, rt.name
            ORDER BY total_interactions DESC, c.name ASC
            LIMIT 100
            """
        ),
        params,
    ).mappings().all()

    return {
        "items": [dict(r) for r in rows],
        "faculties": _list_options(db, "faculties"),
        "reader_types": _list_options(db, "reader_types"),
    }


# ---------------------------------------------------------------------
# B4: Peak Hours Heatmap (EXTRACT(DOW / HOUR))
# ---------------------------------------------------------------------
def get_peak_hours(
    db: Session,
    *,
    metric: str = "all",
    date_from: date | None = None,
    date_to: date | None = None,
) -> dict:
    assert metric in {"all", "loans", "searches"}
    dt_from, dt_to = _date_bounds_vn(date_from, date_to)
    params: dict[str, object] = {}
    loan_clauses = ["1=1"]
    search_clauses = ["1=1"]
    if dt_from is not None:
        params["dt_from"] = dt_from
        loan_clauses.append("li.borrowed_at >= :dt_from")
        search_clauses.append("sl.searched_at >= :dt_from")
    if dt_to is not None:
        params["dt_to"] = dt_to
        loan_clauses.append("li.borrowed_at < :dt_to")
        search_clauses.append("sl.searched_at < :dt_to")

    branches: list[str] = []
    if metric in {"all", "loans"}:
        branches.append(
            f"""
            SELECT
                EXTRACT(DOW FROM (li.borrowed_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::INTEGER AS dow,
                EXTRACT(HOUR FROM (li.borrowed_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::INTEGER AS hour,
                1::INTEGER AS is_loan,
                0::INTEGER AS is_search
            FROM loan_items li
            WHERE {' AND '.join(loan_clauses)}
            """
        )
    if metric in {"all", "searches"}:
        branches.append(
            f"""
            SELECT
                EXTRACT(DOW FROM (sl.searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::INTEGER AS dow,
                EXTRACT(HOUR FROM (sl.searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::INTEGER AS hour,
                0::INTEGER AS is_loan,
                1::INTEGER AS is_search
            FROM search_logs sl
            WHERE {' AND '.join(search_clauses)}
            """
        )

    union_sql = "\nUNION ALL\n".join(branches)
    rows = db.execute(
        text(
            f"""
            WITH events AS (
                {union_sql}
            )
            SELECT
                dow,
                hour,
                SUM(is_loan)::INTEGER AS loan_count,
                SUM(is_search)::INTEGER AS search_count,
                COUNT(*)::INTEGER AS total_count
            FROM events
            GROUP BY dow, hour
            ORDER BY dow ASC, hour ASC
            """
        ),
        params,
    ).mappings().all()

    return {"items": [dict(r) for r in rows]}


# ---------------------------------------------------------------------
# B5: Individual Reader Behavior (RANK() OVER PARTITION BY reader_id)
# ---------------------------------------------------------------------
def get_reader_behavior(db: Session, *, q: str, now_utc: datetime) -> dict | None:
    clean = q.strip()
    if not clean:
        return None
    rid_int = int(clean) if (clean.isascii() and clean.isdigit()) else None
    if rid_int is not None and not (1 <= rid_int <= MAX_BIGINT):
        rid_int = None
    params: dict[str, object] = {"q": clean}
    match_sql = "(rd.card_no IS NOT NULL AND lower(rd.card_no) = lower(:q)) OR lower(rd.student_code) = lower(:q)"
    if rid_int is not None:
        match_sql += " OR rd.id = :rid_int"
        params["rid_int"] = rid_int
    reader = db.execute(
        text(
            f"""
            SELECT
                rd.id,
                rd.card_no,
                rd.student_code,
                u.full_name,
                f.name AS faculty_name,
                rt.name AS reader_type_name,
                rd.status,
                rd.card_expiry
            FROM readers rd
            JOIN users u ON u.id = rd.user_id
            LEFT JOIN faculties f ON f.id = rd.faculty_id
            LEFT JOIN reader_types rt ON rt.id = rd.reader_type_id
            WHERE {match_sql}
            ORDER BY
                CASE
                    WHEN rd.card_no IS NOT NULL AND lower(rd.card_no) = lower(:q) THEN 1
                    WHEN lower(rd.student_code) = lower(:q) THEN 2
                    ELSE 3
                END,
                rd.id ASC
            LIMIT 1
            """
        ),
        params,
    ).mappings().first()
    if reader is None:
        return None

    rid = int(reader["id"])
    loan_metrics = db.execute(
        text(
            """
            SELECT
                COUNT(li.id)::INTEGER AS total_loans,
                COUNT(li.id) FILTER (
                    WHERE (li.returned_at IS NOT NULL AND li.returned_at > li.due_at)
                       OR (li.status = 'borrowed' AND li.due_at < :now_utc)
                )::INTEGER AS late_count,
                COALESCE(
                    ROUND(
                        AVG(
                            GREATEST(
                                EXTRACT(EPOCH FROM (COALESCE(li.returned_at, :now_utc) - li.due_at)) / 86400.0,
                                1.0
                            )
                        ) FILTER (
                            WHERE (li.returned_at IS NOT NULL AND li.returned_at > li.due_at)
                               OR (li.status = 'borrowed' AND li.due_at < :now_utc)
                        )::NUMERIC,
                        1
                    ),
                    0
                ) AS avg_days_late
            FROM loan_items li
            JOIN loans l ON l.id = li.loan_id
            WHERE l.reader_id = :rid
            """
        ),
        {"rid": rid, "now_utc": now_utc},
    ).mappings().one()

    total_fines = db.execute(
        text("SELECT COALESCE(SUM(amount), 0) FROM fines WHERE reader_id = :rid AND status <> 'waived'"),
        {"rid": rid},
    ).scalar_one()
    debt_total = db.execute(
        text("SELECT COALESCE(debt_total, 0) FROM v_reader_debt WHERE reader_id = :rid"),
        {"rid": rid},
    ).scalar_one_or_none() or 0

    top_cats = db.execute(
        text(
            """
            WITH per_cat AS (
                SELECT
                    l.reader_id,
                    c.name AS category_name,
                    COUNT(li.id)::INTEGER AS loan_count
                FROM loan_items li
                JOIN loans l ON l.id = li.loan_id
                JOIN book_copies bc ON bc.id = li.copy_id
                JOIN titles t ON t.id = bc.title_id
                JOIN categories c ON c.id = t.category_id
                WHERE l.reader_id = :rid
                GROUP BY l.reader_id, c.id, c.name
            )
            SELECT
                RANK() OVER (PARTITION BY reader_id ORDER BY loan_count DESC, category_name ASC)::INTEGER AS rank,
                category_name,
                loan_count
            FROM per_cat
            ORDER BY rank ASC, category_name ASC
            LIMIT 10
            """
        ),
        {"rid": rid},
    ).mappings().all()

    return {
        "reader": dict(reader),
        "metrics": {
            "total_loans": int(loan_metrics["total_loans"]),
            "late_count": int(loan_metrics["late_count"]),
            "avg_days_late": float(loan_metrics["avg_days_late"]),
            "total_fines": float(total_fines),
            "debt_total": float(debt_total),
        },
        "top_categories": [dict(c) for c in top_cats],
    }


# ---------------------------------------------------------------------
# B6: Reader Segmentation (CTE + CASE)
# ---------------------------------------------------------------------
def get_reader_segments(
    db: Session,
    *,
    faculty_id: int | None = None,
    reader_type_id: int | None = None,
    now_utc: datetime,
) -> dict:
    cutoff_12m = now_utc - timedelta(days=365)
    today_vn = now_utc.astimezone(VN_TZ).date()

    clauses = ["rd.status <> 'closed'"]
    params: dict[str, object] = {
        "cutoff": cutoff_12m,
        "now_utc": now_utc,
        "today_vn": today_vn,
    }
    if faculty_id is not None:
        clauses.append("rd.faculty_id = :fid")
        params["fid"] = faculty_id
    if reader_type_id is not None:
        clauses.append("rd.reader_type_id = :rt_id")
        params["rt_id"] = reader_type_id

    rows = db.execute(
        text(
            f"""
            WITH reader_stats AS (
                SELECT
                    rd.id AS reader_id,
                    rd.status,
                    rd.card_expiry,
                    COUNT(li.id) FILTER (WHERE li.borrowed_at >= :cutoff)::INTEGER AS loans_12m,
                    COUNT(li.id) FILTER (
                        WHERE li.borrowed_at >= :cutoff
                          AND (
                              (li.returned_at IS NOT NULL AND li.returned_at > li.due_at)
                              OR (li.status = 'borrowed' AND li.due_at < :now_utc)
                          )
                    )::INTEGER AS late_12m,
                    COALESCE(vd.debt_total, 0) AS debt_total
                FROM readers rd
                LEFT JOIN loans l ON l.reader_id = rd.id
                LEFT JOIN loan_items li ON li.loan_id = l.id
                LEFT JOIN v_reader_debt vd ON vd.reader_id = rd.id
                WHERE {' AND '.join(clauses)}
                GROUP BY rd.id, rd.status, rd.card_expiry, vd.debt_total
            ),
            segmented AS (
                SELECT
                    *,
                    CASE
                        WHEN late_12m >= 2 THEN 'frequent_late'
                        WHEN loans_12m >= 3 THEN 'active'
                        WHEN loans_12m = 0 AND status = 'active' AND (card_expiry IS NULL OR card_expiry >= :today_vn) THEN 'dormant_12m'
                        ELSE 'low_activity'
                    END AS segment
                FROM reader_stats
            )
            SELECT
                segment,
                COUNT(*)::INTEGER AS reader_count,
                ROUND(AVG(loans_12m)::NUMERIC, 1) AS avg_loans,
                ROUND(AVG(late_12m)::NUMERIC, 1) AS avg_late_count,
                COALESCE(SUM(debt_total), 0) AS total_debt
            FROM segmented
            GROUP BY segment
            """
        ),
        params,
    ).mappings().all()

    by_seg = {r["segment"]: dict(r) for r in rows}
    total_readers = sum(int(r["reader_count"]) for r in rows)

    items = []
    for seg in ("active", "low_activity", "dormant_12m", "frequent_late"):
        row = by_seg.get(seg)
        cnt = int(row["reader_count"]) if row else 0
        items.append(
            {
                "segment": seg,
                "reader_count": cnt,
                "share_pct": round((cnt * 100.0 / total_readers), 1) if total_readers > 0 else 0.0,
                "avg_loans": float(row["avg_loans"]) if row else 0.0,
                "avg_late_count": float(row["avg_late_count"]) if row else 0.0,
                "total_debt": float(row["total_debt"]) if row else 0.0,
            }
        )

    return {
        "total_readers": total_readers,
        "items": items,
        "faculties": _list_options(db, "faculties"),
        "reader_types": _list_options(db, "reader_types"),
    }


# ---------------------------------------------------------------------
# Q1: Data Quality Completeness (v_title_quality + CTE on catalog_edits)
# ---------------------------------------------------------------------
def get_data_quality(
    db: Session,
    *,
    doc_type: str | None = None,
    source_sheet: str | None = None,
    weeks: int = 8,
    now_utc: datetime,
) -> dict:
    clauses = ["1=1"]
    params: dict[str, object] = {}
    if doc_type:
        clauses.append("doc_type = :doc_type")
        params["doc_type"] = doc_type
    if source_sheet and source_sheet.strip():
        clauses.append("source_sheet = :sheet")
        params["sheet"] = source_sheet.strip()
    where_sql = " AND ".join(clauses)

    summary_row = db.execute(
        text(
            f"""
            SELECT
                COUNT(*)::INTEGER AS total_titles,
                COUNT(*) FILTER (WHERE completeness_score >= 100)::INTEGER AS complete_titles,
                COUNT(*) FILTER (WHERE completeness_score < 100)::INTEGER AS incomplete_titles,
                COALESCE(ROUND(AVG(completeness_score), 1), 0) AS avg_completeness_score
            FROM v_title_quality
            WHERE {where_sql}
            """
        ),
        params,
    ).mappings().one()

    group_rows = db.execute(
        text(
            f"""
            SELECT
                doc_type,
                source_sheet,
                COUNT(*)::INTEGER AS title_count,
                COALESCE(ROUND(AVG(completeness_score), 1), 0) AS avg_completeness_score,
                ROUND(COUNT(*) FILTER (WHERE NOT ('authors' = ANY(missing_fields))) * 100.0 / COUNT(*), 1) AS pct_authors,
                ROUND(COUNT(*) FILTER (WHERE NOT ('supervisor' = ANY(missing_fields))) * 100.0 / COUNT(*), 1) AS pct_supervisor,
                ROUND(COUNT(*) FILTER (WHERE NOT ('publisher' = ANY(missing_fields))) * 100.0 / COUNT(*), 1) AS pct_publisher,
                ROUND(COUNT(*) FILTER (WHERE NOT ('pub_year' = ANY(missing_fields))) * 100.0 / COUNT(*), 1) AS pct_pub_year,
                ROUND(COUNT(*) FILTER (WHERE NOT ('degree_level' = ANY(missing_fields))) * 100.0 / COUNT(*), 1) AS pct_degree_level,
                ROUND(COUNT(*) FILTER (WHERE NOT ('survey_org' = ANY(missing_fields))) * 100.0 / COUNT(*), 1) AS pct_survey_org,
                ROUND(COUNT(*) FILTER (WHERE NOT ('category' = ANY(missing_fields))) * 100.0 / COUNT(*), 1) AS pct_category
            FROM v_title_quality
            WHERE {where_sql}
            GROUP BY doc_type, source_sheet
            ORDER BY title_count DESC, doc_type ASC, source_sheet ASC NULLS LAST
            """
        ),
        params,
    ).mappings().all()

    by_group = []
    for r in group_rows:
        dt = r["doc_type"]
        is_thesis = dt in ("dissertation", "thesis", "graduation_thesis")
        is_pub_doc = dt in ("book", "proceedings")
        is_report = dt == "research_report"
        by_group.append(
            {
                "doc_type": dt,
                "source_sheet": r["source_sheet"],
                "title_count": int(r["title_count"]),
                "avg_completeness_score": float(r["avg_completeness_score"]),
                "fields": {
                    "authors": float(r["pct_authors"]),
                    "supervisor": float(r["pct_supervisor"]) if is_thesis else None,
                    "publisher": float(r["pct_publisher"]) if is_pub_doc else None,
                    "pub_year": float(r["pct_pub_year"]),
                    "degree_level": float(r["pct_degree_level"]) if is_thesis else None,
                    "survey_org": float(r["pct_survey_org"]) if is_report else None,
                    "category": float(r["pct_category"]),
                },
            }
        )

    today_vn = now_utc.astimezone(VN_TZ).date()
    cur_monday = today_vn - timedelta(days=today_vn.weekday())
    start_monday = cur_monday - timedelta(weeks=weeks - 1)
    week_cutoff = datetime(start_monday.year, start_monday.month, start_monday.day, 0, 0, 0, tzinfo=VN_TZ)
    weekly_rows = db.execute(
        text(
            """
            WITH recent_edits AS (
                SELECT
                    to_char(date_trunc('week', edited_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS week_start,
                    title_id
                FROM catalog_edits
                WHERE NOT is_undone
                  AND edited_at >= :cutoff
            )
            SELECT
                week_start,
                COUNT(*)::INTEGER AS edits_count,
                COUNT(DISTINCT title_id)::INTEGER AS titles_improved
            FROM recent_edits
            GROUP BY week_start
            ORDER BY week_start ASC
            """
        ),
        {"cutoff": week_cutoff},
    ).mappings().all()

    sheets = db.execute(
        text(
            "SELECT DISTINCT source_sheet FROM titles "
            "WHERE source_sheet IS NOT NULL AND length(trim(source_sheet)) > 0 "
            "ORDER BY source_sheet ASC"
        )
    ).scalars().all()

    return {
        "summary": {
            "total_titles": int(summary_row["total_titles"]),
            "complete_titles": int(summary_row["complete_titles"]),
            "incomplete_titles": int(summary_row["incomplete_titles"]),
            "avg_completeness_score": float(summary_row["avg_completeness_score"]),
        },
        "by_group": by_group,
        "weekly_progress": [dict(w) for w in weekly_rows],
        "source_sheets": list(sheets),
    }
