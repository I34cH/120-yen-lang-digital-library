import csv
import hashlib

import pytest
from sqlalchemy import text

from backend.app.modules.documents.storage import LocalStorage
from backend.tests.test_title_files_validation import png_bytes
from database.scripts.load_member_demo import apply_migrations, load_demo, verify_objects


@pytest.fixture
def demo_input(tmp_path):
    data = png_bytes()
    (tmp_path / "cover.png").write_bytes(data)
    row = dict(ky_hieu="TEST.1", sheet="TEST", file_kind="cover", filename="cover.png",
               original_name="cover.png", mime="image/png", pages="", size=len(data),
               sha256=hashlib.sha256(data).hexdigest(), access_level="public")
    manifest = tmp_path / "manifest.csv"
    with manifest.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(row))
        writer.writeheader()
        writer.writerow(row)
    records = [dict(call_number="TEST.1", title="Demo title", doc_type="book", pub_year=2020,
                    authors_raw=None, supervisor_raw=None, publisher_raw=None, source_metadata={})]
    return manifest, records, LocalStorage(tmp_path / "objects")


def test_member_loader_repeat_preserves_files_and_migrations(pg_db, demo_input):
    manifest, records, storage = demo_input
    # A second bootstrap must not replay migration DDL or create a second importer.
    apply_migrations(pg_db.get_bind())
    first = load_demo(pg_db, storage, manifest, records)
    second = load_demo(pg_db, storage, manifest, records)
    assert first["catalog"]["inserted"] == first["files"]["inserted"] == first["verified_objects"] == 1
    assert second["catalog"]["inserted"] == second["files"]["inserted"] == 0
    assert second["catalog"]["skipped"] == second["files"]["skipped"] == second["verified_objects"] == 1
    assert pg_db.execute(text("SELECT count(*) FROM users WHERE account_key='sample-importer'")).scalar_one() == 1
    assert pg_db.execute(text("SELECT count(*) FROM schema_migrations")).scalar_one() == 3


def test_member_verify_detects_corrupt_persistent_file(pg_db, demo_input):
    manifest, records, storage = demo_input
    load_demo(pg_db, storage, manifest, records)
    key = pg_db.execute(text("SELECT storage_key FROM title_files")).scalar_one()
    storage.path(str(key)).write_bytes(b"broken")
    with pytest.raises(ValueError, match="Stored object failed verification"):
        verify_objects(pg_db, storage)


def test_member_reload_refuses_to_overwrite_manual_catalog_edit(pg_db, demo_input):
    manifest, records, storage = demo_input
    load_demo(pg_db, storage, manifest, records)
    pg_db.execute(text("UPDATE titles SET title='Human correction' WHERE call_number='TEST.1'"))
    pg_db.commit()
    with pytest.raises(ValueError, match="manual reconciliation"):
        load_demo(pg_db, storage, manifest, records)
    assert pg_db.execute(text("SELECT title FROM titles")).scalar_one() == "Human correction"
    assert verify_objects(pg_db, storage) == 1
