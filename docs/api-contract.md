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

- **Tổng quan (S1):** `GET /api/v1/reports/dashboard` (`active_loans`, `loans_today`, `overdue_items`, `unpaid_fines_total`, `ready_holds`, `waiting_holds`, `pending_readers`, `new_purchase_requests`, `avg_quality_score`, `incomplete_titles`).
- **Bạn đọc & Thẻ (M2):** `GET /api/v1/readers`, `POST /api/v1/readers` (tạo tại quầy, trả `temp_password`), `POST /api/v1/readers/{id}/approve`, `POST /api/v1/readers/{id}/renew-card`, `POST /api/v1/readers/{id}/lock`, `POST /api/v1/readers/{id}/unlock`, `POST /api/v1/readers/{id}/reissue-card`, `POST /api/v1/readers/{id}/close`.
- **Biên mục, Bản sao & Tệp số (M3):** `POST /api/v1/catalog/titles`, `POST /api/v1/catalog/titles/{id}/copies`, `POST /api/v1/catalog/titles/{id}/files` (`multipart/form-data`, `<= 20 MB`), `GET /api/v1/catalog/titles/{id}/edits`, `POST /api/v1/catalog/edits/{edit_id}/undo`.
- **Giữ chỗ chờ lấy (M6) & Phiếu phạt (M7):** `GET /api/v1/reservations`, `POST /api/v1/reservations/{id}/{fulfill|expire|cancel}`; `GET /api/v1/fines`, `POST /api/v1/fines/{id}/payments`, `POST /api/v1/fines/{id}/waive` (Admin, bắt buộc `reason`), `POST /api/v1/fines/{id}/refund`.
- **Quản trị Admin (M11 & M4c):** `GET /api/v1/admin/staff`, `POST /api/v1/admin/staff`, `PATCH /api/v1/admin/staff/{id}/status`; `GET /api/v1/admin/reader-types`, `PATCH /api/v1/admin/reader-types/{id}`; `GET /api/v1/admin/duplicates?entity=authors|publishers|categories`, `POST /api/v1/admin/duplicates/merge`; `GET /api/v1/admin/audit-logs`.

---

### Trợ lý hỏi đáp thư viện (Chatbot — Điểm cộng đề cương)

> **Trạng thái: đề xuất từ Frontend (nhánh `feat/fe-chatbot-widget`), chờ Backend duyệt.** Cho phép cả Khách và Bạn đọc (gửi kèm Bearer token nếu đã đăng nhập).

- **`POST /api/v1/chat/ask`**
  - Request: `{ "question": "Gợi ý tài liệu về CSDL", "history": [{ "role": "user | assistant", "content": "..." }], "lang": "vi | en" }`
  - Response `200 OK`: `{ "answer": "...", "sources": [{ "id": 12, "title": "Giáo trình Cơ sở dữ liệu", "call_number": "S-TV.014" }] }`
  - Lỗi: `422` (câu hỏi rỗng hoặc vượt 500 ký tự), `429` (giới hạn tần suất), `503` (dịch vụ AI tạm gián đoạn).
