# Thiết kế Cơ sở dữ liệu (ERD)

> Tài liệu này ghi nhận sơ đồ ERD, danh sách bảng, khóa chính/khóa ngoại và ràng buộc dữ liệu của Hệ thống Quản lý Thư viện Số.

## Phạm vi đã triển khai: M3c (Issue #1 trên fork)

Tên bảng nghiệp vụ theo `feature-spec.md` là `titles`, `title_files`, `title_views`.
Migration `002_title_files.sql` tạo các bảng sau; đây chưa phải schema đầy đủ M1–M11.

| Bảng | Cột và ràng buộc |
| --- | --- |
| `roles` | `id` bigint identity PK; `name` unique, CHECK `reader/librarian/admin` |
| `users` | `id` bigint identity PK; `role_id` FK roles; `is_active` boolean. Phần phụ thuộc xác thực tối thiểu, chưa có đăng ký/đăng nhập/mật khẩu |
| `titles` | `id` bigint identity PK; `call_number` unique, không rỗng; `title` không rỗng. Metadata danh mục đầy đủ sẽ thêm bằng migration tiếp theo |
| `title_files` | `id` UUID PK; `title_id` FK titles; `kind` CHECK `cover/full_text/toc/abstract`; `access_level` CHECK `public/member`; `original_name` 1–255 ký tự; `storage_key` UUID unique; `mime`; `size` 1–20 MiB; `sha256` 64 ký tự hex thường; `uploaded_by` FK users; `uploaded_at` timestamptz; `deleted_at` nullable |
| `title_views` | `id` bigint identity PK; `title_id` FK titles; `user_id` FK users nullable cho khách; `action` CHECK `view/download`; `viewed_at` timestamptz. Hiện ghi download; liên kết reader/search bổ sung sau |

Các FK dùng `ON DELETE RESTRICT`. Một file thuộc một đầu tài liệu. SHA-256 duy nhất trong file chưa xoá; **không tạo bản ghi thứ hai để gắn cùng hash sang đầu tài liệu khác**. Khi gặp trùng, API trả file hiện có để người dùng kiểm tra; mô hình nhiều đầu tài liệu dùng chung một file chưa triển khai.

Chỉ mục:

- `title_files_active_sha256`: unique `(sha256) WHERE deleted_at IS NULL`.
- `title_files_active_cover`: unique `(title_id) WHERE kind = 'cover' AND deleted_at IS NULL`.
- `title_files_title_id`: `(title_id) WHERE deleted_at IS NULL`.

Bìa chỉ nhận PNG/JPEG, các loại khác chỉ PDF. Thay bìa khóa dòng `titles FOR UPDATE`, xoá mềm bìa cũ và thêm bìa mới trong một transaction. Object cũ giữ lại để tác vụ dọn/backup sau; chưa có job dọn. `storage_key` là UUID, không phải đường dẫn công khai.

```mermaid
erDiagram
    roles ||--o{ users : role_id
    users ||--o{ title_files : uploaded_by
    titles ||--o{ title_files : title_id
    users o|--o{ title_views : user_id
    titles ||--o{ title_views : title_id
```

## Phần chưa triển khai

Metadata danh mục, tác giả, bản sao, bạn đọc, lưu thông và các bảng còn lại tuân theo mục 8 của `feature-spec.md`; sẽ được thiết kế/migrate theo từng Issue. Không coi danh sách dự kiến là bảng đã tồn tại.

## Bổ sung demo mẫu (migration 003, yêu cầu người dùng 2026-12-10)

Người dùng cho phép dùng PDF mẫu làm nguồn catalog trước khi có Excel. Đây là dữ liệu demo từ PDF AI sinh, không được ghi nhận như đã nhập Excel gốc.

- `titles.doc_type`: nullable, CHECK sáu loại `book/dissertation/thesis/graduation_thesis/proceedings/research_report`.
- `titles.pub_year`: nullable integer, CHECK 1800–2100; bộ trích xuất kiểm tra thêm không vượt năm hiện tại.
- `titles.authors_raw`, `supervisor_raw`, `publisher_raw`: nullable text, giữ nguyên thông tin đọc được, không đoán hoặc tự tách tên dính.
- `titles.source_metadata`: JSONB chứa loại nguồn `sample_pdf`, sheet, filename, SHA-256, trang nguồn, văn bản trang đầu, cảnh báo và cơ quan nguyên văn nếu có. Chưa có bảng tác giả hoặc quan hệ contributor chuẩn hoá.
- `users.account_key`: nullable text unique để nhận diện tài khoản dịch vụ nạp `sample-importer`; không có mật khẩu hoặc endpoint đăng nhập cho tài khoản này.

Catalog import chạy trong một transaction, preflight không ghi đè dòng khác với kết quả trích xuất hiện tại; chỉnh sửa thủ công phải được đối soát. Import file tiếp tục dùng migration 002 và service hiện có.
