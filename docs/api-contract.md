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
| Auth | `POST` | `/api/v1/auth/register` | Tự đăng ký tài khoản bạn đọc (`pending`) | Ready |
| Auth | `POST` | `/api/v1/auth/login` | Đăng nhập (email hoặc mã SV, trả JWT + hồ sơ thẻ) | Ready |
| Auth | `GET` | `/api/v1/auth/me` | Lấy hồ sơ tài khoản hiện tại theo Bearer token | Ready |
| Auth | `POST` | `/api/v1/auth/change-password` | Đổi mật khẩu (yêu cầu mật khẩu hiện tại) | Ready |
| Catalog | `GET` | `/api/v1/documents` | Tìm kiếm / lọc danh sách tài liệu | Ready |
| Documents | `GET` | `/api/v1/documents/{id}` | Xem chi tiết tài liệu | Ready |
| Catalog / M4b | `POST` | `/api/v1/catalog/imports` | Tải tệp Excel/CSV (≤ 5 MB) nhập danh mục + bản sao + cờ kiểm tra | Ready |
| Catalog / M4b | `GET` | `/api/v1/catalog/imports` | Xem lịch sử các lô nhập Excel (`import_batches`) | Ready |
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

> **Trạng thái: Ready (Issue #31 — Đợt 2).** Tìm kiếm không dấu/gần đúng bằng `fn_normalize_vi_text` + `pg_trgm` (`word_similarity`), escape ký tự đặc biệt trong `LIKE`, đọc tình trạng sẵn có từ `v_title_availability`, chỉ ghi `search_logs` khi `q` khác rỗng ở `page = 1`.

### `GET /api/v1/documents/{title_id}/translation` – dịch theo yêu cầu nhan đề và tóm tắt (Issue #80)

> **Trạng thái: Ready (Issue #80).** Công khai (không yêu cầu đăng nhập). Nhận tham số query `target_lang` (`en` hoặc `vi`, mặc định `en`). Trả về `{ title_id, source_lang, target_lang, translated_title, translated_summary, provider }`. Có bộ nhớ đệm LRU trong bộ nhớ tiến trình; hỗ trợ self-hosted LibreTranslate qua `TRANSLATE_API_URL` hoặc dịch vụ dịch công khai dự phòng. Mã lỗi: `404` không tìm thấy tài liệu, `422` ngôn ngữ đích không hợp lệ, `503` dịch vụ dịch tạm gián đoạn.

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
| `page` | số, `1..10000` | Trang, mặc định 1 (chỉ ghi `search_logs` khi `page = 1`) |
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

> **Trạng thái: Ready (Issue #31 — Đợt 2).** Trả đầy đủ metadata (gồm cả `summary`/`abstract` và `education_system`/`program_type` tương thích Frontend), bọc `category_id` thành mảng `categories[]`, loại bản `withdrawn`, ẩn thông tin cá nhân người mượn, trả `download_url` theo route chuẩn M3c và ghi `title_views (action = 'view')`.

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

### `POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `GET /api/v1/auth/me`, `POST /api/v1/auth/change-password` (M1)

> **Trạng thái: Ready (Issue #31 — Đợt 1).** Dùng JWT Bearer token (`Authorization: Bearer <access_token>`, HS256 dùng chung claims `sub/iat/exp/iss/aud` với M3c; mật khẩu băm `bcrypt`).

- **`POST /api/v1/auth/login`**
  - Request: `{ "identifier": "email-hoac-ma-sv", "password": "..." }`
  - Response `200 OK`: `{ "access_token": "<jwt>", "token_type": "bearer", "user": { "id": 1, "email": "...", "full_name": "...", "role": "reader | librarian | admin", "reader_status": "pending | active | locked | closed | null", "student_code": "23001522 | null", "card_no": "DG-... | null", "card_expiry": "2027-06-30 | null", "is_expired": false, "must_change_password": false } }`
  - Lỗi: `401` (sai tài khoản/mật khẩu), `403` (tài khoản bị vô hiệu hoá `is_active = false`), `423` (khoá tạm 15 phút sau 5 lần sai liên tiếp, `detail = { "code": "account_locked", "locked_until": "<ISO>", "message": "..." }`), `422` (thiếu trường), `503` (chưa cấu hình `JWT_SECRET`).
- **`POST /api/v1/auth/register`** *(chỉ tạo tài khoản bạn đọc `role = reader`, `reader_status = pending`, `card_no/reader_type_id/faculty_id = null` theo migration `005`; không tự đăng ký vai trò nhân viên)*
  - Request: `{ "student_code": "23001522", "full_name": "...", "email": "...", "password": "..." }` *(mật khẩu ≥ 8 ký tự, ≤ 72 byte UTF-8)*
  - Response `201 Created`: `{ "user": { "id": 12, "email": "...", "full_name": "...", "role": "reader", "reader_status": "pending", "student_code": "23001522", "card_no": null, "card_expiry": null, "is_expired": false, "must_change_password": false } }`
  - Lỗi: `409` (trùng mã SV hoặc email không phân biệt hoa/thường), `422` (dữ liệu không hợp lệ).
- **`GET /api/v1/auth/me`** *(yêu cầu header `Authorization: Bearer <token>`)*
  - Response `200 OK`: hồ sơ `user` đầy đủ như response `login` (`is_expired` tính động từ `card_expiry < CURRENT_DATE`).
  - Lỗi: `401` (token thiếu, hết hạn, không hợp lệ hoặc tài khoản không hoạt động).
- **`POST /api/v1/auth/change-password`** *(yêu cầu header `Authorization: Bearer <token>`)*
  - Request: `{ "current_password": "...", "new_password": "..." }` *(mật khẩu mới ≥ 8 ký tự, khác mật khẩu cũ)*
  - Response `200 OK`: `{ "message": "Đổi mật khẩu thành công." }` *(đồng thời đặt `must_change_password = false`)*
  - Lỗi: `400` (sai mật khẩu hiện tại), `401` (chưa đăng nhập), `422` (mật khẩu mới không hợp lệ hoặc trùng mật khẩu cũ).

---

### Quầy lưu thông (L1, L2 — M5, M7) & Báo cáo thống kê (S2, S3)

> **Trạng thái:** Quầy lưu thông M5 & Thu phạt M7 (**`Ready` — Issue #51**); Báo cáo S2/S3 (**`Ready` — Issue #55**). Toàn bộ yêu cầu header `Authorization: Bearer <token>` với vai trò `librarian` hoặc `admin` (riêng `waive` yêu cầu `admin`).

- **`GET /api/v1/borrowing/readers/{card_no}` (`Ready` — Issue #51)** — Tra cứu hồ sơ & điều kiện mượn của bạn đọc theo mã thẻ hoặc mã SV (`reader_id`, `full_name`, `card_no`, `student_code`, `reader_type`, `faculty_name`, `card_status`, `card_expiry`, `is_expired`, `overdue_count`, `debt_total`, `max_debt`, `active_loans_count`, `max_items`, `active_loans[]`, `unpaid_fines[]`). Lỗi: `401`, `403`, `404`.
- **`POST /api/v1/borrowing/checkout` (`Ready` — Issue #51, L1 — 1 transaction)** — Request: `{ "card_no": "...", "barcodes": ["BC-001"], "loan_type": "home | in_library" }` (tự bỏ qua barcode lặp trong cùng phiếu). Khoá dòng bạn đọc và các bản sao (`SELECT ... FOR UPDATE` theo `id ASC`). Response `201 Created`: `{ "loan_id": 10, "reader_id": 1, "card_no": "...", "loan_type": "home", "borrowed_at": "...", "due_at": "...", "items": [{ "loan_item_id": 1, "copy_id": 1, "barcode": "BC-001", "title_id": 1, "title": "...", "due_at": "..." }] }`. Lỗi: `401`, `403`, `404`, **`409`** (tranh chấp bản sao cuối cùng vừa bị mượn / đang giữ cho người khác / đã mượn bản cùng đầu sách / bản không ở trạng thái `available`), `422` (thẻ không đủ điều kiện hoặc bản `reference` chọn mượn về).
- **`POST /api/v1/borrowing/return` (`Ready` — Issue #51, L2 — 1 transaction)** — Request: `{ "barcode": "BC-001", "condition": "normal | light_damage | heavy_damage" }`. Tính phạt trễ/hỏng, tạo thông báo `fine_created`, nếu trả `normal` dùng `FOR UPDATE SKIP LOCKED` gán người đầu hàng chờ giữ chỗ (`on_hold`, `ready`, thông báo `hold_ready`). Response `200 OK`: `{ "loan_item_id": 1, "copy_id": 1, "barcode": "...", "title": "...", "returned_at": "...", "return_condition": "normal", "days_late": 0, "fine_amount": 0, "late_fine_amount": 0, "damage_fine_amount": 0, "next_copy_status": "available | on_hold | in_repair | withdrawn", "hold_assigned": false, "assigned_reservation_id": null }`. Lỗi: `401`, `403`, `404`, `409` (bản không có lượt mượn mở / đã trả trước đó).
- **`POST /api/v1/borrowing/loan-items/{item_id}/renew` (`Ready` — Issue #51, 1 transaction)** — Gia hạn 1 lượt mượn đang mở theo quy tắc M5e (ghi `loan_renewals`). Response `200 OK`: `{ "loan_item_id": 1, "old_due_at": "...", "new_due_at": "...", "renewal_count": 1 }`. Lỗi: `401`, `403`, `404`, `409` (quá hạn / đọc tại chỗ / hết lượt / đang có hàng chờ giữ chỗ / vượt hạn thẻ).
- **`POST /api/v1/borrowing/loan-items/{item_id}/report-lost` (`Ready` — Issue #51, 1 transaction)** — Ghi nhận báo mất bản sao đang mượn, chuyển `loan_items` & `book_copies` sang `lost`, sinh phạt `lost` (`price + lost_fee`) và thông báo `fine_created`. Response `200 OK`: `{ "loan_item_id": 1, "copy_id": 1, "barcode": "...", "status": "lost", "fine_id": 5, "fine_amount": 130000 }`. Lỗi: `401`, `403`, `404`, `409`.
- **`POST /api/v1/fines/{fine_id}/payments` (`Ready` — Issue #51, 1 transaction)** — Ghi nhận thu tiền phạt tại quầy (khoá dòng `fines FOR UPDATE`, hỗ trợ thu nhiều lần `unpaid` → `partial` → `paid`, tự sinh `receipt_no` nếu bỏ trống): `{ "amount": 50000, "method": "cash | transfer", "receipt_no": "BL-..." }` (`201 Created`; lỗi `401`, `403`, `404`, `409` nếu thu vượt dư nợ / phiếu đã đóng / trùng số biên lai, `422`).
- **`GET /api/v1/reports/loans-summary` (S2 — `Ready`, Issue #55)** — Query: `year`, `doc_type`, `faculty_id`. Response `200 OK`: `{ "items": [{ "month": "2026-12", "doc_type": "book", "faculty_name": "...", "loan_count": 42 }], "total_loans": 42, "faculties": [{ "id": 1, "name": "..." }] }`.
- **`GET /api/v1/reports/overdue-debt` (S3 — `Ready`, Issue #55)** — Query: `faculty_id`, `min_days_late`, `page`, `page_size`. Response `200 OK`: `{ "items": [{ "loan_item_id": 1, "card_no": "...", "reader_name": "...", "faculty_name": "...", "title": "...", "barcode": "...", "due_at": "2026-12-01", "days_overdue": 8, "reader_debt": 40000 }], "total": 12, "page": 1, "page_size": 10, "faculties": [...] }`.

---

### Đổi mật khẩu (M1), Trang của Bạn đọc (`/tai-khoan`) & Luồng L3 (M4)

> **Trạng thái:** Đổi mật khẩu (M1 — **`Ready`**, Issue #31), Trang của Bạn đọc `/api/v1/reader/*` (**`Ready`**, Issue #52), Nhập Excel L3/M4b (**`Ready`**, Issue #49); riêng chuẩn hoá M4a chờ Issue #53.

- **`POST /api/v1/auth/change-password` (`Ready` — Issue #31)** — `{ "current_password": "...", "new_password": "..." }` (`200 OK` / `400`).
- **Bạn đọc (`/api/v1/reader/*`, chỉ vai trò `reader`, lọc theo `reader_id` từ Bearer token — `Ready`, Issue #52):**
  - `GET /loans` (kèm `is_overdue`, `max_renewals`, `has_waiting_holds`, `can_renew`), `GET /loan-history`, `POST /loan-items/{item_id}/renew` (dùng chung logic M5e).
  - `GET /reservations` (kèm `queue_position`), `POST /reservations` (`201 Created`, khoá `readers` → `titles`), `DELETE /reservations/{reservation_id}` (dùng chung logic M6, tự nhả/gán lại bản `on_hold`).
  - `GET /fines` (`total_debt`, `items[]`, `payments[]`), `GET /bookmarks`, `POST /bookmarks` (`201 Created`, cho phép cả thẻ `pending`), `DELETE /bookmarks/{title_id}` (`204 No Content`).
  - `GET /purchase-requests`, `POST /purchase-requests` (nhận `{ title, author, reason }` hoặc `{ requested_title, requested_author, reason }`; tự gộp trùng theo tên chuẩn hoá trả `200 OK` với `merged: true` hoặc `201 Created`, không lộ danh tính bạn đọc khác).
  - `GET /notifications` (`items[]`, `unread_count`), `POST /notifications/{notification_id}/read`, `POST /notifications/read-all`.
- **Nhập Excel (L3 / M4b — `Ready`, Issue #49 — Thủ thư/Admin):**
  - `POST /api/v1/catalog/imports` (`multipart/form-data`, field `file`, `.xlsx`/`.csv`, `<= 5 MB`): chuẩn hoá dữ liệu theo bảng tên cột đồng nghĩa (8 sheet `LA`, `LV`, `KL`, `KH`, `KY`, `S-TV`, `HN`, `PGS. Vương Đình Quyền`), tạo `titles`/`authors`/`title_contributors`/`publishers`/`categories`/`book_copies`/`title_field_flags` và lưu `import_batches` + `import_rows`. Response `201 Created`: `{ "id": 1, "file_name": "...", "sha256": "...", "status": "completed", "uploaded_at": "...", "summary": { "imported": 0, "warning": 0, "skipped": 0, "rejected": 0, "copies_created": 0 }, "rows": [{ "row_no": 2, "sheet_name": "LA", "status": "imported | warning | skipped | rejected", "reason": null }] }`. Lỗi: `401`, `403` (bạn đọc không được phép), `409` (trùng `sha256` với lô đã nhập), `413` (> 5 MB), `415` (sai định dạng / file hỏng), `422` (file rỗng / tên không hợp lệ).
  - `GET /api/v1/catalog/imports` (query tuỳ chọn `limit`, `1..100`, mặc định `20`): trả `{ "items": [{ "id": 1, "file_name": "...", "sha256": "...", "status": "completed", "uploaded_at": "...", "summary": { "imported": ..., "warning": ..., "skipped": ..., "rejected": ... } }] }`.
- **Chuẩn hoá (M4a — `Ready`, Issue #53):** `GET /api/v1/catalog/quality-queue` (view `v_title_quality`, hỗ trợ lọc `doc_type`, `source_sheet`, `missing_field`, `max_score`, sắp theo lượt mượn+xem giảm dần kèm cảnh báo tự động), `PATCH /api/v1/catalog/batch-update` (1 transaction, trả `batch_edit_id`), `POST /api/v1/catalog/batch-edits/{batch_edit_id}/undo`, `POST /api/v1/catalog/titles/{title_id}/flags` (`unknown` / `needs_review`).

#### Bổ sung M1 & M9 – Trang của tôi, Lịch sử mượn, Giữ chỗ & Danh sách đọc

> **Trạng thái: `Ready`** (M1 trường hồ sơ thẻ & khoá tạm tại Issue #31; toàn bộ 14 endpoint `/api/v1/reader/*` tại Issue #52).

- **Bổ sung trường hồ sơ thẻ ở `POST /api/v1/auth/login` và `GET /api/v1/auth/me` (M1, M2):**
  - `user` bổ sung các trường tuỳ chọn ánh xạ từ `users` và `readers`: `student_code`, `card_no`, `card_expiry` (`YYYY-MM-DD | null`), `is_expired` (boolean tính từ `card_expiry < CURRENT_DATE`), `must_change_password` (boolean).
  - Khi `POST /api/v1/auth/login` bị khoá tạm do nhập sai quá 5 lần liên tiếp (M1), trả `423 Locked` với `detail` (chuỗi hoặc `{ "code": "account_locked", "locked_until": "<ISO>", "message": "..." }`).
- **`GET /api/v1/reader/loan-history` (M9 — Lịch sử mượn đã trả / mất, có phân trang)**
  - Quyền: `reader` (Bearer token; Backend lọc theo `reader_id` lấy từ token).
  - Query: `status` (`returned | lost`, tuỳ chọn; mặc định lấy cả `returned` và `lost`), `page` (số nguyên `>= 1`, mặc định `1`), `page_size` (số nguyên `1..50`, mặc định `10`).
  - Response `200 OK`:
    ```json
    {
      "items": [
        {
          "id": 205,
          "loan_id": 88,
          "title_id": 12,
          "title": "Giáo trình Cơ sở dữ liệu",
          "call_number": "S-TV.014",
          "barcode": "BC-000102",
          "loan_type": "home",
          "borrowed_at": "2026-10-01T08:30:00Z",
          "due_at": "2026-10-15T17:00:00Z",
          "returned_at": "2026-10-14T10:15:00Z",
          "status": "returned",
          "return_condition": "normal",
          "renewal_count": 0
        }
      ],
      "total": 24,
      "page": 1,
      "page_size": 10
    }
    ```
  - Lỗi: `401` (chưa đăng nhập / token hết hạn), `403` (không phải vai trò `reader`), `422` (tham số `status`/`page`/`page_size` không hợp lệ).
- **`POST /api/v1/reader/reservations` (M6, M9 — Đặt giữ chỗ từ trang Chi tiết tài liệu)**
  - Quyền: `reader` có thẻ `readers.status = 'active'` và chưa hết hạn (`card_expiry >= CURRENT_DATE`).
  - Request: `{ "title_id": 12 }`.
  - Response `201 Created`: `{ "id": 41, "title_id": 12, "title": "...", "status": "waiting", "requested_at": "...", "queue_position": 2 }`.
  - Lỗi: `401` (chưa đăng nhập), `403` (không phải `reader`, hoặc thẻ đang `pending` / `locked` / `closed` / hết hạn), `404` (không tìm thấy đầu tài liệu `titles.id`), `409` (đầu tài liệu còn bản `lend` đang `available` trên kệ theo M6.1; hoặc đã có giữ chỗ `waiting`/`ready` cho đầu tài liệu này; hoặc đang mượn một bản của chính đầu tài liệu này), `422` (đã đạt giới hạn `reader_types.max_reservations` hoặc thiếu `title_id`).
- **`POST /api/v1/reader/bookmarks` (M9 — Lưu tài liệu vào danh sách đọc `bookmarks`)**
  - Quyền: `reader` (Bearer token).
  - Request: `{ "title_id": 12 }`.
  - Response `201 Created`: `{ "reader_id": 5, "title_id": 12, "created_at": "..." }`.
  - Lỗi: `401` (chưa đăng nhập), `403` (không phải `reader`), `404` (không tìm thấy `titles.id`), `409` (tài liệu đã có trong danh sách đọc).
- **`POST /api/v1/reader/notifications/read-all` (M8, M9 — Đánh dấu tất cả thông báo đã đọc)**
  - Quyền: `reader` (Bearer token).
  - Response `200 OK`: `{ "updated": 5 }`.
  - Lỗi: `401`, `403`.
- **Mở rộng response `GET /api/v1/reader/fines` (M7, M9 — Nợ phí và lịch sử nộp)**
  - Quyền: `reader` (Bearer token).
  - Response `200 OK`: `{ "total_debt": 25000, "items": [{ "id": 7, "loan_item_id": 205, "title": "...", "type": "late | damaged | lost | card_fee", "amount": 25000, "paid_amount": 0, "remaining_amount": 25000, "status": "unpaid | partial | paid | waived | refunded", "waive_reason": null, "created_at": "..." }], "payments": [{ "id": 3, "fine_id": 7, "kind": "payment | refund", "amount": 25000, "method": "cash | transfer", "receipt_no": "BL-2026-0003", "paid_at": "..." }] }`.
  - Lỗi: `401`, `403`.

---

### Các phân hệ Backoffice còn lại (S1, M2, M3, M6, M7 & Admin M11/M4c)

> **Trạng thái:** M2 (`readers`) và M11 (`admin/staff`, `admin/reader-types`, `admin/audit-logs`) — **`Ready` (Issue #54)**; các nhóm còn lại theo PR riêng tương ứng. Toàn bộ yêu cầu Bearer token với vai trò `librarian` hoặc `admin` (nhóm `/api/v1/admin/*` và miễn phạt chỉ cho `admin`).

- **Tổng quan (S1 — `Ready`, Issue #55):** `GET /api/v1/reports/dashboard` (`active_loans`, `loans_today`, `returns_today`, `overdue_items`, `unpaid_fines_total`, `ready_holds`, `waiting_holds`, `pending_readers`, `new_purchase_requests`, `avg_quality_score`, `incomplete_titles`).
- **Bạn đọc & Thẻ (M2 — `Ready`, Issue #54):** `GET /api/v1/readers`, `POST /api/v1/readers` (tạo tại quầy, trả `temp_password`, ghi `reader_status_history`), `GET /api/v1/readers/{reader_id}` (kèm hành vi B5), `POST /api/v1/readers/{reader_id}/approve`, `POST /api/v1/readers/{reader_id}/renew-card`, `POST /api/v1/readers/{reader_id}/lock` (huỷ giữ chỗ đang mở & trả/chuyển bản `on_hold`; `409` khi thẻ không ở trạng thái `active` hoặc phiếu giữ chỗ đang bị giao dịch khác thay đổi), `POST /api/v1/readers/{reader_id}/unlock`, `POST /api/v1/readers/{reader_id}/reissue-card` (sinh `card_fee` khi `charge_fee=true`), `POST /api/v1/readers/{reader_id}/close` (chặn `409` khi còn sách/nợ hoặc phiếu giữ chỗ đang bị giao dịch khác thay đổi), `POST /api/v1/readers/{reader_id}/reset-password`.
- **Biên mục, Bản sao & Tệp số (M3 — `Ready`, Issue #53):** `POST /api/v1/catalog/titles`, `PATCH /api/v1/catalog/titles/{title_id}`, `DELETE /api/v1/catalog/titles/{title_id}`, `POST /api/v1/catalog/titles/{title_id}/copies`, `PATCH /api/v1/catalog/copies/{copy_id}`, `POST /api/v1/catalog/titles/{title_id}/files` (`multipart/form-data`, `<= 20 MB`, `Ready` từ M3c), `DELETE /api/v1/catalog/titles/{title_id}/files/{file_id}` (xoá mềm), `GET /api/v1/catalog/titles/{title_id}/edits`, `POST /api/v1/catalog/edits/{edit_id}/undo`.
- **Giữ chỗ chờ lấy (M6) & Phiếu phạt (M7) — `Ready` (Issue #51):**
  - `GET /api/v1/reservations` (query `status`, `q`) và `POST /api/v1/reservations/{reservation_id}/{fulfill|expire|cancel}` (`200 OK`, mỗi thao tác 1 transaction; `expire`/`cancel` khi `ready` tự chuyển bản sao cho người kế tiếp bằng `FOR UPDATE SKIP LOCKED` hoặc về `available`; lỗi `401`, `403`, `404`, `409`).
  - `GET /api/v1/fines` (query `status`, `q`), `POST /api/v1/fines/{fine_id}/payments` (`201 Created`), `POST /api/v1/fines/{fine_id}/waive` (`200 OK`, chỉ `admin`, bắt buộc `reason`), `POST /api/v1/fines/{fine_id}/refund` (`200 OK`, body tuỳ chọn `{ "method", "receipt_no" }`, chỉ cho phạt `lost` đã `paid`, tự khôi phục bản sao `lost` về `available` + ghi `copy_status_history`).
- **Quản trị Admin (M11 & M4c):** `GET /api/v1/admin/staff`, `POST /api/v1/admin/staff`, `PATCH /api/v1/admin/staff/{id}/status`; `GET /api/v1/admin/reader-types`, `PATCH /api/v1/admin/reader-types/{id}`; `GET /api/v1/admin/duplicates?entity=authors|publishers|categories`, `POST /api/v1/admin/duplicates/merge`; `GET /api/v1/admin/audit-logs`.

### Bổ sung vận hành Thủ thư (M2, M3, M4, M10 — Pha 2)

> **Trạng thái:** Toàn bộ nhóm Pha 2 đã **`Ready`** — M2 & M10 (Issue #54), M4b Excel Import (Issue #49), M3a–M3d & M4a (Issue #53).

Toàn bộ nhóm dưới đây yêu cầu header `Authorization: Bearer <token>` với vai trò `librarian` hoặc `admin` (kiểm tra bằng dependency ở Backend; `401` nếu chưa đăng nhập, `403` nếu vai trò là `reader`).

#### M2 – Hồ sơ bạn đọc & đặt lại mật khẩu tại quầy (kèm B5) — **`Ready` (Issue #54)**
- **`GET /api/v1/readers/{reader_id}` (`Ready`)** — Xem hồ sơ chi tiết bạn đọc: thông tin thẻ (`card_no`, `student_code`, `status`, `card_expiry`, `locked_until`, `reader_type_id`, `faculty_id`), đang mượn (`active_loans[]`), lịch sử mượn (`loan_history[]`), phiếu phạt (`fines[]`), giữ chỗ (`reservations[]`), lịch sử trạng thái thẻ (`status_history[]` từ `reader_status_history`), và thống kê hành vi B5 (`behavior: { top_categories[], late_count, avg_late_days, total_fines }`). Lỗi: `404`.
- **`POST /api/v1/readers/{reader_id}/reset-password` (`Ready`)** *(M1)* — Thủ thư đặt lại mật khẩu tạm tại quầy (`users.must_change_password = true`, xoá khoá đăng nhập tạm). Response `200 OK`: `{ "reader_id": 1, "temp_password": "..." }`. Lỗi: `404`, `409` (tài khoản đã đóng).

#### M3a, M3b, M3c – Chỉnh sửa tài liệu, vòng đời bản sao & xoá mềm file số — **`Ready` (Issue #53)**
- **`POST /api/v1/catalog/titles` (`Ready`)** — Thêm đầu tài liệu mới (nhận cả `authors[]` + `publisher` theo Frontend lẫn `contributors[]` / `publisher_id` / `category_id`), trả kèm `duplicate_warnings[]` khi tên gần giống (`similarity > 0.8`) + cùng `pub_year`. Lỗi: `409` (trùng `call_number`), `422` (vi phạm `doc_type` / `pub_year`).
- **`PATCH /api/v1/catalog/titles/{title_id}` (`Ready`)** — Sửa metadata đầu tài liệu (`call_number`, `doc_type`, `title`, `category_id`/`category`, `publisher_id`/`publisher`, `pub_year`, `isbn`, `language`, `summary`, tác giả/người đóng góp và nhóm trường luận văn/BCKH `degree_level`, `education_system`, `cohort`, `survey_org`, `report_kind`), ghi từng trường thay đổi vào `catalog_edits`. Lỗi: `404`, `409` (trùng `call_number`), `422` (vi phạm ràng buộc `doc_type` hoặc khoảng `pub_year`).
- **`DELETE /api/v1/catalog/titles/{title_id}` (`Ready`)** — Xoá đầu tài liệu (`204 No Content`) chỉ khi chưa có `book_copies`, chưa có `title_files` hoạt động và chưa có lịch sử giữ chỗ. Lỗi: `404`, `409` (đã có bản sao/tệp số/giữ chỗ).
- **`GET /api/v1/catalog/titles/{title_id}/edits` & `POST /api/v1/catalog/edits/{edit_id}/undo` (`Ready`)** — Xem lịch sử `catalog_edits` và hoàn tác 1 lần sửa trong 1 transaction. Lỗi: `404`, `409` (đã hoàn tác trước đó hoặc xung đột dữ liệu).
- **`POST /api/v1/catalog/titles/{title_id}/copies` (`Ready`)** — Thêm lô `1..100` bản sao trong 1 transaction (hỗ trợ `shelf_code` / `shelf_id`, tự chuẩn hoá `source: "gift"` → `"donation"`, tự sinh mã vạch duy nhất và ghi `copy_status_history`). Response `201 Created`. Lỗi: `404`, `422`.
- **`PATCH /api/v1/catalog/copies/{copy_id}` (`Ready`)** — Đổi trạng thái thủ công theo vòng đời mục 5.1 (`available` → `in_repair`/`lost`/`withdrawn`; `in_repair` → `available`/`on_hold`/`withdrawn`; `lost` → `available`/`withdrawn`), hoặc đổi kệ (`shelf_id`/`shelf_code`), ghi `copy_status_history`. Khi `in_repair → available` trên bản `lend` có hàng chờ giữ chỗ, tự động chuyển `on_hold` cho người đầu hàng và gửi thông báo `hold_ready`. Lỗi: `404`, `409` (chặn đổi tay sang/ra khỏi `on_loan`, `on_hold`, hoặc từ `withdrawn`), `422`.
- **`DELETE /api/v1/catalog/titles/{title_id}/files/{file_id}` (`Ready`)** — Xoá mềm tệp số (`title_files.deleted_at = clock_timestamp()`). Response `204 No Content`. Lỗi: `404`.

#### M3d – Quản lý Danh mục (`categories`, `publishers`, `authors`, `faculties`, `shelves`) — **`Ready` (Issue #53)**
- **`GET /api/v1/catalog/{entity}` (`Ready`)** — Query tuỳ chọn `q`. `entity` thuộc `{categories, publishers, authors, faculties, shelves}`. Response `200 OK`: `{ "items": [{ "id": 1, ..., "usage_count": 12 }] }` (tên cột khớp ERD: `categories(code, name)`, `publishers(name)`, `authors(full_name)`, `faculties(code, name)`, `shelves(code, location)`).
- **`POST /api/v1/catalog/{entity}` (`Ready`)** — Thêm mục mới (`201 Created`). Lỗi: `409` (trùng `code`/`name`), `422`.
- **`PATCH /api/v1/catalog/{entity}/{item_id}` (`Ready`)** — Cập nhật mục (`200 OK`). Lỗi: `404`, `409`, `422`.
- **`DELETE /api/v1/catalog/{entity}/{item_id}` (`Ready`)** — Xoá mục (`204 No Content`) khi chưa có bản ghi tham chiếu (`usage_count = 0`). Nếu đang được dùng → chặn trả `409` với `{ "detail": "...", "usage_count": 12 }` (gợi ý dùng Gộp trùng M4c).

#### M4a, M4b – Hàng đợi chuẩn hoá, sửa hàng loạt, hoàn tác & lịch sử lô nhập Excel — **`Ready` (Issue #49 & #53)**
- **`GET /api/v1/catalog/quality-queue` (`Ready`)** — Đọc `v_title_quality` kèm cảnh báo tự động; lọc theo `doc_type`, `source_sheet`, `missing_field` (tự chuẩn hoá `author` → `authors`), `max_score`; sắp theo lượt mượn + xem giảm dần.
- **`POST /api/v1/catalog/titles/{title_id}/flags` (`Ready`)** — Upsert cờ `unknown` hoặc `needs_review` vào `title_field_flags` (nhận `{ field, flag }` hoặc `{ field_name, flag_type }`).
- **`PATCH /api/v1/catalog/batch-update` (`Ready`)** — Cập nhật hàng loạt tối đa 200 tài liệu trong **1 transaction** (lỗi trên 1 tài liệu như gán `degree_level` cho `book` sẽ rollback toàn lô), cấp chung `batch_edit_id` UUID ghi `catalog_edits`. Response `200 OK`: `{ "batch_edit_id": "..." | null, "updated_count": 5 }` (`batch_edit_id` là `null` khi không có dòng nào thay đổi `updated_count = 0`).
- **`POST /api/v1/catalog/batch-edits/{batch_edit_id}/undo` (`Ready`)** — Hoàn tác toàn bộ chỉnh sửa của một lô sửa hàng loạt theo `catalog_edits.batch_edit_id` trong 1 transaction. Response `200 OK`: `{ "batch_edit_id": "...", "reverted_count": 5 }`. Lỗi: `404`, `409` (lô đã hoàn tác trước đó).
- **`GET /api/v1/catalog/imports` (`Ready`)** — Danh sách các lô `import_batches` gần đây (`id`, `file_name`, `sha256`, `status`, `uploaded_at`, `summary`).

#### M10 – Đề xuất mua sách (`purchase_requests`) — **`Ready` (Issue #54)**
- **`GET /api/v1/purchase-requests` (`Ready`)** — Query: `status` (`new | approved | rejected | ordered | received`), `q`. Response `200 OK`: `{ "items": [{ "id": 1, "reader_id": 5, "reader_name": "...", "source_type": "reader | report_b2 | report_s7", "requested_title": "...", "requested_author": "...", "reason": "...", "supporter_count": 3, "status": "new", "reject_reason": null, "linked_title_id": null, "created_at": "...", "updated_at": "..." }] }`.
- **`POST /api/v1/purchase-requests` (`Ready`)** — Thủ thư tạo đề xuất mới (từ B2/S7 hoặc nhập trực tiếp). Request: `{ "source_type": "report_b2 | report_s7 | reader", "requested_title": "...", "requested_author": "...", "reason": "...", "linked_title_id": 12 }`. Nếu có `linked_title_id`, Backend kiểm tra tồn tại trong `titles` (`404` nếu không có). Nếu trùng tên chuẩn hoá với đề xuất đang mở (`new`/`approved`), Backend tự gộp, tăng `supporter_count` và giữ `COALESCE(linked_title_id, :linked_title_id)`. Response `201 Created` (hoặc `200 OK` với `merged: true` khi gộp). Lỗi: `404`, `422`.
- **`POST /api/v1/purchase-requests/{request_id}/status` (`Ready`)** — Chuyển trạng thái theo vòng đời M10 (`new` → `approved`/`rejected`; `approved` → `ordered`/`rejected`; `ordered` → `received`). Request: `{ "status": "approved | rejected | ordered | received", "reject_reason": "...", "linked_title_id": 12 }`. Khi `rejected` bắt buộc `reject_reason`; khi `received` gắn `linked_title_id` tới `titles`. Đồng thời tạo thông báo `request_updated` (M8) nếu gắn `reader_id`. Lỗi: `404`, `409` (bước chuyển không hợp lệ), `422`.
- **`POST /api/v1/purchase-requests/merge` (`Ready`)** — Gộp các đề xuất trùng đang mở (`new`/`approved`) vào 1 bản giữ lại trong 1 transaction (`FOR UPDATE`), cộng dồn `supporter_count`. Request: `{ "primary_id": 10, "duplicate_ids": [11, 12] }`. Response `200 OK`: `{ "primary_id": 10, "merged_count": 2, "supporter_count": 5 }`. Lỗi: `404`, `409` (đề xuất đã đóng/từ chối), `422`.

---

### Chi tiết Quản trị hệ thống (M11 & M4c)

> **Trạng thái:** Toàn bộ M11 (Issue #54) và M4c (`duplicates`, `duplicates/merge` — Issue #53) đã **`Ready`**.

Quyền: chỉ `admin` (`401` chưa đăng nhập, `403` không phải `admin`).

- **`GET /api/v1/admin/staff` (`Ready`)** — Danh sách tài khoản nhân viên (`users JOIN roles` với `roles.name IN ('librarian', 'admin')`). Response `200 OK`: `{ "items": [{ "id": 1, "full_name": "...", "email": "...", "role": "librarian | admin", "is_active": true, "created_at": "..." }] }`.
- **`POST /api/v1/admin/staff` (`Ready`)** — Tạo tài khoản nhân viên (`role` chỉ nhận `librarian` hoặc `admin`). Lỗi: `409` (email đã tồn tại), `422` (thiếu trường hoặc mật khẩu < 8 ký tự / > 72 byte).
- **`PATCH /api/v1/admin/staff/{staff_id}/status` (`Ready`)** — Request: `{ "is_active": false }`. Khoá dòng các Admin đang hoạt động (`FOR UPDATE`). Lỗi: `404`, `409` (Admin tự khoá chính mình hoặc khoá Admin hoạt động cuối cùng — spec M1).
- **`GET /api/v1/admin/reader-types` (`Ready`)** — Danh sách chính sách từ bảng `reader_types`: `{ "items": [{ "id": 1, "code": "student", "name": "Sinh viên", "max_items": 5, "loan_days": 14, "max_renewals": 2, "renew_days": 7, "max_reservations": 3, "hold_days": 3, "fine_per_day": 5000, "lost_fee": 30000, "card_fee": 20000, "max_debt": 100000, "updated_at": "..." }] }`.
- **`PATCH /api/v1/admin/reader-types/{type_id}` (`Ready`)** — Cập nhật chính sách `reader_types` (chỉ áp dụng cho giao dịch mới, không tính lại hạn trả hay phiếu phạt đã có). Lỗi: `404`, `422` (số lượng/số ngày ≤ 0 hoặc số tiền < 0).
- **`GET /api/v1/admin/duplicates` (`Ready` — Issue #53)** — Query: `entity` (`authors` | `publishers` | `categories`). Dùng `pg_trgm` sau khi bỏ học hàm/tiền tố NXB. Response `200 OK`: `{ "items": [{ "source_id": 10, "source_name": "PGS.TS Vũ Thị Phụng", "source_count": 4, "target_id": 2, "target_name": "Vũ Thị Phụng", "target_count": 18, "similarity": 0.86, "overlap_count": 1, "sample_titles": ["..."] }] }`.
- **`POST /api/v1/admin/duplicates/merge` (`Ready` — Issue #53)** — Chạy trong 1 transaction (khoá 2 bản ghi theo `id ASC` chống deadlock): chuyển tham chiếu từ `source_id` sang `target_id` (tự bỏ dòng trùng `(title_id, author_id, role)`), xoá bản trùng, ghi `catalog_edits`. Request: `{ "entity": "authors | publishers | categories", "source_id": 10, "target_id": 2 }`. Response `200 OK`: `{ "merged_references": 4, "deduplicated_rows": 1 }`. Lỗi: `422` (`source_id == target_id`), `404`, `409`.
- **`GET /api/v1/admin/audit-logs` (`Ready`)** — Xem gộp `catalog_edits`, `copy_status_history`, `reader_status_history`. Query: `q` (người thực hiện / tóm tắt), `source_table` (`catalog_edits` | `copy_status_history` | `reader_status_history`), `date_from` (`YYYY-MM-DD`), `date_to` (`YYYY-MM-DD`). Response `200 OK`: `{ "items": [{ "id": "ce-12", "created_at": "...", "actor_name": "...", "source_table": "catalog_edits | copy_status_history | reader_status_history", "summary": "..." }] }`. Lỗi: `422` (khoảng ngày không hợp lệ).

---

### Chi tiết Báo cáo thống kê mở rộng (Mục 7: S4–S7, B1–B6, Q1 & đề xuất từ B2/S7)

> Trạng thái: **Ready** (Backend triển khai tại Issue #55 cho 14 báo cáo S1–S7, B1–B6, Q1; riêng `POST /api/v1/purchase-requests` thuộc M10 / Issue #54).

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

> **Trạng thái: `Ready` (module M12, Issue #56).** Cho phép cả Khách và Bạn đọc (`optional_user`, gửi kèm Bearer token nếu đã đăng nhập). Không lưu hội thoại vào CSDL; chỉ truy vấn dữ liệu công khai (`reader_types`, `titles`, `authors`, `categories`, `v_title_availability`) và luôn từ chối câu hỏi dữ liệu cá nhân kể cả khi đã đăng nhập. Hỗ trợ cấu hình `CHAT_PROVIDER=local | gemini | openai` qua biến môi trường (`backend/.env.example`, không đưa API key vào code).

- **`POST /api/v1/chat/ask` (`Ready` — Issue #56)**
  - Request: `{ "question": "Gợi ý tài liệu về CSDL", "history": [{ "role": "user | assistant", "content": "..." }], "lang": "vi | en" }` *(tối đa 500 ký tự; cắt 6 lượt hội thoại gần nhất làm ngữ cảnh)*
  - Response `200 OK`: `{ "answer": "...", "sources": [{ "id": 12, "title": "Giáo trình Cơ sở dữ liệu", "call_number": "S-TV.014" }] }` *(`sources` luôn được lọc chặt theo đầu tài liệu có thật trong `titles`; trả `[]` nếu không có kết quả phù hợp)*
  - Lỗi: `422` (câu hỏi rỗng / chỉ khoảng trắng / vượt 500 ký tự / `lang` sai), `429` (giới hạn tần suất sliding-window kèm header `Retry-After`), `503` (dịch vụ AI ngoài thiếu key, quá thời gian chờ hoặc tạm gián đoạn).
