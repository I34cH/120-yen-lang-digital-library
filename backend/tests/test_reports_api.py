from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.app.core import security
from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import SECRET, token

VN_TZ = timezone(timedelta(hours=7))

ALL_REPORT_ENDPOINTS = (
    "/api/v1/reports/dashboard",
    "/api/v1/reports/loans-summary",
    "/api/v1/reports/overdue-debt",
    "/api/v1/reports/top-titles",
    "/api/v1/reports/inventory-status",
    "/api/v1/reports/dormant-titles",
    "/api/v1/reports/high-demand",
    "/api/v1/reports/top-keywords",
    "/api/v1/reports/zero-result-keywords",
    "/api/v1/reports/category-interest",
    "/api/v1/reports/peak-hours",
    "/api/v1/reports/reader-behavior?q=TV-R001",
    "/api/v1/reports/reader-segments",
    "/api/v1/reports/data-quality",
)


@pytest.fixture
def reports_env(core_pg_db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    db = core_pg_db

    now_utc = datetime.now(timezone.utc)
    today_vn = now_utc.astimezone(VN_TZ).date()
    today_09_vn = datetime(today_vn.year, today_vn.month, today_vn.day, 9, 0, 0, tzinfo=VN_TZ)
    prev_month_first = (date(today_vn.year, today_vn.month, 1) - timedelta(days=1)).replace(day=1)
    prev_month_ts = datetime(prev_month_first.year, prev_month_first.month, 10, 14, 0, 0, tzinfo=VN_TZ)

    # Users: librarian, admin, 6 readers
    librarian_uid = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'rep-lib@test.local', 'Thủ thư Báo cáo' FROM roles WHERE name = 'librarian' RETURNING id"
        )
    ).scalar_one()
    admin_uid = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'rep-admin@test.local', 'Admin Báo cáo' FROM roles WHERE name = 'admin' RETURNING id"
        )
    ).scalar_one()

    fac_mim = db.execute(text("SELECT id FROM faculties WHERE code = 'MIM'")).scalar_one()
    fac_it = db.execute(text("SELECT id FROM faculties WHERE code = 'IT'")).scalar_one()
    rt_student = db.execute(text("SELECT id FROM reader_types WHERE code = 'student'")).scalar_one()
    rt_lecturer = db.execute(text("SELECT id FROM reader_types WHERE code = 'lecturer'")).scalar_one()
    cat_csdl = db.execute(text("SELECT id FROM categories WHERE code = 'CSDL'")).scalar_one()
    cat_khdl = db.execute(text("SELECT id FROM categories WHERE code = 'KHDL'")).scalar_one()
    cat_toan = db.execute(text("SELECT id FROM categories WHERE code = 'TOAN'")).scalar_one()
    shelf_a101 = db.execute(text("SELECT id FROM shelves WHERE code = 'A1-01'")).scalar_one()
    shelf_a102 = db.execute(text("SELECT id FROM shelves WHERE code = 'A1-02'")).scalar_one()
    shelf_b111 = db.execute(text("SELECT id FROM shelves WHERE code = 'B1-11'")).scalar_one()
    shelf_b204 = db.execute(text("SELECT id FROM shelves WHERE code = 'B2-04'")).scalar_one()

    def _mk_reader(email, name, card_no, student_code, fac_id, rt_id, status="active", expiry_days=365):
        uid = db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, :email, :name FROM roles WHERE name = 'reader' RETURNING id"
            ),
            {"email": email, "name": name},
        ).scalar_one()
        rid = db.execute(
            text(
                "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
                "VALUES (:uid, :rt, :fac, :card, :sc, :st, :exp) RETURNING id"
            ),
            {
                "uid": uid,
                "rt": rt_id,
                "fac": fac_id,
                "card": card_no,
                "sc": student_code,
                "st": status,
                "exp": (today_vn + timedelta(days=expiry_days)) if expiry_days is not None else None,
            },
        ).scalar_one()
        return uid, rid

    r1_uid, r1_id = _mk_reader("r1@test.local", "Nguyễn Active", "TV-R001", "SV-R001", fac_mim, rt_student, "active")
    r2_uid, r2_id = _mk_reader("r2@test.local", "Trần Late", "TV-R002", "SV-R002", fac_it, rt_lecturer, "active")
    r3_uid, r3_id = _mk_reader("r3@test.local", "Lê Dormant", "TV-R003", "SV-R003", fac_mim, rt_student, "active")
    r4_uid, r4_id = _mk_reader("r4@test.local", "Phạm Low", "TV-R004", "SV-R004", fac_it, rt_student, "active")
    _, r5_id = _mk_reader("r5@test.local", "Hoàng Pending", None, "SV-R005", fac_mim, rt_student, "pending", None)
    _, r6_id = _mk_reader("r6@test.local", "Vũ Closed", "TV-R006", "SV-R006", fac_mim, rt_student, "closed")

    pub_id = db.execute(
        text("INSERT INTO publishers (name, normalized_name) VALUES ('NXB Khoa học', fn_normalize_vi_text('NXB Khoa học')) RETURNING id")
    ).scalar_one()
    auth_id = db.execute(
        text("INSERT INTO authors (full_name, normalized_name) VALUES ('PGS. Nguyễn Văn A', fn_normalize_vi_text('PGS. Nguyễn Văn A')) RETURNING id")
    ).scalar_one()

    # Titles (6 titles for exact Q1, S4, S5, S6, S7 checks)
    def _mk_title(call_no, title, doc_type, cat_id, pub, year, sheet, degree=None, survey=None, add_author=True):
        tid = db.execute(
            text(
                "INSERT INTO titles (call_number, title, doc_type, category_id, publisher_id, pub_year, pub_year_raw, "
                "source_sheet, degree_level, survey_org) "
                "VALUES (:cn, :ti, :dt, :cat, :pub, :yr, :yr_raw, :sh, :deg, :org) RETURNING id"
            ),
            {
                "cn": call_no,
                "ti": title,
                "dt": doc_type,
                "cat": cat_id,
                "pub": pub,
                "yr": year,
                "yr_raw": str(year) if year else None,
                "sh": sheet,
                "deg": degree,
                "org": survey,
            },
        ).scalar_one()
        if add_author:
            db.execute(
                text("INSERT INTO title_contributors (title_id, author_id, role, display_order) VALUES (:tid, :aid, 'author', 1)"),
                {"tid": tid, "aid": auth_id},
            )
        return tid

    t1 = _mk_title("S-TV.001", "Giáo trình Cơ sở dữ liệu", "book", cat_csdl, pub_id, 2022, "S-TV")
    t2 = _mk_title("LV.001", "Luận văn Học máy nâng cao", "thesis", cat_khdl, None, 2023, "LV", degree="Thạc sĩ")
    t3 = _mk_title("S-TV.002", "Nhập môn Phân tích dữ liệu", "book", cat_khdl, None, 2010, "S-TV")
    t4 = _mk_title("S-TV.003", "Sách CSDL Cổ điển", "book", cat_csdl, pub_id, 2005, "S-TV")
    t5 = _mk_title("KH.001", "Báo cáo Toán ứng dụng", "research_report", cat_toan, None, 2018, "KH", survey="Khoa Toán")
    t6 = _mk_title("S-TV.004", "Sách đã thanh lý", "book", cat_csdl, pub_id, 2001, "S-TV")

    def _mk_copy(tid, sid, barcode, status="available", circ="lend"):
        return db.execute(
            text(
                "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
                "VALUES (:tid, :sid, :bc, 80000, :circ, :st) RETURNING id"
            ),
            {"tid": tid, "sid": sid, "bc": barcode, "circ": circ, "st": status},
        ).scalar_one()

    c1a = _mk_copy(t1, shelf_a101, "BC-R-1A", "on_loan", "lend")
    c1b = _mk_copy(t1, shelf_a101, "BC-R-1B", "on_loan", "lend")
    c1c = _mk_copy(t1, shelf_a101, "BC-R-1C", "available", "lend")
    _mk_copy(t1, shelf_a102, "BC-R-1D", "available", "reference")

    c2a = _mk_copy(t2, shelf_b111, "BC-R-2A", "on_loan", "lend")
    _mk_copy(t2, shelf_b111, "BC-R-2B", "on_hold", "lend")

    c3a = _mk_copy(t3, shelf_a101, "BC-R-3A", "available", "lend")
    _mk_copy(t3, shelf_a101, "BC-R-3B", "in_repair", "lend")
    _mk_copy(t3, shelf_a101, "BC-R-3C", "lost", "lend")
    _mk_copy(t3, shelf_a101, "BC-R-3D", "withdrawn", "lend")

    c4a = _mk_copy(t4, shelf_a102, "BC-R-4A", "available", "lend")
    _mk_copy(t5, shelf_b204, "BC-R-5A", "available", "lend")
    _mk_copy(t6, shelf_a101, "BC-R-6A", "withdrawn", "lend")

    # Loans & Loan Items
    def _mk_loan(rid, borrowed_at):
        return db.execute(
            text("INSERT INTO loans (reader_id, staff_id, loan_type, borrowed_at) VALUES (:rid, :sid, 'home', :bat) RETURNING id"),
            {"rid": rid, "sid": librarian_uid, "bat": borrowed_at},
        ).scalar_one()

    def _mk_item(lid, cid, borrowed_at, due_at, status="borrowed", returned_at=None):
        return db.execute(
            text(
                "INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, returned_at, status, return_condition) "
                "VALUES (:lid, :cid, :bat, :due, :ret, :st, :cond) RETURNING id"
            ),
            {
                "lid": lid,
                "cid": cid,
                "bat": borrowed_at,
                "due": due_at,
                "ret": returned_at,
                "st": status,
                "cond": "normal" if status == "returned" else None,
            },
        ).scalar_one()

    # r1 (active): 3 loans in last 12m (1 today active, 1 returned today 2d late, 1 returned on-time) + 1 loan 3 years ago
    l_r1_today = _mk_loan(r1_id, today_09_vn)
    _mk_item(l_r1_today, c1a, today_09_vn, today_09_vn + timedelta(days=14), "borrowed")

    l_r1_late = _mk_loan(r1_id, today_09_vn - timedelta(days=10))
    li_r1_late = _mk_item(
        l_r1_late, c1c, today_09_vn - timedelta(days=10), today_09_vn - timedelta(days=2), "returned", today_09_vn
    )

    l_r1_ontime = _mk_loan(r1_id, today_09_vn - timedelta(days=30))
    _mk_item(
        l_r1_ontime, c2a, today_09_vn - timedelta(days=30), today_09_vn - timedelta(days=16), "returned", today_09_vn - timedelta(days=20)
    )

    old_b = now_utc - timedelta(days=1100)
    l_r1_old = _mk_loan(r1_id, old_b)
    _mk_item(l_r1_old, c4a, old_b, old_b + timedelta(days=14), "returned", old_b + timedelta(days=10))

    # r2 (frequent_late): 2 overdue active items (10d late and 3d late)
    l_r2_1 = _mk_loan(r2_id, now_utc - timedelta(days=25))
    li_r2_10d = _mk_item(l_r2_1, c1b, now_utc - timedelta(days=25), now_utc - timedelta(days=10), "borrowed")

    l_r2_2 = _mk_loan(r2_id, now_utc - timedelta(days=15))
    li_r2_3d = _mk_item(l_r2_2, c2a, now_utc - timedelta(days=15), now_utc - timedelta(days=3), "borrowed")

    # r4 (low_activity): 1 on-time returned loan
    l_r4 = _mk_loan(r4_id, today_09_vn - timedelta(days=40))
    _mk_item(
        l_r4, c3a, today_09_vn - timedelta(days=40), today_09_vn - timedelta(days=26), "returned", today_09_vn - timedelta(days=30)
    )

    # Fines & Payments
    f_r1_partial = db.execute(
        text(
            "INSERT INTO fines (reader_id, loan_item_id, type, amount, status) "
            "VALUES (:rid, :li, 'late', 10000, 'unpaid') RETURNING id"
        ),
        {"rid": r1_id, "li": li_r1_late},
    ).scalar_one()
    db.execute(
        text(
            "INSERT INTO fine_payments (fine_id, kind, amount, method, receipt_no, processed_by) "
            "VALUES (:fid, 'payment', 4000, 'cash', 'BL-REP-001', :staff)"
        ),
        {"fid": f_r1_partial, "staff": librarian_uid},
    )
    db.execute(
        text(
            "INSERT INTO fines (reader_id, loan_item_id, type, amount, status, waive_reason, waived_by, waived_at) "
            "VALUES (:rid, :li, 'late', 15000, 'waived', 'Miễn thử', :adm, CURRENT_TIMESTAMP)"
        ),
        {"rid": r1_id, "li": li_r1_late, "adm": admin_uid},
    )
    db.execute(
        text(
            "INSERT INTO fines (reader_id, loan_item_id, type, amount, status) "
            "VALUES (:rid, :li, 'late', 50000, 'unpaid')"
        ),
        {"rid": r2_id, "li": li_r2_10d},
    )

    # Reservations (1 ready + 1 waiting on t1)
    db.execute(
        text(
            "INSERT INTO reservations (reader_id, title_id, assigned_copy_id, status, expires_at) "
            "VALUES (:rid, :tid, :cid, 'ready', :exp)"
        ),
        {"rid": r3_id, "tid": t1, "cid": c1c, "exp": now_utc + timedelta(days=2)},
    )
    db.execute(
        text("INSERT INTO reservations (reader_id, title_id, status) VALUES (:rid, :tid, 'waiting')"),
        {"rid": r4_id, "tid": t1},
    )

    # Title views (3 on t1: 2 by r1, 1 anon; 6 on t2 by r2)
    for _ in range(2):
        db.execute(
            text("INSERT INTO title_views (title_id, user_id, action, viewed_at) VALUES (:tid, :uid, 'view', :vt)"),
            {"tid": t1, "uid": r1_uid, "vt": today_09_vn},
        )
    db.execute(
        text("INSERT INTO title_views (title_id, user_id, action, viewed_at) VALUES (:tid, NULL, 'view', :vt)"),
        {"tid": t1, "vt": today_09_vn},
    )
    for _ in range(6):
        db.execute(
            text("INSERT INTO title_views (title_id, user_id, action, viewed_at) VALUES (:tid, :uid, 'view', :vt)"),
            {"tid": t2, "uid": r2_uid, "vt": today_09_vn},
        )

    # Search logs:
    # - Current month: 'Cơ sở dữ liệu' (2) + 'co so du lieu' (1) => 3 searches (avg_results = (10+8+6)/3 = 8.0), prev_month = 2 => delta = +50.0%
    # - Current month: 'postgresql 17 tuning' (3 searches, result_count=0) => prev_month = 0 => delta = None
    # - Current month: 'quantum computing' (2 searches, result_count=0)
    # - Search with category_id filter for B3
    for q_txt, res_cnt, ts, rid, flt in (
        ("Cơ sở dữ liệu", 10, today_09_vn, r1_id, f'{{"category_id": {cat_csdl}}}'),
        ("Cơ sở dữ liệu", 8, today_09_vn, r1_id, f'{{"category_id": {cat_csdl}}}'),
        ("co so du lieu", 6, today_09_vn, r1_id, None),
        ("Cơ sở dữ liệu", 5, prev_month_ts, r1_id, None),
        ("Cơ sở dữ liệu", 7, prev_month_ts, r1_id, None),
        ("postgresql 17 tuning", 0, today_09_vn, r2_id, None),
        ("PostgreSQL 17 tuning", 0, today_09_vn, r2_id, None),
        ("postgresql 17 tuning", 0, today_09_vn, None, None),
        ("quantum computing", 0, today_09_vn, r3_id, None),
        ("quantum computing", 0, today_09_vn, r3_id, None),
    ):
        db.execute(
            text(
                "INSERT INTO search_logs (reader_id, query_text, filters, result_count, searched_at) "
                "VALUES (:rid, :q, CAST(:flt AS JSONB), :rc, :ts)"
            ),
            {"rid": rid, "q": q_txt, "flt": flt, "rc": res_cnt, "ts": ts},
        )

    # Purchase requests (1 'new' matching 'postgresql 17 tuning', 1 'rejected' matching 'quantum computing')
    db.execute(
        text(
            "INSERT INTO purchase_requests (source_type, requested_title, status) "
            "VALUES ('report_b2', 'PostgreSQL 17 Tuning', 'new')"
        )
    )
    db.execute(
        text(
            "INSERT INTO purchase_requests (source_type, requested_title, status, reject_reason) "
            "VALUES ('report_b2', 'Quantum Computing', 'rejected', 'Ngoài chuyên ngành')"
        )
    )

    # Catalog edits for Q1 weekly progress (2 active edits on 2 distinct titles + 1 undone edit excluded)
    db.execute(
        text(
            "INSERT INTO catalog_edits (title_id, entity_type, entity_id, field_name, old_value, new_value, edited_by, edited_at, is_undone) "
            "VALUES (:t1, 'title', :t1, 'pub_year', NULL, '2022', :staff, :ts, FALSE), "
            "       (:t2, 'title', :t2, 'degree_level', NULL, 'Thạc sĩ', :staff, :ts, FALSE), "
            "       (:t2, 'title', :t2, 'summary', NULL, 'Nháp', :staff, :ts, TRUE)"
        ),
        {"t1": t1, "t2": t2, "staff": librarian_uid, "ts": today_09_vn},
    )

    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            yield {
                "client": client,
                "db": db,
                "librarian_uid": librarian_uid,
                "admin_uid": admin_uid,
                "reader_uid": r1_uid,
                "r1_id": r1_id,
                "r2_id": r2_id,
                "fac_mim": fac_mim,
                "fac_it": fac_it,
                "rt_student": rt_student,
                "rt_lecturer": rt_lecturer,
                "cat_csdl": cat_csdl,
                "cat_khdl": cat_khdl,
                "t1": t1,
                "t2": t2,
                "t3": t3,
                "t4": t4,
                "t5": t5,
                "t6": t6,
                "li_r2_10d": li_r2_10d,
                "li_r2_3d": li_r2_3d,
                "today_vn": today_vn,
                "today_09_vn": today_09_vn,
            }
    finally:
        app.dependency_overrides.clear()


def test_reports_rbac_enforced_across_all_14_endpoints(reports_env) -> None:
    client = reports_env["client"]
    lib_hdr = {"Authorization": f"Bearer {token(reports_env['librarian_uid'])}"}
    adm_hdr = {"Authorization": f"Bearer {token(reports_env['admin_uid'])}"}
    rdr_hdr = {"Authorization": f"Bearer {token(reports_env['reader_uid'])}"}

    for path in ALL_REPORT_ENDPOINTS:
        assert client.get(path).status_code == 401, f"Guest must get 401 on {path}"
        assert client.get(path, headers=rdr_hdr).status_code == 403, f"Reader must get 403 on {path}"
        assert client.get(path, headers=lib_hdr).status_code == 200, f"Librarian must get 200 on {path}"
        assert client.get(path, headers=adm_hdr).status_code == 200, f"Admin must get 200 on {path}"


def test_reports_s1_to_s7_exact_values_and_filters(reports_env) -> None:
    client = reports_env["client"]
    hdr = {"Authorization": f"Bearer {token(reports_env['librarian_uid'])}"}

    # S1: Dashboard
    s1 = client.get("/api/v1/reports/dashboard", headers=hdr).json()
    assert s1["active_loans"] == 3
    assert s1["loans_today"] == 1
    assert s1["returns_today"] == 1
    assert s1["overdue_items"] == 2
    assert s1["unpaid_fines_total"] == pytest.approx(56000.0)
    assert s1["ready_holds"] == 1
    assert s1["waiting_holds"] == 1
    assert s1["pending_readers"] == 1
    assert s1["new_purchase_requests"] == 1
    assert s1["incomplete_titles"] == 2
    assert s1["avg_quality_score"] == pytest.approx(92.5)

    # S2: Loans summary (total 7 loan_items across all time; filter by faculty IT -> 3)
    s2_all = client.get("/api/v1/reports/loans-summary", headers=hdr).json()
    assert s2_all["total_loans"] == 7
    assert len(s2_all["faculties"]) >= 2

    s2_it = client.get(
        "/api/v1/reports/loans-summary",
        params={"faculty_id": reports_env["fac_it"], "doc_type": "book"},
        headers=hdr,
    ).json()
    assert s2_it["total_loans"] == 2  # r2 borrowed t1 (book) + r4 borrowed t3 (book)

    # S3: Overdue + debt (2 items, ordered by due_at ASC: 10d overdue first, then 3d overdue)
    s3 = client.get("/api/v1/reports/overdue-debt", params={"page": 1, "page_size": 1}, headers=hdr).json()
    assert s3["total"] == 2
    assert len(s3["items"]) == 1
    assert s3["items"][0]["loan_item_id"] == reports_env["li_r2_10d"]
    assert s3["items"][0]["days_overdue"] == 10
    assert s3["items"][0]["reader_debt"] == pytest.approx(50000.0)

    s3_min = client.get("/api/v1/reports/overdue-debt", params={"min_days_late": 5}, headers=hdr).json()
    assert s3_min["total"] == 1
    assert s3_min["items"][0]["loan_item_id"] == reports_env["li_r2_10d"]

    s3_mim = client.get(
        "/api/v1/reports/overdue-debt", params={"faculty_id": reports_env["fac_mim"]}, headers=hdr
    ).json()
    assert s3_mim["total"] == 0

    # S4: Top titles per category with RANK()
    s4 = client.get("/api/v1/reports/top-titles", params={"top_n": 1}, headers=hdr).json()
    by_cat = {row["category_id"]: row for row in s4["items"]}
    assert by_cat[reports_env["cat_csdl"]]["title_id"] == reports_env["t1"]
    assert by_cat[reports_env["cat_csdl"]]["loan_count"] == 3
    assert by_cat[reports_env["cat_csdl"]]["rank_in_category"] == 1
    assert by_cat[reports_env["cat_khdl"]]["title_id"] == reports_env["t2"]
    assert by_cat[reports_env["cat_khdl"]]["loan_count"] == 2
    assert by_cat[reports_env["cat_khdl"]]["rank_in_category"] == 1

    # S5: Inventory status by shelf (5 available: c1c, c1d, c3a, c4a, c5a; 13 total copies)
    s5 = client.get("/api/v1/reports/inventory-status", headers=hdr).json()
    assert s5["summary"] == {
        "available": 5,
        "on_loan": 3,
        "on_hold": 1,
        "in_repair": 1,
        "lost": 1,
        "withdrawn": 2,
        "total": 13,
    }
    s5_ref = client.get(
        "/api/v1/reports/inventory-status", params={"circulation_type": "reference", "shelf_code": "A1-02"}, headers=hdr
    ).json()
    assert len(s5_ref["items"]) == 1
    assert s5_ref["items"][0]["available"] == 1
    assert s5_ref["summary"]["total"] == 1

    # S6: Dormant titles (t5 never borrowed -> first, t4 3y ago -> second; t6 all-withdrawn excluded)
    s6 = client.get("/api/v1/reports/dormant-titles", params={"years": 2}, headers=hdr).json()
    assert s6["total"] == 2
    assert [row["title_id"] for row in s6["items"]] == [reports_env["t5"], reports_env["t4"]]
    assert s6["items"][0]["last_borrowed_at"] is None
    assert s6["items"][0]["shelves"] == ["B2-04"]
    assert s6["items"][1]["last_borrowed_at"] is not None
    assert s6["items"][1]["shelves"] == ["A1-02"]

    s6_4y = client.get("/api/v1/reports/dormant-titles", params={"years": 4}, headers=hdr).json()
    assert s6_4y["total"] == 1
    assert s6_4y["items"][0]["title_id"] == reports_env["t5"]

    # S7: High demand ((loan + waiting + view) / GREATEST(copy_count, 1))
    s7 = client.get("/api/v1/reports/high-demand", headers=hdr).json()
    ratios = {row["title_id"]: row for row in s7["items"]}
    assert s7["items"][0]["title_id"] == reports_env["t2"]
    assert ratios[reports_env["t2"]]["demand_ratio"] == pytest.approx(4.0)  # (2 + 0 + 6) / 2
    assert ratios[reports_env["t1"]]["demand_ratio"] == pytest.approx(2.0)  # (3 + 2 + 3) / 4
    assert ratios[reports_env["t3"]]["demand_ratio"] == pytest.approx(0.33)  # (1 + 0 + 0) / 3

    s7_min = client.get("/api/v1/reports/high-demand", params={"min_ratio": 3.0}, headers=hdr).json()
    assert [r["title_id"] for r in s7_min["items"]] == [reports_env["t2"]]


def test_reports_s3_debt_is_per_fine(reports_env) -> None:
    db = reports_env["db"]
    staff = reports_env["librarian_uid"]
    r2_id = reports_env["r2_id"]

    def _fine(amount: int) -> int:
        return db.execute(
            text("INSERT INTO fines (reader_id, loan_item_id, type, amount) VALUES (:rid, :li, 'late', :amt) RETURNING id"),
            {"rid": r2_id, "li": reports_env["li_r2_10d"], "amt": amount},
        ).scalar_one()

    def _pay(fid: int, kind: str, amount: int, receipt: str) -> None:
        db.execute(
            text(
                "INSERT INTO fine_payments (fine_id, kind, amount, method, receipt_no, processed_by) "
                "VALUES (:fid, :kind, :amt, 'cash', :rc, :staff)"
            ),
            {"fid": fid, "kind": kind, "amt": amount, "rc": receipt, "staff": staff},
        )

    # r2 already owes 50,000 (unpaid). Add: 50,000 with 40,000 paid then waived; 30,000 with 10,000 paid;
    # 20,000 fully paid then refunded. Expected debt: 50,000 + 20,000 = 70,000 (old formula gave 30,000).
    waived = _fine(50000)
    _pay(waived, "payment", 40000, "BL-S3-W")
    db.execute(
        text("UPDATE fines SET status = 'waived', waive_reason = 'Miễn thử', waived_by = :staff, waived_at = now() WHERE id = :fid"),
        {"fid": waived, "staff": staff},
    )
    _pay(_fine(30000), "payment", 10000, "BL-S3-P")
    refunded = _fine(20000)
    _pay(refunded, "payment", 20000, "BL-S3-R1")
    _pay(refunded, "refund", 20000, "BL-S3-R2")
    db.commit()

    hdr = {"Authorization": f"Bearer {token(staff)}"}
    s3 = reports_env["client"].get("/api/v1/reports/overdue-debt", headers=hdr).json()
    assert [item["reader_debt"] for item in s3["items"]] == [pytest.approx(70000.0), pytest.approx(70000.0)]
    view_debt = db.execute(text("SELECT debt_total FROM v_reader_debt WHERE reader_id = :rid"), {"rid": r2_id}).scalar_one()
    assert view_debt == 70000


def test_reports_b1_to_b6_and_q1_exact_values(reports_env) -> None:
    client = reports_env["client"]
    hdr = {"Authorization": f"Bearer {token(reports_env['librarian_uid'])}"}

    # B1: Top keywords with LAG() across current vs previous month
    b1 = client.get("/api/v1/reports/top-keywords", params={"period": "month"}, headers=hdr).json()
    assert b1["period"] == "month"
    by_kw = {row["query_text"].lower(): row for row in b1["items"]}
    # Accent-insensitive normalization groups 'Cơ sở dữ liệu' (2) + 'co so du lieu' (1) = 3, prev = 2 -> +50.0%
    csdl_kw = next(r for r in b1["items"] if "so du lieu" in r["query_text"].lower() or "sở dữ liệu" in r["query_text"].lower())
    assert csdl_kw["search_count"] == 3
    assert csdl_kw["prev_count"] == 2
    assert csdl_kw["delta_pct"] == pytest.approx(50.0)
    assert csdl_kw["avg_results"] == pytest.approx(8.0)

    pg_kw = by_kw["postgresql 17 tuning"]
    assert pg_kw["search_count"] == 3
    assert pg_kw["prev_count"] == 0
    assert pg_kw["delta_pct"] is None
    assert pg_kw["avg_results"] == pytest.approx(0.0)

    # B2: Zero-result keywords + has_purchase_request (open request = True, rejected = False)
    b2 = client.get("/api/v1/reports/zero-result-keywords", params={"min_count": 2}, headers=hdr).json()
    assert len(b2["items"]) == 2
    assert b2["items"][0]["search_count"] == 3
    assert b2["items"][0]["has_purchase_request"] is True
    assert b2["items"][1]["search_count"] == 2
    assert b2["items"][1]["has_purchase_request"] is False

    # B3: Category interest (UNION ALL of search_logs + title_views + loan_items)
    b3_mim = client.get(
        "/api/v1/reports/category-interest",
        params={"faculty_id": reports_env["fac_mim"], "reader_type_id": reports_env["rt_student"]},
        headers=hdr,
    ).json()
    csdl_row = next(r for r in b3_mim["items"] if r["category_id"] == reports_env["cat_csdl"])
    assert csdl_row["search_count"] == 2
    assert csdl_row["view_count"] == 2
    assert csdl_row["loan_count"] == 3  # r1 borrowed t1 (2) + t4 (1)
    assert csdl_row["total_interactions"] == 7

    # B4: Peak hours in Asia/Ho_Chi_Minh timezone
    today_vn = reports_env["today_vn"]
    b4_searches = client.get(
        "/api/v1/reports/peak-hours",
        params={"metric": "searches", "date_from": today_vn.isoformat(), "date_to": today_vn.isoformat()},
        headers=hdr,
    ).json()
    assert len(b4_searches["items"]) == 1
    expected_dow = (today_vn.weekday() + 1) % 7  # Postgres DOW: 0=Sun..6=Sat
    assert b4_searches["items"][0]["dow"] == expected_dow
    assert b4_searches["items"][0]["hour"] == 9
    assert b4_searches["items"][0]["loan_count"] == 0
    assert b4_searches["items"][0]["search_count"] == 8
    assert b4_searches["items"][0]["total_count"] == 8

    b4_all = client.get(
        "/api/v1/reports/peak-hours",
        params={"metric": "all", "date_from": today_vn.isoformat(), "date_to": today_vn.isoformat()},
        headers=hdr,
    ).json()
    assert b4_all["items"][0]["loan_count"] == 1
    assert b4_all["items"][0]["search_count"] == 8
    assert b4_all["items"][0]["total_count"] == 9

    # B5: Individual reader behavior by card_no, student_code, and numeric reader_id
    for q_val in ("TV-R001", "SV-R001", str(reports_env["r1_id"])):
        b5 = client.get("/api/v1/reports/reader-behavior", params={"q": q_val}, headers=hdr).json()
        assert b5["reader"]["id"] == reports_env["r1_id"]
        assert b5["metrics"]["total_loans"] == 4
        assert b5["metrics"]["late_count"] == 1
        assert b5["metrics"]["avg_days_late"] == pytest.approx(2.0)
        assert b5["metrics"]["total_fines"] == pytest.approx(10000.0)  # excludes 15,000 waived fine
        assert b5["metrics"]["debt_total"] == pytest.approx(6000.0)  # 10,000 - 4,000 paid
        assert len(b5["top_categories"]) == 2
        assert b5["top_categories"][0]["rank"] == 1
        assert b5["top_categories"][0]["loan_count"] == 3
        assert b5["top_categories"][1]["rank"] == 2
        assert b5["top_categories"][1]["loan_count"] == 1

    # B6: Reader segments (5 non-closed readers: 1 active, 1 frequent_late, 1 dormant_12m, 2 low_activity)
    b6 = client.get("/api/v1/reports/reader-segments", headers=hdr).json()
    assert b6["total_readers"] == 5
    segs = {item["segment"]: item for item in b6["items"]}
    assert segs["active"]["reader_count"] == 1
    assert segs["active"]["share_pct"] == pytest.approx(20.0)
    assert segs["active"]["total_debt"] == pytest.approx(6000.0)
    assert segs["frequent_late"]["reader_count"] == 1
    assert segs["frequent_late"]["total_debt"] == pytest.approx(50000.0)
    assert segs["dormant_12m"]["reader_count"] == 1
    assert segs["low_activity"]["reader_count"] == 2
    assert segs["low_activity"]["share_pct"] == pytest.approx(40.0)

    # Q1: Data quality completeness + weekly progress (undone edit excluded)
    q1 = client.get("/api/v1/reports/data-quality", headers=hdr).json()
    assert q1["summary"] == {
        "total_titles": 6,
        "complete_titles": 4,
        "incomplete_titles": 2,
        "avg_completeness_score": pytest.approx(92.5),
    }
    assert sorted(q1["source_sheets"]) == ["KH", "LV", "S-TV"]
    grp_stv = next(g for g in q1["by_group"] if g["doc_type"] == "book" and g["source_sheet"] == "S-TV")
    assert grp_stv["title_count"] == 4
    assert grp_stv["fields"]["publisher"] == pytest.approx(75.0)  # 3/4 books have publisher
    assert grp_stv["fields"]["supervisor"] is None
    assert grp_stv["fields"]["survey_org"] is None

    grp_lv = next(g for g in q1["by_group"] if g["doc_type"] == "thesis" and g["source_sheet"] == "LV")
    assert grp_lv["fields"]["supervisor"] == pytest.approx(0.0)
    assert grp_lv["fields"]["degree_level"] == pytest.approx(100.0)
    assert grp_lv["fields"]["publisher"] is None

    assert len(q1["weekly_progress"]) == 1
    assert q1["weekly_progress"][0]["edits_count"] == 2
    assert q1["weekly_progress"][0]["titles_improved"] == 2


def test_reports_validation_and_edge_cases(reports_env) -> None:
    client = reports_env["client"]
    hdr = {"Authorization": f"Bearer {token(reports_env['librarian_uid'])}"}

    # Invalid date range (date_from > date_to) -> 422
    for path in (
        "/api/v1/reports/top-titles",
        "/api/v1/reports/zero-result-keywords",
        "/api/v1/reports/category-interest",
        "/api/v1/reports/peak-hours",
    ):
        res = client.get(path, params={"date_from": "2026-12-31", "date_to": "2026-01-01"}, headers=hdr)
        assert res.status_code == 422, f"Expected 422 for inverted date range on {path}"

    # B5 edge cases: missing q -> 422, whitespace q -> 422, unknown/Unicode/huge BIGINT -> 404 (never 500)
    assert client.get("/api/v1/reports/reader-behavior", headers=hdr).status_code == 422
    assert client.get("/api/v1/reports/reader-behavior", params={"q": "   "}, headers=hdr).status_code == 422
    assert client.get("/api/v1/reports/reader-behavior", params={"q": "NOT-EXIST-999"}, headers=hdr).status_code == 404
    assert client.get("/api/v1/reports/reader-behavior", params={"q": "²"}, headers=hdr).status_code == 404
    assert client.get("/api/v1/reports/reader-behavior", params={"q": "³"}, headers=hdr).status_code == 404
    assert client.get("/api/v1/reports/reader-behavior", params={"q": "99999999999999999999999"}, headers=hdr).status_code == 404

    # B3 regression: malformed / non-object / overflowing category_id JSONB filters must never crash with 22P02/22003
    db = reports_env["db"]
    for bad_filter in ('{"category_id": "abc"}', '{"category_id": "9999999999999999999999"}', '["not-an-object"]'):
        db.execute(
            text(
                "INSERT INTO search_logs (query_text, filters, result_count) "
                "VALUES ('bad filter test', CAST(:flt AS JSONB), 1)"
            ),
            {"flt": bad_filter},
        )
    db.commit()
    b3_safe = client.get("/api/v1/reports/category-interest", headers=hdr)
    assert b3_safe.status_code == 200, b3_safe.text

    # Invalid enum params -> 422
    assert client.get("/api/v1/reports/top-keywords", params={"period": "quarter"}, headers=hdr).status_code == 422
    assert client.get("/api/v1/reports/peak-hours", params={"metric": "views"}, headers=hdr).status_code == 422
    assert client.get("/api/v1/reports/loans-summary", params={"doc_type": "magazine"}, headers=hdr).status_code == 422


def test_reports_b1_weekly_lag_and_empty_db_safety(core_pg_db, monkeypatch) -> None:  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    db = core_pg_db
    lib_uid = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'empty-lib@test.local', 'Lib Empty' FROM roles WHERE name = 'librarian' RETURNING id"
        )
    ).scalar_one()
    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            hdr = {"Authorization": f"Bearer {token(lib_uid)}"}
            # Empty DB returns 200 with zeroed aggregates for all 13 non-lookup reports
            for path in ALL_REPORT_ENDPOINTS:
                if "reader-behavior" in path:
                    assert client.get(path, headers=hdr).status_code == 404
                else:
                    res = client.get(path, headers=hdr)
                    assert res.status_code == 200, f"Empty DB failed on {path}: {res.text}"

            # B1 weekly LAG(): 4 searches this week vs 2 last week -> +100.0%
            now_utc = datetime.now(timezone.utc)
            today_vn = now_utc.astimezone(VN_TZ).date()
            this_week_ts = datetime(today_vn.year, today_vn.month, today_vn.day, 10, 0, 0, tzinfo=VN_TZ)
            last_week_ts = this_week_ts - timedelta(days=7)
            for ts in (this_week_ts, this_week_ts, this_week_ts, this_week_ts, last_week_ts, last_week_ts):
                db.execute(
                    text("INSERT INTO search_logs (query_text, result_count, searched_at) VALUES ('lưu trữ số', 5, :ts)"),
                    {"ts": ts},
                )
            db.commit()

            wk = client.get("/api/v1/reports/top-keywords", params={"period": "week"}, headers=hdr).json()
            assert wk["period"] == "week"
            assert len(wk["items"]) == 1
            assert wk["items"][0]["search_count"] == 4
            assert wk["items"][0]["prev_count"] == 2
            assert wk["items"][0]["delta_pct"] == pytest.approx(100.0)
    finally:
        app.dependency_overrides.clear()

