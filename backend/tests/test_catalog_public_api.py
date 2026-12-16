from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.app.core import security
from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import SECRET, token


@pytest.fixture
def catalog_client(core_pg_db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    db = core_pg_db

    staff_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'staff-cat@test.local', 'Staff Cat' FROM roles WHERE name='librarian' RETURNING id"
        )
    ).scalar_one()
    reader_user_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'reader-cat@test.local', 'Reader Secret Name' FROM roles WHERE name='reader' RETURNING id"
        )
    ).scalar_one()
    reader_id = db.execute(
        text(
            "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
            "VALUES (:uid, (SELECT id FROM reader_types WHERE code='student'), "
            "(SELECT id FROM faculties WHERE code='MIM'), 'DG-2026-888888', '23008888', 'active', '2027-12-31') RETURNING id"
        ),
        {"uid": reader_user_id},
    ).scalar_one()

    cat_csdl = db.execute(text("SELECT id FROM categories WHERE code='CSDL'")).scalar_one()
    cat_khdl = db.execute(text("SELECT id FROM categories WHERE code='KHDL'")).scalar_one()
    shelf_a1 = db.execute(text("SELECT id FROM shelves WHERE code='A1-01'")).scalar_one()
    shelf_b1 = db.execute(text("SELECT id FROM shelves WHERE code='B1-11'")).scalar_one()

    pub_vnu = db.execute(
        text("INSERT INTO publishers (name, normalized_name) VALUES ('NXB ĐHQGHN', fn_normalize_vi_text('NXB ĐHQGHN')) RETURNING id")
    ).scalar_one()
    author_a = db.execute(
        text("INSERT INTO authors (full_name, normalized_name) VALUES ('Nguyễn Văn An', fn_normalize_vi_text('Nguyễn Văn An')) RETURNING id")
    ).scalar_one()
    supervisor_b = db.execute(
        text("INSERT INTO authors (full_name, normalized_name) VALUES ('PGS.TS. Trần Thị Bình', fn_normalize_vi_text('PGS.TS. Trần Thị Bình')) RETURNING id")
    ).scalar_one()

    # Title 1: Book with 1 available lend copy, 1 on_loan copy, 1 withdrawn copy, plus cover & full_text files
    t1 = db.execute(
        text(
            "INSERT INTO titles (call_number, title, doc_type, category_id, publisher_id, pub_year, pub_year_raw, isbn, language, summary) "
            "VALUES ('S-TV.014', 'Giáo trình Cơ sở dữ liệu', 'book', :cat, :pub, 2022, '2022', '978-604-01', 'Tiếng Việt', 'Tóm tắt CSDL') RETURNING id"
        ),
        {"cat": cat_csdl, "pub": pub_vnu},
    ).scalar_one()
    db.execute(
        text("INSERT INTO title_contributors (title_id, author_id, role, display_order) VALUES (:tid, :aid, 'author', 1)"),
        {"tid": t1, "aid": author_a},
    )
    c1_avail = db.execute(
        text("INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) VALUES (:tid, :sid, 'BC-CAT-01', 80000, 'lend', 'available') RETURNING id"),
        {"tid": t1, "sid": shelf_a1},
    ).scalar_one()
    c1_loan = db.execute(
        text("INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) VALUES (:tid, :sid, 'BC-CAT-02', 80000, 'lend', 'on_loan') RETURNING id"),
        {"tid": t1, "sid": shelf_a1},
    ).scalar_one()
    db.execute(
        text("INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) VALUES (:tid, :sid, 'BC-CAT-03', 80000, 'lend', 'withdrawn')"),
        {"tid": t1, "sid": shelf_a1},
    )
    loan_id = db.execute(
        text("INSERT INTO loans (reader_id, staff_id, loan_type) VALUES (:rid, :sid, 'home') RETURNING id"),
        {"rid": reader_id, "sid": staff_id},
    ).scalar_one()
    now = datetime.now(timezone.utc)
    due = now + timedelta(days=10)
    db.execute(
        text("INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, status) VALUES (:lid, :cid, :b, :d, 'borrowed')"),
        {"lid": loan_id, "cid": c1_loan, "b": now, "d": due},
    )
    # Add 2 historical returned loans on c1_avail so t1 has highest loan_count=3
    for days_ago in (40, 20):
        old_b = now - timedelta(days=days_ago)
        db.execute(
            text(
                "INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, returned_at, status, return_condition) "
                "VALUES (:lid, :cid, :b, :d, :r, 'returned', 'normal')"
            ),
            {"lid": loan_id, "cid": c1_avail, "b": old_b, "d": old_b + timedelta(days=7), "r": old_b + timedelta(days=5)},
        )

    cover_id = db.execute(
        text(
            "INSERT INTO title_files (title_id, kind, access_level, original_name, storage_key, mime, size, sha256, uploaded_by) "
            "VALUES (:tid, 'cover', 'public', 'cover.png', :key, 'image/png', 1024, :sha, :uid) RETURNING id"
        ),
        {"tid": t1, "key": uuid4(), "sha": "1" * 64, "uid": staff_id},
    ).scalar_one()
    pdf_id = db.execute(
        text(
            "INSERT INTO title_files (title_id, kind, access_level, original_name, storage_key, mime, size, sha256, uploaded_by) "
            "VALUES (:tid, 'full_text', 'member', 'csdl.pdf', :key, 'application/pdf', 20480, :sha, :uid) RETURNING id"
        ),
        {"tid": t1, "key": uuid4(), "sha": "2" * 64, "uid": staff_id},
    ).scalar_one()
    # Soft-deleted file must never be exposed
    db.execute(
        text(
            "INSERT INTO title_files (title_id, kind, access_level, original_name, storage_key, mime, size, sha256, uploaded_by, deleted_at) "
            "VALUES (:tid, 'toc', 'public', 'old-toc.pdf', :key, 'application/pdf', 512, :sha, :uid, CURRENT_TIMESTAMP)"
        ),
        {"tid": t1, "key": uuid4(), "sha": "3" * 64, "uid": staff_id},
    )

    # Title 2: Reference-only thesis (2025, KHDL, no lend copies)
    t2 = db.execute(
        text(
            "INSERT INTO titles (call_number, title, doc_type, category_id, pub_year, degree_level, education_system, cohort) "
            "VALUES ('LV.01', 'Ứng dụng Học máy trong Phân tích Văn bản', 'thesis', :cat, 2025, 'Thạc sĩ', 'Chính quy', 'K28') RETURNING id"
        ),
        {"cat": cat_khdl},
    ).scalar_one()
    db.execute(
        text("INSERT INTO title_contributors (title_id, author_id, role, display_order) VALUES (:tid, :aid, 'supervisor', 1)"),
        {"tid": t2, "aid": supervisor_b},
    )
    db.execute(
        text("INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) VALUES (:tid, :sid, 'BC-CAT-04', 0, 'reference', 'available')"),
        {"tid": t2, "sid": shelf_b1},
    )
    db.commit()

    def db_dependency():
        try:
            yield db
        finally:
            db.rollback()

    app.dependency_overrides[get_db] = db_dependency
    try:
        with TestClient(app) as client:
            yield client, db, {
                "t1": t1,
                "t2": t2,
                "cat_csdl": cat_csdl,
                "cat_khdl": cat_khdl,
                "cover_id": str(cover_id),
                "pdf_id": str(pdf_id),
                "reader_user_id": reader_user_id,
                "reader_id": reader_id,
            }
    finally:
        app.dependency_overrides.clear()


def test_list_documents_search_filters_sorting_and_search_logs(catalog_client) -> None:
    client, db, ids = catalog_client

    # 1. Empty query returns paginated list and MUST NOT write search_logs
    plain = client.get("/api/v1/documents?page=1&page_size=10")
    assert plain.status_code == 200, plain.text
    body = plain.json()
    assert body["total"] == 2 and body["page"] == 1 and body["page_size"] == 10
    assert db.execute(text("SELECT count(*) FROM search_logs")).scalar_one() == 0

    # 2. Accent-insensitive Vietnamese search matches title & logs search_logs (guest -> reader_id IS NULL)
    search = client.get("/api/v1/documents?q=co+so+du+lieu")
    assert search.status_code == 200, search.text
    s_body = search.json()
    assert s_body["total"] == 1
    item = s_body["items"][0]
    assert item["id"] == ids["t1"]
    assert item["cover_url"] == f"/api/v1/documents/{ids['t1']}/files/{ids['cover_id']}/download"
    assert item["contributors"] == [{"name": "Nguyễn Văn An", "role": "author"}]
    assert item["availability"]["total"] == 2  # excludes withdrawn copy
    assert item["availability"]["lend_total"] == 2
    assert item["availability"]["lend_available"] == 1
    assert item["availability"]["shelves"] == ["A1-01"]

    log_row = db.execute(text("SELECT reader_id, query_text, result_count FROM search_logs")).mappings().one()
    assert log_row["reader_id"] is None and log_row["query_text"] == "co so du lieu" and log_row["result_count"] == 1

    # 3. Logged-in reader search attaches reader_id in search_logs; matches supervisor/call_number
    auth_search = client.get(
        "/api/v1/documents?q=LV.01",
        headers={"Authorization": f"Bearer {token(ids['reader_user_id'])}"},
    )
    assert auth_search.status_code == 200
    assert auth_search.json()["total"] == 1 and auth_search.json()["items"][0]["id"] == ids["t2"]
    assert db.execute(text("SELECT count(*) FROM search_logs WHERE reader_id = :rid"), {"rid": ids["reader_id"]}).scalar_one() == 1

    # 4. Filters: available_only, doc_type, category_id, year range
    avail_only = client.get("/api/v1/documents?available_only=true")
    assert [i["id"] for i in avail_only.json()["items"]] == [ids["t1"]]

    by_type = client.get(f"/api/v1/documents?doc_type=thesis&category_id={ids['cat_khdl']}&year_from=2024&year_to=2026")
    assert [i["id"] for i in by_type.json()["items"]] == [ids["t2"]]

    # 5. Sorting: year (2025 before 2022) vs loans (t1 with 3 loans before t2 with 0)
    by_year = client.get("/api/v1/documents?sort=year")
    assert [i["id"] for i in by_year.json()["items"]] == [ids["t2"], ids["t1"]]

    by_loans = client.get("/api/v1/documents?sort=loans")
    assert [i["id"] for i in by_loans.json()["items"]] == [ids["t1"], ids["t2"]]

    # 6. Validation edge cases -> 422
    assert client.get("/api/v1/documents?year_from=2026&year_to=2020").status_code == 422
    assert client.get("/api/v1/documents?doc_type=unknown").status_code == 422
    assert client.get("/api/v1/documents?page=0").status_code == 422


def test_document_detail_privacy_files_views_and_errors(catalog_client) -> None:
    client, db, ids = catalog_client

    # Guest detail view on Book (t1)
    res = client.get(f"/api/v1/documents/{ids['t1']}")
    assert res.status_code == 200, res.text
    doc = res.json()
    assert doc["id"] == ids["t1"]
    assert doc["publisher"] == "NXB ĐHQGHN"
    assert doc["summary"] == "Tóm tắt CSDL" and doc["abstract"] == "Tóm tắt CSDL"
    assert doc["categories"] == [{"id": ids["cat_csdl"], "name": "Cơ sở dữ liệu & Hệ thống thông tin"}]
    assert doc["cover_url"] == f"/api/v1/documents/{ids['t1']}/files/{ids['cover_id']}/download"

    # Copies exclude withdrawn, show due_at on on_loan copy, and NEVER leak borrower PII
    assert len(doc["copies"]) == 2
    assert all(c["status"] != "withdrawn" for c in doc["copies"])
    on_loan_copy = next(c for c in doc["copies"] if c["status"] == "on_loan")
    assert on_loan_copy["due_at"] is not None
    raw_text = res.text
    assert "Reader Secret Name" not in raw_text
    assert "DG-2026-888888" not in raw_text
    assert "23008888" not in raw_text

    # Files exclude soft-deleted files, expose canonical download_url, never expose storage_key
    assert len(doc["files"]) == 2
    assert all("storage_key" not in f for f in doc["files"])
    pdf_meta = next(f for f in doc["files"] if f["kind"] == "full_text")
    assert pdf_meta["id"] == ids["pdf_id"]
    assert pdf_meta["file_size"] == 20480
    assert pdf_meta["download_url"] == f"/api/v1/documents/{ids['t1']}/files/{ids['pdf_id']}/download"

    # Authenticated detail view on Thesis (t2) exposes academic fields & records user_id in title_views
    res2 = client.get(
        f"/api/v1/documents/{ids['t2']}",
        headers={"Authorization": f"Bearer {token(ids['reader_user_id'])}"},
    )
    assert res2.status_code == 200, res2.text
    doc2 = res2.json()
    assert doc2["degree_level"] == "Thạc sĩ"
    assert doc2["education_system"] == "Chính quy" and doc2["program_type"] == "Chính quy"
    assert doc2["cohort"] == "K28"

    views = db.execute(text("SELECT title_id, user_id, action FROM title_views ORDER BY id")).mappings().all()
    assert len(views) == 2
    assert views[0]["title_id"] == ids["t1"] and views[0]["user_id"] is None and views[0]["action"] == "view"
    assert views[1]["title_id"] == ids["t2"] and views[1]["user_id"] == ids["reader_user_id"] and views[1]["action"] == "view"

    # 404 & 422 edge cases
    assert client.get("/api/v1/documents/999999").status_code == 404
    assert client.get("/api/v1/documents/0").status_code == 422
    assert client.get("/api/v1/documents/abc").status_code == 422


def test_list_documents_review_regressions(catalog_client) -> None:
    client, db, ids = catalog_client

    # Insert a long title to verify pg_trgm word_similarity on typos/short queries
    long_title_id = db.execute(
        text(
            "INSERT INTO titles (call_number, title, doc_type, category_id, pub_year) "
            "VALUES ('LV.99', 'Nghiên cứu tối ưu hoá truy vấn trên cơ sở dữ liệu quan hệ quy mô lớn', "
            "'thesis', :cat, 2024) RETURNING id"
        ),
        {"cat": ids["cat_csdl"]},
    ).scalar_one()
    db.commit()

    # 1. Fuzzy search via word_similarity works on long titles
    res_truy_vn = client.get("/api/v1/documents", params={"q": "truy vn"})
    assert res_truy_vn.status_code == 200, res_truy_vn.text
    assert long_title_id in [i["id"] for i in res_truy_vn.json()["items"]]

    res_csdl_typo = client.get("/api/v1/documents", params={"q": "co so du lieuu"})
    assert res_csdl_typo.status_code == 200, res_csdl_typo.text
    assert long_title_id in [i["id"] for i in res_csdl_typo.json()["items"]]

    # 2. LIKE wildcards (%, _, \) are escaped and must NOT return all documents
    for wildcard in ("%", "_", "\\", "%%__"):
        res_wild = client.get("/api/v1/documents", params={"q": wildcard})
        assert res_wild.status_code == 200, res_wild.text
        assert res_wild.json()["total"] == 0, f"Wildcard {wildcard!r} unexpectedly matched documents"

    # 3. Pagination beyond page 1 MUST NOT write duplicate search_logs rows
    db.execute(text("DELETE FROM search_logs"))
    db.commit()

    p1 = client.get("/api/v1/documents", params={"q": "co so du lieu", "page": 1, "page_size": 1})
    assert p1.status_code == 200 and p1.json()["total"] == 2
    assert db.execute(text("SELECT count(*) FROM search_logs")).scalar_one() == 1

    p2 = client.get("/api/v1/documents", params={"q": "co so du lieu", "page": 2, "page_size": 1})
    assert p2.status_code == 200 and len(p2.json()["items"]) == 1
    p3 = client.get("/api/v1/documents", params={"q": "co so du lieu", "page": 3, "page_size": 1})
    assert p3.status_code == 200 and p3.json()["items"] == []
    assert db.execute(text("SELECT count(*) FROM search_logs")).scalar_one() == 1

    # 4. Huge page numbers are rejected cleanly with 422 instead of 500
    assert client.get("/api/v1/documents", params={"page": 10**18}).status_code == 422
    assert client.get("/api/v1/documents", params={"page": 10001}).status_code == 422
    ok_max_page = client.get("/api/v1/documents", params={"page": 10000})
    assert ok_max_page.status_code == 200 and ok_max_page.json()["items"] == []
