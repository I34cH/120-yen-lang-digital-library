"""EXPLAIN (ANALYZE, BUFFERS) benchmark for report & catalog indexes (Issue #55, feature-spec 8.4).

Runs in an isolated temporary PostgreSQL schema, populates realistic large volumes
matching docs/feature-spec.md section 8.1 (default: 3,500 titles, 11,000 copies,
12,000 readers, 60,000 loans, 130,000 loan_items, 200,000 search_logs), measures
key queries BEFORE (without the performance indexes) and AFTER (with the indexes
from migration 004), prints a Markdown comparison table, and drops the temp schema.

Usage:
    python database/scripts/benchmark_reports.py
    python database/scripts/benchmark_reports.py --loan-items 60000 --search-logs 100000
    python database/scripts/benchmark_reports.py --json
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import textwrap
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy import create_engine, text

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

MIGRATIONS = (
    "001_init.sql",
    "002_title_files.sql",
    "003_sample_catalog.sql",
    "004_core_library_schema.sql",
    "005_pending_reader_nullable_card.sql",
)

BENCHMARK_INDEXES = (
    (
        "idx_loan_items_due_at_borrowed",
        "CREATE INDEX idx_loan_items_due_at_borrowed ON loan_items (due_at) WHERE status = 'borrowed'",
    ),
    (
        "idx_loans_reader_borrowed_at",
        "CREATE INDEX idx_loans_reader_borrowed_at ON loans (reader_id, borrowed_at DESC)",
    ),
    (
        "idx_titles_title_trgm",
        "CREATE INDEX idx_titles_title_trgm ON titles USING gin (fn_normalize_vi_text(title) gin_trgm_ops)",
    ),
    (
        "idx_search_logs_searched_at",
        "CREATE INDEX idx_search_logs_searched_at ON search_logs (searched_at)",
    ),
)


def _exec_sql_file(autocommit_conn, path: Path) -> None:
    sql = path.read_text(encoding="utf-8")
    raw = autocommit_conn.connection
    driver = getattr(raw, "driver_connection", raw)
    driver.execute(sql)


def _seed_large_dataset(
    conn,
    *,
    num_titles: int,
    num_copies: int,
    num_readers: int,
    num_loans: int,
    num_loan_items: int,
    num_overdue: int,
    num_search_logs: int,
    num_fines: int,
) -> dict[str, int]:
    """Populate realistic large tables using set-based generate_series inside PostgreSQL."""
    # Staff user for loans/fines
    staff_id = conn.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'bench-staff@library.local', 'Bench Staff' FROM roles WHERE name = 'librarian' RETURNING id"
        )
    ).scalar_one()

    # Fetch exact lookup table sizes as constants so PostgreSQL uses Hash Join instead of Nested Loop
    n_fac = int(conn.execute(text("SELECT COUNT(*) FROM faculties")).scalar_one())
    n_rt = int(conn.execute(text("SELECT COUNT(*) FROM reader_types")).scalar_one())
    n_cat = int(conn.execute(text("SELECT COUNT(*) FROM categories")).scalar_one())
    n_shelf = int(conn.execute(text("SELECT COUNT(*) FROM shelves")).scalar_one())

    # Readers + reader users
    conn.execute(
        text(
            """
            WITH ins_users AS (
                INSERT INTO users (role_id, email, full_name)
                SELECT
                    (SELECT id FROM roles WHERE name = 'reader'),
                    'bench-reader-' || g || '@library.local',
                    'Bạn đọc ' || g
                FROM generate_series(1, :n_readers) AS g
                RETURNING id
            ),
            numbered AS (
                SELECT id AS user_id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM ins_users
            ),
            fac AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM faculties
            ),
            rt AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM reader_types
            )
            INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry)
            SELECT
                n.user_id,
                rt.id,
                fac.id,
                'BM-' || LPAD(n.rn::TEXT, 6, '0'),
                'SVBM' || LPAD(n.rn::TEXT, 6, '0'),
                'active',
                CURRENT_DATE + INTERVAL '365 days'
            FROM numbered n
            JOIN fac ON fac.rn = ((n.rn - 1) % :n_fac) + 1
            JOIN rt ON rt.rn = ((n.rn - 1) % :n_rt) + 1
            """
        ),
        {"n_readers": num_readers, "n_fac": n_fac, "n_rt": n_rt},
    )

    # Titles (3,500 realistic records with varied Vietnamese titles for trigram benchmark)
    conn.execute(
        text(
            """
            WITH cat AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM categories
            )
            INSERT INTO titles (call_number, title, doc_type, category_id, pub_year, pub_year_raw, source_sheet)
            SELECT
                'BM.' || LPAD(g::TEXT, 5, '0'),
                CASE (g % 6)
                    WHEN 0 THEN 'Giáo trình Cơ sở dữ liệu nâng cao tập ' || g
                    WHEN 1 THEN 'Luận văn Quản trị thông tin và Lưu trữ học số ' || g
                    WHEN 2 THEN 'Khoá luận Phân tích dữ liệu thư viện đại học ' || g
                    WHEN 3 THEN 'Báo cáo khoa học Hệ thống thông tin quản lý ' || g
                    WHEN 4 THEN 'Kỷ yếu hội thảo Chuyển đổi số đại học ' || g
                    ELSE 'Nghiệp vụ văn thư hành chính tập ' || g
                END,
                (ARRAY['book','thesis','graduation_thesis','research_report','proceedings','dissertation'])[(g % 6) + 1],
                cat.id,
                2000 + (g % 26),
                (2000 + (g % 26))::TEXT,
                (ARRAY['S-TV','LV','KL','KH','KY','LA'])[(g % 6) + 1]
            FROM generate_series(1, :n_titles) AS g
            JOIN cat ON cat.rn = ((g - 1) % :n_cat) + 1
            """
        ),
        {"n_titles": num_titles, "n_cat": n_cat},
    )

    # Book copies (11,000 copies distributed across titles & shelves)
    conn.execute(
        text(
            """
            WITH t AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM titles
            ),
            s AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM shelves
            )
            INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status)
            SELECT
                t.id,
                s.id,
                'BC-BM-' || LPAD(g::TEXT, 6, '0'),
                75000,
                'lend',
                CASE WHEN g <= :n_overdue THEN 'on_loan' ELSE 'available' END
            FROM generate_series(1, :n_copies) AS g
            JOIN t ON t.rn = ((g - 1) % :n_titles) + 1
            JOIN s ON s.rn = ((g - 1) % :n_shelf) + 1
            """
        ),
        {"n_copies": num_copies, "n_overdue": num_overdue, "n_titles": num_titles, "n_shelf": n_shelf},
    )

    # Loans (60,000 loans spread across 3 years)
    conn.execute(
        text(
            """
            WITH rd AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM readers
            )
            INSERT INTO loans (reader_id, staff_id, loan_type, borrowed_at)
            SELECT
                rd.id,
                :staff_id,
                'home',
                CURRENT_TIMESTAMP - ((g % 1095) || ' days')::INTERVAL - ((g % 12) || ' hours')::INTERVAL
            FROM generate_series(1, :n_loans) AS g
            JOIN rd ON rd.rn = ((g - 1) % :n_readers) + 1
            """
        ),
        {"n_loans": num_loans, "staff_id": staff_id, "n_readers": num_readers},
    )

    # Loan items: historical returned rows + active overdue rows (distinct copy_id per borrowed item)
    n_returned = max(num_loan_items - num_overdue, 0)
    conn.execute(
        text(
            """
            WITH ln AS (
                SELECT id, borrowed_at, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM loans
            ),
            cp AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM book_copies
            )
            INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, returned_at, status, return_condition)
            SELECT
                ln.id,
                cp.id,
                ln.borrowed_at,
                ln.borrowed_at + INTERVAL '14 days',
                ln.borrowed_at + ((5 + (g % 12)) || ' days')::INTERVAL,
                'returned',
                'normal'
            FROM generate_series(1, :n_returned) AS g
            JOIN ln ON ln.rn = ((g - 1) % :n_loans) + 1
            JOIN cp ON cp.rn = ((g - 1) % :n_copies) + 1
            """
        ),
        {"n_returned": n_returned, "n_loans": num_loans, "n_copies": num_copies},
    )

    conn.execute(
        text(
            """
            WITH ln AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id DESC) AS rn FROM loans
            ),
            cp AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM book_copies WHERE status = 'on_loan'
            )
            INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, status)
            SELECT
                ln.id,
                cp.id,
                CURRENT_TIMESTAMP - ((35 + (g % 25)) || ' days')::INTERVAL,
                CURRENT_TIMESTAMP - ((2 + (g % 25)) || ' days')::INTERVAL,
                'borrowed'
            FROM generate_series(1, :n_overdue) AS g
            JOIN ln ON ln.rn = ((g - 1) % :n_loans) + 1
            JOIN cp ON cp.rn = g
            """
        ),
        {"n_overdue": num_overdue, "n_loans": num_loans},
    )

    # Fines (9,000 fines distributed across readers)
    conn.execute(
        text(
            """
            WITH li AS (
                SELECT li.id, l.reader_id, ROW_NUMBER() OVER (ORDER BY li.id) AS rn
                FROM loan_items li
                JOIN loans l ON l.id = li.loan_id
                LIMIT :n_fines
            )
            INSERT INTO fines (reader_id, loan_item_id, type, amount, status)
            SELECT
                reader_id,
                id,
                'late',
                (5000 * (1 + (rn % 10)))::NUMERIC(12, 2),
                CASE WHEN rn % 3 = 0 THEN 'paid' ELSE 'unpaid' END
            FROM li
            """
        ),
        {"n_fines": num_fines},
    )

    # Search logs (200,000 rows over 2 years, ~5% zero-result, ~2% in last 14 days)
    conn.execute(
        text(
            """
            WITH rd AS (
                SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM readers
            )
            INSERT INTO search_logs (reader_id, query_text, filters, result_count, searched_at)
            SELECT
                CASE WHEN g % 3 = 0 THEN NULL ELSE rd.id END,
                CASE
                    WHEN g % 20 = 0 THEN 'chủ đề hiếm chưa có ' || (g % 40)
                    ELSE 'từ khoá tra cứu ' || (g % 250)
                END,
                NULL,
                CASE WHEN g % 20 = 0 THEN 0 ELSE (1 + (g % 25)) END,
                CASE
                    WHEN g <= (:n_logs / 50) THEN CURRENT_TIMESTAMP - ((g % 13) || ' days')::INTERVAL - ((g % 24) || ' hours')::INTERVAL
                    ELSE CURRENT_TIMESTAMP - ((15 + (g % 700)) || ' days')::INTERVAL - ((g % 24) || ' hours')::INTERVAL
                END
            FROM generate_series(1, :n_logs) AS g
            LEFT JOIN rd ON rd.rn = ((g - 1) % :n_readers) + 1
            """
        ),
        {"n_logs": num_search_logs, "n_readers": num_readers},
    )

    sample_reader_id = int(conn.execute(text("SELECT id FROM readers ORDER BY id ASC LIMIT 1")).scalar_one())
    return {"sample_reader_id": sample_reader_id}


def _collect_scan_nodes(plan: dict, out: list[str]) -> None:
    node_type = plan.get("Node Type", "")
    if "Scan" in node_type:
        rel = plan.get("Relation Name") or plan.get("Index Name") or ""
        idx = plan.get("Index Name")
        label = f"{node_type}({idx})" if idx else f"{node_type}({rel})"
        out.append(label)
    for child in plan.get("Plans", []):
        _collect_scan_nodes(child, out)


BUSINESS_TABLES = (
    "roles",
    "users",
    "reader_types",
    "faculties",
    "shelves",
    "categories",
    "publishers",
    "authors",
    "titles",
    "title_contributors",
    "book_copies",
    "copy_status_history",
    "title_files",
    "readers",
    "reader_status_history",
    "loans",
    "loan_items",
    "loan_renewals",
    "reservations",
    "fines",
    "fine_payments",
    "notifications",
    "import_batches",
    "import_rows",
    "title_field_flags",
    "catalog_edits",
    "search_logs",
    "title_views",
    "bookmarks",
    "purchase_requests",
)


def _collect_pg_environment(conn) -> dict[str, str]:
    version = str(conn.execute(text("SELECT version()")).scalar_one())
    settings: dict[str, str] = {"version": version}
    for param in (
        "shared_buffers",
        "work_mem",
        "effective_cache_size",
        "random_page_cost",
        "max_parallel_workers_per_gather",
    ):
        settings[param] = str(conn.execute(text(f"SHOW {param}")).scalar_one())
    return settings


def _collect_table_counts(conn) -> dict[str, int]:
    counts: dict[str, int] = {}
    for tbl in BUSINESS_TABLES:
        counts[tbl] = int(conn.execute(text(f'SELECT COUNT(*) FROM "{tbl}"')).scalar_one())
    return counts


def _serialize_params(params: dict) -> dict[str, object]:
    out: dict[str, object] = {}
    for k, v in params.items():
        if isinstance(v, datetime):
            out[k] = v.isoformat()
        else:
            out[k] = v
    return out


def _explain_query(conn, sql: str, params: dict, *, runs: int = 3) -> dict:
    times: list[float] = []
    last_plan: dict = {}
    for _ in range(runs):
        raw = conn.execute(text(f"EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) {sql}"), params).scalar_one()
        doc = raw[0] if isinstance(raw, list) else json.loads(raw)[0]
        times.append(float(doc["Execution Time"]))
        last_plan = doc
    plan_lines = [
        str(row[0])
        for row in conn.execute(text(f"EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) {sql}"), params).fetchall()
    ]
    plan_root = last_plan["Plan"]
    scans: list[str] = []
    _collect_scan_nodes(plan_root, scans)
    return {
        "execution_ms": round(statistics.median(times), 3),
        "planning_ms": round(float(last_plan["Planning Time"]), 3),
        "shared_hit": int(plan_root.get("Shared Hit Blocks", 0)),
        "shared_read": int(plan_root.get("Shared Read Blocks", 0)),
        "actual_rows": int(plan_root.get("Actual Rows", 0)),
        "scans": scans,
        "plan_text": "\n".join(plan_lines),
    }


def _build_queries(now_utc: datetime, sample_reader_id: int) -> list[dict]:
    dt_from = now_utc - timedelta(days=14)
    dt_to = now_utc + timedelta(days=1)
    return [
        {
            "id": "S3",
            "name": "S3 Overdue + Debt (page 1, 10 rows)",
            "index": "idx_loan_items_due_at_borrowed",
            "target_table": "loan_items",
            "sql": """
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
                    WHERE li.status = 'borrowed' AND li.due_at < :now_utc
                    ORDER BY li.due_at ASC, li.id ASC
                    LIMIT 10 OFFSET 0
                )
                SELECT p.*, COALESCE(vd.debt_total, 0) AS reader_debt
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
            """,
            "params": {"now_utc": now_utc},
        },
        {
            "id": "B2",
            "name": "B2 Zero-result keywords (last 14 days)",
            "index": "idx_search_logs_searched_at",
            "target_table": "search_logs",
            "sql": """
                WITH grouped AS (
                    SELECT
                        fn_normalize_vi_text(sl.query_text) AS norm_q,
                        MIN(trim(sl.query_text)) AS query_text,
                        COUNT(*)::INTEGER AS search_count,
                        MAX(sl.searched_at) AS last_searched_at
                    FROM search_logs sl
                    WHERE sl.result_count = 0
                      AND sl.searched_at >= :dt_from
                      AND sl.searched_at < :dt_to
                    GROUP BY fn_normalize_vi_text(sl.query_text)
                    HAVING COUNT(*) >= 1
                )
                SELECT
                    g.query_text,
                    g.search_count,
                    g.last_searched_at,
                    EXISTS (
                        SELECT 1 FROM purchase_requests pr
                        WHERE pr.status IN ('new', 'approved', 'ordered')
                          AND fn_normalize_vi_text(pr.requested_title) = g.norm_q
                    ) AS has_purchase_request
                FROM grouped g
                ORDER BY g.search_count DESC, g.last_searched_at DESC
                LIMIT 20
            """,
            "params": {"dt_from": dt_from, "dt_to": dt_to},
        },
        {
            "id": "B4",
            "name": "B4 Peak search hours (last 14 days)",
            "index": "idx_search_logs_searched_at",
            "target_table": "search_logs",
            "sql": """
                SELECT
                    EXTRACT(DOW FROM (sl.searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::INTEGER AS dow,
                    EXTRACT(HOUR FROM (sl.searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::INTEGER AS hour,
                    COUNT(*)::INTEGER AS search_count
                FROM search_logs sl
                WHERE sl.searched_at >= :dt_from
                  AND sl.searched_at < :dt_to
                GROUP BY 1, 2
                ORDER BY 1 ASC, 2 ASC
            """,
            "params": {"dt_from": dt_from, "dt_to": dt_to},
        },
        {
            "id": "B5/Loans",
            "name": "Reader loan history (1 reader, ORDER BY borrowed_at DESC)",
            "index": "idx_loans_reader_borrowed_at",
            "target_table": "loans",
            "sql": """
                SELECT l.id, l.borrowed_at, l.loan_type
                FROM loans l
                WHERE l.reader_id = :rid
                ORDER BY l.borrowed_at DESC
                LIMIT 20
            """,
            "params": {"rid": sample_reader_id},
        },
        {
            "id": "Catalog",
            "name": "Catalog fuzzy Vietnamese title search (pg_trgm)",
            "index": "idx_titles_title_trgm",
            "target_table": "titles",
            "sql": """
                SELECT id, call_number, title
                FROM titles
                WHERE fn_normalize_vi_text(title) LIKE '%co so du lieu nang cao tap 12%'
                ORDER BY id ASC
                LIMIT 20
            """,
            "params": {},
        },
    ]


def run_benchmark(
    db_url: str,
    *,
    num_titles: int = 3500,
    num_copies: int = 11000,
    num_readers: int = 12000,
    num_loans: int = 60000,
    num_loan_items: int = 130000,
    num_overdue: int = 200,
    num_search_logs: int = 200000,
    num_fines: int = 9000,
    runs: int = 3,
) -> dict:
    schema = "bench_reports_" + uuid4().hex[:12]
    admin = create_engine(db_url)
    engine = None
    schema_created = False
    try:
        with admin.begin() as conn:
            conn.execute(text(f'CREATE SCHEMA "{schema}"'))
            schema_created = True

        engine = create_engine(db_url, connect_args={"options": f"-csearch_path={schema},public"})
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
            for filename in MIGRATIONS:
                _exec_sql_file(conn, ROOT_DIR / "database" / "migrations" / filename)
            _exec_sql_file(conn, ROOT_DIR / "database" / "seeds" / "001_sample_data.sql")

        with engine.begin() as conn:
            meta = _seed_large_dataset(
                conn,
                num_titles=num_titles,
                num_copies=num_copies,
                num_readers=num_readers,
                num_loans=num_loans,
                num_loan_items=num_loan_items,
                num_overdue=num_overdue,
                num_search_logs=num_search_logs,
                num_fines=num_fines,
            )

        now_utc = datetime.now(timezone.utc)
        queries = _build_queries(now_utc, meta["sample_reader_id"])

        with engine.connect() as conn:
            pg_env = _collect_pg_environment(conn)
            table_counts = _collect_table_counts(conn)

        # Phase 1: Drop the 4 performance indexes strictly inside the temp schema and measure BEFORE
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
            for idx_name, _ in BENCHMARK_INDEXES:
                conn.execute(text(f'DROP INDEX IF EXISTS "{schema}".{idx_name}'))
            conn.execute(text("ANALYZE"))

        before_results: dict[str, dict] = {}
        with engine.connect() as conn:
            for q in queries:
                before_results[q["id"]] = _explain_query(conn, q["sql"], q["params"], runs=runs)

        # Phase 2: Recreate the 4 performance indexes and measure AFTER
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
            for _, create_sql in BENCHMARK_INDEXES:
                conn.execute(text(create_sql))
            conn.execute(text("ANALYZE"))

        after_results: dict[str, dict] = {}
        with engine.connect() as conn:
            for q in queries:
                after_results[q["id"]] = _explain_query(conn, q["sql"], q["params"], runs=runs)

        summary_rows = []
        for q in queries:
            b = before_results[q["id"]]
            a = after_results[q["id"]]
            speedup = round(b["execution_ms"] / a["execution_ms"], 2) if a["execution_ms"] > 0 else 0.0
            summary_rows.append(
                {
                    "id": q["id"],
                    "name": q["name"],
                    "index": q["index"],
                    "target_table": q["target_table"],
                    "sql": textwrap.dedent(q["sql"]).strip(),
                    "params": _serialize_params(q["params"]),
                    "before_ms": b["execution_ms"],
                    "after_ms": a["execution_ms"],
                    "before_planning_ms": b["planning_ms"],
                    "after_planning_ms": a["planning_ms"],
                    "speedup_x": speedup,
                    "before_blocks": b["shared_hit"] + b["shared_read"],
                    "after_blocks": a["shared_hit"] + a["shared_read"],
                    "before_shared_hit": b["shared_hit"],
                    "before_shared_read": b["shared_read"],
                    "after_shared_hit": a["shared_hit"],
                    "after_shared_read": a["shared_read"],
                    "before_scans": b["scans"],
                    "after_scans": a["scans"],
                    "before_plan_text": b["plan_text"],
                    "after_plan_text": a["plan_text"],
                    "rows": a["actual_rows"],
                }
            )
        return {
            "measured_at_utc": now_utc.isoformat(),
            "pg_environment": pg_env,
            "table_counts": table_counts,
            "dataset": {
                "titles": num_titles,
                "book_copies": num_copies,
                "readers": num_readers,
                "loans": num_loans,
                "loan_items": num_loan_items,
                "overdue_items": num_overdue,
                "search_logs": num_search_logs,
                "fines": num_fines,
            },
            "runs_per_query": runs,
            "results": summary_rows,
        }
    finally:
        if engine is not None:
            engine.dispose()
        if schema_created:
            with admin.begin() as conn:
                conn.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
        admin.dispose()


def _pick_target_scan(scans: list[str], target_table: str, index_name: str) -> str:
    for s in scans:
        if index_name in s:
            return s
    for s in scans:
        if f"({target_table})" in s:
            return s
    return ", ".join(scans[:2])


def _format_markdown(report: dict, *, include_plans: bool = False) -> str:
    ds = report["dataset"]
    lines = [
        f"Dataset: {ds['titles']:,} titles | {ds['book_copies']:,} copies | {ds['readers']:,} readers | "
        f"{ds['loans']:,} loans | {ds['loan_items']:,} loan_items ({ds['overdue_items']:,} overdue) | "
        f"{ds['search_logs']:,} search_logs | {ds['fines']:,} fines",
        "",
        "| Query | Index | Before (ms) | After (ms) | Speedup | Blocks (Before -> After) | Scan Before -> After |",
        "|---|---|---:|---:|---:|---:|---|",
    ]
    for r in report["results"]:
        b_scan = _pick_target_scan(r["before_scans"], r["target_table"], r["index"])
        a_scan = _pick_target_scan(r["after_scans"], r["target_table"], r["index"])
        lines.append(
            f"| {r['id']}: {r['name']} | `{r['index']}` | {r['before_ms']:.2f} | {r['after_ms']:.2f} | "
            f"**{r['speedup_x']:.1f}x** | {r['before_blocks']:,} -> {r['after_blocks']:,} | {b_scan} -> {a_scan} |"
        )
    if include_plans:
        lines.append("")
        for r in report["results"]:
            lines.extend(
                [
                    f"### {r['id']}: {r['name']}",
                    "",
                    "#### Before index",
                    "```text",
                    r["before_plan_text"],
                    "```",
                    "",
                    "#### After index",
                    "```text",
                    r["after_plan_text"],
                    "```",
                    "",
                ]
            )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark report queries before/after performance indexes.")
    parser.add_argument("--db-url", default=os.getenv("TEST_DATABASE_URL") or os.getenv("DATABASE_URL"))
    parser.add_argument("--titles", type=int, default=3500)
    parser.add_argument("--copies", type=int, default=11000)
    parser.add_argument("--readers", type=int, default=12000)
    parser.add_argument("--loans", type=int, default=60000)
    parser.add_argument("--loan-items", type=int, default=130000)
    parser.add_argument("--overdue", type=int, default=200)
    parser.add_argument("--search-logs", type=int, default=200000)
    parser.add_argument("--fines", type=int, default=9000)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--include-plans", action="store_true")
    parser.add_argument("--json", action="store_true", dest="as_json")
    args = parser.parse_args()

    if not args.db_url:
        raise SystemExit("Set TEST_DATABASE_URL or DATABASE_URL (or pass --db-url).")

    report = run_benchmark(
        args.db_url,
        num_titles=args.titles,
        num_copies=args.copies,
        num_readers=args.readers,
        num_loans=args.loans,
        num_loan_items=args.loan_items,
        num_overdue=args.overdue,
        num_search_logs=args.search_logs,
        num_fines=args.fines,
        runs=args.runs,
    )
    if args.as_json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(_format_markdown(report, include_plans=args.include_plans))


if __name__ == "__main__":
    main()
