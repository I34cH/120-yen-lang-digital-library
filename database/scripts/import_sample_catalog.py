"""Extract catalog metadata from sample PDFs; never invent missing bibliographic data."""
import argparse
import json
import re
from datetime import date
from pathlib import Path

from pypdf import PdfReader
from sqlalchemy import text

from backend.app.core.database import SessionLocal
from database.scripts.import_title_files import read_manifest

TYPES = {
    "LA": ("LUẬN ÁN", "dissertation"), "LV": ("LUẬN VĂN", "thesis"),
    "KL": ("KHOÁ LUẬN TỐT NGHIỆP", "graduation_thesis"),
    "KH": ("BÁO CÁO KHOA HỌC", "research_report"), "KY": ("KỶ YẾU", "proceedings"),
    "S-TV": ("SÁCH", "book"), "HN": ("SÁCH", "book"),
    "PGS. Vương Đình Quyền": ("SÁCH", "book"),
}
LABELS = {"Tác giả:": "authors_raw", "Người hướng dẫn:": "supervisor_raw",
          "Nhà xuất bản:": "publisher_raw", "Cơ quan / địa bàn:": "institution_raw"}


def extract_record(row, path, checked):
    first_page = PdfReader(path).pages[0].extract_text(extraction_mode="layout")
    # Generated samples contain a rotated watermark that can overlap the year line.
    clean = first_page.replace("BẢN MẪU – NỘI DUNG DO AI SINH", "")
    lines = [line.strip() for line in clean.splitlines() if line.strip()]
    heading, doc_type = TYPES[row["sheet"]]
    call = row["ky_hieu"]
    if f"Ký hiệu: {call}" not in lines or heading not in lines:
        raise ValueError(f"Cannot reliably identify PDF title page: {call}")
    rest = lines[lines.index(heading) + 1:]
    title_lines, fields = [], {}
    current = None
    year = None
    found_date = False
    for line in rest:
        if line.startswith("· trang"):
            break
        if line.startswith("Hà Nội"):
            match = re.fullmatch(r"Hà Nội(?:\s*[–-]\s*(\d{4}))?", line)
            if not match:
                raise ValueError(f"Ambiguous publication date in {call}: {line}")
            year = int(match[1]) if match[1] else None
            if year and not 1800 <= year <= date.today().year:
                raise ValueError(f"Invalid publication year: {call}")
            found_date = True
            break
        label = next((label for label in LABELS if line.startswith(label)), None)
        if label:
            current = LABELS[label]
            fields[current] = line[len(label):].strip()
        elif current:
            fields[current] += " " + line
        else:
            title_lines.append(line)
    title = " ".join(title_lines)
    if not title or not found_date:
        raise ValueError(f"Incomplete extraction: {call}")
    warnings = [f"missing_{name}" for name, value in
                [("authors", fields.get("authors_raw")), ("pub_year", year)] if not value]
    if fields.get("authors_raw") or fields.get("supervisor_raw"):
        warnings.append("contributors_preserved_raw_not_split")
    return {"call_number": call, "title": title, "doc_type": doc_type, "pub_year": year,
            "authors_raw": fields.get("authors_raw"), "supervisor_raw": fields.get("supervisor_raw"),
            "publisher_raw": fields.get("publisher_raw"),
            "source_metadata": {"source": "sample_pdf", "sheet": row["sheet"],
                                "filename": row["filename"], "sha256": checked.sha256,
                                "page": 1, "sample_content": True, "warnings": warnings,
                                "institution_raw": fields.get("institution_raw"),
                                "title_page_text": first_page}}


def extract_catalog(manifest):
    entries = read_manifest(manifest)
    records = [extract_record(row, path, checked) for row, path, checked in entries
               if row["file_kind"] == "full_text"]
    calls = {r["call_number"] for r in records}
    if len(calls) != len(records) or calls != {row["ky_hieu"] for row, _, _ in entries}:
        raise ValueError("Every manifest title must have exactly one full_text")
    return records


def load_catalog(db, records, apply=False):
    # Refuse to overwrite catalog edited by a person or extracted from a different file.
    existing = {r["call_number"]: dict(r) for r in db.execute(text("SELECT * FROM titles")).mappings()}
    pending, skipped = [], 0
    for row in records:
        previous = existing.get(row["call_number"])
        if previous:
            if any(previous.get(key) != value for key, value in row.items()):
                raise ValueError(f"Existing catalog differs; manual reconciliation required: {row['call_number']}")
            skipped += 1
        else:
            pending.append(row)
    if apply:
        try:
            for row in pending:
                db.execute(text(
                    "INSERT INTO titles (call_number,title,doc_type,pub_year,authors_raw,supervisor_raw,publisher_raw,source_metadata) "
                    "VALUES (:call_number,:title,:doc_type,:pub_year,:authors_raw,:supervisor_raw,:publisher_raw,CAST(:source_metadata AS jsonb))"
                ), {**row, "source_metadata": json.dumps(row["source_metadata"], ensure_ascii=False)})
            db.commit()
        except Exception:
            db.rollback()
            raise
    return {"mode": "apply" if apply else "dry-run", "titles": len(records),
            "inserted": len(pending) if apply else 0, "pending": len(pending), "skipped": skipped}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=Path("sample-files/manifest.csv"))
    parser.add_argument("--output", type=Path, default=Path("local/sample-catalog.json"))
    parser.add_argument("--extract-only", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.extract_only and args.apply:
        parser.error("--extract-only and --apply are mutually exclusive")
    try:
        records = extract_catalog(args.manifest)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
        if args.extract_only:
            result = {"mode": "extract-only", "titles": len(records)}
        else:
            with SessionLocal() as db:
                result = load_catalog(db, records, args.apply)
        print(json.dumps(result))
    except (ValueError, KeyError) as exc:
        parser.exit(1, json.dumps({"error": str(exc)}, ensure_ascii=True) + "\n")


if __name__ == "__main__":
    main()
