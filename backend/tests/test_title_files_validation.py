from io import BytesIO
from pathlib import Path

import pytest
from fastapi import HTTPException
from PIL import Image
from pypdf import PdfWriter

from backend.app.modules.documents.validation import MAX_FILE_SIZE, validate_file
from database.scripts.import_title_files import read_manifest
import csv
import hashlib


def pdf_bytes():
    stream = BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=72, height=72)
    writer.write(stream)
    return stream.getvalue()


def png_bytes(color="red"):
    stream = BytesIO()
    Image.new("RGB", (4, 4), color).save(stream, "PNG")
    return stream.getvalue()


def test_valid_pdf_and_image():
    assert validate_file(pdf_bytes(), "scan.pdf", "full_text", "application/pdf").pages == 1
    assert validate_file(png_bytes(), "cover.png", "cover", "image/png").mime == "image/png"


@pytest.mark.parametrize("data,name,kind,mime,status", [
    (b"", "empty.pdf", "full_text", "application/pdf", 422),
    (b"x" * (MAX_FILE_SIZE + 1), "huge.pdf", "full_text", "application/pdf", 413),
    (png_bytes(), "fake.pdf", "full_text", "application/pdf", 415),
    (b"%PDF-1.4\ncut", "cut.pdf", "full_text", "application/pdf", 415),
    (pdf_bytes(), "file.pdf", "cover", "application/pdf", 415),
    (pdf_bytes(), "file.pdf", "full_text", "image/png", 415),
    (pdf_bytes(), "file\n.pdf", "full_text", "application/pdf", 422),
])
def test_rejected_files(data, name, kind, mime, status):
    with pytest.raises(HTTPException) as error:
        validate_file(data, name, kind, mime)
    assert error.value.status_code == status


def test_local_manifest_all_files():
    manifest = Path("sample-files/manifest.csv")
    if not manifest.exists():
        pytest.skip("Local sample archive is not committed")
    assert len(read_manifest(manifest)) == 280


@pytest.mark.parametrize("name,status", [
    ("oversize_21mb.pdf", 413), ("png_disguised.pdf", 415), ("truncated.pdf", 415),
    ("scanned_image_only.pdf", None),
])
def test_local_edge_cases(name, status):
    path = Path("sample-files/edge-cases") / name
    if not path.exists():
        pytest.skip("Local sample archive is not committed")
    if status is None:
        assert validate_file(path.read_bytes(), name, "full_text", "application/pdf").pages == 1
    else:
        with pytest.raises(HTTPException) as error:
            validate_file(path.read_bytes(), name, "full_text", "application/pdf")
        assert error.value.status_code == status


@pytest.mark.parametrize("change", ["path", "hash", "pages", "access", "multiple_covers"])
def test_manifest_preflight_rejects_invalid_rows(tmp_path, change):
    content = png_bytes() if change == "multiple_covers" else pdf_bytes()
    filename = "file.png" if change == "multiple_covers" else "file.pdf"
    (tmp_path / filename).write_bytes(content)
    row = dict(ky_hieu="A", sheet="TEST", file_kind="cover" if change == "multiple_covers" else "full_text",
               filename=filename, original_name=filename,
               mime="image/png" if change == "multiple_covers" else "application/pdf",
               pages="" if change == "multiple_covers" else 1, size=len(content),
               sha256=hashlib.sha256(content).hexdigest(), access_level="public")
    if change == "path": row["filename"] = "../outside.pdf"
    if change == "hash": row["sha256"] = "0" * 64
    if change == "pages": row["pages"] = 99
    if change == "access": row["access_level"] = "admin"
    manifest = tmp_path / "manifest.csv"
    with manifest.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=row.keys())
        writer.writeheader()
        writer.writerow(row)
        if change == "multiple_covers":
            other = png_bytes("blue")
            (tmp_path / "other.png").write_bytes(other)
            writer.writerow({**row, "filename": "other.png", "original_name": "other.png",
                             "size": len(other), "sha256": hashlib.sha256(other).hexdigest()})
    with pytest.raises(ValueError):
        read_manifest(manifest)
