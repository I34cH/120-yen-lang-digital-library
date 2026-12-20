from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from io import BytesIO
import threading

from pypdf import PdfWriter
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core import security
from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.modules.admin import service as admin_service
from backend.app.modules.admin.schemas import MergeDuplicatesRequest
from backend.app.modules.documents.storage import LocalStorage, get_storage
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import SECRET, token


@pytest.fixture
def catalog_admin_env(core_pg_db, monkeypatch, tmp_path):  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    db = core_pg_db
    storage = LocalStorage(tmp_path / "files")

    admin_id = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'admin-m3@test.local', 'Admin Catalog' FROM roles WHERE name='admin' RETURNING id"
            )
        ).scalar_one()
    )
    lib_id = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'lib-m3@test.local', 'Librarian Catalog' FROM roles WHERE name='librarian' RETURNING id"
            )
        ).scalar_one()
    )
    reader_uid = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'reader-m3@test.local', 'Bạn Đọc Thử Nghiệm' FROM roles WHERE name='reader' RETURNING id"
            )
        ).scalar_one()
    )
    rt_id = int(db.execute(text("SELECT id FROM reader_types WHERE code='student'")).scalar_one())
    fac_id = int(db.execute(text("SELECT id FROM faculties ORDER BY id LIMIT 1")).scalar_one())
    reader_id = int(
        db.execute(
            text(
                "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
                "VALUES (:uid, :rt, :fac, 'DG-M3-001', 'SVM3001', 'active', :exp) RETURNING id"
            ),
            {"uid": reader_uid, "rt": rt_id, "fac": fac_id, "exp": date.today() + timedelta(days=365)},
        ).scalar_one()
    )
    shelf1 = db.execute(text("SELECT id, code FROM shelves ORDER BY id ASC LIMIT 1")).mappings().one()
    shelf2 = db.execute(text("SELECT id, code FROM shelves ORDER BY id ASC OFFSET 1 LIMIT 1")).mappings().one()
    cat1 = db.execute(text("SELECT id, code, name FROM categories ORDER BY id ASC LIMIT 1")).mappings().one()
    db.commit()

    def override_get_db():
        yield db

    def override_get_storage():
        return storage

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_storage] = override_get_storage
    try:
        yield {
            "client": TestClient(app),
            "db": db,
            "engine": db.get_bind(),
            "admin_id": admin_id,
            "lib_id": lib_id,
            "reader_id": reader_id,
            "admin_h": {"Authorization": f"Bearer {token(admin_id)}"},
            "lib_h": {"Authorization": f"Bearer {token(lib_id)}"},
            "reader_h": {"Authorization": f"Bearer {token(reader_uid)}"},
            "shelf1": dict(shelf1),
            "shelf2": dict(shelf2),
            "cat1": dict(cat1),
        }
    finally:
        app.dependency_overrides.clear()


def test_catalog_admin_rbac_and_bigint_bounds(catalog_admin_env):
    c = catalog_admin_env["client"]
    reader_h = catalog_admin_env["reader_h"]
    lib_h = catalog_admin_env["lib_h"]
    admin_h = catalog_admin_env["admin_h"]

    # Guests -> 401 across M3, M4a, M4c
    assert c.post("/api/v1/catalog/titles", json={"call_number": "X.1", "doc_type": "book", "title": "A"}).status_code == 401
    assert c.get("/api/v1/catalog/quality-queue").status_code == 401
    assert c.get("/api/v1/catalog/categories").status_code == 401
    assert c.get("/api/v1/admin/duplicates?entity=authors").status_code == 401
    assert c.post("/api/v1/admin/duplicates/merge", json={"entity": "authors", "source_id": 1, "target_id": 2}).status_code == 401

    # Readers -> 403 across M3, M4a, M4c
    assert c.post("/api/v1/catalog/titles", headers=reader_h, json={"call_number": "X.1", "doc_type": "book", "title": "A"}).status_code == 403
    assert c.get("/api/v1/catalog/quality-queue", headers=reader_h).status_code == 403
    assert c.get("/api/v1/catalog/categories", headers=reader_h).status_code == 403
    assert c.get("/api/v1/admin/duplicates?entity=authors", headers=reader_h).status_code == 403

    # Librarian -> 403 on Admin-only M4c duplicates
    assert c.get("/api/v1/admin/duplicates?entity=authors", headers=lib_h).status_code == 403
    assert c.post("/api/v1/admin/duplicates/merge", headers=lib_h, json={"entity": "authors", "source_id": 1, "target_id": 2}).status_code == 403

    # BIGINT overflow -> clean 422
    huge = 99_999_999_999_999_999_999_999
    assert c.patch(f"/api/v1/catalog/titles/{huge}", headers=lib_h, json={"title": "Test"}).status_code == 422
    assert c.patch(f"/api/v1/catalog/copies/{huge}", headers=lib_h, json={"status": "lost"}).status_code == 422
    assert c.delete(f"/api/v1/catalog/categories/{huge}", headers=lib_h).status_code == 422
    assert c.post("/api/v1/admin/duplicates/merge", headers=admin_h, json={"entity": "authors", "source_id": huge, "target_id": 1}).status_code == 422


def test_titles_crud_duplicate_warnings_edits_and_undo(catalog_admin_env):
    c = catalog_admin_env["client"]
    lib_h = catalog_admin_env["lib_h"]
    shelf1 = catalog_admin_env["shelf1"]

    # Academic field on non-academic doc_type -> 422
    bad_acad = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={"call_number": "BK.ERR", "doc_type": "book", "title": "Sách sai ràng buộc", "degree_level": "Thạc sĩ"},
    )
    assert bad_acad.status_code == 422

    # Valid book creation using Frontend payload shape (authors: list[str], publisher: str)
    t1_res = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={
            "call_number": "BK.101",
            "doc_type": "book",
            "title": "Giáo trình Cơ sở dữ liệu Nâng cao",
            "authors": ["Nguyễn Văn An", "Trần Thị Bình"],
            "publisher": "NXB Đại học Quốc gia",
            "pub_year": 2024,
            "summary": "Tài liệu học phần",
        },
    )
    assert t1_res.status_code == 201, t1_res.text
    t1 = t1_res.json()
    assert t1["call_number"] == "BK.101"
    assert t1["publisher"] == "NXB Đại học Quốc gia"
    assert [x["name"] for x in t1["contributors"]] == ["Nguyễn Văn An", "Trần Thị Bình"]

    # Duplicate call_number -> 409
    dup_call = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={"call_number": "BK.101", "doc_type": "book", "title": "Sách trùng ký hiệu"},
    )
    assert dup_call.status_code == 409

    # Similar title + same pub_year -> 201 with duplicate_warnings populated (spec M3a)
    sim_res = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={
            "call_number": "BK.102",
            "doc_type": "book",
            "title": "Giáo trình Cơ sở dữ liệu Nâng cao!",
            "pub_year": 2024,
        },
    )
    assert sim_res.status_code == 201
    sim_data = sim_res.json()
    assert any(w["id"] == t1["id"] for w in sim_data["duplicate_warnings"])

    # PATCH title -> logs catalog_edits; GET edits -> lists them; POST undo -> restores original value
    patch_res = c.patch(
        f"/api/v1/catalog/titles/{t1['id']}",
        headers=lib_h,
        json={"title": "Giáo trình Cơ sở dữ liệu (Tái bản)", "pub_year": 2025, "authors": ["Nguyễn Văn An"]},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["title"] == "Giáo trình Cơ sở dữ liệu (Tái bản)"
    assert patch_res.json()["pub_year"] == 2025

    edits_res = c.get(f"/api/v1/catalog/titles/{t1['id']}/edits", headers=lib_h)
    assert edits_res.status_code == 200
    edits = edits_res.json()["items"]
    title_edit = next(e for e in edits if e["field_name"] == "title")
    assert title_edit["old_value"] == "Giáo trình Cơ sở dữ liệu Nâng cao"
    assert title_edit["new_value"] == "Giáo trình Cơ sở dữ liệu (Tái bản)"
    assert title_edit["is_undone"] is False

    undo_res = c.post(f"/api/v1/catalog/edits/{title_edit['id']}/undo", headers=lib_h)
    assert undo_res.status_code == 200
    assert undo_res.json()["restored_value"] == "Giáo trình Cơ sở dữ liệu Nâng cao"
    # Second undo of same edit -> 409
    assert c.post(f"/api/v1/catalog/edits/{title_edit['id']}/undo", headers=lib_h).status_code == 409

    # Verify restored value via public detail endpoint
    detail = c.get(f"/api/v1/documents/{t1['id']}").json()
    assert detail["title"] == "Giáo trình Cơ sở dữ liệu Nâng cao"

    # Add a copy to t1 -> DELETE t1 must be blocked with 409!
    add_c = c.post(
        f"/api/v1/catalog/titles/{t1['id']}/copies",
        headers=lib_h,
        json={"count": 1, "shelf_code": shelf1["code"], "source": "gift", "price": 75000},
    )
    assert add_c.status_code == 201
    assert c.delete(f"/api/v1/catalog/titles/{t1['id']}", headers=lib_h).status_code == 409

    # Title without copies or active files (BK.102) deletes cleanly -> 204
    assert c.delete(f"/api/v1/catalog/titles/{sim_data['id']}", headers=lib_h).status_code == 204
    assert c.get(f"/api/v1/documents/{sim_data['id']}").status_code == 404


def test_copies_batch_lifecycle_5_1_and_repair_promotes_hold(catalog_admin_env):
    c = catalog_admin_env["client"]
    db = catalog_admin_env["db"]
    lib_h = catalog_admin_env["lib_h"]
    reader_h = catalog_admin_env["reader_h"]
    shelf1 = catalog_admin_env["shelf1"]
    shelf2 = catalog_admin_env["shelf2"]

    # Create a thesis (default circulation_type should be 'reference') and a book ('lend')
    thesis_id = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={"call_number": "LV.201", "doc_type": "thesis", "title": "Luận văn Lưu trữ", "degree_level": "Thạc sĩ"},
    ).json()["id"]
    book_id = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={"call_number": "BK.201", "doc_type": "book", "title": "Sách Mượn Về", "pub_year": 2024},
    ).json()["id"]

    # Thesis batch copy omits circulation_type -> defaults to 'reference'; maps source 'gift' -> 'donation'
    th_copies = c.post(
        f"/api/v1/catalog/titles/{thesis_id}/copies",
        headers=lib_h,
        json={"count": 2, "shelf_code": shelf1["code"], "source": "gift", "price": 0},
    )
    assert th_copies.status_code == 201
    assert th_copies.json()["created_count"] == 2
    assert all(x["circulation_type"] == "reference" and x["source"] == "donation" for x in th_copies.json()["items"])

    # Book copy batch (2 copies)
    bk_copies = c.post(
        f"/api/v1/catalog/titles/{book_id}/copies",
        headers=lib_h,
        json={"count": 2, "shelf_id": shelf1["id"], "circulation_type": "lend", "source": "purchase", "price": 90000},
    )
    assert bk_copies.status_code == 201
    c1, c2 = bk_copies.json()["items"]

    # Spec 5.1: cannot manually transition into on_loan or on_hold -> 409
    assert c.patch(f"/api/v1/catalog/copies/{c1['id']}", headers=lib_h, json={"status": "on_loan"}).status_code == 409
    assert c.patch(f"/api/v1/catalog/copies/{c1['id']}", headers=lib_h, json={"status": "on_hold"}).status_code == 409

    # Move shelf only -> succeeds and logs copy_status_history
    mv = c.patch(f"/api/v1/catalog/copies/{c1['id']}", headers=lib_h, json={"shelf_code": shelf2["code"]})
    assert mv.status_code == 200 and mv.json()["shelf"] == shelf2["code"]

    # Checkout c1 via borrowing API -> c1 is now on_loan, staff detail exposes borrower_name, guest hides it!
    chk = c.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-M3-001", "barcodes": [c1["barcode"]], "loan_type": "home"},
    )
    assert chk.status_code == 201
    # Manual transition out of on_loan -> 409
    assert c.patch(f"/api/v1/catalog/copies/{c1['id']}", headers=lib_h, json={"status": "available"}).status_code == 409

    # Send c2 to in_repair -> now book has 0 available lend copies -> create waiting reservation for a second reader!
    rep = c.patch(f"/api/v1/catalog/copies/{c2['id']}", headers=lib_h, json={"status": "in_repair", "reason": "Rách gáy"})
    assert rep.status_code == 200 and rep.json()["status"] == "in_repair"

    r2_uid = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'r2-m3@test.local', 'Bạn Đọc Chờ Sửa' FROM roles WHERE name='reader' RETURNING id"
            )
        ).scalar_one()
    )
    r2_rid = int(
        db.execute(
            text(
                "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
                "VALUES (:uid, (SELECT id FROM reader_types WHERE code='student'), "
                "(SELECT id FROM faculties ORDER BY id LIMIT 1), 'DG-M3-002', 'SVM3002', 'active', :exp) RETURNING id"
            ),
            {"uid": r2_uid, "exp": date.today() + timedelta(days=365)},
        ).scalar_one()
    )
    res_id = int(
        db.execute(
            text("INSERT INTO reservations (reader_id, title_id, status) VALUES (:rid, :tid, 'waiting') RETURNING id"),
            {"rid": r2_rid, "tid": book_id},
        ).scalar_one()
    )
    db.commit()

    # Repair finished: in_repair -> available automatically promotes waiting reservation to ready + copy to on_hold (spec M6.3 & 5.1)!
    fixed = c.patch(f"/api/v1/catalog/copies/{c2['id']}", headers=lib_h, json={"status": "available"})
    assert fixed.status_code == 200
    assert fixed.json()["status"] == "on_hold"
    assert fixed.json()["assigned_reservation_id"] == res_id
    # Manual transition out of on_hold -> 409
    assert c.patch(f"/api/v1/catalog/copies/{c2['id']}", headers=lib_h, json={"status": "available"}).status_code == 409

    # Withdraw thesis copy -> terminal state (subsequent status or shelf change -> 409)
    tc1 = th_copies.json()["items"][0]
    w_res = c.patch(f"/api/v1/catalog/copies/{tc1['id']}", headers=lib_h, json={"status": "withdrawn"})
    assert w_res.status_code == 200 and w_res.json()["status"] == "withdrawn"
    assert c.patch(f"/api/v1/catalog/copies/{tc1['id']}", headers=lib_h, json={"status": "available"}).status_code == 409
    assert c.patch(f"/api/v1/catalog/copies/{tc1['id']}", headers=lib_h, json={"shelf_code": shelf2["code"]}).status_code == 409

    # Verify GET /documents/{id} staff vs guest visibility
    staff_doc = c.get(f"/api/v1/documents/{book_id}", headers=lib_h).json()
    c1_staff = next(x for x in staff_doc["copies"] if x["id"] == c1["id"])
    assert c1_staff["borrower_name"] == "Bạn Đọc Thử Nghiệm"
    guest_doc = c.get(f"/api/v1/documents/{book_id}").json()
    c1_guest = next(x for x in guest_doc["copies"] if x["id"] == c1["id"])
    assert c1_guest["borrower_name"] is None
    assert "Bạn Đọc Thử Nghiệm" not in str(guest_doc)

    # Withdrawn thesis copy visible to staff, hidden from reader/guest
    staff_th = c.get(f"/api/v1/documents/{thesis_id}", headers=lib_h).json()
    reader_th = c.get(f"/api/v1/documents/{thesis_id}", headers=reader_h).json()
    assert any(x["status"] == "withdrawn" for x in staff_th["copies"])
    assert all(x["status"] != "withdrawn" for x in reader_th["copies"])


def test_soft_delete_title_file(catalog_admin_env):
    c = catalog_admin_env["client"]
    db = catalog_admin_env["db"]
    lib_h = catalog_admin_env["lib_h"]

    tid = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={"call_number": "FILE.01", "doc_type": "book", "title": "Sách có tệp PDF"},
    ).json()["id"]

    # Generate a real 1-page PDF so strict pypdf validation passes.
    pdf_buf = BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.write(pdf_buf)
    minimal_pdf = pdf_buf.getvalue()
    up = c.post(
        f"/api/v1/catalog/titles/{tid}/files",
        headers=lib_h,
        data={"kind": "toc", "access_level": "public"},
        files={"file": ("muc-luc.pdf", minimal_pdf, "application/pdf")},
    )
    assert up.status_code == 201, up.text
    file_id = up.json()["id"]

    # Title cannot be deleted while active file exists -> 409
    assert c.delete(f"/api/v1/catalog/titles/{tid}", headers=lib_h).status_code == 409

    # Soft delete file -> 204; second delete -> 404; download -> 404; DB still keeps soft-deleted row
    del_f = c.delete(f"/api/v1/catalog/titles/{tid}/files/{file_id}", headers=lib_h)
    assert del_f.status_code == 204
    assert c.delete(f"/api/v1/catalog/titles/{tid}/files/{file_id}", headers=lib_h).status_code == 404
    assert c.get(f"/api/v1/documents/{tid}/files/{file_id}/download").status_code == 404
    deleted_at = db.execute(text("SELECT deleted_at FROM title_files WHERE id = :fid"), {"fid": file_id}).scalar_one()
    assert deleted_at is not None

    # After soft-deleting file and having 0 copies, title can now be deleted cleanly -> 204
    assert c.delete(f"/api/v1/catalog/titles/{tid}", headers=lib_h).status_code == 204


def test_reference_data_crud_and_delete_in_use_409(catalog_admin_env):
    c = catalog_admin_env["client"]
    lib_h = catalog_admin_env["lib_h"]

    # Create + update + delete unused item across all 5 reference entities
    cases = [
        ("categories", {"code": "TESTCAT", "name": "Chủ đề Test"}, {"code": "TESTCAT", "name": "Chủ đề Test 2"}),
        ("publishers", {"name": "NXB Test Riêng"}, {"name": "NXB Test Riêng 2"}),
        ("authors", {"full_name": "Tác Giả Test Riêng"}, {"full_name": "Tác Giả Test Riêng 2"}),
        ("faculties", {"code": "TESTFAC", "name": "Khoa Test"}, {"code": "TESTFAC", "name": "Khoa Test 2"}),
        ("shelves", {"code": "Z9-99", "location": "Tầng 9"}, {"code": "Z9-99", "location": "Tầng 9B"}),
    ]
    for entity, create_body, patch_body in cases:
        cr = c.post(f"/api/v1/catalog/{entity}", headers=lib_h, json=create_body)
        assert cr.status_code == 201, f"{entity}: {cr.text}"
        item_id = cr.json()["id"]
        assert cr.json()["usage_count"] == 0

        # Wildcard q='%' must not match arbitrary items
        wild = c.get(f"/api/v1/catalog/{entity}", headers=lib_h, params={"q": "%"})
        assert wild.status_code == 200 and wild.json()["items"] == []

        up = c.patch(f"/api/v1/catalog/{entity}/{item_id}", headers=lib_h, json=patch_body)
        assert up.status_code == 200
        dl = c.delete(f"/api/v1/catalog/{entity}/{item_id}", headers=lib_h)
        assert dl.status_code == 204

    # Referenced category cannot be deleted -> 409 with usage_count > 0
    cat = c.post("/api/v1/catalog/categories", headers=lib_h, json={"code": "INUSE", "name": "Đang Dùng"}).json()
    assert (
        c.post(
            "/api/v1/catalog/titles",
            headers=lib_h,
            json={"call_number": "REF.01", "doc_type": "book", "title": "Sách dùng chủ đề", "category_id": cat["id"]},
        ).status_code
        == 201
    )
    blocked = c.delete(f"/api/v1/catalog/categories/{cat['id']}", headers=lib_h)
    assert blocked.status_code == 409
    assert blocked.json()["usage_count"] == 1
    assert "detail" in blocked.json()


def test_quality_queue_flags_atomic_batch_update_and_undo(catalog_admin_env):
    c = catalog_admin_env["client"]
    db = catalog_admin_env["db"]
    lib_h = catalog_admin_env["lib_h"]
    cat1 = catalog_admin_env["cat1"]

    # Create 2 incomplete titles: 1 thesis and 1 book with punctuation prefix warning
    th_id = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={"call_number": "QQ.01", "doc_type": "thesis", "title": "Luận văn thiếu trường"},
    ).json()["id"]
    bk_id = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={"call_number": "QQ.02", "doc_type": "book", "title": "-!"},
    ).json()["id"]
    # Add 5 views on bk_id so it sorts ahead of th_id by usage_score DESC
    for _ in range(5):
        db.execute(text("INSERT INTO title_views (title_id, action) VALUES (:tid, 'view')"), {"tid": bk_id})
    db.execute(text("UPDATE titles SET source_sheet = 'LV' WHERE id = :tid"), {"tid": th_id})
    db.commit()

    # Quality queue returns both with bk_id first (usage_score=5) and automatic warnings
    qq = c.get("/api/v1/catalog/quality-queue", headers=lib_h)
    assert qq.status_code == 200
    items = qq.json()["items"]
    assert items[0]["id"] == bk_id
    assert len(items[0]["warnings"]) >= 2  # short title + punctuation prefix

    # Filter missing_field=author (Frontend alias for 'authors') & source_sheet='LV'
    qq_lv = c.get("/api/v1/catalog/quality-queue?source_sheet=LV&missing_field=author", headers=lib_h)
    assert qq_lv.status_code == 200
    assert [i["id"] for i in qq_lv.json()["items"]] == [th_id]

    # Flag 'author' as unknown -> removes 'authors' from missing_fields and increases completeness_score
    before_score = qq_lv.json()["items"][0]["completeness_score"]
    fl = c.post(f"/api/v1/catalog/titles/{th_id}/flags", headers=lib_h, json={"field": "author", "flag": "unknown"})
    assert fl.status_code == 200
    assert fl.json()["field_name"] == "authors"
    qq_after = c.get("/api/v1/catalog/quality-queue?source_sheet=LV", headers=lib_h).json()["items"][0]
    assert "authors" not in qq_after["missing_fields"]
    assert qq_after["completeness_score"] > before_score

    # Atomic batch-update rollback: degree_level on [th_id, bk_id] fails because bk_id is a 'book' -> 422 and th_id stays NULL!
    bad_batch = c.patch(
        "/api/v1/catalog/batch-update",
        headers=lib_h,
        json={"title_ids": [th_id, bk_id], "updates": {"degree_level": "Thạc sĩ"}},
    )
    assert bad_batch.status_code == 422
    th_deg = db.execute(text("SELECT degree_level FROM titles WHERE id = :id"), {"id": th_id}).scalar_one()
    assert th_deg is None

    # Valid batch-update across both titles (category + pub_year) -> returns batch_edit_id
    ok_batch = c.patch(
        "/api/v1/catalog/batch-update",
        headers=lib_h,
        json={"title_ids": [th_id, bk_id], "updates": {"category": cat1["code"], "pub_year": 2023}},
    )
    assert ok_batch.status_code == 200
    batch_id = ok_batch.json()["batch_edit_id"]
    assert ok_batch.json()["updated_count"] == 2
    assert db.execute(text("SELECT pub_year FROM titles WHERE id = :id"), {"id": th_id}).scalar_one() == 2023
    assert db.execute(text("SELECT pub_year FROM titles WHERE id = :id"), {"id": bk_id}).scalar_one() == 2023

    # Undo entire batch atomically -> restores both titles to NULL; re-undo returns 409!
    undo_b = c.post(f"/api/v1/catalog/batch-edits/{batch_id}/undo", headers=lib_h)
    assert undo_b.status_code == 200
    assert undo_b.json()["reverted_count"] == 4  # 2 fields x 2 titles
    assert db.execute(text("SELECT pub_year FROM titles WHERE id = :id"), {"id": th_id}).scalar_one() is None
    assert db.execute(text("SELECT category_id FROM titles WHERE id = :id"), {"id": bk_id}).scalar_one() is None
    assert c.post(f"/api/v1/catalog/batch-edits/{batch_id}/undo", headers=lib_h).status_code == 409


def test_admin_duplicates_detection_merge_dedup_and_concurrency(catalog_admin_env):
    c = catalog_admin_env["client"]
    db = catalog_admin_env["db"]
    engine = catalog_admin_env["engine"]
    admin_h = catalog_admin_env["admin_h"]
    admin_id = catalog_admin_env["admin_id"]

    # Seed duplicate authors with honorifics, duplicate publishers, and overlapping contributor title
    a_keep = int(
        db.execute(
            text("INSERT INTO authors (full_name, normalized_name) VALUES ('Vũ Thị Phụng', fn_normalize_vi_text('Vũ Thị Phụng')) RETURNING id")
        ).scalar_one()
    )
    a_dup = int(
        db.execute(
            text("INSERT INTO authors (full_name, normalized_name) VALUES ('PGS.TS. Vũ Thị Phụng', fn_normalize_vi_text('PGS.TS. Vũ Thị Phụng')) RETURNING id")
        ).scalar_one()
    )
    p_keep = int(
        db.execute(
            text("INSERT INTO publishers (name, normalized_name) VALUES ('NXB ĐHQGHN', fn_normalize_vi_text('NXB ĐHQGHN')) RETURNING id")
        ).scalar_one()
    )
    p_dup = int(
        db.execute(
            text("INSERT INTO publishers (name, normalized_name) VALUES ('Nhà xuất bản ĐHQGHN', fn_normalize_vi_text('Nhà xuất bản ĐHQGHN')) RETURNING id")
        ).scalar_one()
    )

    t_shared = int(
        db.execute(
            text("INSERT INTO titles (call_number, title, doc_type, publisher_id) VALUES ('DUP.1', 'Tài liệu chung', 'book', :p) RETURNING id"),
            {"p": p_keep},
        ).scalar_one()
    )
    t_only_keep1 = int(
        db.execute(
            text("INSERT INTO titles (call_number, title, doc_type, publisher_id) VALUES ('DUP.2', 'Tài liệu giữ 1', 'book', :p) RETURNING id"),
            {"p": p_keep},
        ).scalar_one()
    )
    t_only_dup = int(
        db.execute(
            text("INSERT INTO titles (call_number, title, doc_type, publisher_id) VALUES ('DUP.3', 'Tài liệu trùng', 'book', :p) RETURNING id"),
            {"p": p_dup},
        ).scalar_one()
    )

    # a_keep has 2 titles (t_shared + t_only_keep1); a_dup has 2 titles (t_shared + t_only_dup) -> 1 overlap!
    db.execute(
        text(
            "INSERT INTO title_contributors (title_id, author_id, role, display_order) VALUES "
            "(:t1, :ak, 'author', 1), (:t2, :ak, 'author', 1), (:t1, :ad, 'author', 2), (:t3, :ad, 'author', 1)"
        ),
        {"t1": t_shared, "t2": t_only_keep1, "t3": t_only_dup, "ak": a_keep, "ad": a_dup},
    )
    db.commit()

    # Duplicate detection finds both honorific author pair and NXB publisher pair with similarity == 1.0
    dups_a = c.get("/api/v1/admin/duplicates?entity=authors", headers=admin_h)
    assert dups_a.status_code == 200
    pair_a = next(p for p in dups_a.json()["items"] if {p["source_id"], p["target_id"]} == {a_keep, a_dup})
    assert pair_a["similarity"] == 1.0
    assert pair_a["overlap_count"] == 1
    assert len(pair_a["sample_titles"]) >= 1

    dups_p = c.get("/api/v1/admin/duplicates?entity=publishers", headers=admin_h)
    assert dups_p.status_code == 200
    pair_p = next(p for p in dups_p.json()["items"] if {p["source_id"], p["target_id"]} == {p_keep, p_dup})
    assert pair_p["similarity"] == 1.0

    # Merging an entity with itself -> 422
    assert (
        c.post(
            "/api/v1/admin/duplicates/merge",
            headers=admin_h,
            json={"entity": "authors", "source_id": a_keep, "target_id": a_keep},
        ).status_code
        == 422
    )

    # Merge a_dup -> a_keep: deduplicates t_shared (1 row) and moves t_only_dup (1 ref), deletes a_dup, logs catalog_edits
    m_a = c.post(
        "/api/v1/admin/duplicates/merge",
        headers=admin_h,
        json={"entity": "authors", "source_id": a_dup, "target_id": a_keep},
    )
    assert m_a.status_code == 200, m_a.text
    assert m_a.json() == {"merged_references": 1, "deduplicated_rows": 1}
    assert db.execute(text("SELECT COUNT(*) FROM authors WHERE id = :id"), {"id": a_dup}).scalar_one() == 0
    assert db.execute(text("SELECT COUNT(*) FROM title_contributors WHERE author_id = :id"), {"id": a_keep}).scalar_one() == 3

    # Merge audit log appears in M11 /admin/audit-logs
    logs = c.get("/api/v1/admin/audit-logs?source_table=catalog_edits", headers=admin_h).json()["items"]
    assert any("merge" in log["summary"] and "Vũ Thị Phụng" in log["summary"] for log in logs)

    # Concurrent opposite-direction merge (p_dup -> p_keep vs p_keep -> p_dup) must NEVER deadlock: strictly one 200 and one 404!
    barrier = threading.Barrier(2)

    def _merge_concurrent(src: int, tgt: int) -> int:
        with Session(engine) as sess:
            barrier.wait()
            try:
                admin_service.merge_duplicates(
                    sess,
                    MergeDuplicatesRequest(entity="publishers", source_id=src, target_id=tgt),
                    admin_id=admin_id,
                )
                return 200
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_merge_concurrent, p_dup, p_keep)
        f2 = pool.submit(_merge_concurrent, p_keep, p_dup)
        statuses = sorted([f1.result(), f2.result()])

    assert statuses == [200, 404]


def test_pr61_review_regressions(catalog_admin_env):
    """Regressions for PR #61 review (Blocking #1/#2 + nice-to-haves)."""
    c = catalog_admin_env["client"]
    db = catalog_admin_env["db"]
    lib_h = catalog_admin_env["lib_h"]
    admin_h = catalog_admin_env["admin_h"]
    lib_id = catalog_admin_env["lib_id"]

    # 1. Blocking #1: No-op batch-update returns updated_count=0 and batch_edit_id=None (prevents 404 on undo).
    bk_id = c.post(
        "/api/v1/catalog/titles",
        headers=lib_h,
        json={"call_number": "NOOP.01", "doc_type": "book", "title": "Sách năm 2022", "pub_year": 2022},
    ).json()["id"]
    before_edits = db.execute(text("SELECT COUNT(*) FROM catalog_edits")).scalar_one()
    noop_res = c.patch(
        "/api/v1/catalog/batch-update",
        headers=lib_h,
        json={"title_ids": [bk_id], "updates": {"pub_year": 2022}},
    )
    assert noop_res.status_code == 200, noop_res.text
    assert noop_res.json() == {"batch_edit_id": None, "updated_count": 0}
    assert db.execute(text("SELECT COUNT(*) FROM catalog_edits")).scalar_one() == before_edits

    # 2. Blocking #2: PATCH on legacy title with doc_type IS NULL MUST NOT wipe 5 academic fields.
    legacy_id = int(
        db.execute(
            text(
                "INSERT INTO titles (call_number, title, doc_type, pub_year, degree_level, education_system, cohort, survey_org, report_kind) "
                "VALUES ('LEG.01', 'Bản ghi cũ chưa có loại', NULL, 2021, 'Thạc sĩ', 'Chính quy', 'K28', 'ĐHQGHN', 'Đề tài cấp bộ') "
                "RETURNING id"
            )
        ).scalar_one()
    )
    db.commit()

    patched = c.patch(
        f"/api/v1/catalog/titles/{legacy_id}",
        headers=lib_h,
        json={"title": "Bản ghi cũ đã sửa tên", "pub_year": 2022},
    )
    assert patched.status_code == 200, patched.text
    p_data = patched.json()
    assert p_data["doc_type"] is None
    assert p_data["title"] == "Bản ghi cũ đã sửa tên"
    assert p_data["pub_year"] == 2022
    assert p_data["degree_level"] == "Thạc sĩ"
    assert p_data["education_system"] == "Chính quy"
    assert p_data["cohort"] == "K28"
    assert p_data["survey_org"] == "ĐHQGHN"
    assert p_data["report_kind"] == "Đề tài cấp bộ"

    # 3. Nice-to-have #1: Deleting a title preserves catalog_edits audit trail with title_id = NULL.
    edit_ids_before = [
        int(r)
        for r in db.execute(text("SELECT id FROM catalog_edits WHERE title_id = :tid"), {"tid": legacy_id}).scalars().all()
    ]
    assert len(edit_ids_before) == 2
    assert c.delete(f"/api/v1/catalog/titles/{legacy_id}", headers=lib_h).status_code == 204
    preserved = db.execute(
        text("SELECT COUNT(*) FROM catalog_edits WHERE id = ANY(:ids) AND title_id IS NULL"),
        {"ids": edit_ids_before},
    ).scalar_one()
    assert int(preserved) == len(edit_ids_before)

    # 4. Nice-to-have #2: Undo with dirty non-integer old_value returns clean 409 instead of 500 ValueError.
    dirty_edit_id = int(
        db.execute(
            text(
                "INSERT INTO catalog_edits (title_id, entity_type, entity_id, field_name, old_value, new_value, edited_by) "
                "VALUES (:tid, 'title', :tid, 'pub_year', 'not-a-year', '2022', :actor) RETURNING id"
            ),
            {"tid": bk_id, "actor": lib_id},
        ).scalar_one()
    )
    db.commit()
    dirty_undo = c.post(f"/api/v1/catalog/edits/{dirty_edit_id}/undo", headers=lib_h)
    assert dirty_undo.status_code == 409

    # 5. Nice-to-have #4: Extended honorific prefixes (GS.TSKH, GVC) and commas/semicolons in M4c duplicates.
    a1 = int(
        db.execute(
            text("INSERT INTO authors (full_name, normalized_name) VALUES ('Nguyễn Văn Minh', fn_normalize_vi_text('Nguyễn Văn Minh')) RETURNING id")
        ).scalar_one()
    )
    a2 = int(
        db.execute(
            text("INSERT INTO authors (full_name, normalized_name) VALUES ('GS.TSKH, GVC; Nguyễn Văn Minh', fn_normalize_vi_text('GS.TSKH, GVC; Nguyễn Văn Minh')) RETURNING id")
        ).scalar_one()
    )
    db.commit()
    dups = c.get("/api/v1/admin/duplicates?entity=authors", headers=admin_h)
    assert dups.status_code == 200
    matched = next(p for p in dups.json()["items"] if {p["source_id"], p["target_id"]} == {a1, a2})
    assert matched["similarity"] == 1.0

