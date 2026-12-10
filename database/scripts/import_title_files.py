"""Run from repository root: python -m database.scripts.import_title_files --help."""
import argparse
import csv
import json
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import text

from backend.app.core.database import SessionLocal
from backend.app.modules.documents import repository
from backend.app.modules.documents.service import upload_file
from backend.app.modules.documents.storage import get_storage
from backend.app.modules.documents.validation import MAX_FILE_SIZE, validate_file

REQUIRED_COLUMNS = {"ky_hieu", "sheet", "file_kind", "filename", "original_name", "mime", "pages", "size", "sha256", "access_level"}


def read_manifest(manifest: Path):
    root = manifest.resolve().parent
    with manifest.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not REQUIRED_COLUMNS.issubset(reader.fieldnames or []):
            raise ValueError("Missing manifest columns")
        rows = list(reader)
    if not rows:
        raise ValueError("Empty manifest")
    seen_hashes, covers, paths = set(), set(), set()
    entries = []
    for line, row in enumerate(rows, 2):
        try:
            path = (root / row["filename"]).resolve()
            if not path.is_relative_to(root) or path == root:
                raise ValueError("Path outside sample directory")
            if path in paths:
                raise ValueError("Duplicate manifest path")
            paths.add(path)
            with path.open("rb") as stream:
                data = stream.read(MAX_FILE_SIZE + 1)
            checked = validate_file(data, row["original_name"], row["file_kind"], row["mime"])
            if (checked.size != int(row["size"]) or checked.sha256 != row["sha256"]
                    or (row["pages"] and checked.pages != int(row["pages"]))):
                raise ValueError("Manifest size/hash/page count mismatch")
            if row["access_level"] not in {"public", "member"} or not row["ky_hieu"].strip():
                raise ValueError("Invalid access level or call number")
            if checked.sha256 in seen_hashes:
                raise ValueError("Duplicate active hash in manifest")
            seen_hashes.add(checked.sha256)
            if row["file_kind"] == "cover":
                if row["ky_hieu"] in covers:
                    raise ValueError("Multiple covers for same title")
                covers.add(row["ky_hieu"])
            entries.append((row, path, checked))
        except (ValueError, OSError, HTTPException) as exc:
            detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
            raise ValueError(f"Manifest line {line}: {detail}") from exc
    return entries


def import_manifest(db, storage, manifest: Path, user_id: int, apply: bool = False):
    # All files and all FK mappings are checked before any object/row is written.
    entries = read_manifest(manifest)
    user = db.execute(text(
        "SELECT u.id FROM users u JOIN roles r ON u.role_id = r.id "
        "WHERE u.id = :id AND u.is_active AND r.name IN ('librarian', 'admin')"
    ), {"id": user_id}).first()
    if not user:
        raise ValueError("Uploader must be an existing active librarian/admin")
    titles = dict(db.execute(text("SELECT call_number, id FROM titles")).all())
    missing = sorted({r["ky_hieu"] for r, _, _ in entries} - titles.keys())
    if missing:
        raise ValueError(f"Missing {len(missing)} titles; import the source catalog first: " + ", ".join(missing))
    for row, _, checked in entries:
        existing = repository.duplicate(db, checked.sha256)
        if existing and (existing["title_id"] != titles[row["ky_hieu"]]
                         or existing["kind"] != row["file_kind"]
                         or existing["access_level"] != row["access_level"]
                         or existing["original_name"] != checked.original_name):
            raise ValueError(f"Existing hash has different metadata: {row['filename']}")
    result = {"mode": "apply" if apply else "dry-run", "validated": len(entries),
              "titles": len({r["ky_hieu"] for r, _, _ in entries}), "inserted": 0, "skipped": 0}
    if not apply:
        return result
    for row, path, checked in entries:
        if repository.duplicate(db, checked.sha256):
            result["skipped"] += 1
            continue
        # Revalidate after preflight: refuse files modified between checking and writing.
        with path.open("rb") as stream:
            data = stream.read(MAX_FILE_SIZE + 1)
        current = validate_file(data, row["original_name"], row["file_kind"], row["mime"])
        if current != checked:
            raise ValueError(f"File changed since preflight: {row['filename']}; safe to resume after fixing")
        upload_file(db, storage, titles[row["ky_hieu"]], row["file_kind"], row["access_level"], checked, data, user_id)
        result["inserted"] += 1
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=Path("sample-files/manifest.csv"))
    parser.add_argument("--uploader-id", type=int)
    parser.add_argument("--apply", action="store_true", help="Write objects/metadata; default is dry-run")
    parser.add_argument("--validate-only", action="store_true", help="Validate files without requiring DB or MinIO")
    args = parser.parse_args()
    try:
        if args.validate_only:
            if args.apply:
                parser.error("--apply cannot be combined with --validate-only")
            entries = read_manifest(args.manifest)
            result = {"mode": "validate-only", "validated": len(entries),
                      "titles": len({r["ky_hieu"] for r, _, _ in entries})}
        else:
            if args.uploader_id is None:
                parser.error("--uploader-id is required unless --validate-only is used")
            with SessionLocal() as db:
                result = import_manifest(db, get_storage() if args.apply else None,
                                         args.manifest, args.uploader_id, args.apply)
        print(json.dumps(result, ensure_ascii=True))
    except (ValueError, HTTPException) as exc:
        detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
        parser.exit(1, json.dumps({"error": detail}, ensure_ascii=True) + "\n")


if __name__ == "__main__":
    main()
