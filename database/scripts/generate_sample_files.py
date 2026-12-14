"""Sinh bộ file số mẫu cho `title_files` (Issue #2).

  python database/scripts/generate_sample_files.py select   # Excel -> selection.jsonl (~120 tài liệu)
  # AI viết nội dung: content/<ky_hieu>.md cho từng dòng trong selection.jsonl
  python database/scripts/generate_sample_files.py render   # .md -> PDF, bìa PNG, toc/abstract, edge-cases, manifest.csv

Mặc định đọc/ghi trong `local/` (bị .gitignore). File sinh ra không commit.
Font: biến môi trường SAMPLE_FONT / SAMPLE_FONT_BOLD (TTF có tiếng Việt), không có thì dò Times New Roman / DejaVu.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import random
import re
import shutil
import sys
import textwrap
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_EXCEL = ROOT / "local" / "[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx"
DEFAULT_OUT = ROOT / "local" / "sample-files"
SEED = 42
WATERMARK = "BẢN MẪU – NỘI DUNG DO AI SINH"

# sheet -> (doc_type, số mẫu, (trang min, trang max))
PLAN = {
    "LA": ("LA", 15, (10, 10)),
    "LV": ("LV", 25, (7, 8)),
    "KL": ("KL", 30, (5, 5)),
    "KH": ("KH", 25, (3, 4)),
    "KY": ("KY", 10, (2, 3)),
    "S-TV": ("S", 8, (5, 10)),
    "HN": ("S", 3, (5, 10)),
    "PGS. Vương Đình Quyền": ("S", 4, (5, 10)),
}
LONG_TYPES = {"LA", "LV", "S"}  # có trang mục lục trong toàn văn
PLACEHOLDERS = {"", ".", "#", "-"}
COVER_COLORS = {"LA": "#7a1f2b", "LV": "#1f4e79", "KL": "#2e6b30", "KH": "#8a5a00", "KY": "#4b2c6f", "S": "#3d3d3d"}
DOC_TYPE_NAMES = {"LA": "LUẬN ÁN", "LV": "LUẬN VĂN", "KL": "KHOÁ LUẬN TỐT NGHIỆP", "KH": "BÁO CÁO KHOA HỌC", "KY": "KỶ YẾU", "S": "SÁCH"}


# ---------------------------------------------------------------- select

def clean(value) -> str | None:
    if value is None:
        return None
    text = " ".join(str(value).split())
    if text in PLACEHOLDERS:
        return None
    return text.lstrip(".#-' ").strip() or None


def pick(row: dict, *names: str):
    for name in names:
        for key, value in row.items():
            if key and key.strip().lower() == name.lower():
                return value
    return None


def normalize(sheet: str, row: dict, index: int) -> dict | None:
    doc_type = PLAN[sheet][0]
    title = clean(pick(row, "Tên đề tài", "Tên  sách, tư liệu", "Tên đề sách", "Tên sách"))
    if not title or len(title) < 15 or not isinstance(pick(row, "STT"), (int, float)):
        return None
    note = clean(pick(row, "Ghi chú")) or ""
    if "ko có" in note.lower():  # tài liệu đã mất -> không có file số
        return None
    ky_hieu = clean(pick(row, "Ký hiệu mới", "Ký hiệu"))
    if not ky_hieu or isinstance(pick(row, "Ký hiệu mới", "Ký hiệu"), (int, float)):
        ky_hieu = f"VDQ.{int(pick(row, 'STT')):03d}" if sheet.startswith("PGS") else None
    if not ky_hieu:
        return None
    given = " ".join(filter(None, [clean(pick(row, "Họ và tên đệm")), clean(pick(row, "Tên", "Tên riêng"))]))
    year = pick(row, "Thời gian", "Năm xuất bản")
    return {
        "ky_hieu": ky_hieu,
        "sheet": sheet,
        "doc_type": doc_type,
        "title": title,
        "author": given or clean(pick(row, "Tác giả")),
        "advisor": clean(pick(row, "Giáo viên hướng dẫn")),
        "org": clean(pick(row, "Cơ quan đơn vị", "Thời gian, địa điểm khảo sát trong LA")),
        "publisher": clean(pick(row, "Nhà xuất bản", "NXB")),
        "year": int(year) if isinstance(year, (int, float)) else None,
    }


def cmd_select(excel: Path, out: Path) -> None:
    import openpyxl

    rng = random.Random(SEED)
    wb = openpyxl.load_workbook(excel, read_only=True)
    selected = []
    for sheet, (doc_type, count, (lo, hi)) in PLAN.items():
        rows = wb[sheet].iter_rows(values_only=True)
        header = [str(h) if h is not None else None for h in next(rows)]
        docs = [d for i, r in enumerate(rows) if (d := normalize(sheet, dict(zip(header, r)), i))]
        docs = list({d["ky_hieu"]: d for d in docs}.values())  # ký hiệu trùng trong Excel: giữ 1
        for doc in rng.sample(docs, min(count, len(docs))):
            doc["target_pages"] = rng.randint(lo, hi)
            selected.append(doc)
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "selection.jsonl", "w", encoding="utf-8") as f:
        for doc in selected:
            f.write(json.dumps(doc, ensure_ascii=False) + "\n")
    print(f"selected {len(selected)} -> {out / 'selection.jsonl'}")


# ---------------------------------------------------------------- render

FONT_CANDIDATES = [
    ("C:/Windows/Fonts/times.ttf", "C:/Windows/Fonts/timesbd.ttf"),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
]


def find_fonts() -> tuple[str, str]:
    if os.environ.get("SAMPLE_FONT"):
        return os.environ["SAMPLE_FONT"], os.environ.get("SAMPLE_FONT_BOLD", os.environ["SAMPLE_FONT"])
    for regular, bold in FONT_CANDIDATES:
        if Path(regular).exists():
            return regular, bold if Path(bold).exists() else regular
    sys.exit("Không tìm thấy font TTF có tiếng Việt. Đặt SAMPLE_FONT=/đường/dẫn/font.ttf")


def safe_name(ky_hieu: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "_", ky_hieu)


def parse_markdown(text: str) -> list[tuple[str, str]]:
    """Trả về [(kind, text)] với kind in h1/h2/li/p. Chỉ hỗ trợ đúng định dạng giao cho AI."""
    blocks, para = [], []

    def flush():
        if para:
            blocks.append(("p", " ".join(para)))
            para.clear()

    for line in text.splitlines():
        line = line.strip()
        if not line:
            flush()
        elif line.startswith("## "):
            flush(); blocks.append(("h2", line[3:].strip()))
        elif line.startswith("# "):
            flush(); blocks.append(("h1", line[2:].strip()))
        elif line[:2] in ("- ", "* "):
            flush(); blocks.append(("li", line[2:].strip()))
        else:
            para.append(line)
    flush()
    return blocks


class Renderer:
    def __init__(self) -> None:
        import reportlab.rl_config
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont

        reportlab.rl_config.invariant = 1  # bỏ ngày tạo/ID ngẫu nhiên -> chạy lại ra cùng SHA-256
        self.regular_path, self.bold_path = find_fonts()
        pdfmetrics.registerFont(TTFont("Body", self.regular_path))
        pdfmetrics.registerFont(TTFont("BodyBold", self.bold_path))
        self.styles = {
            "p": ParagraphStyle("p", fontName="Body", fontSize=12, leading=18, alignment=4, firstLineIndent=24, spaceAfter=6),
            "li": ParagraphStyle("li", fontName="Body", fontSize=12, leading=18, leftIndent=24, bulletIndent=10, spaceAfter=3),
            "h1": ParagraphStyle("h1", fontName="BodyBold", fontSize=15, leading=20, spaceBefore=6, spaceAfter=10, alignment=1),
            "h2": ParagraphStyle("h2", fontName="BodyBold", fontSize=13, leading=18, spaceBefore=8, spaceAfter=6),
            "center": ParagraphStyle("center", fontName="Body", fontSize=13, leading=20, alignment=1),
            "title": ParagraphStyle("title", fontName="BodyBold", fontSize=20, leading=28, alignment=1),
        }

    def _decorate(self, canvas, doc) -> None:
        from reportlab.lib.colors import Color

        width, height = doc.pagesize
        canvas.saveState()
        canvas.setFillColor(Color(0.75, 0.1, 0.1, alpha=0.18))
        canvas.setFont("BodyBold", 30)
        canvas.translate(width / 2, height / 2)
        canvas.rotate(45)
        canvas.drawCentredString(0, 0, WATERMARK)
        canvas.restoreState()
        canvas.setFont("Body", 9)
        canvas.drawCentredString(width / 2, 28, f"{WATERMARK} · trang {doc.page}")

    def _p(self, kind: str, text: str):
        from reportlab.platypus import Paragraph
        from xml.sax.saxutils import escape

        if kind == "li":
            return Paragraph(escape(text), self.styles["li"], bulletText="•")
        return Paragraph(escape(text), self.styles[kind])

    def cover_flowables(self, doc: dict) -> list:
        from reportlab.platypus import PageBreak, Spacer

        lines = [("center", "THƯ VIỆN SỐ CỦA KHOA · TÀI LIỆU MẪU"), ("center", f"Ký hiệu: {doc['ky_hieu']}")]
        meta = [
            ("Tác giả", doc.get("author")), ("Người hướng dẫn", doc.get("advisor")),
            ("Cơ quan / địa bàn", doc.get("org")), ("Nhà xuất bản", doc.get("publisher")),
        ]
        out = [self._p(k, t) for k, t in lines] + [Spacer(1, 120)]
        out += [self._p("center", DOC_TYPE_NAMES[doc["doc_type"]]), Spacer(1, 16), self._p("title", doc["title"]), Spacer(1, 60)]
        out += [self._p("center", f"{label}: {value}") for label, value in meta if value]
        out += [Spacer(1, 120), self._p("center", f"Hà Nội – {doc['year']}" if doc.get("year") else "Hà Nội"), PageBreak()]
        return out

    def build(self, path: Path, flowables: list) -> int:
        from reportlab.lib.pagesizes import A4
        from reportlab.platypus import SimpleDocTemplate

        pdf = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=85, rightMargin=57, topMargin=57, bottomMargin=57)
        pdf.build(flowables, onFirstPage=self._decorate, onLaterPages=self._decorate)
        return pdf.page

    def full_text(self, doc: dict, blocks: list, path: Path) -> int:
        from reportlab.platypus import PageBreak

        story = self.cover_flowables(doc)
        if doc["doc_type"] in LONG_TYPES:
            story.append(self._p("h1", "MỤC LỤC"))
            story += [self._p("li" if k == "h1" else "p", t) for k, t in blocks if k == "h1"]
            story.append(PageBreak())
        story += [self._p(k, t) for k, t in blocks]
        return self.build(path, story)

    def toc(self, doc: dict, blocks: list, path: Path) -> int:
        story = [self._p("h1", f"MỤC LỤC – {doc['title']}")]
        story += [self._p("li", t) if k == "h1" else self._p("p", "    " + t) for k, t in blocks if k in ("h1", "h2")]
        return self.build(path, story)

    def abstract(self, doc: dict, blocks: list, path: Path) -> int:
        paras = [t for k, t in blocks if k == "p"][:3]
        story = [self._p("h1", "TÓM TẮT"), self._p("h2", doc["title"])] + [self._p("p", t) for t in paras]
        return self.build(path, story)

    def cover_png(self, doc: dict, path: Path) -> None:
        from PIL import Image, ImageDraw, ImageFont

        img = Image.new("RGB", (600, 850), COVER_COLORS[doc["doc_type"]])
        draw = ImageDraw.Draw(img)
        draw.rectangle((30, 30, 570, 820), outline="#e8d9a8", width=4)
        small, big = ImageFont.truetype(self.regular_path, 22), ImageFont.truetype(self.bold_path, 34)
        draw.text((300, 90), DOC_TYPE_NAMES[doc["doc_type"]], font=small, fill="#e8d9a8", anchor="mm")
        y = 260
        for line in textwrap.wrap(doc["title"], 26)[:8]:
            draw.text((300, y), line, font=big, fill="white", anchor="mm")
            y += 46
        for i, line in enumerate(textwrap.wrap(doc.get("author") or "", 40, max_lines=2, placeholder=" …")):
            draw.text((300, 660 + i * 30), line, font=small, fill="#e8d9a8", anchor="mm")
        draw.text((300, 760), doc["ky_hieu"], font=small, fill="#e8d9a8", anchor="mm")
        draw.text((300, 800), "BẢN MẪU", font=ImageFont.truetype(self.regular_path, 16), fill="#e8d9a8", anchor="mm")
        img.save(path, optimize=True)


def make_edge_cases(renderer: Renderer, out: Path, sample_pdf: Path, sample_png: Path) -> list[dict]:
    """Các file vi phạm bảng trường hợp biên M3c."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    edge = out / "edge-cases"
    edge.mkdir(exist_ok=True)
    rng = random.Random(SEED)
    data = sample_pdf.read_bytes()
    cases = {
        "oversize_21mb.pdf": ("> 20 MB -> từ chối", data + b"\n%" + rng.randbytes(21 * 1024 * 1024)),  # PDF hợp lệ + đệm sau %%EOF
        "png_disguised.pdf": ("đuôi .pdf nhưng magic bytes là PNG -> từ chối", sample_png.read_bytes()),
        "duplicate_a.pdf": ("trùng SHA-256 với duplicate_b.pdf -> cảnh báo", data),
        "duplicate_b.pdf": ("trùng SHA-256 với duplicate_a.pdf -> cảnh báo", data),
        "truncated.pdf": ("PDF bị cắt cụt, không mở được", data[: len(data) // 2]),
    }
    for name, (_, content) in cases.items():
        (edge / name).write_bytes(content)

    # PDF dạng ảnh scan: không có lớp chữ
    page = Image.new("L", (1240, 1754), 235)
    draw = ImageDraw.Draw(page)
    font = ImageFont.truetype(renderer.regular_path, 30)
    for i in range(28):
        draw.text((120, 140 + i * 52), "Văn bản số hoá từ bản giấy – dòng mẫu %02d – BẢN MẪU" % (i + 1), font=font, fill=40)
    page = page.rotate(1.2, fillcolor=235).filter(ImageFilter.GaussianBlur(0.8))
    page.save(edge / "scanned_image_only.pdf", resolution=150)
    cases["scanned_image_only.pdf"] = ("PDF chỉ có ảnh scan (không có lớp chữ)", b"")

    rows = []
    for name, (expect, _) in cases.items():
        content = (edge / name).read_bytes()
        rows.append({"filename": f"edge-cases/{name}", "expect": expect, "size": len(content), "sha256": hashlib.sha256(content).hexdigest()})
    with open(edge / "README.csv", "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["filename", "expect", "size", "sha256"])
        writer.writeheader()
        writer.writerows(rows)
    return rows


MANIFEST_FIELDS = ["ky_hieu", "sheet", "file_kind", "filename", "original_name", "mime", "pages", "size", "sha256", "access_level"]


def cmd_render(out: Path, toc_abstract_count: int = 20, edge_cases: bool = True) -> list[dict]:
    docs = [json.loads(line) for line in (out / "selection.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    content_dir, files_dir = out / "content", out / "files"
    if files_dir.exists():
        shutil.rmtree(files_dir)
    files_dir.mkdir(parents=True)
    renderer = Renderer()
    manifest, missing = [], []
    with_extras = {d["ky_hieu"] for d in docs if d["doc_type"] in ("LA", "LV")}
    with_extras = set(sorted(with_extras)[:toc_abstract_count])

    for doc in docs:
        md = content_dir / f"{safe_name(doc['ky_hieu'])}.md"
        if not md.exists():
            missing.append(doc["ky_hieu"])
            continue
        blocks = parse_markdown(md.read_text(encoding="utf-8"))
        base = safe_name(doc["ky_hieu"])
        jobs = [("full_text", f"{base}_full_text.pdf", "member", renderer.full_text)]
        if doc["ky_hieu"] in with_extras:
            jobs += [("toc", f"{base}_toc.pdf", "public", renderer.toc), ("abstract", f"{base}_abstract.pdf", "public", renderer.abstract)]
        for kind, name, access, fn in jobs:
            pages = fn(doc, blocks, files_dir / name)
            manifest.append(manifest_row(doc, kind, files_dir / name, "application/pdf", pages, access))
        cover = files_dir / f"{base}_cover.png"
        renderer.cover_png(doc, cover)
        manifest.append(manifest_row(doc, "cover", cover, "image/png", None, "public"))

    with open(out / "manifest.csv", "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=MANIFEST_FIELDS)
        writer.writeheader()
        writer.writerows(manifest)
    if edge_cases and manifest:
        first_pdf = next(r for r in manifest if r["file_kind"] == "full_text")
        first_png = next(r for r in manifest if r["file_kind"] == "cover")
        make_edge_cases(renderer, out, out / first_pdf["filename"], out / first_png["filename"])
    print(f"rendered {len(manifest)} files for {len(docs) - len(missing)} docs -> {out}")
    if missing:
        print(f"thiếu nội dung .md: {len(missing)} ({', '.join(missing[:10])}...)")
    return manifest


def manifest_row(doc: dict, kind: str, path: Path, mime: str, pages: int | None, access: str) -> dict:
    content = path.read_bytes()
    return {
        "ky_hieu": doc["ky_hieu"], "sheet": doc["sheet"], "file_kind": kind,
        "filename": f"files/{path.name}", "original_name": f"{doc['ky_hieu']} - {kind}{path.suffix}",
        "mime": mime, "pages": pages or "", "size": len(content),
        "sha256": hashlib.sha256(content).hexdigest(), "access_level": access,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["select", "render"])
    parser.add_argument("--excel", type=Path, default=DEFAULT_EXCEL)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    if args.command == "select":
        cmd_select(args.excel, args.out)
    else:
        cmd_render(args.out)


if __name__ == "__main__":
    main()
