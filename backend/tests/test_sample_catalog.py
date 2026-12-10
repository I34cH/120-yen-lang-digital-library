from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import text

from backend.app.modules.documents.storage import LocalStorage
from database.scripts.import_sample_catalog import extract_catalog, load_catalog


def test_local_storage_private_uuid_roundtrip(tmp_path):
    storage = LocalStorage(tmp_path)
    key = str(uuid4())
    storage.put(key, b"content", "application/pdf")
    assert storage.get(key) == b"content"
    with pytest.raises(FileExistsError):
        storage.put(key, b"overwrite", "application/pdf")
    assert storage.get(key) == b"content"
    for invalid in ["../secret", "x", key.upper()]:
        with pytest.raises(ValueError):
            storage.get(invalid)
    storage.delete(key)
    storage.delete(key)
    assert not list(tmp_path.iterdir())


def test_sample_catalog_extraction_and_idempotent_import(pg_db):
    manifest = Path("sample-files/manifest.csv")
    if not manifest.exists():
        pytest.skip("Local samples are not committed")
    records = extract_catalog(manifest)
    assert len(records) == 120
    by_call = {r["call_number"]: r for r in records}
    assert by_call["LA.05"]["authors_raw"] == "Nguyễn Hồng Duy"
    assert by_call["LA.05"]["pub_year"] == 2018
    assert by_call["HN.29"]["pub_year"] is None
    assert by_call["HN.29"]["authors_raw"] is None
    assert all(r["title"] and r["source_metadata"]["sha256"] for r in records)
    assert load_catalog(pg_db, records)["pending"] == 120
    assert pg_db.execute(text("SELECT count(*) FROM titles")).scalar_one() == 0
    assert load_catalog(pg_db, records, apply=True)["inserted"] == 120
    assert load_catalog(pg_db, records, apply=True)["skipped"] == 120
    # Manual edits are never silently overwritten by re-extraction.
    pg_db.execute(text("UPDATE titles SET title='Human edit' WHERE call_number='LA.05'"))
    pg_db.commit()
    with pytest.raises(ValueError, match="manual reconciliation"):
        load_catalog(pg_db, records, apply=True)
    assert pg_db.execute(text("SELECT title FROM titles WHERE call_number='LA.05'")).scalar_one() == "Human edit"
