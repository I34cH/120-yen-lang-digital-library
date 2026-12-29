from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import threading

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core import security
from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.modules.reader import service as reader_service
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import SECRET, token


@pytest.fixture
def reader_env(core_pg_db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    db = core_pg_db

    admin_id = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'admin-rp@test.local', 'Admin Portal' FROM roles WHERE name='admin' RETURNING id"
            )
        ).scalar_one()
    )
    staff_id = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'lib-rp@test.local', 'Librarian Portal' FROM roles WHERE name='librarian' RETURNING id"
            )
        ).scalar_one()
    )

    rt_id = int(
        db.execute(
            text(
                "UPDATE reader_types SET max_items=5, loan_days=14, max_renewals=1, renew_days=7, "
                "max_reservations=2, hold_days=3, fine_per_day=5000, lost_fee=50000, max_debt=100000 "
                "WHERE code='student' RETURNING id"
            )
        ).scalar_one()
    )
    fac_id = int(db.execute(text("SELECT id FROM faculties ORDER BY id LIMIT 1")).scalar_one())
    shelf_id = int(db.execute(text("SELECT id FROM shelves ORDER BY id LIMIT 1")).scalar_one())
    cat_id = int(db.execute(text("SELECT id FROM categories ORDER BY id LIMIT 1")).scalar_one())

    def _make_reader(
        email: str,
        name: str,
        card_no: str | None,
        student_code: str,
        status: str,
        expiry: date | None,
        locked_until: datetime | None = None,
    ):
        uid = int(
            db.execute(
                text(
                    "INSERT INTO users (role_id, email, full_name) "
                    "SELECT id, :em, :nm FROM roles WHERE name='reader' RETURNING id"
                ),
                {"em": email, "nm": name},
            ).scalar_one()
        )
        rid = int(
            db.execute(
                text(
                    "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry, locked_until) "
                    "VALUES (:uid, :rt, :fac, :card, :sc, :st, :exp, :lu) RETURNING id"
                ),
                {
                    "uid": uid,
                    "rt": rt_id if status != "pending" else None,
                    "fac": fac_id if status != "pending" else None,
                    "card": card_no,
                    "sc": student_code,
                    "st": status,
                    "exp": expiry,
                    "lu": locked_until,
                },
            ).scalar_one()
        )
        return {
            "user_id": uid,
            "reader_id": rid,
            "card_no": card_no,
            "student_code": student_code,
            "headers": {"Authorization": f"Bearer {token(uid)}"},
        }

    future_exp = date.today() + timedelta(days=365)
    past_exp = date.today() - timedelta(days=10)

    r1 = _make_reader("rp-r1@test.local", "Nguyễn Văn An", "DG-RP-001", "SVRP001", "active", future_exp)
    r2 = _make_reader("rp-r2@test.local", "Trần Thị Bình", "DG-RP-002", "SVRP002", "active", future_exp)
    r3 = _make_reader("rp-r3@test.local", "Lê Văn Cường", "DG-RP-003", "SVRP003", "active", future_exp)
    r_pending = _make_reader("rp-pend@test.local", "Phạm Chờ Duyệt", None, "SVRP004", "pending", None)
    r_locked = _make_reader("rp-lock@test.local", "Vũ Bị Khoá", "DG-RP-LOCK", "SVRP005", "locked", future_exp)
    r_expired = _make_reader("rp-exp@test.local", "Đỗ Hết Hạn", "DG-RP-EXP", "SVRP006", "active", past_exp)

    def _make_title(call_no: str, title: str, doc_type: str = "book") -> int:
        return int(
            db.execute(
                text(
                    "INSERT INTO titles (call_number, title, doc_type, category_id, pub_year) "
                    "VALUES (:cn, :tt, :dt, :cat, 2024) RETURNING id"
                ),
                {"cn": call_no, "tt": title, "dt": doc_type, "cat": cat_id},
            ).scalar_one()
        )

    def _make_copy(tid: int, barcode: str, price: int = 100000, circ: str = "lend", status: str = "available") -> int:
        return int(
            db.execute(
                text(
                    "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
                    "VALUES (:tid, :sid, :bc, :pr, :ct, :st) RETURNING id"
                ),
                {"tid": tid, "sid": shelf_id, "bc": barcode, "pr": price, "ct": circ, "st": status},
            ).scalar_one()
        )

    t1 = _make_title("RP.001", "Giáo trình Cơ sở dữ liệu Web")
    t2 = _make_title("RP.002", "Thiết kế Hệ thống Thông tin")
    t3 = _make_title("RP.003", "Phân tích Dữ liệu Ứng dụng")
    t4 = _make_title("RP.004", "Luận văn Lưu trữ số", doc_type="thesis")
    t5 = _make_title("RP.005", "Tài liệu chỉ có metadata")
    t6 = _make_title("RP.006", "Kỹ thuật Phần mềm Hiện đại")

    _make_copy(t1, "BC-RP-1A", price=100000, circ="lend")
    _make_copy(t1, "BC-RP-1B", price=100000, circ="lend")
    _make_copy(t2, "BC-RP-2A", price=80000, circ="lend")
    _make_copy(t3, "BC-RP-3A", price=90000, circ="lend")
    _make_copy(t4, "BC-RP-4R", price=120000, circ="reference")
    _make_copy(t6, "BC-RP-6A", price=95000, circ="lend")

    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield {
            "client": TestClient(app),
            "db": db,
            "engine": db.get_bind(),
            "admin_h": {"Authorization": f"Bearer {token(admin_id)}"},
            "lib_h": {"Authorization": f"Bearer {token(staff_id)}"},
            "r1": r1,
            "r2": r2,
            "r3": r3,
            "r_pending": r_pending,
            "r_locked": r_locked,
            "r_expired": r_expired,
            "titles": {"t1": t1, "t2": t2, "t3": t3, "t4": t4, "t5": t5, "t6": t6},
        }
    finally:
        app.dependency_overrides.clear()


def test_reader_portal_rbac_and_bigint_bounds(reader_env):
    c = reader_env["client"]
    lib_h = reader_env["lib_h"]
    admin_h = reader_env["admin_h"]
    r1_h = reader_env["r1"]["headers"]
    t1 = reader_env["titles"]["t1"]

    # Unauthenticated guests get 401 across all 14 reader endpoints.
    assert c.get("/api/v1/reader/loans").status_code == 401
    assert c.get("/api/v1/reader/loan-history").status_code == 401
    assert c.post("/api/v1/reader/loan-items/1/renew").status_code == 401
    assert c.get("/api/v1/reader/reservations").status_code == 401
    assert c.post("/api/v1/reader/reservations", json={"title_id": t1}).status_code == 401
    assert c.delete("/api/v1/reader/reservations/1").status_code == 401
    assert c.get("/api/v1/reader/fines").status_code == 401
    assert c.get("/api/v1/reader/bookmarks").status_code == 401
    assert c.post("/api/v1/reader/bookmarks", json={"title_id": t1}).status_code == 401
    assert c.delete(f"/api/v1/reader/bookmarks/{t1}").status_code == 401
    assert c.get("/api/v1/reader/purchase-requests").status_code == 401
    assert c.post("/api/v1/reader/purchase-requests", json={"title": "Test"}).status_code == 401
    assert c.get("/api/v1/reader/notifications").status_code == 401
    assert c.post("/api/v1/reader/notifications/1/read").status_code == 401
    assert c.post("/api/v1/reader/notifications/read-all").status_code == 401

    # Staff & Admin cannot access personal reader portal routes (403).
    for staff_headers in (lib_h, admin_h):
        assert c.get("/api/v1/reader/loans", headers=staff_headers).status_code == 403
        assert c.post("/api/v1/reader/reservations", headers=staff_headers, json={"title_id": t1}).status_code == 403
        assert c.post("/api/v1/reader/bookmarks", headers=staff_headers, json={"title_id": t1}).status_code == 403
        assert c.post("/api/v1/reader/notifications/read-all", headers=staff_headers).status_code == 403

    # BIGINT overflow inputs return clean 422 instead of 500 DataError.
    huge = 99_999_999_999_999_999_999_999
    assert c.post(f"/api/v1/reader/loan-items/{huge}/renew", headers=r1_h).status_code == 422
    assert c.delete(f"/api/v1/reader/reservations/{huge}", headers=r1_h).status_code == 422
    assert c.delete(f"/api/v1/reader/bookmarks/{huge}", headers=r1_h).status_code == 422
    assert c.post(f"/api/v1/reader/notifications/{huge}/read", headers=r1_h).status_code == 422
    assert c.post("/api/v1/reader/reservations", headers=r1_h, json={"title_id": huge}).status_code == 422
    assert c.post("/api/v1/reader/bookmarks", headers=r1_h, json={"title_id": huge}).status_code == 422


def test_reader_loans_history_and_shared_renew_rules(reader_env):
    c = reader_env["client"]
    db = reader_env["db"]
    lib_h = reader_env["lib_h"]
    r1, r2 = reader_env["r1"], reader_env["r2"]

    # Checkout home loan (BC-RP-1A) and in_library loan (BC-RP-4R) for R1, and home loan (BC-RP-1B) for R2.
    res_home = c.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": r1["card_no"], "barcodes": ["BC-RP-1A"], "loan_type": "home"},
    )
    assert res_home.status_code == 201
    r1_home_item_id = res_home.json()["items"][0]["loan_item_id"]

    res_inlib = c.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": r1["card_no"], "barcodes": ["BC-RP-4R"], "loan_type": "in_library"},
    )
    assert res_inlib.status_code == 201
    r1_inlib_item_id = res_inlib.json()["items"][0]["loan_item_id"]

    res_r2 = c.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": r2["card_no"], "barcodes": ["BC-RP-1B"], "loan_type": "home"},
    )
    assert res_r2.status_code == 201
    r2_item_id = res_r2.json()["items"][0]["loan_item_id"]

    # R1 sees only own 2 active loans, with accurate can_renew flags.
    loans_r1 = c.get("/api/v1/reader/loans", headers=r1["headers"])
    assert loans_r1.status_code == 200
    items = loans_r1.json()["items"]
    assert len(items) == 2
    by_id = {row["id"]: row for row in items}
    assert r2_item_id not in by_id
    assert by_id[r1_home_item_id]["can_renew"] is True
    assert by_id[r1_home_item_id]["max_renewals"] == 1
    assert by_id[r1_home_item_id]["has_waiting_holds"] is False
    assert by_id[r1_inlib_item_id]["can_renew"] is False

    # IDOR check: R1 cannot renew R2's loan item (returns 404).
    idor_renew = c.post(f"/api/v1/reader/loan-items/{r2_item_id}/renew", headers=r1["headers"])
    assert idor_renew.status_code == 404

    # In-library loan cannot be renewed (409).
    inlib_renew = c.post(f"/api/v1/reader/loan-items/{r1_inlib_item_id}/renew", headers=r1["headers"])
    assert inlib_renew.status_code == 409

    # Valid self-renewal succeeds and records loan_renewals with renewed_by = r1.user_id.
    ok_renew = c.post(f"/api/v1/reader/loan-items/{r1_home_item_id}/renew", headers=r1["headers"])
    assert ok_renew.status_code == 200
    assert ok_renew.json()["renewal_count"] == 1
    renewed_by = db.execute(
        text("SELECT renewed_by FROM loan_renewals WHERE loan_item_id = :iid"),
        {"iid": r1_home_item_id},
    ).scalar_one()
    assert int(renewed_by) == r1["user_id"]

    # Exceeding max_renewals (1/1) is blocked (409).
    second_renew = c.post(f"/api/v1/reader/loan-items/{r1_home_item_id}/renew", headers=r1["headers"])
    assert second_renew.status_code == 409

    # Return in_library loan and report home loan lost -> verify loan-history filters & pagination.
    assert c.post("/api/v1/borrowing/return", headers=lib_h, json={"barcode": "BC-RP-4R", "condition": "normal"}).status_code == 200
    assert c.post(f"/api/v1/borrowing/loan-items/{r1_home_item_id}/report-lost", headers=lib_h).status_code == 200

    hist_all = c.get("/api/v1/reader/loan-history?page=1&page_size=1", headers=r1["headers"])
    assert hist_all.status_code == 200
    body = hist_all.json()
    assert body["total"] == 2
    assert len(body["items"]) == 1
    assert body["page"] == 1
    assert body["page_size"] == 1

    hist_p2 = c.get("/api/v1/reader/loan-history?page=2&page_size=1", headers=r1["headers"])
    assert hist_p2.status_code == 200
    assert len(hist_p2.json()["items"]) == 1
    assert hist_p2.json()["items"][0]["id"] != body["items"][0]["id"]

    hist_ret = c.get("/api/v1/reader/loan-history?status=returned", headers=r1["headers"])
    assert hist_ret.status_code == 200
    assert [i["status"] for i in hist_ret.json()["items"]] == ["returned"]

    hist_lost = c.get("/api/v1/reader/loan-history?status=lost", headers=r1["headers"])
    assert hist_lost.status_code == 200
    assert [i["status"] for i in hist_lost.json()["items"]] == ["lost"]

    # R2's loan history stays isolated (empty).
    assert c.get("/api/v1/reader/loan-history", headers=r2["headers"]).json()["total"] == 0


def test_reader_reservations_lifecycle_idor_and_edge_cases(reader_env):
    c = reader_env["client"]
    lib_h = reader_env["lib_h"]
    r1, r2, r3 = reader_env["r1"], reader_env["r2"], reader_env["r3"]
    titles = reader_env["titles"]

    # Cannot reserve when copies are available on shelf (t1), reference-only (t4), no copies (t5), or missing title.
    assert c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": titles["t1"]}).status_code == 409
    assert c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": titles["t4"]}).status_code == 409
    assert c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": titles["t5"]}).status_code == 409
    assert c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": 999999}).status_code == 404

    # Checkout the sole lendable copies of t2, t3, t6 to R1 so they become out-of-stock (lend_available == 0).
    chk = c.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": r1["card_no"], "barcodes": ["BC-RP-2A", "BC-RP-3A", "BC-RP-6A"], "loan_type": "home"},
    )
    assert chk.status_code == 201
    t2_loan_item_id = next(i["loan_item_id"] for i in chk.json()["items"] if i["title_id"] == titles["t2"])

    # Card status guards (pending / locked / expired -> 403).
    assert c.post("/api/v1/reader/reservations", headers=reader_env["r_pending"]["headers"], json={"title_id": titles["t2"]}).status_code == 403
    assert c.post("/api/v1/reader/reservations", headers=reader_env["r_locked"]["headers"], json={"title_id": titles["t2"]}).status_code == 403
    assert c.post("/api/v1/reader/reservations", headers=reader_env["r_expired"]["headers"], json={"title_id": titles["t2"]}).status_code == 403

    # Reader currently borrowing t2 cannot reserve t2 (409).
    assert c.post("/api/v1/reader/reservations", headers=r1["headers"], json={"title_id": titles["t2"]}).status_code == 409

    # R2 and R3 queue up for t2.
    res_r2 = c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": titles["t2"]})
    assert res_r2.status_code == 201
    r2_res = res_r2.json()
    assert r2_res["status"] == "waiting"
    assert r2_res["queue_position"] == 1

    # Duplicate active reservation by R2 -> 409.
    assert c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": titles["t2"]}).status_code == 409

    res_r3 = c.post("/api/v1/reader/reservations", headers=r3["headers"], json={"title_id": titles["t2"]})
    assert res_r3.status_code == 201
    r3_res = res_r3.json()
    assert r3_res["queue_position"] == 2

    # Because t2 now has waiting holds, R1's active loan shows has_waiting_holds=True, can_renew=False, and renew returns 409.
    r1_loans = c.get("/api/v1/reader/loans", headers=r1["headers"]).json()["items"]
    t2_row = next(row for row in r1_loans if row["id"] == t2_loan_item_id)
    assert t2_row["has_waiting_holds"] is True
    assert t2_row["can_renew"] is False
    assert c.post(f"/api/v1/reader/loan-items/{t2_loan_item_id}/renew", headers=r1["headers"]).status_code == 409

    # R2 reserves a 2nd title (t3) -> hits max_reservations=2; 3rd title (t6) -> 422.
    assert c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": titles["t3"]}).status_code == 201
    assert c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": titles["t6"]}).status_code == 422

    # IDOR check: R3 cannot cancel R2's reservation (404).
    assert c.delete(f"/api/v1/reader/reservations/{r2_res['id']}", headers=r3["headers"]).status_code == 404

    # R1 returns t2 -> copy assigned to R2 (ready, on_hold).
    ret = c.post("/api/v1/borrowing/return", headers=lib_h, json={"barcode": "BC-RP-2A", "condition": "normal"})
    assert ret.status_code == 200
    assert ret.json()["assigned_reservation_id"] == r2_res["id"]

    # R2 sees ready hold with expires_at and no queue_position.
    r2_holds = c.get("/api/v1/reader/reservations", headers=r2["headers"]).json()["items"]
    r2_t2_hold = next(h for h in r2_holds if h["id"] == r2_res["id"])
    assert r2_t2_hold["status"] == "ready"
    assert r2_t2_hold["expires_at"] is not None
    assert r2_t2_hold["queue_position"] is None

    # R2 cancels their READY hold -> copy automatically reassigns to R3!
    cancel_r2 = c.delete(f"/api/v1/reader/reservations/{r2_res['id']}", headers=r2["headers"])
    assert cancel_r2.status_code == 200
    assert cancel_r2.json()["status"] == "cancelled"
    assert cancel_r2.json()["next_copy_status"] == "on_hold"
    assert cancel_r2.json()["reassigned_reservation_id"] == r3_res["id"]

    # R3 cancels their promoted READY hold -> copy returns to available on shelf.
    cancel_r3 = c.delete(f"/api/v1/reader/reservations/{r3_res['id']}", headers=r3["headers"])
    assert cancel_r3.status_code == 200
    assert cancel_r3.json()["next_copy_status"] == "available"


def test_reader_reservation_concurrency_respects_max_reservations(reader_env):
    c = reader_env["client"]
    db = reader_env["db"]
    engine = reader_env["engine"]
    lib_h = reader_env["lib_h"]
    r1, r2 = reader_env["r1"], reader_env["r2"]
    titles = reader_env["titles"]

    # Set max_reservations = 1 and check out sole copies of t2 & t3 so both are reservable.
    db.execute(text("UPDATE reader_types SET max_reservations = 1 WHERE code = 'student'"))
    db.commit()
    assert (
        c.post(
            "/api/v1/borrowing/checkout",
            headers=lib_h,
            json={"card_no": r1["card_no"], "barcodes": ["BC-RP-2A", "BC-RP-3A"], "loan_type": "home"},
        ).status_code
        == 201
    )

    barrier = threading.Barrier(2)

    def _reserve_concurrent(tid: int) -> int:
        with Session(engine) as sess:
            barrier.wait()
            try:
                reader_service.create_own_reservation(sess, user_id=r2["user_id"], title_id=tid)
                return 201
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_reserve_concurrent, titles["t2"])
        f2 = pool.submit(_reserve_concurrent, titles["t3"])
        statuses = sorted([f1.result(), f2.result()])

    assert statuses == [201, 422]
    active_cnt = db.execute(
        text("SELECT COUNT(*) FROM reservations WHERE reader_id = :rid AND status IN ('waiting', 'ready')"),
        {"rid": r2["reader_id"]},
    ).scalar_one()
    assert int(active_cnt) == 1


def test_reader_fines_and_payments_isolation(reader_env):
    c = reader_env["client"]
    db = reader_env["db"]
    lib_h = reader_env["lib_h"]
    r1, r2 = reader_env["r1"], reader_env["r2"]

    # Checkout & backdate due_at by 4 days so return creates a 20,000 VND late fine.
    chk = c.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": r1["card_no"], "barcodes": ["BC-RP-2A"], "loan_type": "home"},
    )
    assert chk.status_code == 201
    item_id = chk.json()["items"][0]["loan_item_id"]
    past_borrowed = datetime.now(timezone.utc) - timedelta(days=18)
    past_due = datetime.now(timezone.utc) - timedelta(days=4)
    db.execute(
        text("UPDATE loan_items SET borrowed_at = :b, due_at = :d WHERE id = :id"),
        {"b": past_borrowed, "d": past_due, "id": item_id},
    )
    db.commit()

    ret = c.post("/api/v1/borrowing/return", headers=lib_h, json={"barcode": "BC-RP-2A", "condition": "normal"})
    assert ret.status_code == 200
    assert ret.json()["fine_amount"] == 20000.0

    # Collect partial payment of 8,000 VND.
    fine_id = int(
        db.execute(text("SELECT id FROM fines WHERE reader_id = :rid"), {"rid": r1["reader_id"]}).scalar_one()
    )
    pay = c.post(
        f"/api/v1/fines/{fine_id}/payments",
        headers=lib_h,
        json={"amount": 8000, "method": "transfer", "receipt_no": "BL-RP-001"},
    )
    assert pay.status_code == 201

    r1_fines = c.get("/api/v1/reader/fines", headers=r1["headers"])
    assert r1_fines.status_code == 200
    data = r1_fines.json()
    assert data["total_debt"] == 12000.0
    assert len(data["items"]) == 1
    assert data["items"][0]["status"] == "partial"
    assert data["items"][0]["paid_amount"] == 8000.0
    assert data["items"][0]["remaining_amount"] == 12000.0
    assert len(data["payments"]) == 1
    assert data["payments"][0]["receipt_no"] == "BL-RP-001"
    assert data["payments"][0]["method"] == "transfer"

    # R2 sees 0 debt and none of R1's fines or payments.
    r2_fines = c.get("/api/v1/reader/fines", headers=r2["headers"]).json()
    assert r2_fines["total_debt"] == 0.0
    assert r2_fines["items"] == []
    assert r2_fines["payments"] == []


def test_reader_bookmarks_including_pending_card(reader_env):
    c = reader_env["client"]
    r1, r2, r_pending = reader_env["r1"], reader_env["r2"], reader_env["r_pending"]
    t1 = reader_env["titles"]["t1"]

    # Pending card reader can manage personal bookmarks (spec M9).
    p_add = c.post("/api/v1/reader/bookmarks", headers=r_pending["headers"], json={"title_id": t1})
    assert p_add.status_code == 201
    assert len(c.get("/api/v1/reader/bookmarks", headers=r_pending["headers"]).json()["items"]) == 1
    assert c.delete(f"/api/v1/reader/bookmarks/{t1}", headers=r_pending["headers"]).status_code == 204

    # Duplicate bookmark -> 409; unknown title -> 404.
    assert c.post("/api/v1/reader/bookmarks", headers=r1["headers"], json={"title_id": t1}).status_code == 201
    assert c.post("/api/v1/reader/bookmarks", headers=r1["headers"], json={"title_id": t1}).status_code == 409
    assert c.post("/api/v1/reader/bookmarks", headers=r1["headers"], json={"title_id": 999999}).status_code == 404

    # IDOR check: R2 cannot delete R1's bookmark (404), and R1's list remains untouched.
    assert c.delete(f"/api/v1/reader/bookmarks/{t1}", headers=r2["headers"]).status_code == 404
    assert len(c.get("/api/v1/reader/bookmarks", headers=r1["headers"]).json()["items"]) == 1


def test_reader_purchase_requests_accepts_both_payloads_and_merges_safely(reader_env):
    c = reader_env["client"]
    r1, r2 = reader_env["r1"], reader_env["r2"]

    # Frontend payload shape {title, author, reason}.
    r1_create = c.post(
        "/api/v1/reader/purchase-requests",
        headers=r1["headers"],
        json={"title": "Clean Architecture", "author": "Robert C. Martin", "reason": "Học phần Thiết kế PM"},
    )
    assert r1_create.status_code == 201
    body1 = r1_create.json()
    assert body1["merged"] is False
    assert body1["supporter_count"] == 1
    assert body1["requested_title"] == "Clean Architecture"
    assert body1["reason"] == "Học phần Thiết kế PM"
    assert "reader_id" not in body1
    assert "reader_name" not in body1

    # Duplicate normalized title with alternate field names {requested_title, requested_author}
    # auto-merges -> 200 without leaking R1's identity or private reason (Issue #65).
    r2_merge = c.post(
        "/api/v1/reader/purchase-requests",
        headers=r2["headers"],
        json={"requested_title": "  clean architecture ", "requested_author": "R. Martin", "reason": "Cần thêm"},
    )
    assert r2_merge.status_code == 200
    body2 = r2_merge.json()
    assert body2["id"] == body1["id"]
    assert body2["merged"] is True
    assert body2["supporter_count"] == 2
    assert body2["reason"] is None
    assert "Học phần Thiết kế PM" not in r2_merge.text
    assert "reader_id" not in body2
    assert "reader_name" not in body2

    # Same original creator re-submitting keeps their own reason intact.
    r1_dup = c.post(
        "/api/v1/reader/purchase-requests",
        headers=r1["headers"],
        json={"title": "CLEAN ARCHITECTURE", "author": "Robert C. Martin", "reason": "Nhắc lại"},
    )
    assert r1_dup.status_code == 200
    assert r1_dup.json()["merged"] is True
    assert r1_dup.json()["supporter_count"] == 3
    assert r1_dup.json()["reason"] == "Học phần Thiết kế PM"

    # Blank title rejected with 422.
    assert c.post("/api/v1/reader/purchase-requests", headers=r1["headers"], json={"title": "   "}).status_code == 422

    # List isolation: R1 sees own request with intact reason; R2 does not see R1's private list.
    r1_list = c.get("/api/v1/reader/purchase-requests", headers=r1["headers"]).json()["items"]
    assert len(r1_list) == 1
    assert r1_list[0]["reason"] == "Học phần Thiết kế PM"
    assert len(c.get("/api/v1/reader/purchase-requests", headers=r2["headers"]).json()["items"]) == 0


def test_reader_notifications_read_read_all_and_idor(reader_env):
    c = reader_env["client"]
    db = reader_env["db"]
    r1, r2 = reader_env["r1"], reader_env["r2"]

    n1 = int(
        db.execute(
            text(
                "INSERT INTO notifications (reader_id, type, ref_id, message) "
                "VALUES (:rid, 'due_soon', 101, 'Sắp đến hạn trả 1') RETURNING id"
            ),
            {"rid": r1["reader_id"]},
        ).scalar_one()
    )
    n2 = int(
        db.execute(
            text(
                "INSERT INTO notifications (reader_id, type, ref_id, message) "
                "VALUES (:rid, 'due_soon', 102, 'Sắp đến hạn trả 2') RETURNING id"
            ),
            {"rid": r1["reader_id"]},
        ).scalar_one()
    )
    n_r2 = int(
        db.execute(
            text(
                "INSERT INTO notifications (reader_id, type, ref_id, message) "
                "VALUES (:rid, 'card_expiring', 201, 'Thẻ R2 sắp hết hạn') RETURNING id"
            ),
            {"rid": r2["reader_id"]},
        ).scalar_one()
    )
    db.commit()

    list_r1 = c.get("/api/v1/reader/notifications", headers=r1["headers"])
    assert list_r1.status_code == 200
    assert list_r1.json()["unread_count"] == 2
    assert {i["id"] for i in list_r1.json()["items"]} == {n1, n2}

    # IDOR check: R1 cannot mark R2's notification as read (404).
    assert c.post(f"/api/v1/reader/notifications/{n_r2}/read", headers=r1["headers"]).status_code == 404

    # Mark single notification read.
    m1 = c.post(f"/api/v1/reader/notifications/{n1}/read", headers=r1["headers"])
    assert m1.status_code == 200
    assert m1.json()["is_read"] is True
    assert c.get("/api/v1/reader/notifications", headers=r1["headers"]).json()["unread_count"] == 1

    # Mark all remaining read for R1 -> updated == 1, R2 stays unread.
    mall = c.post("/api/v1/reader/notifications/read-all", headers=r1["headers"])
    assert mall.status_code == 200
    assert mall.json()["updated"] == 1
    assert c.post("/api/v1/reader/notifications/read-all", headers=r1["headers"]).json()["updated"] == 0
    assert c.get("/api/v1/reader/notifications", headers=r2["headers"]).json()["unread_count"] == 1


def test_reader_auto_unlock_expired_lock_on_auth_and_portal(reader_env):
    c = reader_env["client"]
    db = reader_env["db"]
    lib_h = reader_env["lib_h"]
    r1, r2, r3 = reader_env["r1"], reader_env["r2"], reader_env["r3"]
    t2 = reader_env["titles"]["t2"]

    # Checkout sole copy of t2 to R1 so R2/R3 can attempt reservation.
    assert (
        c.post(
            "/api/v1/borrowing/checkout",
            headers=lib_h,
            json={"card_no": r1["card_no"], "barcodes": ["BC-RP-2A"], "loan_type": "home"},
        ).status_code
        == 201
    )

    expired_lock = datetime.now(timezone.utc) - timedelta(minutes=5)
    active_lock = datetime.now(timezone.utc) + timedelta(days=2)
    db.execute(
        text("UPDATE readers SET status = 'locked', locked_until = :lu WHERE id IN (:r1, :r2)"),
        {"lu": expired_lock, "r1": r1["reader_id"], "r2": r2["reader_id"]},
    )
    db.execute(
        text("UPDATE readers SET status = 'locked', locked_until = :lu WHERE id = :r3"),
        {"lu": active_lock, "r3": r3["reader_id"]},
    )
    db.commit()

    # /auth/me automatically unlocks R1's expired card lock and logs unlock history.
    me_r1 = c.get("/api/v1/auth/me", headers=r1["headers"])
    assert me_r1.status_code == 200
    assert me_r1.json()["reader_status"] == "active"

    # R2 calling POST /reader/reservations with expired lock auto-unlocks and creates reservation (201).
    res_r2 = c.post("/api/v1/reader/reservations", headers=r2["headers"], json={"title_id": t2})
    assert res_r2.status_code == 201

    # R3's lock has not expired -> stays locked on /auth/me and gets 403 on reservation.
    assert c.get("/api/v1/auth/me", headers=r3["headers"]).json()["reader_status"] == "locked"
    assert c.post("/api/v1/reader/reservations", headers=r3["headers"], json={"title_id": t2}).status_code == 403
