"""Import faculty catalog Excel/CSV into PostgreSQL and optionally link sample title_files.

Run from repository root:
    python -m database.scripts.import_catalog_excel --file "local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx"
    python -m database.scripts.import_catalog_excel --file "local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx" --apply --with-sample-files
"""
from __future__ import annotations

import argparse
import collections
import json
from pathlib import Path

from sqlalchemy import text

from backend.app.core.database import SessionLocal
from backend.app.modules.catalog.excel_importer import (
    _missing_required_fields,
    _parse_copy_plan,
    execute_catalog_import,
    parse_import_bytes,
)
from backend.app.modules.documents.storage import get_storage
from database.scripts.import_title_files import import_manifest


def _resolve_uploader_id(db, uploader_id: int | None, create_service_uploader: bool) -> int:
    if uploader_id is not None:
        found = db.execute(
            text(
                "SELECT u.id FROM users u JOIN roles r ON u.role_id = r.id "
                "WHERE u.id = :uid AND u.is_active AND r.name IN ('librarian', 'admin')"
            ),
            {"uid": uploader_id},
        ).scalar_one_or_none()
        if found is None:
            raise ValueError(f"Uploader id={uploader_id} is not an active librarian/admin.")
        return int(found)

    existing = db.execute(
        text(
            "SELECT u.id FROM users u JOIN roles r ON u.role_id = r.id "
            "WHERE u.is_active AND r.name IN ('admin', 'librarian') "
            "ORDER BY CASE WHEN r.name = 'admin' THEN 0 ELSE 1 END, u.id LIMIT 1"
        )
    ).scalar_one_or_none()
    if existing is not None:
        return int(existing)

    if not create_service_uploader:
        raise ValueError(
            "No active admin/librarian user found. Pass --uploader-id or --create-service-uploader."
        )

    created = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name, is_active, account_key) "
            "SELECT id, 'catalog-importer@library.local', 'Catalog Importer Service', TRUE, 'catalog_excel_importer' "
            "FROM roles WHERE name = 'librarian' "
            "ON CONFLICT (account_key) DO UPDATE SET is_active = TRUE "
            "RETURNING id"
        )
    ).scalar_one()
    db.commit()
    return int(created)


def summarize_dry_run(file_path: Path, data: bytes) -> dict:
    rows, sheet_warnings = parse_import_bytes(file_path.name, data)
    by_sheet: dict[str, dict[str, int]] = {}
    totals = collections.Counter()
    seen_calls: set[str] = set()

    for r in rows:
        bucket = by_sheet.setdefault(
            r.sheet_name,
            {"rows": 0, "imported": 0, "warning": 0, "skipped": 0, "rejected": 0, "flagged": 0, "copies_planned": 0},
        )
        bucket["rows"] += 1
        totals["rows"] += 1
        if r.reject_reason:
            bucket["rejected"] += 1
            totals["rejected"] += 1
            continue
        assert r.call_number is not None and r.title is not None
        if r.call_number in seen_calls:
            bucket["skipped"] += 1
            totals["skipped"] += 1
            continue
        seen_calls.add(r.call_number)
        if r.flags:
            bucket["flagged"] += 1
            totals["flagged"] += 1
        copy_count, _, _, _ = _parse_copy_plan(r.doc_type, r.title, r.sheet_name, r.note)
        bucket["copies_planned"] += copy_count
        totals["copies_planned"] += copy_count

        missing = _missing_required_fields(r)
        if r.warnings or missing:
            bucket["warning"] += 1
            totals["warning"] += 1
        else:
            bucket["imported"] += 1
            totals["imported"] += 1

    return {
        "mode": "dry-run",
        "file": str(file_path),
        "sheet_warnings": sheet_warnings,
        "totals": dict(totals),
        "by_sheet": by_sheet,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--file",
        type=Path,
        default=Path("local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx"),
        help="Path to the source Excel (.xlsx) or CSV (.csv) catalog file",
    )
    parser.add_argument("--apply", action="store_true", help="Write catalog records to PostgreSQL; default is dry-run")
    parser.add_argument("--no-copies", action="store_true", help="Import titles only without creating book_copies")
    parser.add_argument("--uploader-id", type=int, help="Existing active librarian/admin user id")
    parser.add_argument(
        "--create-service-uploader",
        action="store_true",
        help="Create a service librarian user if no active staff account exists yet",
    )
    parser.add_argument(
        "--with-sample-files",
        action="store_true",
        help="Also attach sample-files/manifest.csv (280 files across 120 matching titles) after catalog import",
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        default=Path("sample-files/manifest.csv"),
        help="Path to sample-files manifest.csv (used with --with-sample-files)",
    )
    args = parser.parse_args()

    if not args.file.exists():
        raise SystemExit(f"Source file not found: {args.file}")
    data = args.file.read_bytes()

    if not args.apply:
        report = summarize_dry_run(args.file, data)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return

    with SessionLocal() as db:
        uploader_id = _resolve_uploader_id(db, args.uploader_id, args.create_service_uploader)
        batch = execute_catalog_import(
            db,
            file_name=args.file.name,
            data=data,
            uploaded_by=uploader_id,
            create_copies=not args.no_copies,
            allow_duplicate_batch=True,
        )
        output: dict = {
            "mode": "apply",
            "batch_id": batch["id"],
            "file_name": batch["file_name"],
            "sha256": batch["sha256"],
            "status": batch["status"],
            "summary": batch["summary"],
        }
        if args.with_sample_files:
            storage = get_storage()
            sample_res = import_manifest(db, storage, args.manifest, uploader_id, apply=True)
            output["sample_files"] = sample_res
        print(json.dumps(output, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
