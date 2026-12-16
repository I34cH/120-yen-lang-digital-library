from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from psycopg.errors import NotNullViolation, UniqueViolation
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from backend.app.core import security
from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.modules.auth import repository as auth_repository
from backend.app.modules.auth import service as auth_service
from backend.app.modules.auth.schemas import RegisterRequest
from backend.app.modules.documents.storage import get_storage
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import MemoryStorage, SECRET
from backend.tests.test_title_files_validation import pdf_bytes


def test_password_hashing_and_token_helpers(monkeypatch) -> None:
    hashed = security.hash_password("LibraryPass123!")
    assert hashed != "LibraryPass123!"
    assert security.verify_password("LibraryPass123!", hashed) is True
    assert security.verify_password("WrongPass123!", hashed) is False
    assert security.verify_password("", hashed) is False
    assert security.verify_password("LibraryPass123!", None) is False

    with pytest.raises(ValueError, match="72-byte"):
        security.hash_password("a" * 73)

    monkeypatch.setattr(security, "settings", Settings(jwt_secret="too-short"))
    with pytest.raises(HTTPException) as exc_info:
        security.create_access_token(1)
    assert exc_info.value.status_code == 503


@pytest.fixture
def auth_client(core_pg_db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET, jwt_expire_minutes=60))
    storage = MemoryStorage()

    def db_dependency():
        try:
            yield core_pg_db
        finally:
            core_pg_db.rollback()

    app.dependency_overrides[get_db] = db_dependency
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        with TestClient(app) as client:
            yield client, core_pg_db, storage
    finally:
        app.dependency_overrides.clear()


def _seed_user(db, *, role: str, email: str, full_name: str, password: str, is_active: bool = True, must_change: bool = False) -> int:
    user_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name, password_hash, is_active, must_change_password) "
            "SELECT id, :email, :full_name, :pw, :active, :must_change FROM roles WHERE name = :role RETURNING id"
        ),
        {
            "email": email.lower(),
            "full_name": full_name,
            "pw": security.hash_password(password),
            "active": is_active,
            "must_change": must_change,
            "role": role,
        },
    ).scalar_one()
    db.commit()
    return user_id


def test_register_duplicate_guards_and_pending_login(auth_client) -> None:
    client, db, _ = auth_client

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "student_code": "23001522",
            "full_name": "Nguyen Van An",
            "email": "An.Nguyen@vnu.edu.vn",
            "password": "Password123",
        },
    )
    assert reg.status_code == 201, reg.text
    user = reg.json()["user"]
    assert user["role"] == "reader"
    assert user["reader_status"] == "pending"
    assert user["email"] == "an.nguyen@vnu.edu.vn"
    assert user["student_code"] == "23001522"
    assert user["card_no"] is None
    assert user["is_expired"] is False
    assert db.execute(text("SELECT count(*) FROM reader_status_history WHERE action = 'register'")).scalar_one() == 1

    # Duplicate email (case-insensitive) -> 409
    dup_email = client.post(
        "/api/v1/auth/register",
        json={
            "student_code": "23009998",
            "full_name": "Other User",
            "email": "AN.NGUYEN@vnu.edu.vn",
            "password": "Password123",
        },
    )
    assert dup_email.status_code == 409

    # Duplicate student_code -> 409
    dup_code = client.post(
        "/api/v1/auth/register",
        json={
            "student_code": "23001522",
            "full_name": "Other User",
            "email": "other@vnu.edu.vn",
            "password": "Password123",
        },
    )
    assert dup_code.status_code == 409

    # Validation errors -> 422 (short password, invalid email)
    bad_pw = client.post(
        "/api/v1/auth/register",
        json={"student_code": "23000001", "full_name": "A", "email": "a@vnu.edu.vn", "password": "short"},
    )
    assert bad_pw.status_code == 422

    # Pending reader can log in by both email and student_code and call /me
    for identifier in ("AN.NGUYEN@vnu.edu.vn", "23001522"):
        login = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": "Password123"})
        assert login.status_code == 200, login.text
        body = login.json()
        assert body["token_type"] == "bearer"
        assert body["user"]["reader_status"] == "pending"
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
        assert me.status_code == 200
        assert me.json()["student_code"] == "23001522"


def test_login_lockout_disabled_and_expired_card_flag(auth_client) -> None:
    client, db, _ = auth_client

    uid = _seed_user(db, role="reader", email="locked@vnu.edu.vn", full_name="Locked Reader", password="ValidPassword1")
    db.execute(
        text(
            "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
            "VALUES (:uid, (SELECT id FROM reader_types WHERE code='student'), "
            "(SELECT id FROM faculties WHERE code='MIM'), 'DG-2025-00001', '23001111', 'active', :exp)"
        ),
        {"uid": uid, "exp": date.today() - timedelta(days=2)},
    )
    db.commit()

    # 4 failed attempts return 401; 5th failed attempt locks account for 15 minutes and returns 423 + locked_until
    for _ in range(4):
        resp = client.post("/api/v1/auth/login", json={"identifier": "locked@vnu.edu.vn", "password": "WrongPassword1"})
        assert resp.status_code == 401

    fifth = client.post("/api/v1/auth/login", json={"identifier": "locked@vnu.edu.vn", "password": "WrongPassword1"})
    assert fifth.status_code == 423
    detail = fifth.json()["detail"]
    assert detail["code"] == "account_locked"
    assert detail["locked_until"]

    # Even with the correct password, login stays blocked while locked_until > now
    still_locked = client.post("/api/v1/auth/login", json={"identifier": "locked@vnu.edu.vn", "password": "ValidPassword1"})
    assert still_locked.status_code == 423

    # Once lockout expires, login succeeds, resets failed_login_attempts, and reports is_expired=True
    db.execute(
        text("UPDATE users SET locked_until = :past WHERE id = :uid"),
        {"past": datetime.now(timezone.utc) - timedelta(minutes=1), "uid": uid},
    )
    db.commit()
    ok = client.post("/api/v1/auth/login", json={"identifier": "23001111", "password": "ValidPassword1"})
    assert ok.status_code == 200, ok.text
    assert ok.json()["user"]["is_expired"] is True
    assert ok.json()["user"]["card_no"] == "DG-2025-00001"
    assert db.execute(text("SELECT failed_login_attempts FROM users WHERE id = :uid"), {"uid": uid}).scalar_one() == 0

    # Disabled user MUST return 401 on wrong password (no account status leak),
    # 403 only when password is correct, and 401 on /me.
    db.execute(text("UPDATE users SET is_active = FALSE WHERE id = :uid"), {"uid": uid})
    db.commit()
    disabled_wrong_pw = client.post("/api/v1/auth/login", json={"identifier": "locked@vnu.edu.vn", "password": "WrongPassword1"})
    assert disabled_wrong_pw.status_code == 401
    disabled = client.post("/api/v1/auth/login", json={"identifier": "locked@vnu.edu.vn", "password": "ValidPassword1"})
    assert disabled.status_code == 403
    me_disabled = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {ok.json()['access_token']}"})
    assert me_disabled.status_code == 401


def test_change_password_and_m3c_token_interop(auth_client) -> None:
    client, db, _ = auth_client

    _seed_user(
        db,
        role="librarian",
        email="librarian@library.local",
        full_name="Thu Thu",
        password="OldPassword123",
        must_change=True,
    )
    _seed_user(
        db,
        role="reader",
        email="reader@library.local",
        full_name="Ban Doc",
        password="ReaderPass123",
    )
    title_id = db.execute(
        text("INSERT INTO titles (call_number, title, doc_type) VALUES ('S.AUTH.1', 'Auth Test Book', 'book') RETURNING id")
    ).scalar_one()
    db.commit()

    staff_login = client.post("/api/v1/auth/login", json={"identifier": "librarian@library.local", "password": "OldPassword123"})
    assert staff_login.status_code == 200
    assert staff_login.json()["user"]["must_change_password"] is True
    staff_token = staff_login.json()["access_token"]
    headers = {"Authorization": f"Bearer {staff_token}"}

    # Change password edge cases: wrong current (400), same as current (422)
    assert client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": "WrongOldPassword", "new_password": "NewPassword456"},
    ).status_code == 400
    assert client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": "OldPassword123", "new_password": "OldPassword123"},
    ).status_code == 422

    changed = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": "OldPassword123", "new_password": "NewPassword456"},
    )
    assert changed.status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).json()["must_change_password"] is False
    assert client.post("/api/v1/auth/login", json={"identifier": "librarian@library.local", "password": "OldPassword123"}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"identifier": "librarian@library.local", "password": "NewPassword456"}).status_code == 200

    # End-to-end M3c interop: token issued by /auth/login works for staff upload and reader member download
    uploaded = client.post(
        f"/api/v1/catalog/titles/{title_id}/files",
        headers=headers,
        data={"kind": "full_text"},
        files={"file": ("doc.pdf", pdf_bytes(), "application/pdf")},
    )
    assert uploaded.status_code == 201, uploaded.text
    file_id = uploaded.json()["id"]

    reader_login = client.post("/api/v1/auth/login", json={"identifier": "reader@library.local", "password": "ReaderPass123"})
    reader_token = reader_login.json()["access_token"]
    # Reader cannot upload (403), but can download member file (200)
    assert client.post(
        f"/api/v1/catalog/titles/{title_id}/files",
        headers={"Authorization": f"Bearer {reader_token}"},
        data={"kind": "full_text"},
        files={"file": ("doc2.pdf", pdf_bytes(), "application/pdf")},
    ).status_code == 403
    dl = client.get(
        f"/api/v1/documents/{title_id}/files/{file_id}/download",
        headers={"Authorization": f"Bearer {reader_token}"},
    )
    assert dl.status_code == 200 and dl.content == pdf_bytes()
    assert Path("database/scripts/create_dev_user.py").exists()


def test_register_maps_only_unique_violation_to_409(monkeypatch) -> None:
    class DummySession:
        def __init__(self) -> None:
            self.rolled_back = False

        def commit(self) -> None:
            pass

        def rollback(self) -> None:
            self.rolled_back = True

    payload = RegisterRequest(
        student_code="23009999",
        full_name="Test Reader",
        email="race@vnu.edu.vn",
        password="Password123",
    )
    monkeypatch.setattr(auth_repository, "email_or_student_code_exists", lambda db, email, code: False)

    # Non-UniqueViolation IntegrityError (e.g., NotNullViolation when migration 005 is missing) MUST NOT return 409
    def raise_not_null(*args, **kwargs):
        raise IntegrityError("INSERT INTO readers ...", {}, NotNullViolation("null value in column card_no"))

    monkeypatch.setattr(auth_repository, "insert_pending_reader_account", raise_not_null)
    db_not_null = DummySession()
    with pytest.raises(IntegrityError):
        auth_service.register_reader(db_not_null, payload)
    assert db_not_null.rolled_back is True

    # Real UniqueViolation (race condition on email/student_code) returns 409
    def raise_unique(*args, **kwargs):
        raise IntegrityError("INSERT INTO users ...", {}, UniqueViolation("duplicate key value violates unique constraint"))

    monkeypatch.setattr(auth_repository, "insert_pending_reader_account", raise_unique)
    db_unique = DummySession()
    with pytest.raises(HTTPException) as exc_info:
        auth_service.register_reader(db_unique, payload)
    assert exc_info.value.status_code == 409
    assert db_unique.rolled_back is True
