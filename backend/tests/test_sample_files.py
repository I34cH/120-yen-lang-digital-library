"""Test script sinh file số mẫu (database/scripts/generate_sample_files.py, Issue #2)."""
import csv
import hashlib
import importlib.util
import json
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "database" / "scripts" / "generate_sample_files.py"
spec = importlib.util.spec_from_file_location("generate_sample_files", SCRIPT)
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)


def test_normalize_cleans_dirty_excel_values():
    row = {"STT": 3, "Ký hiệu": "LV.03", "Họ và tên đệm": "Lê Thị Nguyệt ", "Tên riêng": "Lưu",
           "Tên đề tài": ".Văn bản quản lý nhà nước Việt Nam dân chủ cộng hòa", "Cơ quan đơn vị": ".", "Thời gian": 2001}
    doc = gen.normalize("LV", row, 0)
    assert doc["title"].startswith("Văn bản")
    assert doc["org"] is None
    assert doc["author"] == "Lê Thị Nguyệt Lưu"
    assert doc["year"] == 2001


def test_normalize_skips_lost_document_and_column_number_row():
    lost = {"STT": 1, "Ký hiệu": "LV.09", "Tên đề tài": "Một đề tài đủ dài để được chọn", "Ghi chú": "Ko có TL"}
    numbers_row = {"STT": 1, "Ký hiệu mới": 15, "Tên đề tài": 6}
    assert gen.normalize("LV", lost, 0) is None
    assert gen.normalize("LA", numbers_row, 0) is None


def test_render_outputs_valid_files_and_edge_cases(tmp_path):
    if not any(Path(r).exists() for r, _ in gen.FONT_CANDIDATES):
        pytest.skip("máy không có font TTF tiếng Việt")
    docs = [
        {"ky_hieu": "LA.01", "sheet": "LA", "doc_type": "LA", "title": "Văn bản quản lý Nhà nước thời Nguyễn", "author": "Tác giả A", "year": 1999, "target_pages": 10},
        {"ky_hieu": "KH .02", "sheet": "KH", "doc_type": "KH", "title": "Cải cách thủ tục hành chính ở phường", "year": 2001, "target_pages": 3},
        {"ky_hieu": "KL.03", "sheet": "KL", "doc_type": "KL", "title": "Tài liệu chưa có nội dung markdown", "target_pages": 5},
    ]
    (tmp_path / "selection.jsonl").write_text("\n".join(json.dumps(d, ensure_ascii=False) for d in docs), encoding="utf-8")
    (tmp_path / "content").mkdir()
    body = "# Chương 1. Tổng quan\n\n## 1.1. Khái niệm\n\n" + "Công tác lưu trữ tài liệu của cơ quan. " * 400 + "\n\n- ý một\n"
    (tmp_path / "content" / "LA.01.md").write_text(body, encoding="utf-8")
    (tmp_path / "content" / "KH_.02.md").write_text(body, encoding="utf-8")

    rows = gen.cmd_render(tmp_path, toc_abstract_count=1)

    kinds = sorted((r["ky_hieu"], r["file_kind"]) for r in rows)
    assert kinds == [("KH .02", "cover"), ("KH .02", "full_text"),
                     ("LA.01", "abstract"), ("LA.01", "cover"), ("LA.01", "full_text"), ("LA.01", "toc")]
    for r in rows:
        content = (tmp_path / r["filename"]).read_bytes()
        assert hashlib.sha256(content).hexdigest() == r["sha256"]
        assert content.startswith(b"\x89PNG" if r["mime"] == "image/png" else b"%PDF")
        assert r["access_level"] == ("member" if r["file_kind"] == "full_text" else "public")
    assert next(r for r in rows if r["file_kind"] == "full_text")["pages"] >= 3
    with open(tmp_path / "manifest.csv", encoding="utf-8-sig") as f:
        assert len(list(csv.DictReader(f))) == len(rows)

    edge = tmp_path / "edge-cases"
    assert (edge / "oversize_21mb.pdf").stat().st_size > 20 * 1024 * 1024
    assert (edge / "png_disguised.pdf").read_bytes().startswith(b"\x89PNG")
    assert (edge / "duplicate_a.pdf").read_bytes() == (edge / "duplicate_b.pdf").read_bytes()
    assert b"%%EOF" not in (edge / "truncated.pdf").read_bytes()
    assert (edge / "scanned_image_only.pdf").read_bytes().startswith(b"%PDF")
