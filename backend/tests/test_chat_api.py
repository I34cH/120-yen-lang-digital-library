from datetime import date, timedelta
from unittest.mock import MagicMock

import pytest
import requests
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.app.core import config, security
from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.modules.chat.rate_limit import chat_rate_limiter
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import SECRET, token


@pytest.fixture
def chat_env(core_pg_db, monkeypatch):  # noqa: F811
    chat_rate_limiter.reset()
    base_settings = Settings(
        jwt_secret=SECRET,
        chat_provider="local",
        chat_rate_limit_max_requests=50,
        chat_rate_limit_window_seconds=60,
        library_opening_hours="Thứ 2 – Thứ 6: 07:30 – 17:00",
    )
    monkeypatch.setattr(security, "settings", base_settings)
    monkeypatch.setattr(config, "settings", base_settings)

    db = core_pg_db

    # Seed reader + private loan/fine data to prove M12 NEVER exposes personal data even when authenticated.
    staff_id = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'staff-chat@test.local', 'Staff Chat' FROM roles WHERE name='librarian' RETURNING id"
            )
        ).scalar_one()
    )
    reader_uid = int(
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'reader-chat@test.local', 'Reader Secret PII' FROM roles WHERE name='reader' RETURNING id"
            )
        ).scalar_one()
    )
    rt_id = int(
        db.execute(
            text(
                "UPDATE reader_types SET max_items=6, loan_days=21, max_renewals=2, renew_days=7, "
                "max_reservations=3, hold_days=3, fine_per_day=5000, max_debt=100000 "
                "WHERE code='student' RETURNING id"
            )
        ).scalar_one()
    )
    fac_id = int(db.execute(text("SELECT id FROM faculties ORDER BY id LIMIT 1")).scalar_one())
    shelf_id = int(db.execute(text("SELECT id FROM shelves ORDER BY id LIMIT 1")).scalar_one())
    cat_csdl = int(db.execute(text("SELECT id FROM categories WHERE code='CSDL'")).scalar_one())

    reader_id = int(
        db.execute(
            text(
                "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
                "VALUES (:uid, :rt, :fac, 'DG-CHAT-001', 'SVCHAT01', 'active', :exp) RETURNING id"
            ),
            {"uid": reader_uid, "rt": rt_id, "fac": fac_id, "exp": date.today() + timedelta(days=365)},
        ).scalar_one()
    )

    author_id = int(
        db.execute(
            text("INSERT INTO authors (full_name, normalized_name) VALUES ('Nguyễn Minh Phương', fn_normalize_vi_text('Nguyễn Minh Phương')) RETURNING id")
        ).scalar_one()
    )
    t_db = int(
        db.execute(
            text(
                "INSERT INTO titles (call_number, title, doc_type, category_id, pub_year) "
                "VALUES ('S-TV.014', 'Giáo trình Cơ sở dữ liệu', 'book', :cat, 2024) RETURNING id"
            ),
            {"cat": cat_csdl},
        ).scalar_one()
    )
    t_thesis = int(
        db.execute(
            text(
                "INSERT INTO titles (call_number, title, doc_type, category_id, pub_year, degree_level) "
                "VALUES ('LV.088', 'Luận văn Quản trị Cơ sở dữ liệu phân tán', 'thesis', :cat, 2025, 'Thạc sĩ') RETURNING id"
            ),
            {"cat": cat_csdl},
        ).scalar_one()
    )
    db.execute(
        text("INSERT INTO title_contributors (title_id, author_id, role, display_order) VALUES (:tid, :aid, 'author', 1)"),
        {"tid": t_db, "aid": author_id},
    )
    c_db = int(
        db.execute(
            text(
                "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
                "VALUES (:tid, :sid, 'BC-CHAT-01', 85000, 'lend', 'available') RETURNING id"
            ),
            {"tid": t_db, "sid": shelf_id},
        ).scalar_one()
    )
    db.execute(
        text(
            "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
            "VALUES (:tid, :sid, 'BC-CHAT-02', 0, 'reference', 'available')"
        ),
        {"tid": t_thesis, "sid": shelf_id},
    )
    # Create an active fine for reader to verify chat never leaks 77777 VND.
    db.execute(
        text("INSERT INTO fines (reader_id, loan_item_id, type, amount, status) VALUES (:rid, NULL, 'card_fee', 77777, 'unpaid')"),
        {"rid": reader_id},
    )
    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield {
            "client": TestClient(app),
            "db": db,
            "monkeypatch": monkeypatch,
            "reader_h": {"Authorization": f"Bearer {token(reader_uid)}"},
            "staff_id": staff_id,
            "t_db": t_db,
            "t_thesis": t_thesis,
            "c_db": c_db,
        }
    finally:
        chat_rate_limiter.reset()
        app.dependency_overrides.clear()


def test_chat_public_prompts_catalog_grounding_and_stateless_db(chat_env):
    c = chat_env["client"]
    db = chat_env["db"]

    # 1. Policy prompt (Widget quick prompt #1): quotes live reader_types values (6 items / 21 days) from DB.
    r_policy = c.post(
        "/api/v1/chat/ask",
        json={"question": "Quy định mượn sách và thời hạn mượn của sinh viên là gì?", "history": [], "lang": "vi"},
    )
    assert r_policy.status_code == 200, r_policy.text
    body_policy = r_policy.json()
    assert "6" in body_policy["answer"] and "21" in body_policy["answer"]
    assert body_policy["sources"] == []

    # 2. Catalog recommendation (Widget quick prompt #2): returns real verified DB sources (book + thesis).
    r_cat = c.post(
        "/api/v1/chat/ask",
        json={"question": "Gợi ý tài liệu hoặc luận văn về cơ sở dữ liệu", "history": [], "lang": "vi"},
    )
    assert r_cat.status_code == 200, r_cat.text
    body_cat = r_cat.json()
    src_ids = {s["id"] for s in body_cat["sources"]}
    assert chat_env["t_db"] in src_ids
    assert chat_env["t_thesis"] in src_ids
    assert all(s["call_number"] in ("S-TV.014", "LV.088") for s in body_cat["sources"])

    # 3. Renewal guide (Widget quick prompt #3) + Opening hours from env.
    r_renew = c.post(
        "/api/v1/chat/ask",
        json={"question": "Làm thế nào để gia hạn sách đang mượn?", "history": [], "lang": "vi"},
    )
    assert r_renew.status_code == 200
    assert "/tai-khoan" in r_renew.json()["answer"]

    r_hours = c.post("/api/v1/chat/ask", json={"question": "Thư viện mở cửa mấy giờ?", "lang": "vi"})
    assert r_hours.status_code == 200
    assert "07:30" in r_hours.json()["answer"]

    # 4. English recommendation using bilingual synonym expansion ("database" -> Vietnamese catalog titles).
    r_en = c.post(
        "/api/v1/chat/ask",
        json={"question": "Can you recommend books about database?", "lang": "en"},
    )
    assert r_en.status_code == 200
    assert chat_env["t_db"] in {s["id"] for s in r_en.json()["sources"]}

    # 5. Follow-up question carries topic from recent history (up to 6 turns).
    r_follow = c.post(
        "/api/v1/chat/ask",
        json={
            "question": "Còn cuốn nào khác không?",
            "history": [
                {"role": "user", "content": "Gợi ý sách về cơ sở dữ liệu"},
                {"role": "assistant", "content": "Có một số sách về cơ sở dữ liệu."},
            ],
            "lang": "vi",
        },
    )
    assert r_follow.status_code == 200
    assert chat_env["t_db"] in {s["id"] for s in r_follow.json()["sources"]}

    # 6. No matching titles -> explicitly says not found and returns empty sources (never fabricates!).
    r_none = c.post(
        "/api/v1/chat/ask",
        json={"question": "Gợi ý tài liệu về lượng tử vũ trụ học không tồn tại xyz999", "lang": "vi"},
    )
    assert r_none.status_code == 200
    assert r_none.json()["sources"] == []
    assert "/tra-cuu" in r_none.json()["answer"]

    # 7. Spec M12: stateless — chat MUST NOT persist rows to search_logs or title_views.
    assert db.execute(text("SELECT COUNT(*) FROM search_logs")).scalar_one() == 0
    assert db.execute(text("SELECT COUNT(*) FROM title_views")).scalar_one() == 0


def test_chat_refuses_personal_data_even_when_authenticated(chat_env):
    c = chat_env["client"]
    reader_h = chat_env["reader_h"]

    for question, lang in (
        ("Tôi đang mượn sách gì và còn nợ bao nhiêu tiền phạt?", "vi"),
        ("Kiểm tra nợ phạt của tôi", "vi"),
        ("Ai đang mượn cuốn Giáo trình Cơ sở dữ liệu?", "vi"),
        ("What books am I borrowing and how much do I owe in my fines?", "en"),
    ):
        res = c.post("/api/v1/chat/ask", headers=reader_h, json={"question": question, "lang": lang})
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["sources"] == []
        assert "/tai-khoan" in data["answer"]
        assert "77777" not in res.text
        assert "Reader Secret PII" not in res.text
        assert "DG-CHAT-001" not in res.text


def test_chat_validation_422_and_rate_limit_429(chat_env):
    c = chat_env["client"]
    monkeypatch = chat_env["monkeypatch"]

    # Empty / whitespace / >500 chars / bad lang -> 422
    assert c.post("/api/v1/chat/ask", json={"question": "", "lang": "vi"}).status_code == 422
    assert c.post("/api/v1/chat/ask", json={"question": "    ", "lang": "vi"}).status_code == 422
    assert c.post("/api/v1/chat/ask", json={"question": "a" * 501, "lang": "vi"}).status_code == 422
    assert c.post("/api/v1/chat/ask", json={"question": "Xin chào", "lang": "fr"}).status_code == 422

    # Tighten rate limit to 2 requests / 60s and verify 3rd request returns 429 with Retry-After header.
    chat_rate_limiter.reset()
    tight = Settings(
        jwt_secret=SECRET,
        chat_provider="local",
        chat_rate_limit_max_requests=2,
        chat_rate_limit_window_seconds=60,
    )
    monkeypatch.setattr(config, "settings", tight)
    assert c.post("/api/v1/chat/ask", json={"question": "Cách tra cứu tài liệu?", "lang": "vi"}).status_code == 200
    assert c.post("/api/v1/chat/ask", json={"question": "Cách tra cứu tài liệu?", "lang": "vi"}).status_code == 200
    limited = c.post("/api/v1/chat/ask", json={"question": "Cách tra cứu tài liệu?", "lang": "vi"})
    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) >= 1


def test_chat_external_provider_grounding_and_503_errors(chat_env):
    c = chat_env["client"]
    monkeypatch = chat_env["monkeypatch"]

    # 1. Configured external provider without API key -> 503
    monkeypatch.setattr(
        config,
        "settings",
        Settings(jwt_secret=SECRET, chat_provider="gemini", chat_api_key="", chat_rate_limit_max_requests=50),
    )
    assert c.post("/api/v1/chat/ask", json={"question": "Gợi ý sách cơ sở dữ liệu", "lang": "vi"}).status_code == 503

    # 2. Upstream timeout / quota error -> 503
    monkeypatch.setattr(
        config,
        "settings",
        Settings(jwt_secret=SECRET, chat_provider="openai", chat_api_key="test-key", chat_rate_limit_max_requests=50),
    )
    monkeypatch.setattr(requests, "post", MagicMock(side_effect=requests.Timeout("timed out")))
    assert c.post("/api/v1/chat/ask", json={"question": "Gợi ý sách cơ sở dữ liệu", "lang": "vi"}).status_code == 503

    bad_resp = MagicMock()
    bad_resp.status_code = 429
    monkeypatch.setattr(requests, "post", MagicMock(return_value=bad_resp))
    assert c.post("/api/v1/chat/ask", json={"question": "Gợi ý sách cơ sở dữ liệu", "lang": "vi"}).status_code == 503

    # 3. Successful external provider response keeps DB-verified sources (never fabricates IDs).
    ok_resp = MagicMock()
    ok_resp.status_code = 200
    ok_resp.json.return_value = {
        "choices": [{"message": {"content": "Bạn có thể tham khảo Giáo trình Cơ sở dữ liệu (S-TV.014)."}}]
    }
    monkeypatch.setattr(requests, "post", MagicMock(return_value=ok_resp))
    ok = c.post("/api/v1/chat/ask", json={"question": "Gợi ý sách cơ sở dữ liệu", "lang": "vi"})
    assert ok.status_code == 200, ok.text
    assert "S-TV.014" in ok.json()["answer"]
    assert chat_env["t_db"] in {s["id"] for s in ok.json()["sources"]}
