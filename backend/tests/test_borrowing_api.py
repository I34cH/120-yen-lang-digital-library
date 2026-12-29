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
from backend.app.modules.borrowing import service as borrowing_service
from backend.app.modules.fines import service as fines_service
from backend.app.modules.reservations import service as reservations_service
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import SECRET, token


@pytest.fixture
def borrowing_env(core_pg_db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    db = core_pg_db

    admin_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'admin-bor@test.local', 'Admin Circulation' FROM roles WHERE name='admin' RETURNING id"
        )
    ).scalar_one()
    staff1_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'lib1-bor@test.local', 'Librarian One' FROM roles WHERE name='librarian' RETURNING id"
        )
    ).scalar_one()
    staff2_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'lib2-bor@test.local', 'Librarian Two' FROM roles WHERE name='librarian' RETURNING id"
        )
    ).scalar_one()

    # Custom student policy with clean numbers for assertions
    rt_id = db.execute(
        text(
            "UPDATE reader_types SET max_items=3, loan_days=14, max_renewals=1, renew_days=7, "
            "max_reservations=2, hold_days=3, fine_per_day=5000, lost_fee=50000, max_debt=100000 "
            "WHERE code='student' RETURNING id"
        )
    ).scalar_one()
    fac_id = db.execute(text("SELECT id FROM faculties ORDER BY id LIMIT 1")).scalar_one()
    shelf_id = db.execute(text("SELECT id FROM shelves ORDER BY id LIMIT 1")).scalar_one()
    cat_id = db.execute(text("SELECT id FROM categories ORDER BY id LIMIT 1")).scalar_one()

    def _make_reader(email: str, name: str, card_no: str | None, student_code: str, status: str, expiry: date | None):
        uid = db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, :em, :nm FROM roles WHERE name='reader' RETURNING id"
            ),
            {"em": email, "nm": name},
        ).scalar_one()
        rid = db.execute(
            text(
                "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
                "VALUES (:uid, :rt, :fac, :card, :sc, :st, :exp) RETURNING id"
            ),
            {
                "uid": uid,
                "rt": rt_id if status != "pending" else None,
                "fac": fac_id if status != "pending" else None,
                "card": card_no,
                "sc": student_code,
                "st": status,
                "exp": expiry,
            },
        ).scalar_one()
        return {"user_id": int(uid), "reader_id": int(rid), "card_no": card_no, "student_code": student_code}

    future_exp = date.today() + timedelta(days=365)
    past_exp = date.today() - timedelta(days=10)

    r1 = _make_reader("r1@test.local", "Nguyễn Văn Một", "DG-001", "SV001", "active", future_exp)
    r2 = _make_reader("r2@test.local", "Trần Thị Hai", "DG-002", "SV002", "active", future_exp)
    r3 = _make_reader("r3@test.local", "Lê Văn Ba", "DG-003", "SV003", "active", future_exp)
    r_pending = _make_reader("rp@test.local", "Phạm Chờ Duyệt", None, "SVPENDING", "pending", None)
    r_locked = _make_reader("rl@test.local", "Vũ Bị Khoá", "DG-LOCK", "SVLOCK", "locked", future_exp)
    r_expired = _make_reader("re@test.local", "Đỗ Hết Hạn", "DG-EXP", "SVEXP", "active", past_exp)

    # Create 4 titles and copies
    def _make_title(call_no: str, title: str, doc_type: str = "book"):
        return int(
            db.execute(
                text(
                    "INSERT INTO titles (call_number, title, doc_type, category_id, pub_year) "
                    "VALUES (:cn, :tt, :dt, :cat, 2024) RETURNING id"
                ),
                {"cn": call_no, "tt": title, "dt": doc_type, "cat": cat_id},
            ).scalar_one()
        )

    def _make_copy(tid: int, barcode: str, price: int = 100000, circ: str = "lend", status: str = "available"):
        return int(
            db.execute(
                text(
                    "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
                    "VALUES (:tid, :sid, :bc, :pr, :ct, :st) RETURNING id"
                ),
                {"tid": tid, "sid": shelf_id, "bc": barcode, "pr": price, "ct": circ, "st": status},
            ).scalar_one()
        )

    t1 = _make_title("S.001", "Giáo trình Cơ sở dữ liệu")
    t2 = _make_title("S.002", "Nhập môn Mạng máy tính")
    t3 = _make_title("S.003", "Hệ điều hành hiện đại")
    t4 = _make_title("LV.001", "Luận văn Lưu trữ số", doc_type="thesis")

    c1a = _make_copy(t1, "BC-T1-A", price=100000, circ="lend")
    c1b = _make_copy(t1, "BC-T1-B", price=100000, circ="lend")
    c2a = _make_copy(t2, "BC-T2-A", price=80000, circ="lend")
    c3_repair = _make_copy(t3, "BC-T3-REP", price=90000, circ="lend", status="in_repair")
    c3a = _make_copy(t3, "BC-T3-A", price=90000, circ="lend")
    c4_ref = _make_copy(t4, "BC-T4-REF", price=120000, circ="reference")

    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield {
            "client": TestClient(app),
            "db": db,
            "engine": db.get_bind(),
            "admin_id": int(admin_id),
            "staff1_id": int(staff1_id),
            "staff2_id": int(staff2_id),
            "admin_h": {"Authorization": f"Bearer {token(admin_id)}"},
            "lib_h": {"Authorization": f"Bearer {token(staff1_id)}"},
            "reader_h": {"Authorization": f"Bearer {token(r1['user_id'])}"},
            "r1": r1,
            "r2": r2,
            "r3": r3,
            "r_pending": r_pending,
            "r_locked": r_locked,
            "r_expired": r_expired,
            "titles": {"t1": t1, "t2": t2, "t3": t3, "t4": t4},
            "copies": {
                "c1a": c1a,
                "c1b": c1b,
                "c2a": c2a,
                "c3_repair": c3_repair,
                "c3a": c3a,
                "c4_ref": c4_ref,
            },
        }
    finally:
        app.dependency_overrides.clear()


def test_rbac_and_reader_lookup(borrowing_env):
    client = borrowing_env["client"]
    lib_h = borrowing_env["lib_h"]
    reader_h = borrowing_env["reader_h"]

    # Guest -> 401; Reader -> 403 on all circulation/reservation/fine staff endpoints
    assert client.get("/api/v1/borrowing/readers/DG-001").status_code == 401
    assert client.get("/api/v1/borrowing/readers/DG-001", headers=reader_h).status_code == 403
    assert client.post("/api/v1/borrowing/checkout", json={"card_no": "DG-001", "barcodes": ["BC-T1-A"]}).status_code == 401
    assert client.post("/api/v1/borrowing/checkout", headers=reader_h, json={"card_no": "DG-001", "barcodes": ["BC-T1-A"]}).status_code == 403
    assert client.get("/api/v1/reservations", headers=reader_h).status_code == 403
    assert client.get("/api/v1/fines", headers=reader_h).status_code == 403

    # Lookup by card_no and by student_code (case-insensitive)
    r_card = client.get("/api/v1/borrowing/readers/dg-001", headers=lib_h)
    assert r_card.status_code == 200
    body = r_card.json()
    assert body["card_no"] == "DG-001"
    assert body["card_status"] == "active"
    assert body["is_expired"] is False
    assert body["max_items"] == 3
    assert body["debt_total"] == 0

    r_student = client.get("/api/v1/borrowing/readers/SVPENDING", headers=lib_h)
    assert r_student.status_code == 200
    assert r_student.json()["card_status"] == "pending"
    assert r_student.json()["card_no"] is None

    assert client.get("/api/v1/borrowing/readers/NO-SUCH-CARD", headers=lib_h).status_code == 404


def test_checkout_edge_cases_and_atomic_rollback(borrowing_env):
    client = borrowing_env["client"]
    db = borrowing_env["db"]
    lib_h = borrowing_env["lib_h"]

    # Pending, locked, expired cards are rejected with 422
    for code in ("SVPENDING", "DG-LOCK", "DG-EXP"):
        res = client.post(
            "/api/v1/borrowing/checkout",
            headers=lib_h,
            json={"card_no": code, "barcodes": ["BC-T1-A"], "loan_type": "home"},
        )
        assert res.status_code == 422, f"Expected 422 for {code}, got {res.status_code}: {res.text}"

    # Reference copy cannot be borrowed for home, but CAN be borrowed in_library
    ref_home = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T4-REF"], "loan_type": "home"},
    )
    assert ref_home.status_code == 422

    # Two copies of the same title in one slip -> 409
    same_title = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-A", "BC-T1-B"], "loan_type": "home"},
    )
    assert same_title.status_code == 409

    # Atomic rollback: 3rd copy is in_repair -> ENTIRE slip must roll back, copies 1 & 2 stay available
    bad_third = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-A", "BC-T2-A", "BC-T3-REP"], "loan_type": "home"},
    )
    assert bad_third.status_code == 409
    statuses = dict(
        db.execute(text("SELECT barcode, status FROM book_copies WHERE barcode IN ('BC-T1-A', 'BC-T2-A')")).all()
    )
    assert statuses == {"BC-T1-A": "available", "BC-T2-A": "available"}
    assert db.execute(text("SELECT COUNT(*) FROM loans")).scalar_one() == 0

    # Successful checkout deduplicating repeated barcode in the same slip
    ok = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-A", "bc-t1-a", "BC-T2-A"], "loan_type": "home"},
    )
    assert ok.status_code == 201, ok.text
    body = ok.json()
    assert len(body["items"]) == 2
    assert {i["barcode"] for i in body["items"]} == {"BC-T1-A", "BC-T2-A"}

    # Borrowing another copy of a title already borrowed by this reader -> 409
    dup_title = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-B"], "loan_type": "home"},
    )
    assert dup_title.status_code == 409

    # In-library checkout of reference copy fills remaining quota (3/3)
    in_lib = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T4-REF"], "loan_type": "in_library"},
    )
    assert in_lib.status_code == 201, in_lib.text

    # Quota exceeded (3/3) -> 422
    over_quota = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T3-A"], "loan_type": "home"},
    )
    assert over_quota.status_code == 422

    # History recorded for all 3 checked-out copies
    hist_cnt = db.execute(text("SELECT COUNT(*) FROM copy_status_history WHERE to_status = 'on_loan'")).scalar_one()
    assert hist_cnt == 3


def test_return_fines_renew_and_report_lost(borrowing_env):
    client = borrowing_env["client"]
    db = borrowing_env["db"]
    lib_h = borrowing_env["lib_h"]
    admin_h = borrowing_env["admin_h"]
    r1 = borrowing_env["r1"]
    r2 = borrowing_env["r2"]
    t1 = borrowing_env["titles"]["t1"]

    # Checkout 2 copies for r1: BC-T1-A (home), BC-T4-REF (in_library)
    c_home = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-A"], "loan_type": "home"},
    ).json()
    home_item_id = c_home["items"][0]["loan_item_id"]

    c_inlib = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T4-REF"], "loan_type": "in_library"},
    ).json()
    inlib_item_id = c_inlib["items"][0]["loan_item_id"]

    # Renew in_library -> 409
    assert client.post(f"/api/v1/borrowing/loan-items/{inlib_item_id}/renew", headers=lib_h).status_code == 409

    # Renew home succeeds once (max_renewals = 1), second attempt -> 409
    ren1 = client.post(f"/api/v1/borrowing/loan-items/{home_item_id}/renew", headers=lib_h)
    assert ren1.status_code == 200, ren1.text
    assert ren1.json()["renewal_count"] == 1
    assert db.execute(text("SELECT COUNT(*) FROM loan_renewals WHERE loan_item_id = :id"), {"id": home_item_id}).scalar_one() == 1
    assert client.post(f"/api/v1/borrowing/loan-items/{home_item_id}/renew", headers=lib_h).status_code == 409

    # Make BC-T1-A 4 days overdue and add r2 to waiting queue for t1
    past_borrowed = datetime.now(timezone.utc) - timedelta(days=18)
    past_due = datetime.now(timezone.utc) - timedelta(days=4)
    db.execute(
        text("UPDATE loan_items SET borrowed_at = :b, due_at = :d WHERE id = :id"),
        {"b": past_borrowed, "d": past_due, "id": home_item_id},
    )
    res_id = db.execute(
        text("INSERT INTO reservations (reader_id, title_id, status) VALUES (:rid, :tid, 'waiting') RETURNING id"),
        {"rid": r2["reader_id"], "tid": t1},
    ).scalar_one()
    db.commit()

    # Overdue blocks new checkout for r1
    assert client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T2-A"], "loan_type": "home"},
    ).status_code == 422

    # Return BC-T1-A normal -> 4 days late * 5000 = 20000 fine + assigned to r2 hold!
    ret = client.post(
        "/api/v1/borrowing/return",
        headers=lib_h,
        json={"barcode": "BC-T1-A", "condition": "normal"},
    )
    assert ret.status_code == 200, ret.text
    rbody = ret.json()
    assert rbody["days_late"] >= 4
    assert rbody["late_fine_amount"] == rbody["days_late"] * 5000
    assert rbody["next_copy_status"] == "on_hold"
    assert rbody["hold_assigned"] is True
    assert rbody["assigned_reservation_id"] == res_id

    # Scanning return a second time -> 409 (no double fine)
    ret2 = client.post(
        "/api/v1/borrowing/return",
        headers=lib_h,
        json={"barcode": "BC-T1-A", "condition": "normal"},
    )
    assert ret2.status_code == 409
    assert "đã được trả lúc" in ret2.json()["detail"]

    # Checkout BC-T2-A and return with light_damage -> in_repair + 30% of 80000 = 24000 fine
    assert client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T2-A"], "loan_type": "home"},
    ).status_code == 201
    ret_dmg = client.post(
        "/api/v1/borrowing/return",
        headers=lib_h,
        json={"barcode": "BC-T2-A", "condition": "light_damage"},
    )
    assert ret_dmg.status_code == 200
    assert ret_dmg.json()["next_copy_status"] == "in_repair"
    assert ret_dmg.json()["damage_fine_amount"] == 24000.0

    # Checkout BC-T3-A and report lost -> copy=lost, fine=90000+50000=140000
    lost_checkout = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T3-A"], "loan_type": "home"},
    ).json()
    lost_item_id = lost_checkout["items"][0]["loan_item_id"]
    rep_lost = client.post(f"/api/v1/borrowing/loan-items/{lost_item_id}/report-lost", headers=lib_h)
    assert rep_lost.status_code == 200, rep_lost.text
    lost_fine_id = rep_lost.json()["fine_id"]
    assert rep_lost.json()["fine_amount"] == 140000.0

    # Debt now exceeds max_debt (100000) -> blocks checkout
    assert client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-B"], "loan_type": "home"},
    ).status_code == 422

    # Fines list & partial -> full payment -> refund restores lost copy to available
    fines_list = client.get("/api/v1/fines", params={"status": "unpaid", "q": "DG-001"}, headers=lib_h)
    assert fines_list.status_code == 200
    assert len(fines_list.json()["items"]) == 3

    # Partial payment 40000 -> status=partial
    p1 = client.post(
        f"/api/v1/fines/{lost_fine_id}/payments",
        headers=lib_h,
        json={"amount": 40000, "method": "cash", "receipt_no": "BL-TEST-01"},
    )
    assert p1.status_code == 201, p1.text
    assert p1.json()["fine_status"] == "partial"
    assert p1.json()["remaining_amount"] == 100000.0

    # Duplicate receipt_no -> 409
    assert client.post(
        f"/api/v1/fines/{lost_fine_id}/payments",
        headers=lib_h,
        json={"amount": 10000, "method": "cash", "receipt_no": "BL-TEST-01"},
    ).status_code == 409

    # Overpayment (120000 > 100000) -> 409
    assert client.post(
        f"/api/v1/fines/{lost_fine_id}/payments",
        headers=lib_h,
        json={"amount": 120000, "method": "transfer"},
    ).status_code == 409

    # Pay remaining 100000 without receipt_no (auto-generated) -> paid
    p2 = client.post(
        f"/api/v1/fines/{lost_fine_id}/payments",
        headers=lib_h,
        json={"amount": 100000, "method": "transfer"},
    )
    assert p2.status_code == 201
    assert p2.json()["fine_status"] == "paid"
    assert p2.json()["receipt_no"].startswith("BL-")

    # Refund paid lost fine (empty body like FinesManagementPage.jsx) -> refunded & copy back to available!
    ref = client.post(f"/api/v1/fines/{lost_fine_id}/refund", headers=lib_h)
    assert ref.status_code == 200, ref.text
    assert ref.json()["fine_status"] == "refunded"
    assert ref.json()["copy_restored_to_available"] is True
    assert db.execute(text("SELECT status FROM book_copies WHERE barcode = 'BC-T3-A'")).scalar_one() == "available"

    # Waive fine: librarian -> 403; admin with blank reason -> 422; admin with reason -> 200
    other_fine_id = fines_list.json()["items"][0]["id"]
    if other_fine_id == lost_fine_id:
        other_fine_id = fines_list.json()["items"][1]["id"]
    assert client.post(f"/api/v1/fines/{other_fine_id}/waive", headers=lib_h, json={"reason": "Test"}).status_code == 403
    assert client.post(f"/api/v1/fines/{other_fine_id}/waive", headers=admin_h, json={"reason": "   "}).status_code == 422
    w_ok = client.post(f"/api/v1/fines/{other_fine_id}/waive", headers=admin_h, json={"reason": "Miễn theo quy định khoa"})
    assert w_ok.status_code == 200
    assert w_ok.json()["status"] == "waived"


def test_reservation_lifecycle_fulfill_expire_cancel(borrowing_env):
    client = borrowing_env["client"]
    db = borrowing_env["db"]
    lib_h = borrowing_env["lib_h"]
    r1 = borrowing_env["r1"]
    r2 = borrowing_env["r2"]
    r3 = borrowing_env["r3"]
    t1 = borrowing_env["titles"]["t1"]

    # Checkout BC-T1-A to r1, queue r2 and r3 waiting on t1
    assert client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-A"], "loan_type": "home"},
    ).status_code == 201
    res_r2 = db.execute(
        text(
            "INSERT INTO reservations (reader_id, title_id, status, requested_at) "
            "VALUES (:rid, :tid, 'waiting', CURRENT_TIMESTAMP - INTERVAL '2 hours') RETURNING id"
        ),
        {"rid": r2["reader_id"], "tid": t1},
    ).scalar_one()
    res_r3 = db.execute(
        text(
            "INSERT INTO reservations (reader_id, title_id, status, requested_at) "
            "VALUES (:rid, :tid, 'waiting', CURRENT_TIMESTAMP - INTERVAL '1 hour') RETURNING id"
        ),
        {"rid": r3["reader_id"], "tid": t1},
    ).scalar_one()
    db.commit()

    # Return BC-T1-A -> assigned to r2 (ready)
    ret = client.post("/api/v1/borrowing/return", headers=lib_h, json={"barcode": "BC-T1-A", "condition": "normal"})
    assert ret.status_code == 200
    assert ret.json()["assigned_reservation_id"] == res_r2

    # Another reader (r1) cannot check out copy held for r2 -> 409
    blocked = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-A"], "loan_type": "home"},
    )
    assert blocked.status_code == 409

    # GET /api/v1/reservations lists ready hold for r2
    lst = client.get("/api/v1/reservations", params={"status": "ready"}, headers=lib_h)
    assert lst.status_code == 200
    assert len(lst.json()["items"]) == 1
    assert lst.json()["items"][0]["id"] == res_r2
    assert lst.json()["items"][0]["copy_barcode"] == "BC-T1-A"

    # Expire r2's hold -> automatically reassigns BC-T1-A to r3!
    exp = client.post(f"/api/v1/reservations/{res_r2}/expire", headers=lib_h)
    assert exp.status_code == 200, exp.text
    assert exp.json()["status"] == "expired"
    assert exp.json()["next_copy_status"] == "on_hold"
    assert exp.json()["reassigned_reservation_id"] == res_r3

    # Fulfill r3's hold -> creates loan and marks reservation fulfilled
    ful = client.post(f"/api/v1/reservations/{res_r3}/fulfill", headers=lib_h)
    assert ful.status_code == 200, ful.text
    assert ful.json()["status"] == "fulfilled"
    assert ful.json()["loan_id"] is not None
    assert db.execute(text("SELECT status FROM book_copies WHERE barcode = 'BC-T1-A'")).scalar_one() == "on_loan"

    # Cannot cancel already-fulfilled reservation -> 409
    assert client.post(f"/api/v1/reservations/{res_r3}/cancel", headers=lib_h).status_code == 409

    # Return BC-T1-A with a new waiting hold for r1, then cancel ready hold -> copy returns to available
    res_r1 = db.execute(
        text("INSERT INTO reservations (reader_id, title_id, status) VALUES (:rid, :tid, 'waiting') RETURNING id"),
        {"rid": r1["reader_id"], "tid": t1},
    ).scalar_one()
    db.commit()
    assert client.post("/api/v1/borrowing/return", headers=lib_h, json={"barcode": "BC-T1-A", "condition": "normal"}).status_code == 200
    can = client.post(f"/api/v1/reservations/{res_r1}/cancel", headers=lib_h)
    assert can.status_code == 200
    assert can.json()["status"] == "cancelled"
    assert can.json()["next_copy_status"] == "available"
    assert db.execute(text("SELECT status FROM book_copies WHERE barcode = 'BC-T1-A'")).scalar_one() == "available"


def test_concurrent_last_copy_checkout_returns_single_winner_and_409(borrowing_env):
    """Spec M5 concurrency requirement: two librarians simultaneously checking out the LAST copy."""
    engine = borrowing_env["engine"]
    staff1_id = borrowing_env["staff1_id"]
    staff2_id = borrowing_env["staff2_id"]
    barrier = threading.Barrier(2)

    def _worker(card_no: str, staff_id: int) -> int:
        with Session(engine) as s:
            barrier.wait(timeout=10)
            try:
                borrowing_service.checkout_loans(
                    s,
                    card_no=card_no,
                    barcodes=["BC-T2-A"],
                    loan_type="home",
                    staff_id=staff_id,
                )
                return 201
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_worker, "DG-001", staff1_id)
        f2 = pool.submit(_worker, "DG-002", staff2_id)
        codes = sorted([f1.result(), f2.result()])

    assert codes == [201, 409], f"Expected exactly one winner (201) and one 409 conflict, got {codes}"
    with Session(engine) as check_s:
        active_cnt = check_s.execute(
            text(
                "SELECT COUNT(*) FROM loan_items li JOIN book_copies bc ON bc.id = li.copy_id "
                "WHERE bc.barcode = 'BC-T2-A' AND li.status = 'borrowed'"
            )
        ).scalar_one()
        assert active_cnt == 1


def test_concurrent_returns_assign_distinct_waiting_reservations_via_skip_locked(borrowing_env):
    """Spec M6 concurrency requirement: two copies returned simultaneously with 2 waiting readers."""
    engine = borrowing_env["engine"]
    db = borrowing_env["db"]
    staff1_id = borrowing_env["staff1_id"]
    staff2_id = borrowing_env["staff2_id"]
    r1 = borrowing_env["r1"]
    r2 = borrowing_env["r2"]
    r3 = borrowing_env["r3"]
    t1 = borrowing_env["titles"]["t1"]

    # Checkout both copies of t1 (BC-T1-A to r1, BC-T1-B to r2)
    borrowing_service.checkout_loans(db, card_no="DG-001", barcodes=["BC-T1-A"], loan_type="home", staff_id=staff1_id)
    borrowing_service.checkout_loans(db, card_no="DG-002", barcodes=["BC-T1-B"], loan_type="home", staff_id=staff2_id)

    # Create a 4th active reader so we have 2 distinct waiting readers (r3 + r4)
    u4 = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'r4@test.local', 'Đặng Thị Bốn' FROM roles WHERE name='reader' RETURNING id"
        )
    ).scalar_one()
    r4_id = db.execute(
        text(
            "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
            "SELECT :uid, reader_type_id, faculty_id, 'DG-004', 'SV004', 'active', card_expiry "
            "FROM readers WHERE id = :ref RETURNING id"
        ),
        {"uid": u4, "ref": r3["reader_id"]},
    ).scalar_one()
    res1 = db.execute(
        text("INSERT INTO reservations (reader_id, title_id, status) VALUES (:rid, :tid, 'waiting') RETURNING id"),
        {"rid": r3["reader_id"], "tid": t1},
    ).scalar_one()
    res2 = db.execute(
        text("INSERT INTO reservations (reader_id, title_id, status) VALUES (:rid, :tid, 'waiting') RETURNING id"),
        {"rid": r4_id, "tid": t1},
    ).scalar_one()
    db.commit()

    barrier = threading.Barrier(2)

    def _return_worker(barcode: str, staff_id: int) -> int | None:
        with Session(engine) as s:
            barrier.wait(timeout=10)
            resp = borrowing_service.return_copy(s, barcode=barcode, condition="normal", staff_id=staff_id)
            return resp.assigned_reservation_id

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_return_worker, "BC-T1-A", staff1_id)
        f2 = pool.submit(_return_worker, "BC-T1-B", staff2_id)
        assigned = {f1.result(), f2.result()}

    assert assigned == {int(res1), int(res2)}, f"Expected distinct assignments {{{res1}, {res2}}}, got {assigned}"


def test_concurrent_fine_payment_prevents_overpayment(borrowing_env):
    """Spec M7 concurrency requirement: two librarians simultaneously collecting the same fine."""
    engine = borrowing_env["engine"]
    db = borrowing_env["db"]
    staff1_id = borrowing_env["staff1_id"]
    staff2_id = borrowing_env["staff2_id"]
    r1 = borrowing_env["r1"]

    fine_id = int(
        db.execute(
            text(
                "INSERT INTO fines (reader_id, type, amount, status) "
                "VALUES (:rid, 'card_fee', 20000, 'unpaid') RETURNING id"
            ),
            {"rid": r1["reader_id"]},
        ).scalar_one()
    )
    db.commit()

    barrier = threading.Barrier(2)

    def _pay_worker(staff_id: int) -> int:
        with Session(engine) as s:
            barrier.wait(timeout=10)
            try:
                fines_service.collect_fine_payment(
                    s,
                    fine_id=fine_id,
                    amount=borrowing_service.Decimal("20000"),
                    method="cash",
                    receipt_no=None,
                    staff_id=staff_id,
                )
                return 201
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_pay_worker, staff1_id)
        f2 = pool.submit(_pay_worker, staff2_id)
        codes = sorted([f1.result(), f2.result()])

    assert codes == [201, 409], f"Expected [201, 409] on concurrent fine collection, got {codes}"
    with Session(engine) as check_s:
        total_paid = check_s.execute(
            text("SELECT COALESCE(SUM(amount), 0) FROM fine_payments WHERE fine_id = :fid AND kind = 'payment'"),
            {"fid": fine_id},
        ).scalar_one()
        assert float(total_paid) == 20000.0


def test_review_regressions_blank_card_no_fulfill_drift_and_amount_overflow(borrowing_env):
    """Regressions for PR #57 review items 1, 3, 4 and Vietnamese status labels."""
    client = borrowing_env["client"]
    db = borrowing_env["db"]
    lib_h = {"Authorization": f"Bearer {token(borrowing_env['staff1_id'])}"}
    r1 = borrowing_env["r1"]
    t1 = borrowing_env["titles"]["t1"]

    # Item 1: Seed a pending reader with card_no IS NULL -> whitespace lookup MUST NOT leak it
    u_pend = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'pending-leak@test.local', 'Pending Reader' FROM roles WHERE name='reader' RETURNING id"
        )
    ).scalar_one()
    db.execute(
        text(
            "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status) "
            "SELECT :uid, reader_type_id, faculty_id, NULL, 'SV-PEND-999', 'pending' "
            "FROM readers WHERE id = :ref"
        ),
        {"uid": u_pend, "ref": r1["reader_id"]},
    )
    db.commit()

    # Whitespace GET -> 404 (never 200 leaking pending reader)
    assert client.get("/api/v1/borrowing/readers/%20", headers=lib_h).status_code == 404
    assert client.get("/api/v1/borrowing/readers/%20%20%20", headers=lib_h).status_code == 404
    # Whitespace checkout -> 422
    blank_co = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "   ", "barcodes": ["BC-T1-A"], "loan_type": "home"},
    )
    assert blank_co.status_code == 422

    # Nice-to-have: returning an available copy uses Vietnamese label "đang trên kệ"
    ret_avail = client.post(
        "/api/v1/borrowing/return",
        headers=lib_h,
        json={"barcode": "BC-T1-A", "condition": "normal"},
    )
    assert ret_avail.status_code == 409
    assert "đang trên kệ" in ret_avail.json()["detail"]

    # Item 3: fulfill_reservation MUST return 409 and NOT drift state if assigned copy is not 'on_hold'
    copy_id = int(db.execute(text("SELECT id FROM book_copies WHERE barcode = 'BC-T1-A'")).scalar_one())
    bad_res = int(
        db.execute(
            text(
                "INSERT INTO reservations (reader_id, title_id, assigned_copy_id, status, ready_at, expires_at) "
                "VALUES (:rid, :tid, :cid, 'ready', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '3 days') RETURNING id"
            ),
            {"rid": r1["reader_id"], "tid": t1, "cid": copy_id},
        ).scalar_one()
    )
    db.commit()

    ful_bad = client.post(f"/api/v1/reservations/{bad_res}/fulfill", headers=lib_h)
    assert ful_bad.status_code == 409
    assert db.execute(text("SELECT status FROM reservations WHERE id = :id"), {"id": bad_res}).scalar_one() == "ready"
    assert db.execute(text("SELECT status FROM book_copies WHERE id = :id"), {"id": copy_id}).scalar_one() == "available"

    # Item 4: Huge payment amount (1e30) -> 422, never HTTP 500 InvalidOperation
    fine_id = int(
        db.execute(
            text("INSERT INTO fines (reader_id, type, amount, status) VALUES (:rid, 'card_fee', 20000, 'unpaid') RETURNING id"),
            {"rid": r1["reader_id"]},
        ).scalar_one()
    )
    db.commit()
    for bad_amt in (1e30, 999999999999):
        res_pay = client.post(
            f"/api/v1/fines/{fine_id}/payments",
            headers=lib_h,
            json={"amount": bad_amt, "method": "cash"},
        )
        assert res_pay.status_code == 422, f"Expected 422 for amount={bad_amt}, got {res_pay.status_code}"


def test_review_edge_cases_heavy_damage_price_cap_zero_price_and_card_expiry_renew(borrowing_env):
    """Edge cases: heavy_damage (100% + withdrawn), late fine capped at price, price=0, renew blocked by card_expiry."""
    client = borrowing_env["client"]
    db = borrowing_env["db"]
    lib_h = {"Authorization": f"Bearer {token(borrowing_env['staff1_id'])}"}
    r1 = borrowing_env["r1"]
    r2 = borrowing_env["r2"]
    t1 = borrowing_env["titles"]["t1"]
    t2 = borrowing_env["titles"]["t2"]

    # 1) heavy_damage: 100% copy price fine + copy transitions to withdrawn
    co1 = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-001", "barcodes": ["BC-T1-A"], "loan_type": "home"},
    )
    assert co1.status_code == 201
    ret_heavy = client.post(
        "/api/v1/borrowing/return",
        headers=lib_h,
        json={"barcode": "BC-T1-A", "condition": "heavy_damage"},
    )
    assert ret_heavy.status_code == 200, ret_heavy.text
    assert ret_heavy.json()["damage_fine_amount"] == 100000.0
    assert ret_heavy.json()["next_copy_status"] == "withdrawn"

    # 2) Late fine capped at copy price (price=10000, 10 days late * 5000 = 50000 -> capped to 10000)
    shelf_id = int(db.execute(text("SELECT shelf_id FROM book_copies WHERE barcode = 'BC-T1-A'")).scalar_one())
    db.execute(
        text(
            "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
            "VALUES (:tid, :sid, 'BC-CHEAP', 10000, 'lend', 'available'), "
            "       (:tid2, :sid, 'BC-FREE', 0, 'lend', 'available')"
        ),
        {"tid": t1, "tid2": t2, "sid": shelf_id},
    )
    db.commit()

    co2 = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-002", "barcodes": ["BC-CHEAP"], "loan_type": "home"},
    )
    assert co2.status_code == 201
    li_cheap = co2.json()["items"][0]["loan_item_id"]
    past = datetime.now(timezone.utc) - timedelta(days=20)
    db.execute(
        text("UPDATE loan_items SET borrowed_at = :b, due_at = :d WHERE id = :id"),
        {"b": past, "d": past + timedelta(days=10), "id": li_cheap},
    )
    db.commit()
    ret_cap = client.post("/api/v1/borrowing/return", headers=lib_h, json={"barcode": "BC-CHEAP", "condition": "normal"})
    assert ret_cap.status_code == 200
    assert ret_cap.json()["late_fine_amount"] == 10000.0

    # 3) Copy with price = 0: light_damage generates 0 damage fine cleanly (no CHECK > 0 violation)
    co3 = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-002", "barcodes": ["BC-FREE"], "loan_type": "home"},
    )
    assert co3.status_code == 201
    ret_free = client.post("/api/v1/borrowing/return", headers=lib_h, json={"barcode": "BC-FREE", "condition": "light_damage"})
    assert ret_free.status_code == 200
    assert ret_free.json()["damage_fine_amount"] == 0.0
    assert ret_free.json()["next_copy_status"] == "in_repair"

    # 4) Renew blocked (409) when due_at already hits card_expiry
    today_vn = datetime.now(timezone(timedelta(hours=7))).date()
    exp_date = today_vn + timedelta(days=5)
    db.execute(text("UPDATE readers SET card_expiry = :exp WHERE id = :rid"), {"exp": exp_date, "rid": r2["reader_id"]})
    db.commit()
    co4 = client.post(
        "/api/v1/borrowing/checkout",
        headers=lib_h,
        json={"card_no": "DG-002", "barcodes": ["BC-T1-B"], "loan_type": "home"},
    )
    assert co4.status_code == 201
    li_exp = co4.json()["items"][0]["loan_item_id"]
    ren = client.post(f"/api/v1/borrowing/loan-items/{li_exp}/renew", headers=lib_h)
    assert ren.status_code == 409


def test_concurrent_checkout_and_reservation_fulfill_no_deadlock(borrowing_env):
    """PR #57 review item 2: global lock order prevents AB-BA deadlock between checkout, fulfill and cancel."""
    engine = borrowing_env["engine"]
    db = borrowing_env["db"]
    staff1_id = borrowing_env["staff1_id"]
    staff2_id = borrowing_env["staff2_id"]
    r1 = borrowing_env["r1"]
    r2 = borrowing_env["r2"]
    t2 = borrowing_env["titles"]["t2"]

    # Checkout BC-T2-A to r1, place waiting hold for r2, return -> BC-T2-A becomes on_hold / res ready for r2
    borrowing_service.checkout_loans(db, card_no="DG-001", barcodes=["BC-T2-A"], loan_type="home", staff_id=staff1_id)
    res_id = int(
        db.execute(
            text("INSERT INTO reservations (reader_id, title_id, status) VALUES (:rid, :tid, 'waiting') RETURNING id"),
            {"rid": r2["reader_id"], "tid": t2},
        ).scalar_one()
    )
    db.commit()
    ret = borrowing_service.return_copy(db, barcode="BC-T2-A", condition="normal", staff_id=staff1_id)
    assert ret.assigned_reservation_id == res_id

    barrier = threading.Barrier(2)

    def _checkout_worker() -> int:
        with Session(engine) as s:
            barrier.wait(timeout=10)
            try:
                borrowing_service.checkout_loans(
                    s, card_no="DG-002", barcodes=["BC-T2-A"], loan_type="home", staff_id=staff1_id
                )
                return 200
            except HTTPException as exc:
                return exc.status_code

    def _fulfill_worker() -> int:
        with Session(engine) as s:
            barrier.wait(timeout=10)
            try:
                reservations_service.fulfill_reservation(s, reservation_id=res_id, staff_id=staff2_id)
                return 200
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_checkout_worker)
        f2 = pool.submit(_fulfill_worker)
        codes = sorted([f1.result(), f2.result()])

    assert codes == [200, 409], f"Expected clean [200, 409] with zero deadlocks, got {codes}"
    with Session(engine) as check_s:
        assert check_s.execute(text("SELECT status FROM reservations WHERE id = :id"), {"id": res_id}).scalar_one() == "fulfilled"
        assert check_s.execute(text("SELECT status FROM book_copies WHERE barcode = 'BC-T2-A'")).scalar_one() == "on_loan"
