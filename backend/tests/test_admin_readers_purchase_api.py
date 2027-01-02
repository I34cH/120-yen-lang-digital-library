from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import threading
import time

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
from backend.app.modules.readers import service as readers_service
from backend.app.modules.readers.schemas import LockCardRequest
from backend.app.modules.reservations import repository as reservations_repository
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import SECRET, token


@pytest.fixture
def admin_env(core_pg_db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    db = core_pg_db

    admin1_id = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name, is_active) "
                "SELECT id, 'admin1@test.local', 'Admin One', TRUE FROM roles WHERE name='admin' RETURNING id"
            )
        ).scalar_one()
    )
    lib_id = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name, is_active) "
                "SELECT id, 'lib1@test.local', 'Librarian One', TRUE FROM roles WHERE name='librarian' RETURNING id"
            )
        ).scalar_one()
    )
    reader_uid = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name, is_active) "
                "SELECT id, 'pending-r@test.local', 'Sinh Viên Chờ Duyệt', TRUE FROM roles WHERE name='reader' RETURNING id"
            )
        ).scalar_one()
    )
    pending_rid = int(
        db.execute(
            text(
                "INSERT INTO readers (user_id, student_code, status) "
                "VALUES (:uid, 'SV2026PENDING', 'pending') RETURNING id"
            ),
            {"uid": reader_uid},
        ).scalar_one()
    )

    cat_id = int(db.execute(text("SELECT id FROM categories ORDER BY id LIMIT 1")).scalar_one())
    shelf_id = int(db.execute(text("SELECT id FROM shelves ORDER BY id LIMIT 1")).scalar_one())
    title_id = int(
        db.execute(
            text(
                "INSERT INTO titles (call_number, title, doc_type, category_id, pub_year) "
                "VALUES ('S.M2.01', 'Nhập môn Lưu trữ học', 'book', :cat, 2024) RETURNING id"
            ),
            {"cat": cat_id},
        ).scalar_one()
    )
    copy_id = int(
        db.execute(
            text(
                "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
                "VALUES (:tid, :sid, 'BC-M2-01', 90000, 'lend', 'available') RETURNING id"
            ),
            {"tid": title_id, "sid": shelf_id},
        ).scalar_one()
    )
    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield {
            "client": TestClient(app),
            "db": db,
            "engine": db.get_bind(),
            "admin1_id": admin1_id,
            "lib_id": lib_id,
            "reader_uid": reader_uid,
            "pending_rid": pending_rid,
            "title_id": title_id,
            "copy_id": copy_id,
            "admin_h": {"Authorization": f"Bearer {token(admin1_id)}"},
            "lib_h": {"Authorization": f"Bearer {token(lib_id)}"},
            "reader_h": {"Authorization": f"Bearer {token(reader_uid)}"},
        }
    finally:
        app.dependency_overrides.clear()


def test_rbac_m2_m10_m11(admin_env):
    client = admin_env["client"]
    lib_h = admin_env["lib_h"]
    reader_h = admin_env["reader_h"]
    admin_h = admin_env["admin_h"]

    # Guest -> 401
    assert client.get("/api/v1/readers").status_code == 401
    assert client.get("/api/v1/purchase-requests").status_code == 401
    assert client.get("/api/v1/admin/staff").status_code == 401

    # Reader -> 403 on all staff & admin endpoints
    assert client.get("/api/v1/readers", headers=reader_h).status_code == 403
    assert client.get("/api/v1/purchase-requests", headers=reader_h).status_code == 403
    assert client.get("/api/v1/admin/staff", headers=reader_h).status_code == 403
    assert client.get("/api/v1/admin/reader-types", headers=reader_h).status_code == 403
    assert client.get("/api/v1/admin/audit-logs", headers=reader_h).status_code == 403

    # Librarian -> 200 on M2 & M10, 403 on all M11 /admin/*
    assert client.get("/api/v1/readers", headers=lib_h).status_code == 200
    assert client.get("/api/v1/purchase-requests", headers=lib_h).status_code == 200
    assert client.get("/api/v1/admin/staff", headers=lib_h).status_code == 403
    assert client.get("/api/v1/admin/reader-types", headers=lib_h).status_code == 403
    assert client.get("/api/v1/admin/audit-logs", headers=lib_h).status_code == 403

    # Admin -> 200 on all
    assert client.get("/api/v1/admin/staff", headers=admin_h).status_code == 200
    assert client.get("/api/v1/admin/reader-types", headers=admin_h).status_code == 200
    assert client.get("/api/v1/admin/audit-logs", headers=admin_h).status_code == 200


def test_readers_m2_lifecycle_profile_b5_and_edge_cases(admin_env):
    client = admin_env["client"]
    db = admin_env["db"]
    lib_h = admin_env["lib_h"]
    pending_rid = admin_env["pending_rid"]
    title_id = admin_env["title_id"]
    copy_id = admin_env["copy_id"]
    lib_id = admin_env["lib_id"]

    next_year = (date.today() + timedelta(days=365)).isoformat()

    # 1. Create desk reader -> active + temp_password that works with M1 login & must_change_password=True
    created = client.post(
        "/api/v1/readers",
        headers=lib_h,
        json={
            "student_code": "SV2026DESK",
            "full_name": "Nguyễn Thị Quầy",
            "email": "desk-reader@test.local",
            "reader_type": "student",
            "faculty": "MIM",
            "card_expiry": next_year,
        },
    )
    assert created.status_code == 201, created.text
    c_body = created.json()
    desk_rid = c_body["id"]
    assert c_body["status"] == "active"
    assert c_body["card_no"].startswith("DG-")
    assert len(c_body["temp_password"]) >= 8

    # Duplicate email/student_code -> 409
    assert client.post(
        "/api/v1/readers",
        headers=lib_h,
        json={
            "student_code": "SV2026DESK",
            "full_name": "Trùng Mã",
            "email": "other@test.local",
            "reader_type": "student",
            "card_expiry": next_year,
        },
    ).status_code == 409

    # Temp password logs in cleanly via M1 auth
    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "desk-reader@test.local", "password": c_body["temp_password"]},
    )
    assert login_res.status_code == 200, login_res.text
    assert login_res.json()["user"]["must_change_password"] is True

    # 2. Approve pending reader (blank faculty falls back safely) -> active + history
    app_res = client.post(
        f"/api/v1/readers/{pending_rid}/approve",
        headers=lib_h,
        json={"reader_type": "student", "card_expiry": next_year},
    )
    assert app_res.status_code == 200, app_res.text
    assert app_res.json()["status"] == "active"
    assert app_res.json()["card_no"] is not None
    # Approving already-active reader -> 409
    assert client.post(
        f"/api/v1/readers/{pending_rid}/approve",
        headers=lib_h,
        json={"reader_type": "student", "card_expiry": next_year},
    ).status_code == 409

    # 3. Renew card (past date -> 422; extend_months=12 -> 200)
    past_date = (date.today() - timedelta(days=1)).isoformat()
    assert client.post(
        f"/api/v1/readers/{desk_rid}/renew-card",
        headers=lib_h,
        json={"card_expiry": past_date},
    ).status_code == 422
    ren_res = client.post(
        f"/api/v1/readers/{desk_rid}/renew-card",
        headers=lib_h,
        json={"extend_months": 6},
    )
    assert ren_res.status_code == 200

    # 4. Lock card cancels active ready hold & releases on_hold copy back to available!
    db.execute(text("UPDATE book_copies SET status = 'on_loan' WHERE id = :cid"), {"cid": copy_id})
    db.execute(text("UPDATE book_copies SET status = 'on_hold' WHERE id = :cid"), {"cid": copy_id})
    db.execute(
        text(
            "INSERT INTO reservations (reader_id, title_id, assigned_copy_id, status, ready_at, expires_at) "
            "VALUES (:rid, :tid, :cid, 'ready', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '3 days')"
        ),
        {"rid": desk_rid, "tid": title_id, "cid": copy_id},
    )
    db.commit()

    # Blank lock reason -> 422
    assert client.post(
        f"/api/v1/readers/{desk_rid}/lock",
        headers=lib_h,
        json={"reason": "   "},
    ).status_code == 422

    lock_res = client.post(
        f"/api/v1/readers/{desk_rid}/lock",
        headers=lib_h,
        json={"reason": "Vi phạm nội quy thư viện", "locked_until": next_year},
    )
    assert lock_res.status_code == 200, lock_res.text
    assert lock_res.json()["status"] == "locked"
    assert lock_res.json()["cancelled_reservations"] == 1
    assert db.execute(text("SELECT status FROM book_copies WHERE id = :cid"), {"cid": copy_id}).scalar_one() == "available"

    # Unlock card -> active
    unlock_res = client.post(f"/api/v1/readers/{desk_rid}/unlock", headers=lib_h)
    assert unlock_res.status_code == 200
    assert unlock_res.json()["status"] == "active"

    # 5. Reissue card with charge_fee=True -> new card_no + card_fee fine created
    old_card_no = c_body["card_no"]
    reissue = client.post(
        f"/api/v1/readers/{desk_rid}/reissue-card",
        headers=lib_h,
        json={"charge_fee": True},
    )
    assert reissue.status_code == 200, reissue.text
    assert reissue.json()["card_no"] != old_card_no
    assert reissue.json()["fine_id"] is not None
    assert reissue.json()["fine_amount"] > 0
    fine_id = reissue.json()["fine_id"]

    # 6. Close card blocked (409) when reader still has unpaid fine or active loan
    loan_id = int(
        db.execute(
            text("INSERT INTO loans (reader_id, staff_id, loan_type) VALUES (:rid, :sid, 'home') RETURNING id"),
            {"rid": desk_rid, "sid": lib_id},
        ).scalar_one()
    )
    now = datetime.now(timezone.utc)
    loan_item_id = int(
        db.execute(
            text(
                "INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, status) "
                "VALUES (:lid, :cid, :b, :d, 'borrowed') RETURNING id"
            ),
            {"lid": loan_id, "cid": copy_id, "b": now - timedelta(days=10), "d": now - timedelta(days=2)},
        ).scalar_one()
    )
    db.commit()

    close_blocked = client.post(f"/api/v1/readers/{desk_rid}/close", headers=lib_h)
    assert close_blocked.status_code == 409
    assert "sách chưa trả" in close_blocked.json()["detail"]
    assert "nợ phạt" in close_blocked.json()["detail"]

    # 7. Profile B5 check (shows overdue late_count >= 1, top_categories, status_history)
    prof = client.get(f"/api/v1/readers/{desk_rid}", headers=lib_h)
    assert prof.status_code == 200, prof.text
    pb = prof.json()
    assert pb["behavior"]["late_count"] == 1
    assert pb["behavior"]["avg_late_days"] >= 2.0
    assert pb["behavior"]["total_fines"] > 0
    assert len(pb["behavior"]["top_categories"]) == 1
    assert len(pb["status_history"]) >= 5  # register, renew_card, lock, unlock, reissue_card

    # 8. Reset password works while active; after clearing obligations & closing card -> reset returns 409
    rst = client.post(f"/api/v1/readers/{desk_rid}/reset-password", headers=lib_h)
    assert rst.status_code == 200
    assert len(rst.json()["temp_password"]) >= 8

    db.execute(text("UPDATE loan_items SET status = 'returned', returned_at = CURRENT_TIMESTAMP WHERE id = :id"), {"id": loan_item_id})
    db.execute(text("UPDATE fines SET status = 'waived', waive_reason = 'test' WHERE id = :id"), {"id": fine_id})
    db.commit()

    close_ok = client.post(f"/api/v1/readers/{desk_rid}/close", headers=lib_h)
    assert close_ok.status_code == 200
    assert close_ok.json()["status"] == "closed"
    assert client.post(f"/api/v1/readers/{desk_rid}/reset-password", headers=lib_h).status_code == 409


def test_purchase_requests_m10_dedup_lifecycle_and_atomic_merge(admin_env):
    client = admin_env["client"]
    db = admin_env["db"]
    lib_h = admin_env["lib_h"]
    title_id = admin_env["title_id"]
    pending_rid = admin_env["pending_rid"]

    # Create new request -> 201
    r1 = client.post(
        "/api/v1/purchase-requests",
        headers=lib_h,
        json={
            "source_type": "report_b2",
            "requested_title": "PostgreSQL 16 Internals",
            "requested_author": "Egor Rogov",
            "reason": "Nhiều lượt tìm không ra kết quả",
        },
    )
    assert r1.status_code == 201, r1.text
    id1 = r1.json()["id"]
    assert r1.json()["supporter_count"] == 1
    assert r1.json()["merged"] is False

    # Submitting same normalized title while open -> merges (200) and increments supporter_count to 2!
    r1_dup = client.post(
        "/api/v1/purchase-requests",
        headers=lib_h,
        json={
            "source_type": "report_s7",
            "requested_title": "  postgresql 16 internals ",
            "requested_author": "Egor Rogov",
            "reason": "Cầu vượt cung",
        },
    )
    assert r1_dup.status_code == 200, r1_dup.text
    assert r1_dup.json()["id"] == id1
    assert r1_dup.json()["supporter_count"] == 2
    assert r1_dup.json()["merged"] is True

    # Create second open request (linked to reader) and third closed request
    id2 = int(
        db.execute(
            text(
                "INSERT INTO purchase_requests (reader_id, source_type, requested_title, requested_author, supporter_count, status) "
                "VALUES (:rid, 'reader', 'PostgreSQL 16 Advanced', 'Author B', 3, 'new') RETURNING id"
            ),
            {"rid": pending_rid},
        ).scalar_one()
    )
    id3 = int(
        db.execute(
            text(
                "INSERT INTO purchase_requests (source_type, requested_title, supporter_count, status, reject_reason) "
                "VALUES ('report_b2', 'Đã từ chối', 1, 'rejected', 'Ngoài phạm vi') RETURNING id"
            )
        ).scalar_one()
    )
    db.commit()

    # Merge including a rejected request -> 409 and rollback untouched!
    bad_merge = client.post(
        "/api/v1/purchase-requests/merge",
        headers=lib_h,
        json={"primary_id": id1, "duplicate_ids": [id2, id3]},
    )
    assert bad_merge.status_code == 409
    assert db.execute(text("SELECT supporter_count FROM purchase_requests WHERE id = :id"), {"id": id1}).scalar_one() == 2

    # Valid atomic merge: id1 (2) + id2 (3) -> 5 supporters, id2 deleted
    ok_merge = client.post(
        "/api/v1/purchase-requests/merge",
        headers=lib_h,
        json={"primary_id": id1, "duplicate_ids": [id2]},
    )
    assert ok_merge.status_code == 200, ok_merge.text
    assert ok_merge.json() == {"primary_id": id1, "merged_count": 1, "supporter_count": 5}
    assert db.execute(text("SELECT COUNT(*) FROM purchase_requests WHERE id = :id"), {"id": id2}).scalar_one() == 0

    # Status lifecycle checks on a reader-linked request
    id4 = int(
        db.execute(
            text(
                "INSERT INTO purchase_requests (reader_id, source_type, requested_title, supporter_count, status) "
                "VALUES (:rid, 'reader', 'Hệ quản trị CSDL nâng cao', 1, 'new') RETURNING id"
            ),
            {"rid": pending_rid},
        ).scalar_one()
    )
    db.commit()

    # Invalid jump new -> received -> 409
    assert client.post(
        f"/api/v1/purchase-requests/{id4}/status",
        headers=lib_h,
        json={"status": "received", "linked_title_id": title_id},
    ).status_code == 409
    # Rejected without reason -> 422
    assert client.post(
        f"/api/v1/purchase-requests/{id4}/status",
        headers=lib_h,
        json={"status": "rejected", "reject_reason": "  "},
    ).status_code == 422
    # Valid progression new -> approved -> ordered -> received + notification created
    assert client.post(f"/api/v1/purchase-requests/{id4}/status", headers=lib_h, json={"status": "approved"}).status_code == 200
    assert client.post(f"/api/v1/purchase-requests/{id4}/status", headers=lib_h, json={"status": "ordered"}).status_code == 200
    assert client.post(f"/api/v1/purchase-requests/{id4}/status", headers=lib_h, json={"status": "received"}).status_code == 422
    rec = client.post(
        f"/api/v1/purchase-requests/{id4}/status",
        headers=lib_h,
        json={"status": "received", "linked_title_id": title_id},
    )
    assert rec.status_code == 200
    assert rec.json()["linked_title_id"] == title_id
    notif_cnt = db.execute(
        text("SELECT COUNT(*) FROM notifications WHERE reader_id = :rid AND type = 'request_updated' AND ref_id = :ref"),
        {"rid": pending_rid, "ref": id4},
    ).scalar_one()
    assert notif_cnt == 1


def test_admin_m11_staff_guards_policies_and_audit_logs(admin_env):
    client = admin_env["client"]
    db = admin_env["db"]
    engine = admin_env["engine"]
    admin_h = admin_env["admin_h"]
    admin1_id = admin_env["admin1_id"]
    lib_id = admin_env["lib_id"]
    copy_id = admin_env["copy_id"]
    pending_rid = admin_env["pending_rid"]
    title_id = admin_env["title_id"]

    # 1. Admin cannot lock self -> 409
    assert client.patch(
        f"/api/v1/admin/staff/{admin1_id}/status",
        headers=admin_h,
        json={"is_active": False},
    ).status_code == 409

    # 2. Admin can lock & unlock librarian -> 200
    assert client.patch(f"/api/v1/admin/staff/{lib_id}/status", headers=admin_h, json={"is_active": False}).status_code == 200
    assert client.patch(f"/api/v1/admin/staff/{lib_id}/status", headers=admin_h, json={"is_active": True}).status_code == 200

    # 3. Create 2nd admin (duplicate email -> 409, > 72-byte password -> 422)
    assert client.post(
        "/api/v1/admin/staff",
        headers=admin_h,
        json={"full_name": "Too Long", "email": "long@test.local", "role": "librarian", "password": "a" * 73},
    ).status_code == 422

    admin2 = client.post(
        "/api/v1/admin/staff",
        headers=admin_h,
        json={"full_name": "Admin Two", "email": "admin2@test.local", "role": "admin", "password": "StrongPassword123"},
    )
    assert admin2.status_code == 201, admin2.text
    admin2_id = admin2.json()["id"]

    assert client.post(
        "/api/v1/admin/staff",
        headers=admin_h,
        json={"full_name": "Dup", "email": "ADMIN2@test.local", "role": "librarian", "password": "StrongPassword123"},
    ).status_code == 409

    # 4. Concurrency guard: Admin1 and Admin2 simultaneously try to lock EACH OTHER -> at least 1 active admin MUST remain!
    barrier = threading.Barrier(2)

    def _lock_other(actor_id: int, target_id: int) -> int:
        with Session(engine) as s:
            barrier.wait(timeout=10)
            try:
                admin_service.update_staff_status(s, target_id, is_active=False, current_admin_id=actor_id)
                return 200
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_lock_other, admin1_id, admin2_id)
        f2 = pool.submit(_lock_other, admin2_id, admin1_id)
        codes = sorted([f1.result(), f2.result()])

    assert codes == [200, 409], f"Expected [200, 409] so last active admin survives, got {codes}"
    # Re-enable both so admin1 stays active for subsequent API calls
    db.execute(text("UPDATE users SET is_active = TRUE WHERE id IN (:a1, :a2)"), {"a1": admin1_id, "a2": admin2_id})
    db.commit()

    # 5. Reader type policy CRUD
    rt_list = client.get("/api/v1/admin/reader-types", headers=admin_h)
    assert rt_list.status_code == 200
    rt_id = rt_list.json()["items"][0]["id"]

    assert client.patch(
        f"/api/v1/admin/reader-types/{rt_id}",
        headers=admin_h,
        json={
            "max_items": 0,
            "loan_days": 14,
            "max_renewals": 2,
            "renew_days": 7,
            "max_reservations": 3,
            "hold_days": 3,
            "fine_per_day": 5000,
            "lost_fee": 30000,
            "max_debt": 100000,
        },
    ).status_code == 422

    upd_rt = client.patch(
        f"/api/v1/admin/reader-types/{rt_id}",
        headers=admin_h,
        json={
            "max_items": 8,
            "loan_days": 21,
            "max_renewals": 3,
            "renew_days": 10,
            "max_reservations": 4,
            "hold_days": 4,
            "fine_per_day": 4000,
            "lost_fee": 35000,
            "card_fee": 25000,
            "max_debt": 150000,
        },
    )
    assert upd_rt.status_code == 200, upd_rt.text
    assert upd_rt.json()["max_items"] == 8
    assert upd_rt.json()["card_fee"] == 25000.0

    # 6. Audit logs UNION ALL across catalog_edits, copy_status_history, reader_status_history
    db.execute(
        text(
            "INSERT INTO catalog_edits (title_id, entity_type, entity_id, field_name, old_value, new_value, edited_by) "
            "VALUES (:tid, 'titles', :tid, 'pub_year', '2023', '2024', :uid)"
        ),
        {"tid": title_id, "uid": admin1_id},
    )
    db.execute(
        text(
            "INSERT INTO copy_status_history (copy_id, from_status, to_status, reason, changed_by) "
            "VALUES (:cid, 'available', 'in_repair', 'Gửi đóng bìa', :uid)"
        ),
        {"cid": copy_id, "uid": lib_id},
    )
    db.execute(
        text(
            "INSERT INTO reader_status_history (reader_id, from_status, to_status, action, reason, changed_by) "
            "VALUES (:rid, 'pending', 'active', 'approve', 'Duyệt tại quầy', :uid)"
        ),
        {"rid": pending_rid, "uid": lib_id},
    )
    db.commit()

    all_logs = client.get("/api/v1/admin/audit-logs", headers=admin_h)
    assert all_logs.status_code == 200
    sources = {item["source_table"] for item in all_logs.json()["items"]}
    assert sources == {"catalog_edits", "copy_status_history", "reader_status_history"}

    only_cat = client.get("/api/v1/admin/audit-logs", params={"source_table": "catalog_edits", "q": "pub_year"}, headers=admin_h)
    assert only_cat.status_code == 200
    assert len(only_cat.json()["items"]) == 1

    # Invalid date range -> 422
    assert client.get(
        "/api/v1/admin/audit-logs",
        params={"date_from": "2026-12-31", "date_to": "2026-01-01"},
        headers=admin_h,
    ).status_code == 422


def test_pr58_review_regressions_linked_title_auto_unlock_card_retry_and_bounds(admin_env, monkeypatch):
    """Regressions for PR #58 review items 1-4 and nice-to-have improvements."""
    from backend.app.modules.readers import service as readers_service

    client = admin_env["client"]
    db = admin_env["db"]
    lib_h = admin_env["lib_h"]
    admin_h = admin_env["admin_h"]
    title_id = admin_env["title_id"]
    pending_rid = admin_env["pending_rid"]

    future_exp_init = (date.today() + timedelta(days=365)).isoformat()
    active_resp = client.post(
        "/api/v1/readers",
        headers=lib_h,
        json={
            "full_name": "Active Review Reader",
            "email": "active-rev@test.local",
            "student_code": "SV-ACT-REV",
            "card_expiry": future_exp_init,
        },
    )
    assert active_resp.status_code == 201, active_resp.text
    active_rid = active_resp.json()["id"]

    # Item 1: POST /api/v1/purchase-requests persists linked_title_id from S7, validates 404, and preserves on merge
    bad_title = client.post(
        "/api/v1/purchase-requests",
        headers=lib_h,
        json={"source_type": "report_s7", "requested_title": "Sách S7 không tồn tại", "linked_title_id": 999999},
    )
    assert bad_title.status_code == 404

    s7_req = client.post(
        "/api/v1/purchase-requests",
        headers=lib_h,
        json={"source_type": "report_s7", "requested_title": "Sách cầu cao S7", "linked_title_id": title_id},
    )
    assert s7_req.status_code == 201, s7_req.text
    assert s7_req.json()["linked_title_id"] == title_id

    # Create a reader request with linked_title_id=NULL, then S7 auto-merge fills linked_title_id via COALESCE
    no_link = client.post(
        "/api/v1/purchase-requests",
        headers=lib_h,
        json={"source_type": "report_b2", "requested_title": "Tài liệu gộp S7"},
    )
    assert no_link.status_code == 201
    assert no_link.json()["linked_title_id"] is None
    merged_s7 = client.post(
        "/api/v1/purchase-requests",
        headers=lib_h,
        json={"source_type": "report_s7", "requested_title": "Tai lieu gop S7", "linked_title_id": title_id},
    )
    assert merged_s7.status_code == 200
    assert merged_s7.json()["merged"] is True
    assert merged_s7.json()["linked_title_id"] == title_id

    # Nice-to-have: Same-day request_updated notification updates message instead of staying stuck on "Đã duyệt"
    reader_req_id = int(
        db.execute(
            text(
                "INSERT INTO purchase_requests (reader_id, source_type, requested_title, status) "
                "VALUES (:rid, 'reader', 'Sách thông báo cập nhật', 'new') RETURNING id"
            ),
            {"rid": pending_rid},
        ).scalar_one()
    )
    db.commit()
    assert client.post(
        f"/api/v1/purchase-requests/{reader_req_id}/status", headers=lib_h, json={"status": "approved"}
    ).status_code == 200
    assert client.post(
        f"/api/v1/purchase-requests/{reader_req_id}/status", headers=lib_h, json={"status": "ordered"}
    ).status_code == 200
    notif_msg = db.execute(
        text("SELECT message FROM notifications WHERE reader_id = :rid AND type = 'request_updated' AND ref_id = :ref"),
        {"rid": pending_rid, "ref": reader_req_id},
    ).scalar_one()
    assert "Đã đặt mua" in notif_msg

    # Item 2: lock_card rejects past locked_until (422) and expired locked_until auto-unlocks with history (changed_by=NULL)
    past_iso = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    assert client.post(
        f"/api/v1/readers/{active_rid}/lock",
        headers=lib_h,
        json={"reason": "Khoá quá khứ", "locked_until": past_iso},
    ).status_code == 422

    # Naive future datetime is accepted (normalized to VN_TZ)
    future_naive = (datetime.now(timezone(timedelta(hours=7))) + timedelta(days=5)).replace(tzinfo=None).isoformat(timespec="seconds")
    lk = client.post(
        f"/api/v1/readers/{active_rid}/lock",
        headers=lib_h,
        json={"reason": "Khoá tạm", "locked_until": future_naive},
    )
    assert lk.status_code == 200, lk.text
    assert lk.json()["status"] == "locked"

    # Simulate lock expiry in DB, then reading profile auto-unlocks card to active & records system unlock history
    db.execute(
        text("UPDATE readers SET locked_until = CURRENT_TIMESTAMP - INTERVAL '5 minutes' WHERE id = :rid"),
        {"rid": active_rid},
    )
    db.commit()
    prof = client.get(f"/api/v1/readers/{active_rid}", headers=lib_h)
    assert prof.status_code == 200, prof.text
    assert prof.json()["status"] == "active"
    assert prof.json()["locked_until"] is None
    auto_hist = db.execute(
        text(
            "SELECT action, changed_by FROM reader_status_history "
            "WHERE reader_id = :rid AND action = 'unlock' AND changed_by IS NULL"
        ),
        {"rid": active_rid},
    ).mappings().first()
    assert auto_hist is not None

    # Item 3: card_no collision retries cleanly via SAVEPOINT on create_desk_reader, approve_reader, and reissue_card
    existing_card = db.execute(text("SELECT card_no FROM readers WHERE id = :rid"), {"rid": active_rid}).scalar_one()
    seq = iter([existing_card, "DG-2026-RETRY001", existing_card, "DG-2026-RETRY002", existing_card, "DG-2026-RETRY003"])
    monkeypatch.setattr(readers_service, "_generate_card_no", lambda _today: next(seq))

    future_exp = (date.today() + timedelta(days=365)).isoformat()
    past_exp = (date.today() - timedelta(days=5)).isoformat()

    # Past card_expiry rejected on create & approve (422)
    assert client.post(
        "/api/v1/readers",
        headers=lib_h,
        json={"full_name": "Past Exp", "email": "pastexp@test.local", "student_code": "SV-PAST", "card_expiry": past_exp},
    ).status_code == 422
    assert client.post(
        f"/api/v1/readers/{pending_rid}/approve",
        headers=lib_h,
        json={"reader_type": "student", "card_expiry": past_exp},
    ).status_code == 422

    # Collision on attempt 1 -> retries cleanly to DG-2026-RETRY001
    desk = client.post(
        "/api/v1/readers",
        headers=lib_h,
        json={"full_name": "Retry Desk", "email": "retrydesk@test.local", "student_code": "SV-RETRY1", "card_expiry": future_exp},
    )
    assert desk.status_code == 201, desk.text
    assert desk.json()["card_no"] == "DG-2026-RETRY001"

    app_r = client.post(
        f"/api/v1/readers/{pending_rid}/approve",
        headers=lib_h,
        json={"reader_type": "student", "card_expiry": future_exp},
    )
    assert app_r.status_code == 200, app_r.text
    assert app_r.json()["card_no"] == "DG-2026-RETRY002"

    re_r = client.post(
        f"/api/v1/readers/{active_rid}/reissue-card",
        headers=lib_h,
        json={"reason": "Mất thẻ", "charge_fee": False},
    )
    assert re_r.status_code == 200, re_r.text
    assert re_r.json()["card_no"] == "DG-2026-RETRY003"

    # Item 4: Upper bounds on PATCH /api/v1/admin/reader-types/{id} -> 422 (never HTTP 500) + blank staff password -> 422
    rt_id = client.get("/api/v1/admin/reader-types", headers=admin_h).json()["items"][0]["id"]
    base_policy = {
        "max_items": 5,
        "loan_days": 14,
        "max_renewals": 2,
        "renew_days": 7,
        "max_reservations": 3,
        "hold_days": 3,
        "fine_per_day": 5000,
        "lost_fee": 30000,
        "max_debt": 100000,
    }
    assert client.patch(
        f"/api/v1/admin/reader-types/{rt_id}", headers=admin_h, json={**base_policy, "max_items": 999999999999}
    ).status_code == 422
    assert client.patch(
        f"/api/v1/admin/reader-types/{rt_id}", headers=admin_h, json={**base_policy, "fine_per_day": 1e30}
    ).status_code == 422
    assert client.post(
        "/api/v1/admin/staff",
        headers=admin_h,
        json={"full_name": "Space PW", "email": "spacepw@test.local", "role": "librarian", "password": "        "},
    ).status_code == 422


def _wait_until_blocked_by(engine, blocker_pid: int, fut) -> None:
    """Chờ tới khi thao tác thẻ bị blocker_pid chặn (đọc pg_blocking_pids, không ngủ mù)."""
    deadline = time.monotonic() + 10
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        while time.monotonic() < deadline:
            if fut.done():
                fut.result()
                raise AssertionError("Thao tác thẻ kết thúc trước khi bị chặn")
            blocked = conn.execute(
                text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))"),
                {"pid": blocker_pid},
            ).scalar_one()
            if blocked:
                return
            time.sleep(0.02)
    raise AssertionError("Thao tác thẻ không bị chặn trong 10 giây")


def _card_action(engine, action: str, reader_id: int, staff_id: int):
    with Session(engine) as s:
        s.execute(text("SET lock_timeout = '10s'"))
        if action == "lock":
            return readers_service.lock_card(s, reader_id, LockCardRequest(reason="Vi phạm nội quy"), staff_id=staff_id)
        return readers_service.close_card(s, reader_id, staff_id=staff_id)


def _new_active_reader(admin_env, code: str) -> int:
    res = admin_env["client"].post(
        "/api/v1/readers",
        headers=admin_env["lib_h"],
        json={
            "student_code": code,
            "full_name": "Bạn Đọc Đồng Thời",
            "email": f"{code.lower()}@test.local",
            "card_expiry": (date.today() + timedelta(days=365)).isoformat(),
        },
    )
    assert res.status_code == 201, res.text
    return int(res.json()["id"])


@pytest.mark.parametrize("action", ["lock", "close"])
def test_card_lock_close_vs_copy_then_reservation_no_deadlock(admin_env, action):
    """Issue #76: khoá/đóng thẻ khoá book_copies trước reservations như mọi luồng khác."""
    db = admin_env["db"]
    engine = admin_env["engine"]
    copy_id = admin_env["copy_id"]
    rid = _new_active_reader(admin_env, f"SV-DL-A-{action}")
    db.execute(text("UPDATE book_copies SET status = 'on_loan' WHERE id = :cid"), {"cid": copy_id})
    db.execute(text("UPDATE book_copies SET status = 'on_hold' WHERE id = :cid"), {"cid": copy_id})
    res_id = int(
        db.execute(
            text(
                "INSERT INTO reservations (reader_id, title_id, assigned_copy_id, status, ready_at, expires_at) "
                "VALUES (:rid, :tid, :cid, 'ready', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '3 days') "
                "RETURNING id"
            ),
            {"rid": rid, "tid": admin_env["title_id"], "cid": copy_id},
        ).scalar_one()
    )
    db.commit()

    # Giao dịch khác (giao sách, hết hạn giữ chỗ) giữ bản sao rồi mới khoá phiếu giữ chỗ.
    with Session(engine) as other, ThreadPoolExecutor(max_workers=1) as pool:
        other.execute(text("SET lock_timeout = '10s'"))
        other_pid = other.execute(text("SELECT pg_backend_pid()")).scalar_one()
        other.execute(text("SELECT id FROM book_copies WHERE id = :cid FOR UPDATE"), {"cid": copy_id})
        fut = pool.submit(_card_action, engine, action, rid, admin_env["lib_id"])
        _wait_until_blocked_by(engine, other_pid, fut)
        other.execute(text("SELECT id FROM reservations WHERE id = :id FOR UPDATE"), {"id": res_id})
        other.commit()
        result = fut.result(timeout=15)

    assert result.cancelled_reservations == 1
    assert db.execute(text("SELECT status FROM readers WHERE id = :id"), {"id": rid}).scalar_one() == (
        "locked" if action == "lock" else "closed"
    )
    assert db.execute(text("SELECT status FROM reservations WHERE id = :id"), {"id": res_id}).scalar_one() == "cancelled"
    assert db.execute(text("SELECT status FROM book_copies WHERE id = :cid"), {"cid": copy_id}).scalar_one() == "available"
    assert db.execute(
        text(
            "SELECT COUNT(*) FROM copy_status_history "
            "WHERE copy_id = :cid AND from_status = 'on_hold' AND to_status = 'available'"
        ),
        {"cid": copy_id},
    ).scalar_one() == 1
    assert db.execute(
        text("SELECT COUNT(*) FROM notifications WHERE reader_id = :rid AND type = 'hold_expired' AND ref_id = :id"),
        {"rid": rid, "id": res_id},
    ).scalar_one() == 1


@pytest.mark.parametrize("action", ["lock", "close"])
def test_card_lock_close_vs_return_assigning_waiting_hold(admin_env, action):
    """Issue #76: phiếu chờ chuyển sang ready trong lúc khoá/đóng thẻ.

    Lượt trả giữ bản sao và phiếu chờ rồi INSERT notifications (FK lấy KEY SHARE trên dòng readers):
    khoá/đóng thẻ không được chặn nó, và phải huỷ phiếu kèm nhả bản sao mới gán.
    """
    db = admin_env["db"]
    engine = admin_env["engine"]
    title_id = admin_env["title_id"]
    rid = _new_active_reader(admin_env, f"SV-DL-C-{action}")
    shelf_id = int(db.execute(text("SELECT id FROM shelves ORDER BY id LIMIT 1")).scalar_one())
    returned_copy_id = int(
        db.execute(
            text(
                "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
                "VALUES (:tid, :sid, :bc, 90000, 'lend', 'on_loan') RETURNING id"
            ),
            {"tid": title_id, "sid": shelf_id, "bc": f"BC-DL-{action}"},
        ).scalar_one()
    )
    res_id = int(
        db.execute(
            text("INSERT INTO reservations (reader_id, title_id, status) VALUES (:rid, :tid, 'waiting') RETURNING id"),
            {"rid": rid, "tid": title_id},
        ).scalar_one()
    )
    db.commit()

    with Session(engine) as other, ThreadPoolExecutor(max_workers=1) as pool:
        other.execute(text("SET lock_timeout = '10s'"))
        other_pid = other.execute(text("SELECT pg_backend_pid()")).scalar_one()
        other.execute(text("SELECT id FROM book_copies WHERE id = :cid FOR UPDATE"), {"cid": returned_copy_id})
        other.execute(text("SELECT id FROM reservations WHERE id = :id FOR UPDATE"), {"id": res_id})
        fut = pool.submit(_card_action, engine, action, rid, admin_env["lib_id"])
        _wait_until_blocked_by(engine, other_pid, fut)
        assigned = reservations_repository.assign_copy_to_next_waiting_reservation(
            other,
            copy_id=returned_copy_id,
            title_id=title_id,
            current_copy_status="on_loan",
            circulation_type="lend",
            actor_id=admin_env["lib_id"],
            now_utc=datetime.now(timezone.utc),
            reason_prefix="Trả sách",
        )
        assert assigned == ("on_hold", res_id)
        other.commit()
        result = fut.result(timeout=15)

    assert result.cancelled_reservations == 1
    # Lần thử lại chỉ rollback savepoint: UPDATE readers của khoá thẻ trước đó vẫn còn.
    assert db.execute(text("SELECT status FROM readers WHERE id = :id"), {"id": rid}).scalar_one() == (
        "locked" if action == "lock" else "closed"
    )
    assert db.execute(text("SELECT status FROM reservations WHERE id = :id"), {"id": res_id}).scalar_one() == "cancelled"
    assert db.execute(
        text("SELECT status FROM book_copies WHERE id = :cid"), {"cid": returned_copy_id}
    ).scalar_one() == "available"
    # Không còn bản sao on_hold mà không phiếu ready nào giữ.
    assert db.execute(
        text(
            """
            SELECT COUNT(*) FROM book_copies bc
            WHERE bc.status = 'on_hold'
              AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.assigned_copy_id = bc.id AND r.status = 'ready')
            """
        )
    ).scalar_one() == 0
    assert db.execute(
        text("SELECT type FROM notifications WHERE reader_id = :rid AND ref_id = :id ORDER BY id"),
        {"rid": rid, "id": res_id},
    ).scalars().all() == ["hold_ready", "hold_expired"]

