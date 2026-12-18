import csv
import hashlib
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from uuid import UUID, uuid4
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core import security
from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.modules.documents import repository
from backend.app.modules.documents.storage import get_storage
from backend.app.modules.documents.service import upload_file
from backend.app.modules.documents.validation import validate_file
from backend.tests.test_title_files_validation import pdf_bytes, png_bytes
from database.scripts.import_title_files import import_manifest

SECRET = "integration-test-secret-for-signed-jwt-32bytes"


class MemoryStorage:
    """Fault-injectable storage; PostgreSQL and auth remain real in these tests."""
    def __init__(self):
        self.objects = {}
        self.fail_put = False
        self.fail_get = False

    def put(self, key, data, mime):
        self.objects[key] = data
        if self.fail_put:
            raise OSError("Simulated storage outage after write")

    def get(self, key):
        if self.fail_get:
            raise OSError("Simulated storage outage")
        return self.objects[key]

    def delete(self, key):
        self.objects.pop(key, None)


def token(user_id, secret=SECRET, expired=False):
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": str(user_id), "iat": now,
                       "exp": now + timedelta(minutes=-1 if expired else 10),
                       "iss": "digital-library", "aud": "digital-library-api",
                       "role": "admin"}, secret, algorithm="HS256")


@pytest.fixture
def api(pg_db, monkeypatch):
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    users = {}
    for role in ("reader", "librarian", "admin"):
        users[role] = pg_db.execute(text(
            "INSERT INTO users (role_id) SELECT id FROM roles WHERE name = :role RETURNING id"
        ), {"role": role}).scalar_one()
    titles = [pg_db.execute(text("INSERT INTO titles (call_number, title) VALUES (:c, :t) RETURNING id"),
                            {"c": f"TEST.{n}", "t": f"Integration title {n}"}).scalar_one() for n in (1, 2)]
    pg_db.commit()
    storage = MemoryStorage()

    def db_dependency():
        try:
            yield pg_db
        finally:
            pg_db.rollback()

    app.dependency_overrides[get_db] = db_dependency
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        with TestClient(app) as client:
            yield client, pg_db, storage, users, titles
    finally:
        app.dependency_overrides.clear()


def upload(client, title, user, data=None, name="file.pdf", mime="application/pdf", kind="full_text", **fields):
    return client.post(f"/api/v1/catalog/titles/{title}/files",
                       headers={"Authorization": "Bearer " + token(user)} if user else {},
                       data={"kind": kind, **fields},
                       files={"file": (name, data if data is not None else pdf_bytes(), mime)})


def test_upload_download_permissions_and_audit(api):
    client, db, storage, users, titles = api
    response = upload(client, titles[0], users["librarian"])
    assert response.status_code == 201, response.text
    meta = response.json()
    assert meta["access_level"] == "member"
    assert "storage_key" not in meta
    assert len(storage.objects) == 1
    UUID(next(iter(storage.objects)))
    path = f"/api/v1/documents/{titles[0]}/files/{meta['id']}/download"
    assert client.get(path).status_code == 401
    download = client.get(path, headers={"Authorization": "Bearer " + token(users["reader"])})
    assert download.status_code == 200 and download.content == pdf_bytes()
    assert download.headers["x-content-type-options"] == "nosniff"
    # Canonical download route must reject mismatched title_id while legacy alias still works.
    assert client.get(
        f"/api/v1/documents/{titles[1]}/files/{meta['id']}/download",
        headers={"Authorization": "Bearer " + token(users["reader"])},
    ).status_code == 404
    assert client.get(
        f"/api/v1/files/{meta['id']}/download",
        headers={"Authorization": "Bearer " + token(users["reader"])},
    ).status_code == 200
    assert db.execute(text("SELECT count(*) FROM title_views WHERE action='download'")).scalar_one() == 2
    assert upload(client, titles[0], None).status_code == 401
    # Claimed role=admin in the signed reader token never grants staff access.
    assert upload(client, titles[0], users["reader"]).status_code == 403


@pytest.mark.parametrize("credentials", [token(1, secret="incorrect-secret-with-at-least-32-bytes"), token(1, expired=True)])
def test_invalid_tokens(api, credentials):
    client, _, _, _, titles = api
    response = client.post(f"/api/v1/documents/{titles[0]}/files",
                           headers={"Authorization": "Bearer " + credentials},
                           data={"kind": "full_text"}, files={"file": ("file.pdf", pdf_bytes(), "application/pdf")})
    assert response.status_code == 401


def test_disabled_staff_and_unknown_title(api):
    client, db, _, users, _ = api
    assert upload(client, 999999, users["admin"]).status_code == 404
    db.execute(text("UPDATE users SET is_active = FALSE WHERE id = :id"), {"id": users["admin"]})
    db.commit()
    assert upload(client, 1, users["admin"]).status_code == 401


def test_duplicate_and_atomic_cover_replacement(api):
    client, db, storage, users, titles = api
    first = upload(client, titles[0], users["admin"], png_bytes(), "bìa.png", "image/png", "cover")
    assert first.status_code == 201, first.text
    assert first.json()["access_level"] == "public"
    duplicate = upload(client, titles[1], users["admin"], png_bytes(), "copy.png", "image/png", "cover")
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"]["existing_file_id"] == first.json()["id"]
    second = upload(client, titles[0], users["admin"], png_bytes("blue"), "new.png", "image/png", "cover")
    assert second.status_code == 201, second.text
    assert db.execute(text("SELECT count(*) FROM title_files WHERE deleted_at IS NULL")).scalar_one() == 1
    assert db.execute(text("SELECT count(*) FROM title_files WHERE deleted_at IS NOT NULL")).scalar_one() == 1
    assert len(storage.objects) == 2  # old object retained for deferred cleanup/backup
    assert client.get(f"/api/v1/documents/{titles[0]}/files/{first.json()['id']}/download").status_code == 404
    assert client.get(f"/api/v1/documents/{titles[0]}/files/{second.json()['id']}/download").status_code == 200


def test_storage_failure_creates_no_metadata(api):
    client, db, storage, users, titles = api
    storage.fail_put = True
    assert upload(client, titles[0], users["admin"]).status_code == 503
    assert not storage.objects
    assert db.execute(text("SELECT count(*) FROM title_files")).scalar_one() == 0


def test_db_failure_restores_cover_and_deletes_new_object(api, monkeypatch):
    client, db, storage, users, titles = api
    first = upload(client, titles[0], users["admin"], png_bytes(), "old.png", "image/png", "cover")
    real_insert = repository.insert_file

    def fail_after_insert(db, values):
        real_insert(db, values)
        raise IntegrityError("simulated", {}, Exception("DB failure"))

    monkeypatch.setattr(repository, "insert_file", fail_after_insert)
    failed = upload(client, titles[0], users["admin"], png_bytes("blue"), "new.png", "image/png", "cover")
    assert failed.status_code == 409
    assert len(storage.objects) == 1
    assert db.execute(text("SELECT id FROM title_files WHERE deleted_at IS NULL")).scalar_one() == UUID(first.json()["id"])


@pytest.mark.parametrize("name,status", [
    ("oversize_21mb.pdf", 413), ("png_disguised.pdf", 415),
    ("truncated.pdf", 415), ("scanned_image_only.pdf", 201),
])
def test_http_sample_edge_cases(api, name, status):
    path = Path("sample-files/edge-cases") / name
    if not path.exists():
        pytest.skip("Local sample files unavailable")
    client, db, storage, users, titles = api
    response = upload(client, titles[0], users["librarian"], path.read_bytes(), name)
    assert response.status_code == status, response.text
    assert db.execute(text("SELECT count(*) FROM title_files")).scalar_one() == (1 if status == 201 else 0)


def test_http_sample_duplicate_pair(api):
    root = Path("sample-files/edge-cases")
    if not root.exists():
        pytest.skip("Local sample files unavailable")
    client, _, storage, users, titles = api
    assert upload(client, titles[0], users["admin"], (root / "duplicate_a.pdf").read_bytes()).status_code == 201
    assert upload(client, titles[1], users["admin"], (root / "duplicate_b.pdf").read_bytes()).status_code == 409
    assert len(storage.objects) == 1


def test_manifest_idempotent_and_missing_title_preflight(api, tmp_path):
    client, db, storage, users, titles = api
    content = pdf_bytes()
    (tmp_path / "sample.pdf").write_bytes(content)
    manifest = tmp_path / "manifest.csv"
    fields = ["ky_hieu", "sheet", "file_kind", "filename", "original_name", "mime", "pages", "size", "sha256", "access_level"]
    def write_row(call_number):
        with manifest.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=fields)
            writer.writeheader()
            writer.writerow(dict(zip(fields, [call_number, "TEST", "full_text", "sample.pdf", "sample.pdf", "application/pdf", 1,
                                               len(content), hashlib.sha256(content).hexdigest(), "member"])))
    write_row("MISSING")
    with pytest.raises(ValueError, match="Missing 1 titles"):
        import_manifest(db, storage, manifest, users["admin"], apply=True)
    assert not storage.objects
    write_row("TEST.1")
    assert import_manifest(db, storage, manifest, users["admin"])["inserted"] == 0
    assert not storage.objects
    assert import_manifest(db, storage, manifest, users["admin"], apply=True)["inserted"] == 1
    assert import_manifest(db, storage, manifest, users["admin"], apply=True)["skipped"] == 1


def test_postgres_constraints_and_rollback_migration(pg_db):
    db = pg_db
    user = db.execute(text("INSERT INTO users (role_id) SELECT id FROM roles LIMIT 1 RETURNING id")).scalar_one()
    title = db.execute(text("INSERT INTO titles (call_number, title) VALUES ('A', 'A') RETURNING id")).scalar_one()
    db.commit()
    sql = text("INSERT INTO title_files (title_id, kind, access_level, original_name, storage_key, mime, size, sha256, uploaded_by) "
               "VALUES (:title, 'cover', 'public', 'a.png', :key, 'image/png', :size, :sha, :user)")
    def insert(**overrides):
        values = dict(title=title, key=uuid4(), size=10, sha="a" * 64, user=user)
        values.update(overrides)
        db.execute(sql, values)
        db.commit()
    insert()
    for invalid in ({"sha": "b" * 64}, {"title": 999999}, {"size": 0}, {"sha": "invalid"}, {"user": 999999}):
        with pytest.raises(IntegrityError):
            insert(**invalid)
        db.rollback()
    # Execute only in this fixture's isolated schema, then rebuild to prove reversibility.
    db.connection().exec_driver_sql(Path("database/migrations/002_title_files_rollback.sql").read_text())
    db.commit()
    assert db.execute(text("SELECT count(*) FROM schema_migrations WHERE version='002'")).scalar_one() == 0
    db.rollback()
    db.connection().exec_driver_sql(Path("database/migrations/002_title_files.sql").read_text())
    db.commit()


def test_all_280_manifest_rows_in_isolated_database(pg_db):
    manifest = Path("sample-files/manifest.csv")
    if not manifest.exists():
        pytest.skip("Local sample archive unavailable")
    from moto import mock_aws
    import boto3
    from backend.app.modules.documents.storage import ObjectStorage
    from database.scripts.import_title_files import read_manifest

    entries = read_manifest(manifest)
    user = pg_db.execute(text("INSERT INTO users (role_id) SELECT id FROM roles WHERE name='admin' RETURNING id")).scalar_one()
    # Catalog placeholders exist ONLY in the isolated test schema; never seed them into project data.
    for call in sorted({row["ky_hieu"] for row, _, _ in entries}):
        pg_db.execute(text("INSERT INTO titles (call_number, title) VALUES (:call, 'Isolated import test fixture')"), {"call": call})
    pg_db.commit()
    with mock_aws():
        client = boto3.client("s3", region_name="us-east-1")
        client.create_bucket(Bucket="manifest-import-test")
        storage = ObjectStorage(client, "manifest-import-test")
        first = import_manifest(pg_db, storage, manifest, user, apply=True)
        assert first == {"mode": "apply", "validated": 280, "titles": 120, "inserted": 280, "skipped": 0}
        second = import_manifest(pg_db, storage, manifest, user, apply=True)
        assert second["inserted"] == 0 and second["skipped"] == 280
        assert pg_db.execute(text("SELECT count(*) FROM title_files")).scalar_one() == 280
        assert client.list_objects_v2(Bucket="manifest-import-test")["KeyCount"] == 280
        # Prove key mapping uses ky_hieu (not sanitized filename) and stored bytes are unchanged.
        for row, path, checked in entries:
            record = pg_db.execute(text(
                "SELECT f.storage_key FROM title_files f JOIN titles t ON t.id=f.title_id "
                "WHERE t.call_number=:call AND f.sha256=:sha AND f.deleted_at IS NULL"
            ), {"call": row["ky_hieu"], "sha": checked.sha256}).one()
            assert storage.get(str(record.storage_key)) == path.read_bytes()


def test_concurrent_cover_uploads_have_one_active_cover(api):
    _, db, storage, users, titles = api
    engine = db.get_bind()
    db.rollback()
    barrier = Barrier(2)

    def worker(color):
        data = png_bytes(color)
        validated = validate_file(data, f"{color}.png", "cover", "image/png")
        with Session(engine) as session:
            barrier.wait(timeout=10)
            return upload_file(session, storage, titles[0], "cover", "public", validated, data, users["admin"])

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(worker, ["red", "blue"]))
    assert len(results) == 2
    assert db.execute(text("SELECT count(*) FROM title_files WHERE deleted_at IS NULL")).scalar_one() == 1
    assert db.execute(text("SELECT count(*) FROM title_files WHERE deleted_at IS NOT NULL")).scalar_one() == 1


def test_http_rejects_invalid_uploads_without_sample_archive(api):
    client, db, storage, users, titles = api
    for content, expected in [(b"", 422), (png_bytes(), 415), (b"%PDF-1.4\ntruncated", 415),
                               (b"x" * (20 * 1024 * 1024 + 1), 413)]:
        response = upload(client, titles[0], users["admin"], content)
        assert response.status_code == expected, response.text
    assert not storage.objects
    assert db.execute(text("SELECT count(*) FROM title_files")).scalar_one() == 0


def test_concurrent_same_hash_different_titles(api):
    _, db, storage, users, titles = api
    engine = db.get_bind()
    db.rollback()
    barrier = Barrier(2)
    data = pdf_bytes()
    checked = validate_file(data, "same.pdf", "full_text", "application/pdf")

    def worker(title):
        from fastapi import HTTPException
        with Session(engine) as session:
            barrier.wait(timeout=10)
            try:
                upload_file(session, storage, title, "full_text", "member", checked, data, users["admin"])
                return 201
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(worker, titles))
    assert sorted(statuses) == [201, 409]
    assert len(storage.objects) == 1
    assert db.execute(text("SELECT count(*) FROM title_files")).scalar_one() == 1
