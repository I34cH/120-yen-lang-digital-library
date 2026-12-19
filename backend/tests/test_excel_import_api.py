from datetime import datetime
import inspect
from io import BytesIO
from pathlib import Path

import openpyxl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.app.core import security
from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.modules.catalog.excel_importer import MAX_IMPORT_FILE_SIZE, execute_catalog_import
from backend.app.modules.catalog.router import create_catalog_import
from backend.tests.test_core_schema import core_pg_db  # noqa: F401 - pytest fixture
from backend.tests.test_title_files_api import MemoryStorage, SECRET, token
from database.scripts.import_title_files import import_manifest

REAL_EXCEL_PATH = Path("local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx")
SAMPLE_MANIFEST_PATH = Path("sample-files/manifest.csv")


def _build_multisheet_xlsx(extra_lv_row: list | None = None) -> bytes:
    wb = openpyxl.Workbook()

    # 1. LA (with numeric sub-header row 2 and multi-line supervisors)
    ws_la = wb.active
    ws_la.title = "LA"
    ws_la.append(["STT", "Ký hiệu", "Tên tác giả", "Tên luận án", "Người hướng dẫn", "Năm bảo vệ", "Lĩnh vực", "Ngôn ngữ", "Ghi chú"])
    ws_la.append([1, 2, 3, 4, 5, 6, 7, 8, 9])
    ws_la.append([
        1,
        "LA.001",
        "Nguyễn Văn An",
        "Tổ chức tài liệu lưu trữ điện tử tại Việt Nam",
        "PGS.TS. Trần Thị Bình\nTS. Lê Văn Cường",
        2022,
        "LTH",
        "TV",
        None,
    ])

    # 2. LV (normal row, shifted row LV.107, year 2104, TCVN3, short title 'h', leading '.', empty title rejected)
    ws_lv = wb.create_sheet("LV")
    ws_lv.append(["STT", "Ký hiệu", "Tên tác giả", "Tên luận văn", "Người hướng dẫn", "Năm bảo vệ", "Lĩnh vực", "Ngôn ngữ", "Ghi chú"])
    ws_lv.append([1, "LV.001", "Phạm Minh Đức", "Công tác văn thư tại cơ quan nhà nước", "TS. Vũ Hoàng", 2021, "QTVP", "TV", None])
    # Shifted row (col A empty, col B=107, col C=LV.107)
    ws_lv.append([None, 107, "LV.107", "Hoàng Lan Anh", "Nghiên cứu công tác lưu trữ lịch sử", "TS. Ngô Thanh", 2015, "LT", "TV", None])
    # Out-of-range year 2104
    ws_lv.append([159, "LV159", "Đỗ Quốc Bảo", "Quản lý hồ sơ hành chính công", "TS. Lê Minh", 2104, "QTVP", "TV", None])
    # TCVN3 mojibake
    ws_lv.append([38, "LV.38", "Trần Thu Hà", "Bµi tËp §µi ph¸t thanh", "TS. Nguyễn Nam", 2007, "LTH", "TV", None])
    # Single-char corrupted title
    ws_lv.append([176, "LV176", "Lý Hải", "h", "TS. Nguyễn Nam", 2016, "LTH", "TV", None])
    # Leading dot title
    ws_lv.append([385, "LV385", "Bùi Mai", ".Chuyển đổi số công tác lưu trữ", "TS. Lê Minh", 2023, "LTH", "TV", None])
    # Empty title -> rejected
    ws_lv.append([390, "LV390", None, None, None, None, None, None, None])
    if extra_lv_row:
        ws_lv.append(extra_lv_row)

    # 3. KL (Ko có TL -> 0 physical copies)
    ws_kl = wb.create_sheet("KL")
    ws_kl.append(["STT", "Ký hiệu", "Họ và tên SV", "Hệ đào tạo", "Tên khóa luận", "Người hướng dẫn", "Năm bảo vệ", "Lĩnh vực", "Ngôn ngữ", "Ghi chú"])
    ws_kl.append([1, "KL.001", "Nguyễn Thị Hoa", "Chính quy", "Số hóa hồ sơ doanh nghiệp", "ThS. Trần Sơn", 2023, "LTH", "TV", "Ko có TL"])

    # 4. KH (parallel multi-author E-F pairing + Lần 2 in col N)
    ws_kh = wb.create_sheet("KH")
    ws_kh.append([
        "STT", "Ký hiệu", "Thời gian", "Vấn đề", "Họ và tên đệm", "Tên",
        "Tên đề tài", "Hệ", "Khoá", "Cơ quan đơn vị", "Giáo viên hướng dẫn",
        "Loại hình", "Ghi chú", None,
    ])
    ws_kh.append([
        1, "KH.001", 2022, "LTH",
        "Nguyễn Minh\nTrần Gia", "Tú\nHuy",
        "Báo cáo kiến tập tại Trung tâm Lưu trữ quốc gia I",
        "CQ", "K64 LTH", "Trung tâm Lưu trữ quốc gia I", "TS. Đào Quang",
        "Kiến tập", None, None,
    ])
    ws_kh.append([
        2, "KH.002", 2023, "QTVP",
        "Lê Phương", "Thảo",
        "Báo cáo thực tập tốt nghiệp",
        "CQ", "K65 QTVP", "UBND Quận Thanh Xuân", "ThS. Bùi Hằng",
        "Thực tập", None, "Lần 2",
    ])

    # 5. KY (year range 1985-2005 + unnamed col H publisher + event type in col G 'Nhà xuất bản')
    ws_ky = wb.create_sheet("KY")
    ws_ky.append(["STT", "Ký hiệu", "Tên kỷ yếu", "Tác giả", "Năm xuất bản", "Ngôn ngữ", "Nhà xuất bản", None, "Ghi chú"])
    ws_ky.append([
        1,
        "KY.001",
        "Kỷ yếu Hội thảo khoa học 20 năm ngành Lưu trữ học",
        "Khoa Lưu trữ học và QTVP",
        "1985-2005",
        "TV",
        "Hội thảo khoa học",
        "NXB Đại học Quốc gia Hà Nội",
        None,
    ])

    # 6. S-TV (numeric sub-header row 2, 2 cuốn -> 2 lend copies, Từ điển -> reference copy, Excel date 1905-06-24 flagged)
    ws_stv = wb.create_sheet("S-TV")
    ws_stv.append(["STT", "Ký hiệu", "Tên sách", "Tác giả", "NXB", "Năm xuất bản", "Ngôn ngữ", "Ghi chú"])
    ws_stv.append([1, 2, 3, 4, 5, 6, 7, 8])
    ws_stv.append([1, "S.001", "Giáo trình Nghiệp vụ văn phòng", "Nguyễn Văn Hùng", "NXB Chính trị Quốc gia", 2020, "TV", "2 cuốn"])
    ws_stv.append([2, "S.002", "Từ điển Lưu trữ học Việt Nam", "Nhiều tác giả", "NXB Văn hóa Thông tin", 2018, "TV", None])
    ws_stv.append([97, "S.97", "Quản trị hành chính văn phòng", "Lê Văn Tám", "NXB Thống kê", datetime(1905, 6, 24), "TV", None])

    # 7. PGS. Vương Đình Quyền (generated VDQ.001 + source='donation')
    ws_vdq = wb.create_sheet("PGS. Vương Đình Quyền")
    ws_vdq.append(["STT", "Tên sách", "Tác giả", "NXB", "Năm XB", "Ghi chú"])
    ws_vdq.append([1, "Lịch sử nhà nước và pháp luật Việt Nam", "Vương Đình Quyền", "NXB Giáo dục", 2002, None])

    # 8. Unrecognized sheet without title column -> warning without failing batch
    ws_misc = wb.create_sheet("Ghi chú ngoài")
    ws_misc.append(["Cột A", "Cột B"])
    ws_misc.append(["Không liên quan", "123"])

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


@pytest.fixture
def import_client(core_pg_db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(security, "settings", Settings(jwt_secret=SECRET))
    db = core_pg_db

    admin_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'admin-imp@test.local', 'Admin Import' FROM roles WHERE name='admin' RETURNING id"
        )
    ).scalar_one()
    librarian_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'lib-imp@test.local', 'Librarian Import' FROM roles WHERE name='librarian' RETURNING id"
        )
    ).scalar_one()
    reader_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'reader-imp@test.local', 'Reader Import' FROM roles WHERE name='reader' RETURNING id"
        )
    ).scalar_one()
    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield (
            TestClient(app),
            db,
            {
                "admin": token(admin_id),
                "librarian": token(librarian_id),
                "reader": token(reader_id),
                "librarian_id": librarian_id,
            },
        )
    finally:
        app.dependency_overrides.clear()


def test_create_catalog_import_runs_in_threadpool():
    # Blocking SQLAlchemy/openpyxl import must be a sync `def` so FastAPI runs it in the threadpool.
    assert not inspect.iscoroutinefunction(create_catalog_import)


def test_import_rbac_and_file_validation(import_client):
    client, _db, auth = import_client
    xlsx_bytes = _build_multisheet_xlsx()

    # Guest -> 401
    assert client.get("/api/v1/catalog/imports").status_code == 401
    assert client.post(
        "/api/v1/catalog/imports",
        files={"file": ("catalog.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    ).status_code == 401

    # Reader -> 403
    reader_h = {"Authorization": f"Bearer {auth['reader']}"}
    assert client.get("/api/v1/catalog/imports", headers=reader_h).status_code == 403
    assert client.post(
        "/api/v1/catalog/imports",
        headers=reader_h,
        files={"file": ("catalog.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    ).status_code == 403

    lib_h = {"Authorization": f"Bearer {auth['librarian']}"}

    # Empty file -> 422
    res_empty = client.post(
        "/api/v1/catalog/imports",
        headers=lib_h,
        files={"file": ("empty.xlsx", b"", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert res_empty.status_code == 422

    # Unsupported extension -> 415
    res_txt = client.post(
        "/api/v1/catalog/imports",
        headers=lib_h,
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert res_txt.status_code == 415

    # Disguised .xlsx without PK ZIP magic header -> 415
    res_fake = client.post(
        "/api/v1/catalog/imports",
        headers=lib_h,
        files={"file": ("fake.xlsx", b"NOT_A_ZIP_FILE", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert res_fake.status_code == 415

    # Oversize (> 5 MB) -> 413
    res_big = client.post(
        "/api/v1/catalog/imports",
        headers=lib_h,
        files={"file": ("big.xlsx", b"PK" + b"\x00" * MAX_IMPORT_FILE_SIZE, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert res_big.status_code == 413


def test_multisheet_xlsx_import_edge_cases_and_idempotency(import_client):
    client, db, auth = import_client
    lib_h = {"Authorization": f"Bearer {auth['librarian']}"}
    xlsx_bytes = _build_multisheet_xlsx()

    res = client.post(
        "/api/v1/catalog/imports",
        headers=lib_h,
        files={"file": ("danh_muc_khoa.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["status"] == "completed"
    assert body["file_name"] == "danh_muc_khoa.xlsx"
    assert len(body["sha256"]) == 64

    # 16 data rows total across 7 recognized sheets: 15 valid titles (imported + warning), 1 empty rejected
    summary = body["summary"]
    assert summary["imported"] + summary["warning"] == 15
    assert summary["rejected"] == 1
    assert summary["skipped"] == 0
    # Unrecognized sheet warning must be reported in rows without crashing the batch
    assert any(r["sheet_name"] == "WORKBOOK" and "Ghi chú ngoài" in (r["reason"] or "") for r in body["rows"])

    # Verify duplicate exact-file upload -> 409 duplicate_import_file
    dup = client.post(
        "/api/v1/catalog/imports",
        headers=lib_h,
        files={"file": ("danh_muc_khoa.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert dup.status_code == 409
    assert dup.json()["detail"]["code"] == "duplicate_import_file"
    assert dup.json()["detail"]["existing_batch_id"] == body["id"]

    # Verify GET /api/v1/catalog/imports lists the completed batch with matching counts
    lst = client.get("/api/v1/catalog/imports", headers=lib_h)
    assert lst.status_code == 200
    items = lst.json()["items"]
    assert len(items) == 1
    assert items[0]["id"] == body["id"]
    assert items[0]["summary"]["rejected"] == 1
    assert items[0]["summary"]["imported"] + items[0]["summary"]["warning"] == 15

    # Spot-check DB rows for every special transformation
    # 1. LA.001 has 2 supervisors split by newline
    la_sups = db.execute(
        text(
            "SELECT a.full_name FROM title_contributors tc "
            "JOIN authors a ON a.id = tc.author_id "
            "JOIN titles t ON t.id = tc.title_id "
            "WHERE t.call_number = 'LA.001' AND tc.role = 'supervisor' ORDER BY tc.display_order"
        )
    ).scalars().all()
    assert la_sups == ["PGS.TS. Trần Thị Bình", "TS. Lê Văn Cường"]

    # 2. LV.107 shifted row auto-repaired & flagged
    lv107 = db.execute(
        text("SELECT id, title, pub_year FROM titles WHERE call_number = 'LV.107'")
    ).mappings().one()
    assert lv107["title"] == "Nghiên cứu công tác lưu trữ lịch sử"
    assert lv107["pub_year"] == 2015
    lv107_flags = db.execute(
        text("SELECT field_name FROM title_field_flags WHERE title_id = :tid"),
        {"tid": lv107["id"]},
    ).scalars().all()
    assert "title" in lv107_flags

    # 3. LV159 year 2104 -> pub_year NULL, raw preserved, pub_year flagged
    lv159 = db.execute(
        text("SELECT id, pub_year, pub_year_raw FROM titles WHERE call_number = 'LV159'")
    ).mappings().one()
    assert lv159["pub_year"] is None
    assert lv159["pub_year_raw"] == "2104"
    assert db.execute(
        text("SELECT COUNT(*) FROM title_field_flags WHERE title_id = :tid AND field_name = 'pub_year'"),
        {"tid": lv159["id"]},
    ).scalar_one() == 1

    # 4. LV.38 TCVN3, LV176 short title 'h', LV385 leading dot stripped
    lv385 = db.execute(
        text("SELECT id, title FROM titles WHERE call_number = 'LV385'")
    ).mappings().one()
    assert lv385["title"] == "Chuyển đổi số công tác lưu trữ"
    for cn in ("LV.38", "LV176", "LV385"):
        cnt = db.execute(
            text(
                "SELECT COUNT(*) FROM title_field_flags f "
                "JOIN titles t ON t.id = f.title_id WHERE t.call_number = :cn AND f.field_name = 'title'"
            ),
            {"cn": cn},
        ).scalar_one()
        assert cnt == 1, f"Expected title review flag on {cn}"

    # 5. KL.001 with "Ko có TL" -> 0 copies
    kl_copies = db.execute(
        text(
            "SELECT COUNT(*) FROM book_copies bc JOIN titles t ON t.id = bc.title_id "
            "WHERE t.call_number = 'KL.001'"
        )
    ).scalar_one()
    assert kl_copies == 0

    # 6. KH.001 has 2 authors; KH.002 preserves Lần 2 in report_kind
    kh1_authors = db.execute(
        text(
            "SELECT a.full_name FROM title_contributors tc "
            "JOIN authors a ON a.id = tc.author_id "
            "JOIN titles t ON t.id = tc.title_id "
            "WHERE t.call_number = 'KH.001' AND tc.role = 'author' ORDER BY tc.display_order"
        )
    ).scalars().all()
    assert kh1_authors == ["Nguyễn Minh Tú", "Trần Gia Huy"]
    kh2_kind = db.execute(
        text("SELECT report_kind FROM titles WHERE call_number = 'KH.002'")
    ).scalar_one()
    assert kh2_kind == "Thực tập (Lần 2)"

    # 7. KY.001 year range 1985-2005 -> 2005 + unnamed col H publisher + event_type in source_metadata
    ky1 = db.execute(
        text(
            "SELECT t.pub_year, t.pub_year_raw, p.name AS pub_name, t.source_metadata "
            "FROM titles t LEFT JOIN publishers p ON p.id = t.publisher_id "
            "WHERE t.call_number = 'KY.001'"
        )
    ).mappings().one()
    assert ky1["pub_year"] == 2005
    assert ky1["pub_year_raw"] == "1985-2005"
    assert ky1["pub_name"] == "NXB Đại học Quốc gia Hà Nội"
    assert ky1["source_metadata"]["event_type"] == "Hội thảo khoa học"

    # 8. S-TV: S.001 -> 2 lend copies; S.002 (Từ điển) -> 1 reference copy; S.97 Excel date -> pub_year NULL + flagged
    s1_copies = db.execute(
        text(
            "SELECT circulation_type FROM book_copies bc JOIN titles t ON t.id = bc.title_id "
            "WHERE t.call_number = 'S.001'"
        )
    ).scalars().all()
    assert s1_copies == ["lend", "lend"]
    s2_copies = db.execute(
        text(
            "SELECT circulation_type FROM book_copies bc JOIN titles t ON t.id = bc.title_id "
            "WHERE t.call_number = 'S.002'"
        )
    ).scalars().all()
    assert s2_copies == ["reference"]
    s97 = db.execute(
        text("SELECT id, pub_year FROM titles WHERE call_number = 'S.97'")
    ).mappings().one()
    assert s97["pub_year"] is None
    assert db.execute(
        text("SELECT COUNT(*) FROM title_field_flags WHERE title_id = :tid AND field_name = 'pub_year'"),
        {"tid": s97["id"]},
    ).scalar_one() == 1

    # 9. PGS. Vương Đình Quyền -> VDQ.001 with source='donation'
    vdq_source = db.execute(
        text(
            "SELECT bc.source FROM book_copies bc JOIN titles t ON t.id = bc.title_id "
            "WHERE t.call_number = 'VDQ.001'"
        )
    ).scalar_one()
    assert vdq_source == "donation"

    # 10. Public catalog search & v_title_quality reflect imported rows cleanly
    pub_search = client.get("/api/v1/documents", params={"q": "Nghiệp vụ văn phòng"})
    assert pub_search.status_code == 200
    assert any(item["call_number"] == "S.001" for item in pub_search.json()["items"])

    quality_count = db.execute(text("SELECT COUNT(*) FROM v_title_quality")).scalar_one()
    assert quality_count == 15

    # 11. Re-uploading a modified file must SKIP existing call_numbers without overwriting librarian edits
    db.execute(
        text("UPDATE titles SET title = 'Tiêu đề thủ thư đã chuẩn hóa' WHERE call_number = 'LA.001'")
    )
    db.commit()

    xlsx_v2 = _build_multisheet_xlsx(
        extra_lv_row=[391, "LV.NEW.01", "Đinh Quang Vinh", "Luận văn mới bổ sung", "TS. Lê Minh", 2024, "LTH", "TV", None]
    )
    res2 = client.post(
        "/api/v1/catalog/imports",
        headers={"Authorization": f"Bearer {auth['admin']}"},
        files={"file": ("danh_muc_khoa_v2.xlsx", xlsx_v2, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert res2.status_code == 201, res2.text
    s2 = res2.json()["summary"]
    assert s2["skipped"] == 15
    assert s2["imported"] == 1
    assert s2["rejected"] == 1

    # Librarian's manual edit on LA.001 must remain untouched
    preserved = db.execute(text("SELECT title FROM titles WHERE call_number = 'LA.001'")).scalar_one()
    assert preserved == "Tiêu đề thủ thư đã chuẩn hóa"


def test_csv_import_utf8_bom(import_client):
    client, db, auth = import_client
    csv_text = (
        "\ufeffKý hiệu,Tên sách,Tác giả,NXB,Năm xuất bản,Ngôn ngữ,Ghi chú\n"
        "S.CSV.01,Cơ sở dữ liệu phân tán,Nguyễn Bình,NXB Bách Khoa,2024,TV,2 cuốn\n"
        "S.CSV.02,,Trần An,NXB Giáo dục,2023,TV,\n"
    ).encode("utf-8")

    res = client.post(
        "/api/v1/catalog/imports",
        headers={"Authorization": f"Bearer {auth['librarian']}"},
        files={"file": ("bo_sung.csv", csv_text, "text/csv")},
    )
    assert res.status_code == 201, res.text
    summary = res.json()["summary"]
    assert summary["imported"] + summary["warning"] == 1
    assert summary["rejected"] == 1

    copies = db.execute(
        text(
            "SELECT COUNT(*) FROM book_copies bc JOIN titles t ON t.id = bc.title_id "
            "WHERE t.call_number = 'S.CSV.01'"
        )
    ).scalar_one()
    assert copies == 2


def test_real_faculty_workbook_and_sample_files_link(core_pg_db):  # noqa: F811
    """Full PostgreSQL 16 integration check against the real 3,472-row faculty Excel + 280 sample files.

    Skipped automatically in CI environments where git-ignored `local/` or `sample-files/` are absent.
    """
    if not REAL_EXCEL_PATH.exists():
        pytest.skip(f"Real faculty workbook not present at {REAL_EXCEL_PATH}")

    db = core_pg_db
    uploader_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'importer-real@test.local', 'Real Catalog Importer' FROM roles WHERE name='admin' RETURNING id"
        )
    ).scalar_one()
    db.commit()

    excel_bytes = REAL_EXCEL_PATH.read_bytes()
    first = execute_catalog_import(
        db,
        file_name=REAL_EXCEL_PATH.name,
        data=excel_bytes,
        uploaded_by=uploader_id,
        create_copies=True,
        allow_duplicate_batch=False,
    )
    assert first["summary"]["imported"] + first["summary"]["warning"] == 3400
    assert first["summary"]["rejected"] == 72
    assert first["summary"]["skipped"] == 0
    assert first["summary"]["copies_created"] == 3351

    total_titles = db.execute(text("SELECT COUNT(*) FROM titles")).scalar_one()
    total_copies = db.execute(text("SELECT COUNT(*) FROM book_copies")).scalar_one()
    total_flags = db.execute(text("SELECT COUNT(*) FROM title_field_flags")).scalar_one()
    assert total_titles == 3400
    assert total_copies == 3351
    assert total_flags >= 20

    # Idempotent 2nd run with allow_duplicate_batch=True does not insert extra titles
    second = execute_catalog_import(
        db,
        file_name=REAL_EXCEL_PATH.name,
        data=excel_bytes,
        uploaded_by=uploader_id,
        create_copies=True,
        allow_duplicate_batch=True,
    )
    assert second["id"] == first["id"]
    assert db.execute(text("SELECT COUNT(*) FROM titles")).scalar_one() == 3400

    # Link all 280 sample files across all 120 sample titles by exact call_number
    if SAMPLE_MANIFEST_PATH.exists():
        storage = MemoryStorage()
        report = import_manifest(
            db,
            storage,
            SAMPLE_MANIFEST_PATH,
            uploader_id,
            apply=True,
        )
        assert report["validated"] == 280, f"Unexpected sample file import report: {report}"
        assert report["titles"] == 120
        assert report["inserted"] == 280
        assert report["skipped"] == 0
        linked_titles = db.execute(
            text("SELECT COUNT(DISTINCT title_id) FROM title_files WHERE deleted_at IS NULL")
        ).scalar_one()
        assert linked_titles == 120
