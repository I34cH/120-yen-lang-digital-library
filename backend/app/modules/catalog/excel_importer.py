from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from uuid import uuid4

import openpyxl
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

MAX_IMPORT_FILE_SIZE = 5 * 1024 * 1024  # 5 MiB (Spec M4a)
CURRENT_YEAR = date.today().year

# Canonical subject categories derived from DANH MỤC TƯ LIỆU KHOA.xlsx (plus seed 001 codes).
DEFAULT_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("LTH", "Lưu trữ học"),
    ("QTVP", "Quản trị văn phòng"),
    ("VB", "Văn bản quản lý & Pháp quy"),
    ("VT", "Công tác văn thư"),
    ("KS", "Khai thác & sử dụng tài liệu"),
    ("CN", "Công nghệ thông tin & Lưu trữ điện tử"),
    ("CC", "Cải cách hành chính"),
    ("PL", "Phân loại & chỉnh lý tài liệu"),
    ("XD", "Xác định giá trị tài liệu"),
    ("LS", "Lịch sử & Tư liệu khoa học"),
    ("CB", "Công bố & giới thiệu tài liệu"),
    ("TB", "Thu thập & bổ sung tài liệu"),
    ("BQ", "Bảo quản & bảo hiểm tài liệu"),
    ("LU", "Pháp luật & Hành chính nhà nước"),
    ("CT", "Công cụ tra cứu khoa học"),
    ("PAG", "Tài liệu phim ảnh & nghe nhìn"),
)

CATEGORY_SYNONYMS: dict[str, str] = {
    "LT": "LTH",
    "LTH": "LTH",
    "QTVP": "QTVP",
    "QT": "QTVP",
    "VP": "QTVP",
    "TK": "QTVP",
    "DN": "QTVP",
    "VB": "VB",
    "VT": "VT",
    "KS": "KS",
    "SD": "KS",
    "CN": "CN",
    "TT": "CN",
    "CC": "CC",
    "PL": "PL",
    "XD": "XD",
    "XĐ": "XD",
    "LS": "LS",
    "LS#": "LS",
    "CB": "CB",
    "TB": "TB",
    "BS": "TB",
    "BQ": "BQ",
    "BH": "BQ",
    "LU": "LU",
    "LUAT HOC": "LU",
    "CT": "CT",
    "PAG": "PAG",
    "PA": "PAG",
}

DEFAULT_SHELVES: tuple[tuple[str, str], ...] = (
    ("A1-01", "Tầng 1 - Kệ Sách chuyên ngành"),
    ("A1-02", "Tầng 1 - Kệ Sách tham khảo"),
    ("B1-11", "Tầng 2 - Kho Luận văn & Luận án"),
    ("B2-04", "Tầng 2 - Kho Khoá luận & BCKH"),
    ("C1-01", "Tầng 3 - Kho Kỷ yếu & Lưu trữ"),
)

SHEET_DOC_TYPE: dict[str, tuple[str, str | None]] = {
    "LA": ("dissertation", "Tiến sĩ"),
    "LV": ("thesis", "Thạc sĩ"),
    "KL": ("graduation_thesis", "Cử nhân"),
    "KH": ("research_report", None),
    "KY": ("proceedings", None),
    "S-TV": ("book", None),
    "HN": ("book", None),
    "PGS. VUONG DINH QUYEN": ("book", None),
}

ACADEMIC_DOC_TYPES = {"dissertation", "thesis", "graduation_thesis", "research_report"}
PLACEHOLDER_VALUES = {"", ".", "..", "...", "#", "-", "--", "`", "n/a", "null", "none"}

# Header synonym map (accent-stripped, lowercase, single-space).
HEADER_SYNONYMS: dict[str, str] = {
    "ky hieu moi": "call_number",
    "ky hieu": "call_number",
    "call_number": "call_number",
    "ma tai lieu": "call_number",
    "stt": "stt",
    "thoi gian": "year",
    "nam xuat ban": "year",
    "nam bao ve": "year",
    "nam viet": "year",
    "nam xb": "year",
    "nam": "year",
    "pub_year": "year",
    "van de": "category",
    "chu de": "category",
    "linh vuc": "category",
    "the loai": "category",
    "category": "category",
    "ho va ten dem": "author_surname",
    "ho dem": "author_surname",
    "ten": "author_given",
    "ten rieng": "author_given",
    "tac gia": "authors_full",
    "ten tac gia": "authors_full",
    "ho va ten sv": "authors_full",
    "ho va ten": "authors_full",
    "authors": "authors_full",
    "ten de tai": "title",
    "ten de sach": "title",
    "ten sach": "title",
    "ten sach, tu lieu": "title",
    "ten tai lieu": "title",
    "ten luan an": "title",
    "ten luan van": "title",
    "ten khoa luan": "title",
    "ten bao cao": "title",
    "ten ky yeu": "title",
    "ten hoi thao": "title",
    "title": "title",
    "co quan don vi": "survey_org",
    "thoi gian, dia diem khao sat trong la": "survey_org",
    "co quan khao sat": "survey_org",
    "don vi khao sat": "survey_org",
    "survey_org": "survey_org",
    "giao vien huong dan": "supervisor",
    "giang vien huong dan": "supervisor",
    "nguoi huong dan": "supervisor",
    "gvhd": "supervisor",
    "supervisor": "supervisor",
    "nha xuat ban": "publisher",
    "nxb": "publisher",
    "publisher": "publisher",
    "loai hinh": "report_kind",
    "report_kind": "report_kind",
    "he": "education_system",
    "he dao tao": "education_system",
    "education_system": "education_system",
    "khoa": "cohort",
    "khoa hoc": "cohort",
    "cohort": "cohort",
    "ghi chu": "note",
    "note": "note",
    "doc_type": "doc_type",
    "dc tai lieu": "doc_location",
}

DOC_TYPE_SYNONYMS: dict[str, str] = {
    "book": "book",
    "sach": "book",
    "dissertation": "dissertation",
    "la": "dissertation",
    "luan an": "dissertation",
    "thesis": "thesis",
    "lv": "thesis",
    "luan van": "thesis",
    "graduation_thesis": "graduation_thesis",
    "kl": "graduation_thesis",
    "kltn": "graduation_thesis",
    "khoa luan": "graduation_thesis",
    "proceedings": "proceedings",
    "ky": "proceedings",
    "ky yeu": "proceedings",
    "research_report": "research_report",
    "kh": "research_report",
    "bckh": "research_report",
    "bao cao khoa hoc": "research_report",
}

KY_EVENT_PREFIXES = (
    "ky yeu",
    "hoi thao",
    "hoi nghi",
    "hoi khao",
    "toa dam",
    "international conference",
    "danh muc",
    "hop tuyen",
    "ky niem",
)

TCVN3_GARBLED_CHARS = set("§µ¶¸¹»¼½¾ÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÜÞß")
MISSING_COPY_RE = re.compile(r"\b(ko\s*co(\s*tl)?|chua\s*co\s*tai\s*lieu)\b", re.IGNORECASE)
COPY_COUNT_RE = re.compile(r"\b(\d+)\s*(cuon|quyen|q)\b", re.IGNORECASE)


def _strip_accents(value: str) -> str:
    nfkd = unicodedata.normalize("NFKD", value.replace("đ", "d").replace("Đ", "D"))
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def _norm_key(value: str) -> str:
    return re.sub(r"\s+", " ", _strip_accents(value).strip().lower())


def _clean_single_line(value: object) -> str | None:
    if value is None:
        return None
    text_val = re.sub(r"\s+", " ", str(value)).strip()
    if text_val.lower() in PLACEHOLDER_VALUES:
        return None
    return text_val


def _clean_multiline(value: object) -> str | None:
    if value is None:
        return None
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in str(value).splitlines()]
    lines = [ln for ln in lines if ln and ln.lower() not in PLACEHOLDER_VALUES]
    if not lines:
        return None
    return "\n".join(lines)


def _parse_year(value: object) -> tuple[int | None, str | None, str | None]:
    if value is None:
        return None, None, None
    if isinstance(value, (datetime, date)):
        raw = value.strftime("%Y-%m-%d")
        return None, raw, f"Năm bị định dạng ngày tháng trong Excel ({raw})"
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not value.is_integer():
            raw = str(value).strip()
            return None, raw, f"Năm xuất bản không hợp lệ ({raw})"
        year_int = int(value)
        raw = str(year_int)
        if 1800 <= year_int <= CURRENT_YEAR:
            return year_int, raw, None
        return None, raw, f"Năm xuất bản ngoài khoảng 1800–{CURRENT_YEAR} ({raw})"

    raw = re.sub(r"\s+", " ", str(value)).strip()
    if raw.lower() in PLACEHOLDER_VALUES:
        return None, None, None

    if re.fullmatch(r"\d{4}", raw):
        year_int = int(raw)
        if 1800 <= year_int <= CURRENT_YEAR:
            return year_int, raw, None
        return None, raw, f"Năm xuất bản ngoài khoảng 1800–{CURRENT_YEAR} ({raw})"

    # Spec section 2: year ranges like '1985-2005' or '1976- 2011' -> take last year, preserve raw
    years = [int(y) for y in re.findall(r"\b(\d{4})\b", raw)]
    if years:
        last_year = years[-1]
        if 1800 <= last_year <= CURRENT_YEAR:
            return last_year, raw, None
        return None, raw, f"Năm xuất bản ngoài khoảng 1800–{CURRENT_YEAR} ({raw})"

    return None, raw, f"Năm xuất bản không đọc được ({raw})"


def _split_people_multiline(raw: str | None) -> list[str]:
    if not raw:
        return []
    results: list[str] = []
    for chunk in re.split(r"[\n;]+", raw):
        cleaned = re.sub(r"[ \t]+", " ", chunk).strip(" ,;-–")
        if not cleaned or cleaned.lower() in PLACEHOLDER_VALUES:
            continue
        if _norm_key(cleaned) in {"(nhom)", "nhom", "(nt)"}:
            continue
        results.append(cleaned)
    return results


def _parse_split_authors(surname_raw: object, given_raw: object) -> tuple[list[str], str | None, str | None]:
    s_text = _clean_multiline(surname_raw)
    g_text = _clean_multiline(given_raw)
    if not s_text and not g_text:
        return [], None, None

    def _clean_parts(txt: str | None) -> list[str]:
        if not txt:
            return []
        out = []
        for ln in txt.splitlines():
            part = re.sub(r"^(nhom\s*:\s*)", "", ln.strip(), flags=re.IGNORECASE)
            part = re.sub(r"\((nhom|nt|n)\)", "", part, flags=re.IGNORECASE).strip(" -–,")
            if part and part.lower() not in PLACEHOLDER_VALUES and _norm_key(part) not in {"nhom", "(nhom)", "nt"}:
                out.append(re.sub(r"\s+", " ", part))
        return out

    s_parts = _clean_parts(s_text)
    g_parts = _clean_parts(g_text)
    raw_combined = " | ".join(p for p in [s_text, g_text] if p)

    if s_parts and g_parts:
        if len(s_parts) == len(g_parts):
            names = [f"{s} {g}".strip() for s, g in zip(s_parts, g_parts)]
            flag = None
            if any(len(g) < 2 or g[0].islower() for g in g_parts):
                flag = "Tên tác giả ngắn hoặc thiếu ký tự đầu (cần rà lại)"
            return names, "; ".join(names), flag
        # Mismatched line counts (e.g., messy multi-author cell in KH): zip best-effort & flag
        max_len = max(len(s_parts), len(g_parts))
        names = []
        for idx in range(max_len):
            s = s_parts[idx] if idx < len(s_parts) else ""
            g = g_parts[idx] if idx < len(g_parts) else ""
            joined = f"{s} {g}".strip()
            if joined:
                names.append(joined)
        return names, raw_combined, "Số dòng Họ đệm và Tên không khớp nhau — cần kiểm tra tác giả"

    only = s_parts or g_parts
    flag = "Thiếu Họ đệm hoặc Tên tác giả" if len(only) == 1 and len(only[0].split()) == 1 else None
    return only, "; ".join(only), flag


def _detect_language(title: str) -> str:
    ascii_letters = sum(1 for ch in title if "a" <= ch.lower() <= "z")
    vi_chars = sum(
        1
        for ch in title
        if ord(ch) > 127 and ch not in "–—‘’“”…"
    )
    if ascii_letters >= 15 and vi_chars == 0:
        return "Tiếng Anh"
    return "Tiếng Việt"


def _parse_copy_plan(doc_type: str, title: str, source_sheet: str, note: str | None) -> tuple[int, str, str, Decimal]:
    norm_note = _norm_key(note or "")
    if norm_note and MISSING_COPY_RE.search(norm_note):
        return 0, "reference", "purchase", Decimal("0.00")

    copy_count = 1
    if norm_note:
        match = COPY_COUNT_RE.search(norm_note)
        if match:
            copy_count = max(1, min(10, int(match.group(1))))

    norm_title = _norm_key(title)
    is_dictionary = "tu dien" in norm_title
    if doc_type in {"dissertation", "thesis", "proceedings", "graduation_thesis", "research_report"} or is_dictionary:
        circulation_type = "reference"
    else:
        circulation_type = "lend"

    source = "donation" if _norm_key(source_sheet) == "pgs. vuong dinh quyen" else "purchase"
    if doc_type == "book":
        price = Decimal("120000.00") if is_dictionary else Decimal("80000.00")
    else:
        price = Decimal("0.00")
    return copy_count, circulation_type, source, price


def _shelf_code_for_row(doc_type: str, source_sheet: str) -> str:
    if doc_type == "book":
        return "A1-02" if _norm_key(source_sheet) == "pgs. vuong dinh quyen" else "A1-01"
    if doc_type in {"dissertation", "thesis"}:
        return "B1-11"
    if doc_type in {"graduation_thesis", "research_report"}:
        return "B2-04"
    return "C1-01"


@dataclass
class ParsedCatalogRow:
    sheet_name: str
    row_no: int
    raw_data: dict
    call_number: str | None = None
    title: str | None = None
    doc_type: str = "book"
    category_code: str | None = None
    publisher_name: str | None = None
    publisher_raw: str | None = None
    pub_year: int | None = None
    pub_year_raw: str | None = None
    language: str | None = None
    degree_level: str | None = None
    education_system: str | None = None
    cohort: str | None = None
    survey_org: str | None = None
    report_kind: str | None = None
    authors: list[str] = field(default_factory=list)
    supervisors: list[str] = field(default_factory=list)
    authors_raw: str | None = None
    supervisor_raw: str | None = None
    note: str | None = None
    source_metadata: dict = field(default_factory=dict)
    flags: dict[str, str] = field(default_factory=dict)  # field_name -> note (needs_review)
    reject_reason: str | None = None
    warnings: list[str] = field(default_factory=list)


def _is_numeric_index_subheader(values: list[object]) -> bool:
    non_empty = [v for v in values if v is not None and str(v).strip() != ""]
    if len(non_empty) < 4:
        return False
    return all(
        (isinstance(v, (int, float)) and not isinstance(v, bool) and float(v).is_integer())
        or (isinstance(v, str) and v.strip().isdigit())
        for v in non_empty
    )


def _map_headers(raw_headers: list[object]) -> dict[str, int]:
    mapping: dict[str, int] = {}
    for idx, cell in enumerate(raw_headers):
        if cell is None:
            continue
        key = _norm_key(str(cell))
        canonical = HEADER_SYNONYMS.get(key)
        if canonical and canonical not in mapping:
            mapping[canonical] = idx
    return mapping


def _json_safe(value: object) -> object:
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)


def _parse_sheet_rows(sheet_name: str, grid: list[tuple[int, list[object]]]) -> tuple[list[ParsedCatalogRow], str | None]:
    if not grid:
        return [], f"Sheet '{sheet_name}' rỗng, bỏ qua."

    header_row_no, header_vals = grid[0]
    col_map = _map_headers(header_vals)
    if "title" not in col_map:
        return [], f"Sheet '{sheet_name}' không nhận ra cột tên tài liệu, bỏ qua cả sheet."

    sheet_key = _norm_key(sheet_name).upper()
    default_doc_type, default_degree = SHEET_DOC_TYPE.get(sheet_key, ("book", None))
    is_vdq = sheet_key == "PGS. VUONG DINH QUYEN"
    is_ky = sheet_key == "KY"
    is_kh = sheet_key == "KH"
    is_lv = sheet_key == "LV"

    parsed: list[ParsedCatalogRow] = []
    vdq_seq = 0

    for row_no, raw_vals in grid[1:]:
        vals = list(raw_vals)
        if not any(v is not None and str(v).strip() != "" for v in vals):
            continue
        if row_no == header_row_no + 1 and _is_numeric_index_subheader(vals[:15]):
            continue

        shifted_note = None
        if is_lv and len(vals) >= 4:
            first = vals[0]
            second = vals[1]
            third = str(vals[2] or "").strip().upper()
            if (first is None or str(first).strip() == "") and second is not None and third.startswith("LV"):
                vals = vals[1:]
                shifted_note = "Dòng bị lệch sang phải 1 cột trong Excel — đã tự căn lại"

        raw_dict = {
            (str(header_vals[i]).strip() if i < len(header_vals) and header_vals[i] is not None else f"col_{i + 1}"): _json_safe(vals[i])
            for i in range(min(len(vals), 15))
            if vals[i] is not None and str(vals[i]).strip() != ""
        }

        def _get(field_key: str) -> object:
            idx = col_map.get(field_key)
            if idx is None or idx >= len(vals):
                return None
            return vals[idx]

        # Determine doc_type
        doc_type = default_doc_type
        explicit_dt = _clean_single_line(_get("doc_type"))
        if explicit_dt:
            mapped_dt = DOC_TYPE_SYNONYMS.get(_norm_key(explicit_dt))
            if mapped_dt:
                doc_type = mapped_dt

        # Call number
        if is_vdq:
            stt_val = _get("stt")
            if isinstance(stt_val, (int, float)) and not isinstance(stt_val, bool):
                vdq_num = int(stt_val)
            elif isinstance(stt_val, str) and stt_val.strip().isdigit():
                vdq_num = int(stt_val.strip())
            else:
                vdq_seq += 1
                vdq_num = vdq_seq
            call_number = f"VDQ.{vdq_num:03d}"
        else:
            raw_call = _get("call_number")
            call_number = str(raw_call).strip() if raw_call is not None and str(raw_call).strip() != "" else None
            if call_number and call_number.lower() in PLACEHOLDER_VALUES:
                call_number = None

        row_obj = ParsedCatalogRow(
            sheet_name=sheet_name,
            row_no=row_no,
            raw_data=raw_dict,
            call_number=call_number,
            doc_type=doc_type,
        )
        if shifted_note:
            row_obj.warnings.append(shifted_note)
            row_obj.flags["title"] = shifted_note

        # Title
        raw_title = _clean_single_line(_get("title"))
        if not raw_title:
            row_obj.reject_reason = "Thiếu tên tài liệu"
            parsed.append(row_obj)
            continue

        if raw_title[0] in ".,;:-":
            cleaned_title = raw_title.lstrip(".,;:- ").strip()
            if not cleaned_title:
                row_obj.reject_reason = "Tên tài liệu chỉ gồm dấu câu"
                parsed.append(row_obj)
                continue
            raw_title = cleaned_title
            msg = "Tên tài liệu bắt đầu bằng dấu câu thừa — đã cắt, cần kiểm tra lại"
            row_obj.warnings.append(msg)
            row_obj.flags["title"] = msg

        if len(raw_title) < 3:
            msg = f"Tên tài liệu quá ngắn ({raw_title!r}) — cần kiểm tra lại"
            row_obj.warnings.append(msg)
            row_obj.flags["title"] = msg

        if any(ch in TCVN3_GARBLED_CHARS for ch in raw_title):
            msg = "Tên tài liệu có ký tự lỗi font TCVN3 — cần kiểm tra lại"
            row_obj.warnings.append(msg)
            row_obj.flags["title"] = msg

        if not call_number:
            row_obj.reject_reason = "Thiếu ký hiệu kho (call_number)"
            parsed.append(row_obj)
            continue

        row_obj.title = raw_title
        row_obj.language = _detect_language(raw_title)

        # Year
        pub_year, pub_year_raw, year_flag = _parse_year(_get("year"))
        row_obj.pub_year = pub_year
        row_obj.pub_year_raw = pub_year_raw
        if year_flag:
            row_obj.warnings.append(year_flag)
            row_obj.flags["pub_year"] = year_flag

        # Category
        raw_cat = _clean_single_line(_get("category"))
        if raw_cat:
            cat_key = _norm_key(raw_cat).upper()
            mapped_cat = CATEGORY_SYNONYMS.get(cat_key) or CATEGORY_SYNONYMS.get(raw_cat.upper())
            if mapped_cat:
                row_obj.category_code = mapped_cat
            else:
                row_obj.source_metadata["unmapped_category"] = raw_cat

        # Authors
        if "author_surname" in col_map or "author_given" in col_map:
            authors, authors_raw, author_flag = _parse_split_authors(_get("author_surname"), _get("author_given"))
            row_obj.authors = authors
            row_obj.authors_raw = authors_raw
            if author_flag:
                row_obj.warnings.append(author_flag)
                row_obj.flags["authors"] = author_flag
        elif "authors_full" in col_map:
            raw_af = _clean_multiline(_get("authors_full"))
            row_obj.authors_raw = raw_af
            row_obj.authors = _split_people_multiline(raw_af)

        # Supervisors
        if "supervisor" in col_map:
            raw_sup = _clean_multiline(_get("supervisor"))
            row_obj.supervisor_raw = raw_sup
            row_obj.supervisors = _split_people_multiline(raw_sup)

        # Check author == supervisor anomaly (Spec M4b)
        if row_obj.authors and row_obj.supervisors:
            norm_authors = {_norm_key(a) for a in row_obj.authors}
            norm_sups = {_norm_key(s) for s in row_obj.supervisors}
            if norm_authors & norm_sups:
                msg = "Tên tác giả trùng tên giáo viên hướng dẫn — cần kiểm tra lại"
                row_obj.warnings.append(msg)
                row_obj.flags["authors"] = msg

        # Publisher (with KY unnamed col H handling)
        raw_pub = _clean_single_line(_get("publisher"))
        extra_ky_pub = None
        if is_ky and len(vals) > 7:
            extra_val = _clean_single_line(vals[7])
            if extra_val and not _norm_key(extra_val).startswith("nhap"):
                extra_ky_pub = extra_val
            elif extra_val:
                row_obj.source_metadata["extra_note"] = extra_val

        if is_ky:
            if extra_ky_pub:
                row_obj.publisher_name = extra_ky_pub
                row_obj.publisher_raw = extra_ky_pub
                if raw_pub:
                    row_obj.source_metadata["event_type"] = raw_pub
            elif raw_pub:
                if _norm_key(raw_pub).startswith(KY_EVENT_PREFIXES):
                    row_obj.source_metadata["event_type"] = raw_pub
                    row_obj.publisher_raw = raw_pub
                else:
                    row_obj.publisher_name = raw_pub
                    row_obj.publisher_raw = raw_pub
        elif raw_pub:
            row_obj.publisher_name = raw_pub
            row_obj.publisher_raw = raw_pub

        # Academic fields (ONLY populated for ACADEMIC_DOC_TYPES per chk_titles_academic_fields!)
        if doc_type in ACADEMIC_DOC_TYPES:
            row_obj.degree_level = default_degree
            raw_sys = _clean_single_line(_get("education_system"))
            if raw_sys:
                row_obj.education_system = "Chính quy" if raw_sys.upper() == "CQ" else raw_sys
            row_obj.cohort = _clean_single_line(_get("cohort"))
            raw_org = _clean_single_line(_get("survey_org"))
            if raw_org:
                row_obj.survey_org = raw_org
                if any(ch in TCVN3_GARBLED_CHARS for ch in raw_org):
                    msg = f"Cơ quan khảo sát có ký tự lỗi font TCVN3 ({raw_org!r})"
                    row_obj.warnings.append(msg)
                    row_obj.flags["survey_org"] = msg
            rk = _clean_single_line(_get("report_kind"))
            if is_kh and len(vals) > 13:
                kh_round = _clean_single_line(vals[13])
                if kh_round:
                    rk = f"{rk} ({kh_round})" if rk else kh_round
            row_obj.report_kind = rk

        # Note & extra provenance
        note = _clean_single_line(_get("note"))
        if is_lv and len(vals) > 13:
            extra_note = _clean_single_line(vals[13])
            if extra_note:
                note = f"{note}; {extra_note}" if note else extra_note
        row_obj.note = note
        if note:
            row_obj.source_metadata["note"] = note
        stt = _get("stt")
        if stt is not None and str(stt).strip() != "":
            row_obj.source_metadata["stt"] = _json_safe(stt)
        doc_loc = _clean_single_line(_get("doc_location"))
        if doc_loc:
            row_obj.source_metadata["doc_location"] = doc_loc

        parsed.append(row_obj)

    return parsed, None


def parse_import_bytes(file_name: str, data: bytes) -> tuple[list[ParsedCatalogRow], list[str]]:
    if not data:
        raise HTTPException(422, "Tệp tải lên đang rỗng.")
    if len(data) > MAX_IMPORT_FILE_SIZE:
        raise HTTPException(413, "Dung lượng tệp vượt quá giới hạn 5 MB.")

    lower_name = file_name.lower()
    sheet_warnings: list[str] = []
    all_rows: list[ParsedCatalogRow] = []

    if lower_name.endswith(".xlsx"):
        if not data.startswith(b"PK"):
            raise HTTPException(415, "Tệp .xlsx không hợp lệ (sai chữ ký ZIP/OOXML).")
        try:
            wb = openpyxl.load_workbook(io.BytesIO(data), data_only=True, read_only=True)
        except Exception as exc:
            raise HTTPException(415, f"Không đọc được tệp Excel (.xlsx): {exc}") from exc
        try:
            for sheet_name in wb.sheetnames:
                ws = wb[sheet_name]
                grid: list[tuple[int, list[object]]] = []
                for rno, row in enumerate(ws.iter_rows(values_only=True), 1):
                    vals = list(row[:20])
                    if not grid and not any(v is not None and str(v).strip() != "" for v in vals):
                        continue
                    grid.append((rno, vals))
                rows, warn = _parse_sheet_rows(sheet_name, grid)
                if warn:
                    sheet_warnings.append(warn)
                all_rows.extend(rows)
        finally:
            wb.close()
    elif lower_name.endswith(".csv"):
        try:
            decoded = data.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise HTTPException(415, "Tệp CSV phải dùng bảng mã UTF-8.") from exc
        reader = csv.reader(io.StringIO(decoded))
        grid = [(rno, row) for rno, row in enumerate(reader, 1) if any(c.strip() for c in row)]
        rows, warn = _parse_sheet_rows("CSV", grid)
        if warn:
            sheet_warnings.append(warn)
        all_rows.extend(rows)
    else:
        raise HTTPException(415, "Chỉ hỗ trợ định dạng tệp .xlsx hoặc .csv.")

    return all_rows, sheet_warnings


def _missing_required_fields(row: ParsedCatalogRow) -> list[str]:
    missing: list[str] = []
    if not row.authors:
        missing.append("authors")
    if row.doc_type in {"dissertation", "thesis", "graduation_thesis"} and not row.supervisors:
        missing.append("supervisor")
    if row.doc_type in {"book", "proceedings"} and not row.publisher_name:
        missing.append("publisher")
    if row.pub_year is None:
        missing.append("pub_year")
    if row.doc_type in {"dissertation", "thesis", "graduation_thesis"} and not row.degree_level:
        missing.append("degree_level")
    if row.doc_type == "research_report" and not row.survey_org:
        missing.append("survey_org")
    if not row.category_code:
        missing.append("category")
    return missing


def _ensure_reference_data(db: Session) -> tuple[dict[str, int], dict[str, int]]:
    for code, name in DEFAULT_CATEGORIES:
        db.execute(
            text("INSERT INTO categories (code, name) VALUES (:code, :name) ON CONFLICT (code) DO NOTHING"),
            {"code": code, "name": name},
        )
    for code, location in DEFAULT_SHELVES:
        db.execute(
            text("INSERT INTO shelves (code, location) VALUES (:code, :loc) ON CONFLICT (code) DO NOTHING"),
            {"code": code, "loc": location},
        )
    cat_map = dict(db.execute(text("SELECT code, id FROM categories")).all())
    shelf_map = dict(db.execute(text("SELECT code, id FROM shelves")).all())
    return cat_map, shelf_map


def execute_catalog_import(
    db: Session,
    *,
    file_name: str,
    data: bytes,
    uploaded_by: int,
    create_copies: bool = True,
    allow_duplicate_batch: bool = False,
) -> dict:
    sha256 = hashlib.sha256(data).hexdigest()
    existing_batch = db.execute(
        text("SELECT id, file_name, sha256, status, uploaded_at FROM import_batches WHERE sha256 = :sha"),
        {"sha": sha256},
    ).mappings().first()
    if existing_batch is not None:
        if not allow_duplicate_batch:
            raise HTTPException(
                409,
                {
                    "code": "duplicate_import_file",
                    "existing_batch_id": existing_batch["id"],
                    "message": f"Tệp '{existing_batch['file_name']}' (cùng SHA-256) đã được nhập trước đó ở lô #{existing_batch['id']}.",
                },
            )
        return get_import_batch_detail(db, existing_batch["id"], include_rows=False)

    parsed_rows, sheet_warnings = parse_import_bytes(file_name, data)
    cat_map, shelf_map = _ensure_reference_data(db)

    batch_row = db.execute(
        text(
            """
            INSERT INTO import_batches (file_name, sha256, storage_key, status, uploaded_by)
            VALUES (:file_name, :sha256, :storage_key, 'processing', :uploaded_by)
            RETURNING id, file_name, sha256, status, uploaded_at
            """
        ),
        {
            "file_name": file_name.strip()[:255],
            "sha256": sha256,
            "storage_key": uuid4(),
            "uploaded_by": uploaded_by,
        },
    ).mappings().one()
    batch_id = batch_row["id"]

    existing_calls: dict[str, int] = dict(db.execute(text("SELECT call_number, id FROM titles")).all())
    publishers_map: dict[str, int] = dict(db.execute(text("SELECT name, id FROM publishers")).all())
    authors_map: dict[str, int] = dict(db.execute(text("SELECT full_name, id FROM authors")).all())

    counts = {"imported": 0, "warning": 0, "skipped": 0, "rejected": 0, "copies_created": 0}
    row_results: list[dict] = []

    for sw in sheet_warnings:
        row_results.append({"row_no": 1, "sheet_name": "WORKBOOK", "status": "warning", "reason": sw})

    for row in parsed_rows:
        if row.reject_reason:
            status = "rejected"
            message = row.reject_reason
            db.execute(
                text(
                    """
                    INSERT INTO import_rows (batch_id, sheet_name, row_no, raw_data, status, message, title_id)
                    VALUES (:bid, :sheet, :rno, CAST(:raw AS jsonb), :status, :msg, NULL)
                    """
                ),
                {
                    "bid": batch_id,
                    "sheet": row.sheet_name,
                    "rno": row.row_no,
                    "raw": json.dumps(row.raw_data, ensure_ascii=False),
                    "status": status,
                    "msg": message,
                },
            )
            counts["rejected"] += 1
            row_results.append({"row_no": row.row_no, "sheet_name": row.sheet_name, "status": status, "reason": message})
            continue

        assert row.call_number is not None and row.title is not None
        if row.call_number in existing_calls:
            status = "skipped"
            message = f"Trùng ký hiệu kho '{row.call_number}' (đã tồn tại ở tài liệu #{existing_calls[row.call_number]}), bỏ qua không ghi đè."
            db.execute(
                text(
                    """
                    INSERT INTO import_rows (batch_id, sheet_name, row_no, raw_data, status, message, title_id)
                    VALUES (:bid, :sheet, :rno, CAST(:raw AS jsonb), :status, :msg, :tid)
                    """
                ),
                {
                    "bid": batch_id,
                    "sheet": row.sheet_name,
                    "rno": row.row_no,
                    "raw": json.dumps(row.raw_data, ensure_ascii=False),
                    "status": status,
                    "msg": message,
                    "tid": existing_calls[row.call_number],
                },
            )
            counts["skipped"] += 1
            row_results.append({"row_no": row.row_no, "sheet_name": row.sheet_name, "status": status, "reason": message})
            continue

        try:
            new_publishers: dict[str, int] = {}
            new_authors: dict[str, int] = {}
            row_copies_created = 0
            with db.begin_nested():
                publisher_id = None
                if row.publisher_name:
                    publisher_id = publishers_map.get(row.publisher_name)
                    if publisher_id is None:
                        publisher_id = db.execute(
                            text(
                                """
                                INSERT INTO publishers (name, normalized_name)
                                VALUES (:name, fn_normalize_vi_text(:name))
                                ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
                                RETURNING id
                                """
                            ),
                            {"name": row.publisher_name},
                        ).scalar_one()
                        new_publishers[row.publisher_name] = publisher_id

                category_id = cat_map.get(row.category_code) if row.category_code else None
                title_id = db.execute(
                    text(
                        """
                        INSERT INTO titles (
                            call_number, title, doc_type, category_id, publisher_id,
                            pub_year, pub_year_raw, language,
                            degree_level, education_system, cohort, survey_org, report_kind,
                            source_sheet, authors_raw, supervisor_raw, publisher_raw, source_metadata
                        )
                        VALUES (
                            :call_number, :title, :doc_type, :category_id, :publisher_id,
                            :pub_year, :pub_year_raw, :language,
                            :degree_level, :education_system, :cohort, :survey_org, :report_kind,
                            :source_sheet, :authors_raw, :supervisor_raw, :publisher_raw, CAST(:source_metadata AS jsonb)
                        )
                        RETURNING id
                        """
                    ),
                    {
                        "call_number": row.call_number,
                        "title": row.title,
                        "doc_type": row.doc_type,
                        "category_id": category_id,
                        "publisher_id": publisher_id,
                        "pub_year": row.pub_year,
                        "pub_year_raw": row.pub_year_raw,
                        "language": row.language,
                        "degree_level": row.degree_level,
                        "education_system": row.education_system,
                        "cohort": row.cohort,
                        "survey_org": row.survey_org,
                        "report_kind": row.report_kind,
                        "source_sheet": row.sheet_name,
                        "authors_raw": row.authors_raw,
                        "supervisor_raw": row.supervisor_raw,
                        "publisher_raw": row.publisher_raw,
                        "source_metadata": json.dumps(row.source_metadata, ensure_ascii=False) if row.source_metadata else None,
                    },
                ).scalar_one()

                # Insert contributors (authors & supervisors)
                for role, names in (("author", row.authors), ("supervisor", row.supervisors)):
                    seen_ids: set[int] = set()
                    order = 0
                    for person in names:
                        author_id = authors_map.get(person) or new_authors.get(person)
                        if author_id is None:
                            author_id = db.execute(
                                text(
                                    """
                                    INSERT INTO authors (full_name, normalized_name)
                                    VALUES (:name, fn_normalize_vi_text(:name))
                                    RETURNING id
                                    """
                                ),
                                {"name": person},
                            ).scalar_one()
                            new_authors[person] = author_id
                        if author_id in seen_ids:
                            continue
                        seen_ids.add(author_id)
                        order += 1
                        db.execute(
                            text(
                                """
                                INSERT INTO title_contributors (title_id, author_id, role, display_order)
                                VALUES (:tid, :aid, :role, :ord)
                                ON CONFLICT (title_id, author_id, role) DO NOTHING
                                """
                            ),
                            {"tid": title_id, "aid": author_id, "role": role, "ord": order},
                        )

                # Quality review flags (title_field_flags)
                for flag_field, flag_note in row.flags.items():
                    db.execute(
                        text(
                            """
                            INSERT INTO title_field_flags (title_id, field_name, flag_type, note, flagged_by)
                            VALUES (:tid, :field, 'needs_review', :note, :uid)
                            ON CONFLICT (title_id, field_name) DO NOTHING
                            """
                        ),
                        {"tid": title_id, "field": flag_field, "note": flag_note, "uid": uploaded_by},
                    )

                # Physical copies according to Spec M3b
                if create_copies:
                    copy_count, circ_type, copy_source, copy_price = _parse_copy_plan(
                        row.doc_type, row.title, row.sheet_name, row.note
                    )
                    if copy_count > 0:
                        shelf_id = shelf_map[_shelf_code_for_row(row.doc_type, row.sheet_name)]
                        for seq in range(1, copy_count + 1):
                            barcode = f"BC-{title_id:05d}-{seq:02d}"
                            db.execute(
                                text(
                                    """
                                    INSERT INTO book_copies (title_id, shelf_id, barcode, source, price, circulation_type, status)
                                    VALUES (:tid, :sid, :barcode, :source, :price, :circ, 'available')
                                    ON CONFLICT (barcode) DO NOTHING
                                    """
                                ),
                                {
                                    "tid": title_id,
                                    "sid": shelf_id,
                                    "barcode": barcode,
                                    "source": copy_source,
                                    "price": copy_price,
                                    "circ": circ_type,
                                },
                            )
                            row_copies_created += 1

                missing = _missing_required_fields(row)
                reason_parts = list(row.warnings)
                if missing:
                    reason_parts.append("Thiếu trường: " + ", ".join(missing))

                status = "warning" if reason_parts else "imported"
                message = "; ".join(reason_parts) if reason_parts else None

                db.execute(
                    text(
                        """
                        INSERT INTO import_rows (batch_id, sheet_name, row_no, raw_data, status, message, title_id)
                        VALUES (:bid, :sheet, :rno, CAST(:raw AS jsonb), :status, :msg, :tid)
                        """
                    ),
                    {
                        "bid": batch_id,
                        "sheet": row.sheet_name,
                        "rno": row.row_no,
                        "raw": json.dumps(row.raw_data, ensure_ascii=False),
                        "status": status,
                        "msg": message,
                        "tid": title_id,
                    },
                )
            publishers_map.update(new_publishers)
            authors_map.update(new_authors)
            counts["copies_created"] += row_copies_created
            existing_calls[row.call_number] = title_id
            counts[status] += 1
            row_results.append({"row_no": row.row_no, "sheet_name": row.sheet_name, "status": status, "reason": message})
        except Exception as exc:
            # Spec M4a: a single bad row must not fail the entire batch.
            status = "rejected"
            message = f"Lỗi ghi dữ liệu: {exc}"
            db.execute(
                text(
                    """
                    INSERT INTO import_rows (batch_id, sheet_name, row_no, raw_data, status, message, title_id)
                    VALUES (:bid, :sheet, :rno, CAST(:raw AS jsonb), :status, :msg, NULL)
                    """
                ),
                {
                    "bid": batch_id,
                    "sheet": row.sheet_name,
                    "rno": row.row_no,
                    "raw": json.dumps(row.raw_data, ensure_ascii=False),
                    "status": status,
                    "msg": message[:500],
                },
            )
            counts["rejected"] += 1
            row_results.append({"row_no": row.row_no, "sheet_name": row.sheet_name, "status": status, "reason": message[:500]})

    db.execute(
        text("UPDATE import_batches SET status = 'completed' WHERE id = :bid"),
        {"bid": batch_id},
    )
    db.commit()

    return {
        "id": batch_id,
        "file_name": batch_row["file_name"],
        "sha256": batch_row["sha256"],
        "status": "completed",
        "uploaded_at": batch_row["uploaded_at"],
        "summary": counts,
        "rows": row_results,
    }


def list_import_batches(db: Session, *, limit: int = 20) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT
                ib.id,
                ib.file_name,
                ib.sha256,
                ib.status,
                ib.uploaded_at,
                COUNT(ir.id) FILTER (WHERE ir.status = 'imported')::INTEGER AS imported,
                COUNT(ir.id) FILTER (WHERE ir.status = 'warning')::INTEGER AS warning,
                COUNT(ir.id) FILTER (WHERE ir.status = 'skipped')::INTEGER AS skipped,
                COUNT(ir.id) FILTER (WHERE ir.status = 'rejected')::INTEGER AS rejected
            FROM import_batches ib
            LEFT JOIN import_rows ir ON ir.batch_id = ib.id
            GROUP BY ib.id
            ORDER BY ib.uploaded_at DESC, ib.id DESC
            LIMIT :limit
            """
        ),
        {"limit": limit},
    ).mappings().all()
    return [
        {
            "id": r["id"],
            "file_name": r["file_name"],
            "sha256": r["sha256"],
            "status": r["status"],
            "uploaded_at": r["uploaded_at"],
            "summary": {
                "imported": r["imported"],
                "warning": r["warning"],
                "skipped": r["skipped"],
                "rejected": r["rejected"],
            },
        }
        for r in rows
    ]


def get_import_batch_detail(db: Session, batch_id: int, *, include_rows: bool = True) -> dict:
    row = db.execute(
        text(
            """
            SELECT
                ib.id,
                ib.file_name,
                ib.sha256,
                ib.status,
                ib.uploaded_at,
                COUNT(ir.id) FILTER (WHERE ir.status = 'imported')::INTEGER AS imported,
                COUNT(ir.id) FILTER (WHERE ir.status = 'warning')::INTEGER AS warning,
                COUNT(ir.id) FILTER (WHERE ir.status = 'skipped')::INTEGER AS skipped,
                COUNT(ir.id) FILTER (WHERE ir.status = 'rejected')::INTEGER AS rejected
            FROM import_batches ib
            LEFT JOIN import_rows ir ON ir.batch_id = ib.id
            WHERE ib.id = :bid
            GROUP BY ib.id
            """
        ),
        {"bid": batch_id},
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Không tìm thấy lô nhập dữ liệu.")

    rows_list: list[dict] = []
    if include_rows:
        ir_rows = db.execute(
            text(
                """
                SELECT row_no, sheet_name, status, message
                FROM import_rows
                WHERE batch_id = :bid
                ORDER BY id
                """
            ),
            {"bid": batch_id},
        ).mappings().all()
        rows_list = [
            {"row_no": r["row_no"], "sheet_name": r["sheet_name"], "status": r["status"], "reason": r["message"]}
            for r in ir_rows
        ]
    return {
        "id": row["id"],
        "file_name": row["file_name"],
        "sha256": row["sha256"],
        "status": row["status"],
        "uploaded_at": row["uploaded_at"],
        "summary": {
            "imported": row["imported"],
            "warning": row["warning"],
            "skipped": row["skipped"],
            "rejected": row["rejected"],
        },
        "rows": rows_list,
    }
