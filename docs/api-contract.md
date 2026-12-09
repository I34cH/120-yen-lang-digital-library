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
