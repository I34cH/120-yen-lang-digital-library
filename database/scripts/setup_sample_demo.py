"""Provision and load the isolated local demo: python -m database.scripts.setup_sample_demo --apply."""
import argparse
import hashlib
import json
import secrets
import subprocess
import time
from pathlib import Path

from dotenv import load_dotenv


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    if Path.cwd() != root:
        parser.error("Run from the repository root")
    config = root / "local/demo.env"
    config.parent.mkdir(exist_ok=True)
    if not config.exists():
        password = secrets.token_hex(24)
        # This ignored file contains generated local-only credentials, never printed.
        with config.open("x", encoding="utf-8") as stream:
            stream.write(
                f"DEMO_DB_PASSWORD={password}\n"
                f"DATABASE_URL=postgresql+psycopg://library_demo:{password}@127.0.0.1:15433/library_sample_demo\n"
                f"JWT_SECRET={secrets.token_hex(32)}\n"
                "APP_ENV=development\nSTORAGE_BACKEND=local\nSTORAGE_LOCAL_ROOT=local/demo-title-files\n"
                "JWT_ISSUER=digital-library\nJWT_AUDIENCE=digital-library-api\n"
            )
    load_dotenv(config, override=True)
    # Import after env setup so existing project env cannot override demo configuration.
    from sqlalchemy import inspect, text
    from backend.app.core.database import engine, SessionLocal
    from backend.app.modules.documents.storage import get_storage
    from database.scripts.import_sample_catalog import extract_catalog, load_catalog
    from database.scripts.import_title_files import import_manifest

    manifest = Path("sample-files/manifest.csv")
    records = extract_catalog(manifest)
    Path("local/sample-catalog.json").write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    subprocess.run(["docker", "compose", "--project-name", "library-sample-demo", "--env-file", str(config),
                    "-f", "compose.demo.yaml", "up", "-d", "--wait", "--wait-timeout", "30"], check=True)
    for attempt in range(20):
        try:
            with engine.connect() as connection:
                connection.execute(text("SELECT 1"))
            break
        except Exception:
            if attempt == 19:
                raise
            time.sleep(0.5)
    for version, filename in [("001", "001_init.sql"), ("002", "002_title_files.sql"), ("003", "003_sample_catalog.sql")]:
        with engine.connect() as connection:
            applied = (inspect(connection).has_table("schema_migrations") and connection.execute(
                text("SELECT 1 FROM schema_migrations WHERE version=:v"), {"v": version}).first())
            if not applied:
                connection.exec_driver_sql(Path("database/migrations", filename).read_text(encoding="utf-8"))
                connection.commit()
    with SessionLocal() as db:
        catalog = load_catalog(db, records, apply=True)
        user = db.execute(text("SELECT id FROM users WHERE account_key='sample-importer'")).scalar_one_or_none()
        if user is None:
            user = db.execute(text(
                "INSERT INTO users (role_id, account_key) SELECT id, 'sample-importer' FROM roles "
                "WHERE name='librarian' RETURNING id"
            )).scalar_one()
            db.commit()
        storage = get_storage()
        files = import_manifest(db, storage, manifest, user, apply=True)
        rows = db.execute(text("SELECT storage_key, sha256, size FROM title_files WHERE deleted_at IS NULL")).mappings().all()
        for row in rows:
            content = storage.get(str(row["storage_key"]))
            if len(content) != row["size"] or hashlib.sha256(content).hexdigest() != row["sha256"]:
                raise ValueError(f"Stored object failed verification: {row['storage_key']}")
        result = {"catalog": catalog, "files": files, "verified_objects": len(rows),
                  "uploader_id": user, "storage": "local/demo-title-files",
                  "database": f"{engine.url.host}:{engine.url.port}/{engine.url.database}"}
        Path("local/demo-load-result.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        print(json.dumps(result))


if __name__ == "__main__":
    main()
