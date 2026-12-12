"""Load the member Docker demo; Docker lifecycle is managed by Compose, not this process."""
import argparse
import hashlib
import json
from pathlib import Path

from sqlalchemy import inspect, text

from backend.app.core.database import engine, SessionLocal
from backend.app.modules.documents.storage import get_storage
from database.scripts.import_sample_catalog import extract_catalog, load_catalog
from database.scripts.import_title_files import import_manifest

MIGRATIONS = ("001_init.sql", "002_title_files.sql", "003_sample_catalog.sql")


def apply_migrations(db_engine):
    # Explicit allowlist never executes rollback files or replays an applied migration.
    for filename in MIGRATIONS:
        version = filename.split("_", 1)[0]
        with db_engine.connect() as connection:
            applied = inspect(connection).has_table("schema_migrations") and connection.execute(
                text("SELECT 1 FROM schema_migrations WHERE version=:version"), {"version": version}
            ).first()
            if not applied:
                connection.exec_driver_sql(Path("database/migrations", filename).read_text(encoding="utf-8"))
                connection.commit()


def verify_objects(db, storage):
    rows = db.execute(text(
        "SELECT storage_key, sha256, size FROM title_files WHERE deleted_at IS NULL"
    )).mappings().all()
    for row in rows:
        content = storage.get(str(row["storage_key"]))
        if len(content) != row["size"] or hashlib.sha256(content).hexdigest() != row["sha256"]:
            raise ValueError(f"Stored object failed verification: {row['storage_key']}")
    return len(rows)


def load_demo(db, storage, manifest, records):
    catalog = load_catalog(db, records, apply=True)
    user = db.execute(text("SELECT id FROM users WHERE account_key='sample-importer'")).scalar_one_or_none()
    if user is None:
        user = db.execute(text(
            "INSERT INTO users (role_id, account_key) SELECT id, 'sample-importer' FROM roles "
            "WHERE name='librarian' RETURNING id"
        )).scalar_one()
        db.commit()
    files = import_manifest(db, storage, manifest, user, apply=True)
    return {"catalog": catalog, "files": files, "verified_objects": verify_objects(db, storage)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--verify-only", action="store_true", help="Check existing DB/storage without importing samples")
    parser.add_argument("--manifest", type=Path, default=Path("sample-files/manifest.csv"))
    args = parser.parse_args()
    if args.verify_only:
        with SessionLocal() as db:
            result = {"verified_objects": verify_objects(db, get_storage()),
                      "titles": db.execute(text("SELECT count(*) FROM titles")).scalar_one()}
        print(json.dumps(result))
        return
    # Parse and validate the full sample set before changing the DB.
    records = extract_catalog(args.manifest)
    apply_migrations(engine)
    with SessionLocal() as db:
        result = load_demo(db, get_storage(), args.manifest, records)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
