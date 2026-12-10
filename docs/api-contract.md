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
| Documents | `POST` | `/api/v1/documents/{title_id}/files` | Upload file số | Implemented; cần DB/Storage/JWT |
| Documents | `GET` | `/api/v1/files/{file_id}/download` | Tải file qua Backend | Implemented; cần DB/Storage |

## Upload file số (M3c, Issue #1 trên fork)

`POST /api/v1/documents/{title_id}/files`, `multipart/form-data`, quyền Thủ thư/Admin.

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

`GET /api/v1/files/{file_id}/download`: khách được tải `public`; `member` cần tài khoản hoạt động đã xác thực. File xoá mềm/không tồn tại trả `404`. Storage lỗi trả `503`. Ghi `title_views.action = download` sau khi lấy được object, trước khi trả response; đây là lượt download được phục vụ, không xác nhận client đã nhận đủ byte.

Response binary có `Content-Disposition: attachment`, tên UTF-8, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`; không chuyển hướng sang storage và không phát presigned URL.

### Môi trường demo local

API cùng contract chạy tại `http://127.0.0.1:8001` với `local/demo.env`: PostgreSQL demo riêng và `STORAGE_BACKEND=local`. File vẫn chỉ tải qua Backend và có kiểm tra public/member. Không thay đổi API/auth hay tự mở file member thành public để nạp demo. Xem `docs/title-files.md` để dựng và nạp lại bộ mẫu.
