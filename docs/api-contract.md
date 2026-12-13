# API Contract (Thống nhất giữa Backend & Frontend)

Base URL local: `http://localhost:8000`

## Quy ước chung

- Prefix API: `/api/v1`
- Format dữ liệu: `application/json` (trừ endpoint upload/download file)
- Kiểm tra hoạt động hệ thống:
  - `GET /health` → `200 OK` `{ "status": "ok", "service": "digital-library-api" }`

## Danh sách Endpoints (Cập nhật theo từng sprint)

| Module | Method | Endpoint | Mô tả | Trạng thái |
| --- | :-: | --- | --- | :-: |
| System | `GET` | `/health` | Kiểm tra server sống | Ready |
| Auth | `POST` | `/api/v1/auth/login` | Đăng nhập | Planned |
| Catalog | `GET` | `/api/v1/documents` | Tìm kiếm / lọc danh sách tài liệu | Planned |
| Documents | `GET` | `/api/v1/documents/{id}` | Xem chi tiết tài liệu | Planned |
| Documents | `POST` | `/api/v1/catalog/titles/{title_id}/files` | Upload file số (route chuẩn; giữ alias cũ `/api/v1/documents/{title_id}/files`) | Ready |
| Documents | `GET` | `/api/v1/documents/{title_id}/files/{file_id}/download` | Tải file qua Backend (route chuẩn; giữ alias cũ `/api/v1/files/{file_id}/download`) | Ready |

## Upload file số (M3c, Issue #1 trên fork & đồng bộ Issue #24)

`POST /api/v1/catalog/titles/{title_id}/files` *(giữ alias cũ `POST /api/v1/documents/{title_id}/files` đánh dấu `deprecated` để tương thích bản demo Issue #22)*, `multipart/form-data`, quyền Thủ thư/Admin.

| Trường | Kiểu | Quy tắc |
| --- | --- | --- |
| `file` | binary | 1–20 MiB (20 × 1024² byte), kiểm tra đuôi, MIME, magic bytes và parser |
| `kind` | string | `cover`, `full_text`, `toc`, `abstract` |
| `access_level` | string optional | `public/member`; mặc định toàn văn `member`, các loại khác `public` |

Bìa chỉ PNG/JPEG. Toàn văn/mục lục/tóm tắt chỉ PDF không mã hoá. PDF scan không có lớp chữ vẫn hợp lệ. Tên gốc bỏ phần thư mục, không cho ký tự điều khiển; object lưu bằng UUID trong bucket riêng.

`201` trả `{id, title_id, kind, access_level, original_name, mime, size, sha256, uploaded_by, uploaded_at}`; không trả storage key hoặc thông tin kết nối. `id` là UUID, `title_id/uploaded_by` là số nguyên, `uploaded_at` là ISO datetime.

| Mã | Ý nghĩa |
| --- | --- |
| `401` | Chưa đăng nhập, token sai/hết hạn, tài khoản không hoạt động |
| `403` | Vai trò Bạn đọc không được upload |
| `404` | Đầu tài liệu không tồn tại |
| `409` | Trùng hash hoặc xung đột ràng buộc |
| `413` | File vượt 20 MiB |
| `415` | Định dạng không khớp/không hỗ trợ, PDF hỏng/mã hoá |
| `422` | Thiếu trường, loại/quyền không hợp lệ, file rỗng/tên sai |
| `503` | JWT chưa cấu hình, storage/metadata chưa sẵn sàng |

Khi trùng hash, `detail = {code: "duplicate_file", existing_file_id, title_id, message}`; không ghi file/dòng mới. Không tự gắn cùng file sang đầu tài liệu khác vì unique hash của spec. Script seed bỏ qua hash đã tồn tại **chỉ khi metadata cùng khớp**.

Thay bìa xoá mềm bìa cũ và thêm mới trong một transaction; khóa đầu tài liệu để serialize hai upload cùng lúc. Ghi object trước metadata; khi ghi DB thất bại, rollback và xoá object mới. Nếu storage cũng lỗi lúc dọn, server ghi log UUID cần xử lý thủ công; không tuyên bố có transaction phân tán giữa S3 và PostgreSQL.

### Xác thực

Bearer JWT HS256, bắt buộc `sub` (chuỗi ID user), `exp`, `iat`, `iss`, `aud`. `JWT_SECRET` phải ít nhất 32 byte; issuer/audience theo env. Vai trò lấy từ `users JOIN roles`, không tin claim `role`. Module đăng nhập/đăng ký chưa triển khai; không có đường bypass bằng header vai trò. Test ký token riêng trong môi trường kiểm thử.

### Download

`GET /api/v1/documents/{title_id}/files/{file_id}/download` *(giữ alias cũ `GET /api/v1/files/{file_id}/download` đánh dấu `deprecated`)*: khách được tải `public`; `member` cần tài khoản hoạt động đã xác thực. Kiểm tra `title_id` khớp với đầu tài liệu của file (khác đầu tài liệu trả `404`). File xoá mềm/không tồn tại trả `404`. Storage lỗi trả `503`. Ghi `title_views.action = download` sau khi lấy được object, trước khi trả response; đây là lượt download được phục vụ, không xác nhận client đã nhận đủ byte.

Response binary có `Content-Disposition: attachment`, tên UTF-8, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`; không chuyển hướng sang storage và không phát presigned URL.

### Môi trường demo local

API cùng contract chạy tại `http://127.0.0.1:8001` với `local/demo.env`: PostgreSQL demo riêng và `STORAGE_BACKEND=local`. File vẫn chỉ tải qua Backend và có kiểm tra public/member. Không thay đổi API/auth hay tự mở file member thành public để nạp demo. Xem `docs/title-files.md` để dựng và nạp lại bộ mẫu.

## Chi tiết endpoint

### `GET /api/v1/documents` – tìm kiếm / lọc danh sách tài liệu (M9)

> **Trạng thái: đề xuất từ Frontend (Issue #7), chờ Backend và CSDL duyệt.** Trang Tra cứu đã gọi endpoint theo đúng mô tả dưới đây. Nếu Backend đổi tên tham số hay tên trường, Frontend chỉ phải sửa `frontend/src/features/catalog/catalogApi.js`, `availability.js` và `docTypes.js`.

Quyền: Khách, Bạn đọc, Thủ thư, Admin (không cần đăng nhập).

**Tham số (query string), tất cả đều tuỳ chọn**

| Tham số | Kiểu | Ý nghĩa |
|---|---|---|
| `q` | chuỗi | Từ khoá: tên, tác giả, ký hiệu kho; tìm gần đúng, không dấu. Rỗng thì trả danh sách và **không ghi** `search_logs` |
| `doc_type` | chuỗi | Một trong 6 giá trị của `titles.doc_type` (xem bảng dưới) |
| `category_id` | số | Lọc theo chủ đề (`categories`). Frontend chưa dùng, chờ có endpoint danh sách chủ đề |
| `year_from`, `year_to` | số (4 chữ số) | Khoảng `pub_year`, tính cả hai đầu |
| `available_only` | `true` | Chỉ lấy tài liệu còn bản `lend` đang `available` |
| `sort` | `relevance` (mặc định) \| `year` \| `loans` | Liên quan nhất / năm mới nhất / mượn nhiều nhất |
| `page` | số, từ 1 | Trang, mặc định 1 |
| `page_size` | số | Số dòng mỗi trang. Frontend gửi 10 |

**Giá trị `doc_type` (đề xuất; spec 8.2 mới ghi "CHECK 6 giá trị", chưa liệt kê mã)**

| Mã | Loại |
|---|---|
| `book` | Sách |
| `dissertation` | Luận án |
| `thesis` | Luận văn |
| `graduation_thesis` | Khoá luận |
| `proceedings` | Kỷ yếu |
| `research_report` | Báo cáo khoa học |

**Response `200 OK`**

```json
{
  "items": [
    {
      "id": 12,
      "doc_type": "thesis",
      "call_number": "LV.01",
      "title": "…",
      "pub_year": 2019,
      "cover_url": null,
      "contributors": [
        { "name": "…", "role": "author" },
        { "name": "…", "role": "supervisor" }
      ],
      "availability": {
        "total": 3,
        "lend_total": 3,
        "lend_available": 0,
        "out_of_service": 0,
        "earliest_due_at": "2026-12-15",
        "waiting_count": 2,
        "shelves": ["B1-11"]
      }
    }
  ],
  "total": 42,
  "page": 1,
  "page_size": 10
}
```

- `contributors[].role`: `author` \| `supervisor` \| `editor` (theo ràng buộc của `title_contributors`).
- `pub_year` có thể là `null`.
- `cover_url`: đường dẫn tải ảnh bìa (file `title_files` loại `cover`, mức `public`, đi qua Backend), hoặc `null` khi tài liệu chưa có bìa. Khi `null`, Frontend tự vẽ bìa thay thế từ loại tài liệu, ký hiệu kho và năm.
- `availability` lấy từ view `v_title_availability`, không lưu cột riêng:

| Trường | Ý nghĩa |
|---|---|
| `total` | Số bản, trừ bản `withdrawn` |
| `lend_total` | Số bản loại `lend`, trừ `withdrawn` |
| `lend_available` | Số bản `lend` đang `available` |
| `out_of_service` | Số bản đang `in_repair` hoặc `lost` |
| `earliest_due_at` | Hạn trả sớm nhất của các bản đang mượn, hoặc `null` |
| `waiting_count` | Số người đang chờ giữ chỗ |
| `shelves` | Mã kệ của các bản đang `available` |

Frontend đổi các số này thành 5 nhãn của spec mục 5.6, xét theo thứ tự: `total = 0` → "Chưa có bản"; `out_of_service = total` → "Tạm không phục vụ"; `lend_available > 0` → "Còn x/y bản"; `lend_total > 0` → "Hết bản" (kèm ngày dự kiến và số người chờ); còn lại → "Chỉ đọc tại chỗ".

**Lỗi**

| Mã | Khi nào |
|---|---|
| `422` | Tham số sai kiểu hoặc ngoài khoảng (ví dụ `year_from` không phải số) |

---

### `GET /api/v1/documents/{id}` – xem chi tiết tài liệu (M3, M9)

> **Trạng thái: đề xuất từ Frontend (nhánh `feat/fe-document-detail`), chờ Backend và CSDL duyệt.** Trang Chi tiết tài liệu (`/tai-lieu/:id`) gọi endpoint theo cấu trúc dưới đây. Nếu Backend đổi tên trường, Frontend chỉ cần chỉnh `frontend/src/features/catalog/documentDetailApi.js` và các component hiển thị trong `frontend/src/features/catalog/`.

Quyền: Khách, Bạn đọc, Thủ thư, Admin (không cần đăng nhập). Dữ liệu cá nhân của người đang mượn sách **không trả về** ở endpoint công khai này (chỉ trả về `due_at`).

**Response `200 OK`**

```json
{
  "id": 12,
  "doc_type": "thesis",
  "call_number": "LV.01",
  "title": "Nghiên cứu tối ưu hoá truy vấn trên cơ sở dữ liệu quan hệ quy mô lớn",
  "pub_year": 2024,
  "pub_year_raw": "2024",
  "publisher": "Khoa Toán - Cơ - Tin học",
  "isbn": null,
  "language": "Tiếng Việt",
  "abstract": "Tóm tắt nội dung tài liệu…",
  "degree_level": "Thạc sĩ",
  "program_type": "Chính quy",
  "cohort": "K28",
  "survey_org": null,
  "cover_url": null,
  "categories": [
    { "id": 3, "name": "Cơ sở dữ liệu" }
  ],
  "contributors": [
    { "name": "Nguyễn Văn A", "role": "author" },
    { "name": "PGS.TS. Trần Văn B", "role": "supervisor" }
  ],
  "availability": {
    "total": 2,
    "lend_total": 0,
    "lend_available": 0,
    "out_of_service": 0,
    "earliest_due_at": null,
    "waiting_count": 0,
    "shelves": ["B1-11"]
  },
  "copies": [
    {
      "id": 101,
      "barcode": "BC-000101",
      "shelf": "B1-11",
      "circulation_type": "reference",
      "status": "available",
      "due_at": null
    }
  ],
  "files": [
    {
      "id": 55,
      "kind": "toc",
      "original_name": "muc-luc.pdf",
      "mime_type": "application/pdf",
      "file_size": 248320,
      "access_level": "public",
      "download_url": "/api/v1/documents/12/files/55/download"
    },
    {
      "id": 56,
      "kind": "full_text",
      "original_name": "toan-van.pdf",
      "mime_type": "application/pdf",
      "file_size": 3401200,
      "access_level": "member",
      "download_url": "/api/v1/documents/12/files/56/download"
    }
  ]
}
```

- `copies[].circulation_type`: `lend` | `reference` (theo M3b).
- `copies[].status`: `available` | `on_loan` | `on_hold` | `in_repair` | `lost` | `withdrawn` (theo mục 5.1; bản `withdrawn` được loại khỏi thống kê sẵn có).
- `files[].kind`: `cover` | `full_text` | `toc` | `abstract` (theo M3c).
- `files[].access_level`: `public` | `member` (theo M3c; `download_url` luôn đi qua Backend để kiểm tra quyền và ghi `title_views`).

**Lỗi**

| Mã | Khi nào |
|---|---|
| `404` | Không tìm thấy đầu tài liệu ứng với `id` |
| `422` | `id` không hợp lệ |

---

### `POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `GET /api/v1/auth/me` (M1)

> **Trạng thái: đề xuất từ Frontend (nhánh `feat/fe-auth-backoffice`), chờ Backend duyệt.** Dùng JWT Bearer token (`Authorization: Bearer <access_token>`).

- **`POST /api/v1/auth/login`**
  - Request: `{ "identifier": "email-hoac-ma-sv", "password": "..." }`
  - Response `200 OK`: `{ "access_token": "<jwt>", "token_type": "bearer", "user": { "id": 1, "email": "...", "full_name": "...", "role": "reader | librarian | admin", "reader_status": "pending | active | locked | closed | null" } }`
  - Lỗi: `401` (sai tài khoản/mật khẩu), `423` (khoá tạm 15 phút sau 5 lần sai liên tiếp), `422` (thiếu trường).
- **`POST /api/v1/auth/register`** *(chỉ tạo tài khoản bạn đọc `role = reader`, `reader_status = pending`; không tự đăng ký vai trò nhân viên)*
  - Request: `{ "student_code": "23001522", "full_name": "...", "email": "...", "password": "..." }`
  - Response `201 Created`: `{ "user": { "id": 12, "email": "...", "full_name": "...", "role": "reader", "reader_status": "pending" } }`
  - Lỗi: `409` (trùng mã SV hoặc email), `422` (dữ liệu không hợp lệ).
- **`GET /api/v1/auth/me`** *(yêu cầu header `Authorization: Bearer <token>`)*
  - Response `200 OK`: `{ "id": 1, "email": "...", "full_name": "...", "role": "reader | librarian | admin", "reader_status": "pending | active | locked | closed | null" }`
  - Lỗi: `401` (token thiếu, hết hạn hoặc không hợp lệ).

---

### Quầy lưu thông (L1, L2 — M5, M7) & Báo cáo thống kê (S2, S3)

> **Trạng thái: đề xuất từ Frontend (nhánh `feat/fe-circulation-reports`), chờ Backend và CSDL duyệt.** Toàn bộ yêu cầu header `Authorization: Bearer <token>` với vai trò `librarian` hoặc `admin`.

- **`GET /api/v1/borrowing/readers/{card_no}`** — Tra cứu hồ sơ & điều kiện mượn của bạn đọc theo mã thẻ hoặc mã SV (`card_status`, `card_expiry`, `is_expired`, `overdue_count`, `debt_total`, `max_debt`, `active_loans_count`, `max_items`, `active_loans[]`, `unpaid_fines[]`). Lỗi: `404`.
- **`POST /api/v1/borrowing/checkout` (L1 — 1 transaction)** — Request: `{ "card_no": "...", "barcodes": ["BC-001"], "loan_type": "home | in_library" }`. Response `201 Created`: `{ "loan_id": 10, "due_at": "2026-12-23", "items": [...] }`. Lỗi: **`409`** (tranh chấp bản sao cuối cùng vừa bị mượn / đang giữ cho người khác / đã mượn bản cùng đầu sách), `422` (thẻ không đủ điều kiện).
- **`POST /api/v1/borrowing/return` (L2 — 1 transaction)** — Request: `{ "barcode": "BC-001", "condition": "normal | light_damage | heavy_damage" }`. Response `200 OK`: `{ "barcode": "...", "title": "...", "returned_at": "...", "days_late": 0, "fine_amount": 0, "next_copy_status": "available | on_hold | in_repair | withdrawn", "hold_assigned": false }`. Lỗi: `404` / `409`.
- **`POST /api/v1/borrowing/loan-items/{id}/renew`** — Gia hạn 1 lượt mượn đang mở (`200 OK` / `409`).
- **`POST /api/v1/borrowing/loan-items/{id}/report-lost`** — Ghi nhận báo mất bản sao đang mượn (`200 OK`).
- **`POST /api/v1/fines/{id}/payments`** — Ghi nhận thu tiền phạt tại quầy: `{ "amount": 50000, "method": "cash | transfer" }` (`201 Created` / `409` nếu thu vượt dư nợ).
- **`GET /api/v1/reports/loans-summary` (S2)** — Query: `year`, `doc_type`, `faculty_id`. Response `200 OK`: `{ "items": [{ "month": "2026-12", "doc_type": "book", "faculty_name": "...", "loan_count": 42 }], "total_loans": 42, "faculties": [{ "id": 1, "name": "..." }] }`.
- **`GET /api/v1/reports/overdue-debt` (S3)** — Query: `faculty_id`, `min_days_late`, `page`, `page_size`. Response `200 OK`: `{ "items": [{ "loan_item_id": 1, "card_no": "...", "reader_name": "...", "faculty_name": "...", "title": "...", "barcode": "...", "due_at": "2026-12-01", "days_overdue": 8, "reader_debt": 40000 }], "total": 12, "page": 1, "page_size": 10, "faculties": [...] }`.

---

### Đổi mật khẩu (M1), Trang của Bạn đọc (`/tai-khoan`) & Luồng L3 (M4)

> **Trạng thái: đề xuất từ Frontend (nhánh `feat/fe-complete-scope`), chờ Backend duyệt.**

- **`POST /api/v1/auth/change-password`** — `{ "current_password": "...", "new_password": "..." }` (`200 OK` / `400`).
- **Bạn đọc (`/api/v1/reader/*`, Bearer token):** `GET /loans`, `POST /loan-items/{id}/renew`, `GET /reservations`, `DELETE /reservations/{id}`, `GET /fines`, `GET /bookmarks`, `DELETE /bookmarks/{title_id}`, `GET /purchase-requests`, `POST /purchase-requests`, `GET /notifications`, `POST /notifications/{id}/read`.
- **Chuẩn hoá & Nhập Excel (L3 — Thủ thư/Admin):** `GET /api/v1/catalog/quality-queue`, `PATCH /api/v1/catalog/batch-update`, `POST /api/v1/catalog/titles/{id}/flags`, `POST /api/v1/catalog/imports` (`multipart/form-data`, field `file`, `<= 5 MB`).

---

### Các phân hệ Backoffice còn lại (S1, M2, M3, M6, M7 & Admin M11/M4c)

> **Trạng thái: đề xuất từ Frontend (nhánh `feat/fe-backoffice-modules`), chờ Backend duyệt.** Toàn bộ yêu cầu Bearer token với vai trò `librarian` hoặc `admin` (nhóm `/api/v1/admin/*` và miễn phạt chỉ cho `admin`).

- **Tổng quan (S1):** `GET /api/v1/reports/dashboard` (`active_loans`, `loans_today`, `returns_today`, `overdue_items`, `unpaid_fines_total`, `ready_holds`, `waiting_holds`, `pending_readers`, `new_purchase_requests`, `avg_quality_score`, `incomplete_titles`).
- **Bạn đọc & Thẻ (M2):** `GET /api/v1/readers`, `POST /api/v1/readers` (tạo tại quầy, trả `temp_password`), `POST /api/v1/readers/{id}/approve`, `POST /api/v1/readers/{id}/renew-card`, `POST /api/v1/readers/{id}/lock`, `POST /api/v1/readers/{id}/unlock`, `POST /api/v1/readers/{id}/reissue-card`, `POST /api/v1/readers/{id}/close`.
- **Biên mục, Bản sao & Tệp số (M3):** `POST /api/v1/catalog/titles`, `POST /api/v1/catalog/titles/{id}/copies`, `POST /api/v1/catalog/titles/{id}/files` (`multipart/form-data`, `<= 20 MB`), `GET /api/v1/catalog/titles/{id}/edits`, `POST /api/v1/catalog/edits/{edit_id}/undo`.
- **Giữ chỗ chờ lấy (M6) & Phiếu phạt (M7):** `GET /api/v1/reservations`, `POST /api/v1/reservations/{id}/{fulfill|expire|cancel}`; `GET /api/v1/fines`, `POST /api/v1/fines/{id}/payments`, `POST /api/v1/fines/{id}/waive` (Admin, bắt buộc `reason`), `POST /api/v1/fines/{id}/refund`.
- **Quản trị Admin (M11 & M4c):** `GET /api/v1/admin/staff`, `POST /api/v1/admin/staff`, `PATCH /api/v1/admin/staff/{id}/status`; `GET /api/v1/admin/reader-types`, `PATCH /api/v1/admin/reader-types/{id}`; `GET /api/v1/admin/duplicates?entity=authors|publishers|categories`, `POST /api/v1/admin/duplicates/merge`; `GET /api/v1/admin/audit-logs`.

---

### Chi tiết Quản trị hệ thống (M11 & M4c)

> Trạng thái: đề xuất từ Frontend (Issue #27), Backend chưa làm.

Quyền: chỉ `admin` (`401` chưa đăng nhập, `403` không phải `admin`).

- **`GET /api/v1/admin/staff`** — Danh sách tài khoản nhân viên (`users JOIN roles` với `roles.name IN ('librarian', 'admin')`). Response `200 OK`: `{ "items": [{ "id": 1, "full_name": "...", "email": "...", "role": "librarian | admin", "is_active": true, "created_at": "..." }] }`.
- **`POST /api/v1/admin/staff`** — Tạo tài khoản nhân viên (`role` chỉ nhận `librarian` hoặc `admin`). Lỗi: `409` (email đã tồn tại), `422` (thiếu trường hoặc mật khẩu < 8 ký tự).
- **`PATCH /api/v1/admin/staff/{id}/status`** — Request: `{ "is_active": false }`. Lỗi: `404`, `409` (Admin tự khoá chính mình hoặc khoá Admin hoạt động cuối cùng — spec M1).
- **`GET /api/v1/admin/reader-types`** — Danh sách chính sách từ bảng `reader_types`: `{ "items": [{ "id": 1, "code": "student", "name": "Sinh viên", "max_items": 5, "loan_days": 14, "max_renewals": 2, "renew_days": 7, "max_reservations": 3, "hold_days": 3, "fine_per_day": 2000, "lost_fee": 50000, "card_fee": 20000, "max_debt": 200000, "updated_at": "..." }] }`.
- **`PATCH /api/v1/admin/reader-types/{id}`** — Cập nhật chính sách `reader_types` (chỉ áp dụng cho giao dịch mới, không tính lại hạn trả hay phiếu phạt đã có). Lỗi: `404`, `422` (số lượng/số ngày ≤ 0 hoặc số tiền < 0).
- **`GET /api/v1/admin/duplicates`** — Query: `entity` (`authors` | `publishers` | `categories`). Response `200 OK`: `{ "items": [{ "source_id": 10, "source_name": "PGS.TS Vũ Thị Phụng", "source_count": 4, "target_id": 2, "target_name": "Vũ Thị Phụng", "target_count": 18, "similarity": 0.86, "overlap_count": 1, "sample_titles": ["..."] }] }`.
- **`POST /api/v1/admin/duplicates/merge`** — Chạy trong 1 transaction: chuyển tham chiếu từ `source_id` sang `target_id` (tự bỏ dòng trùng `(title_id, author_id, role)`), xoá bản trùng, ghi `catalog_edits`. Request: `{ "entity": "authors | publishers | categories", "source_id": 10, "target_id": 2 }`. Response `200 OK`: `{ "merged_references": 4, "deduplicated_rows": 1 }`. Lỗi: `400`/`422` (`source_id == target_id`), `404`, `409`.
- **`GET /api/v1/admin/audit-logs`** — Xem gộp `catalog_edits`, `copy_status_history`, `reader_status_history`. Query: `q` (người thực hiện / tóm tắt), `source_table` (`catalog_edits` | `copy_status_history` | `reader_status_history`), `date_from` (`YYYY-MM-DD`), `date_to` (`YYYY-MM-DD`). Response `200 OK`: `{ "items": [{ "id": "ce-12", "created_at": "...", "actor_name": "...", "source_table": "catalog_edits | copy_status_history | reader_status_history", "summary": "..." }] }`. Lỗi: `422` (khoảng ngày không hợp lệ).

---

### Chi tiết Báo cáo thống kê mở rộng (Mục 7: S4–S7, B1–B6, Q1 & đề xuất từ B2/S7)

> Trạng thái: đề xuất từ Frontend (Issue #27), Backend chưa làm.

Quyền: `librarian` hoặc `admin` (`401` chưa đăng nhập, `403` vai trò `reader` không có quyền). Riêng B5 hiển thị thông tin cá nhân của một bạn đọc; các báo cáo còn lại chỉ trả số tổng hợp.

- **`GET /api/v1/reports/top-titles` (S4 — Top tài liệu mượn nhiều theo từng chủ đề)**
  - Query: `category_id`, `doc_type`, `date_from`, `date_to`, `top_n` (mặc định `5`).
  - Response `200 OK`: `{ "items": [{ "category_id": 1, "category_name": "...", "rank_in_category": 1, "title_id": 12, "call_number": "S-TV.014", "title": "...", "doc_type": "book", "loan_count": 38 }], "categories": [{ "id": 1, "name": "..." }] }`.
  - Lỗi: `422`.
- **`GET /api/v1/reports/inventory-status` (S5 — Tình trạng kho theo trạng thái và kệ)**
  - Query: `shelf_code`, `circulation_type` (`lend` | `reference`).
  - Response `200 OK`: `{ "items": [{ "shelf_id": 1, "shelf_code": "B2-04", "location": "...", "available": 42, "on_loan": 11, "on_hold": 2, "in_repair": 1, "lost": 0, "withdrawn": 3, "total": 59 }], "summary": { "available": 420, "on_loan": 95, "on_hold": 12, "in_repair": 8, "lost": 4, "withdrawn": 15, "total": 554 } }`.
  - Lỗi: `422`.
- **`GET /api/v1/reports/dormant-titles` (S6 — Tài liệu không ai mượn trong N năm, gợi ý thanh lý)**
  - Query: `years` (mặc định `2`), `doc_type`, `category_id`, `page`, `page_size`.
  - Response `200 OK`: `{ "items": [{ "title_id": 45, "call_number": "S-TV.109", "title": "...", "doc_type": "book", "category_name": "...", "pub_year": 2012, "copy_count": 3, "last_borrowed_at": null, "shelves": ["A1-02"] }], "total": 64, "page": 1, "page_size": 10, "categories": [{ "id": 1, "name": "..." }] }`.
  - Lỗi: `422`.
- **`GET /api/v1/reports/high-demand` (S7 — Cầu vượt cung)**
  - Công thức: `(loan_count + waiting_count + view_count) / GREATEST(copy_count, 1)`.
  - Query: `doc_type`, `category_id`, `min_ratio`, `limit` (mặc định `20`).
  - Response `200 OK`: `{ "items": [{ "title_id": 12, "call_number": "LV.01", "title": "...", "doc_type": "thesis", "category_name": "...", "loan_count": 28, "waiting_count": 6, "view_count": 90, "copy_count": 2, "demand_ratio": 62.0 }], "categories": [{ "id": 1, "name": "..." }] }`.
  - Lỗi: `422`.
- **`GET /api/v1/reports/top-keywords` (B1 — Top từ khoá theo tuần/tháng so với kỳ trước, dùng `LAG()`)**
  - Query: `period` (`week` | `month`, mặc định `month`), `limit` (mặc định `20`).
  - Response `200 OK`: `{ "period": "month", "items": [{ "query_text": "cơ sở dữ liệu", "search_count": 84, "prev_count": 60, "delta_pct": 40.0, "avg_results": 12.4 }] }`.
  - Lỗi: `422`.
- **`GET /api/v1/reports/zero-result-keywords` (B2 — Từ khoá tìm không ra kết quả, `search_logs.result_count = 0`)**
  - Query: `date_from`, `date_to`, `min_count` (mặc định `1`), `limit` (mặc định `20`).
  - Response `200 OK`: `{ "items": [{ "query_text": "postgresql 17 tuning", "search_count": 14, "last_searched_at": "...", "has_purchase_request": false }] }`.
  - Lỗi: `422`.
- **`GET /api/v1/reports/category-interest` (B3 — Chủ đề được quan tâm theo khoa / loại bạn đọc)**
  - Gộp `search_logs` + `title_views` + `loan_items` theo `categories`, `faculties`, `reader_types`.
  - Query: `faculty_id`, `reader_type_id`, `date_from`, `date_to`.
  - Response `200 OK`: `{ "items": [{ "category_id": 3, "category_name": "Cơ sở dữ liệu", "faculty_name": "...", "reader_type_name": "Sinh viên", "search_count": 45, "view_count": 120, "loan_count": 38, "total_interactions": 203 }], "faculties": [{ "id": 1, "name": "..." }], "reader_types": [{ "id": 1, "name": "..." }] }`.
  - Lỗi: `422`.
- **`GET /api/v1/reports/peak-hours` (B4 — Giờ cao điểm theo giờ × thứ, `extract(hour/dow)`)**
  - Query: `metric` (`all` | `loans` | `searches`, mặc định `all`), `date_from`, `date_to`.
  - Response `200 OK`: `{ "items": [{ "dow": 1, "hour": 9, "loan_count": 18, "search_count": 64, "total_count": 82 }] }` (`dow`: `0` = Chủ nhật .. `6` = Thứ Bảy; `hour`: `0..23`).
  - Lỗi: `422`.
- **`GET /api/v1/reports/reader-behavior` (B5 — Hồ sơ hành vi một bạn đọc)**
  - Query: `q` (bắt buộc: mã thẻ `card_no`, mã SV `student_code` hoặc `reader_id`).
  - Response `200 OK`: `{ "reader": { "id": 15, "card_no": "TV-00015", "student_code": "23001522", "full_name": "...", "faculty_name": "...", "reader_type_name": "Sinh viên", "status": "active", "card_expiry": "2027-06-30" }, "metrics": { "total_loans": 24, "late_count": 2, "avg_days_late": 3.5, "total_fines": 24000, "debt_total": 10000 }, "top_categories": [{ "rank": 1, "category_name": "Cơ sở dữ liệu", "loan_count": 9 }] }`.
  - Lỗi: `404` (không tìm thấy bạn đọc), `422` (thiếu `q`).
- **`GET /api/v1/reports/reader-segments` (B6 — Phân nhóm bạn đọc bằng CTE + `CASE`)**
  - Query: `faculty_id`, `reader_type_id`.
  - Response `200 OK`: `{ "total_readers": 420, "items": [{ "segment": "active | low_activity | dormant_12m | frequent_late", "reader_count": 180, "share_pct": 42.9, "avg_loans": 8.4, "avg_late_count": 0.2, "total_debt": 120000 }], "faculties": [{ "id": 1, "name": "..." }], "reader_types": [{ "id": 1, "name": "..." }] }`.
  - Lỗi: `422`.
- **`GET /api/v1/reports/data-quality` (Q1 — % đầy đủ từng trường theo loại và sheet nguồn; tiến độ làm sạch theo tuần)**
  - Đọc từ `v_title_quality` và `catalog_edits`.
  - Query: `doc_type`, `source_sheet`, `weeks` (mặc định `8`).
  - Response `200 OK`: `{ "summary": { "total_titles": 3470, "complete_titles": 1890, "incomplete_titles": 1580, "avg_completeness_score": 74.5 }, "by_group": [{ "doc_type": "thesis", "source_sheet": "LV", "title_count": 393, "avg_completeness_score": 78.2, "fields": { "authors": 99.0, "supervisor": 85.4, "publisher": null, "pub_year": 88.0, "degree_level": 84.7, "survey_org": null, "category": 58.0 } }], "weekly_progress": [{ "week_start": "2026-11-30", "edits_count": 142, "titles_improved": 68 }], "source_sheets": ["LA", "LV", "KL", "KH", "KY", "S-TV", "HN", "PGS. Vương Đình Quyền"] }`.
  - Lỗi: `422`.
- **`POST /api/v1/purchase-requests` (M10 — Thủ thư tạo đề xuất mua từ B2 hoặc S7)**
  - Request: `{ "source_type": "report_b2 | report_s7", "requested_title": "...", "requested_author": "...", "reason": "...", "linked_title_id": 12 }`.
  - Response `201 Created`: `{ "id": 9, "status": "new", "supporter_count": 1, "merged": false }`. Lỗi: `422` (thiếu `requested_title` hoặc `source_type` không hợp lệ).

---

### Trợ lý hỏi đáp thư viện (Chatbot — Điểm cộng đề cương)

> **Trạng thái: đề xuất từ Frontend (nhánh `feat/fe-chatbot-widget`), chờ Backend duyệt.** Cho phép cả Khách và Bạn đọc (gửi kèm Bearer token nếu đã đăng nhập).

- **`POST /api/v1/chat/ask`**
  - Request: `{ "question": "Gợi ý tài liệu về CSDL", "history": [{ "role": "user | assistant", "content": "..." }], "lang": "vi | en" }`
  - Response `200 OK`: `{ "answer": "...", "sources": [{ "id": 12, "title": "Giáo trình Cơ sở dữ liệu", "call_number": "S-TV.014" }] }`
  - Lỗi: `422` (câu hỏi rỗng hoặc vượt 500 ký tự), `429` (giới hạn tần suất), `503` (dịch vụ AI tạm gián đoạn).
