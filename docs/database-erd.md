# Thiết kế Cơ sở dữ liệu (ERD)

> Tài liệu chuẩn hoá schema PostgreSQL 16 cho Hệ thống Quản lý Thư viện Số (**120 YÊN LÃNG**), bám sát [feature-spec.md](./feature-spec.md) và các quyết định đã chốt tại Issue #9 / Issue #24.

---

## 1. Tổng quan kiến trúc dữ liệu

- **Tổng số bảng:** **31 bảng** = **3 bảng hệ thống** (`schema_migrations`, `roles`, `users`) + **28 bảng nghiệp vụ** (M1–M11, L1–L3, S1–S7, B1–B6, Q1).
- **Tổng số View:** **3 Views** (`v_title_availability`, `v_title_quality`, `v_reader_debt`) để tính động số bản còn, điểm đầy đủ biên mục và tổng nợ của bạn đọc, **không lưu cột tính được**.
- **Chuỗi Migration:**
  - `001_init.sql`: Khởi tạo `schema_migrations` và extension `pgcrypto`.
  - `002_title_files.sql`: Bảng tối thiểu `roles`, `users`, `titles`, `title_files`, `title_views` cho M3c.
  - `003_sample_catalog.sql`: Bổ sung `users.account_key` và metadata trích xuất mẫu cho `titles`.
  - `004_core_library_schema.sql`: Mở rộng `users`, `titles`, `title_views`; tạo đủ 25 bảng còn lại, 3 Views, Partial Unique Indexes, Performance Indexes (`unaccent`, `pg_trgm`) và Triggers/Functions vòng đời.
  - `005_pending_reader_nullable_card.sql`: Cho phép `readers.reader_type_id`, `faculty_id`, `card_no` là `NULL` chỉ khi `status = 'pending'` (khớp luồng tự đăng ký M1 và duyệt gán thẻ tại quầy M2), đồng thời thêm unique index không phân biệt hoa/thường `users (lower(email)) WHERE email IS NOT NULL`.
  - `006_reader_debt_per_fine.sql`: Sửa `v_reader_debt.debt_total` tính theo từng phiếu phạt, bỏ phiếu `waived`/`refunded` cùng tiền đã thu của chúng.
- **Quy tắc toàn vẹn xoá:** Mọi khóa ngoại nghiệp vụ dùng `ON DELETE RESTRICT`. Không xoá cứng bản ghi đã phát sinh giao dịch; dùng đóng thẻ (`readers.status = 'closed'`), thanh lý (`book_copies.status = 'withdrawn'`), hoặc xoá mềm (`title_files.deleted_at`).

---

## 2. Sơ đồ ERD theo phân hệ

### Phân hệ A: Tài khoản, Bạn đọc & Chính sách (7 bảng)

```mermaid
erDiagram
    roles ||--o{ users : "assigns"
    users ||--o| readers : "owns_card"
    reader_types ||--o{ readers : "governs"
    faculties ||--o{ readers : "belongs_to"
    readers ||--o{ reader_status_history : "tracks"
    users o|--o{ reader_status_history : "changed_by"

    roles {
        bigint id PK
        text name UK
    }

    users {
        bigint id PK
        bigint role_id FK
        text email UK
        text full_name
        text password_hash
        text account_key UK
        boolean is_active
        boolean must_change_password
        int failed_login_attempts
        timestamptz locked_until
        timestamptz created_at
    }

    faculties {
        bigint id PK
        text code UK
        text name UK
        timestamptz created_at
    }

    reader_types {
        bigint id PK
        text code UK
        text name UK
        int max_items
        int loan_days
        int max_renewals
        int renew_days
        int max_reservations
        int hold_days
        numeric fine_per_day
        numeric lost_fee
        numeric card_fee
        numeric max_debt
        timestamptz updated_at
    }

    readers {
        bigint id PK
        bigint user_id FK,UK
        bigint reader_type_id FK
        bigint faculty_id FK
        text card_no UK
        text student_code UK
        text status
        date card_expiry
        timestamptz locked_until
        timestamptz created_at
    }

    reader_status_history {
        bigint id PK
        bigint reader_id FK
        text from_status
        text to_status
        text action
        text reason
        text old_card_no
        text new_card_no
        bigint changed_by FK
        timestamptz changed_at
    }
```

### Phân hệ B: Danh mục nền, Đầu tài liệu, Bản sao & Tệp số (9 bảng)

```mermaid
erDiagram
    categories ||--o{ titles : "classifies"
    publishers ||--o{ titles : "publishes"
    titles ||--o{ title_contributors : "has"
    authors ||--o{ title_contributors : "contributes"
    titles ||--o{ book_copies : "has_copies"
    shelves ||--o{ book_copies : "locates"
    book_copies ||--o{ copy_status_history : "tracks"
    users ||--o{ copy_status_history : "changed_by"
    titles ||--o{ title_files : "attaches"
    users ||--o{ title_files : "uploaded_by"

    categories {
        bigint id PK
        text code UK
        text name UK
    }

    publishers {
        bigint id PK
        text name UK
        text normalized_name
    }

    authors {
        bigint id PK
        text full_name
        text normalized_name
    }

    shelves {
        bigint id PK
        text code UK
        text location
    }

    titles {
        bigint id PK
        text call_number UK
        text title
        text doc_type
        bigint category_id FK
        bigint publisher_id FK
        int pub_year
        text pub_year_raw
        text isbn
        text language
        text summary
        text degree_level
        text education_system
        text cohort
        text survey_org
        text report_kind
        text source_sheet
        text authors_raw
        text supervisor_raw
        text publisher_raw
        jsonb source_metadata
        timestamptz created_at
    }

    title_contributors {
        bigint title_id PK,FK
        bigint author_id PK,FK
        text role PK
        int display_order
    }

    book_copies {
        bigint id PK
        bigint title_id FK
        bigint shelf_id FK
        text barcode UK
        text source
        numeric price
        text circulation_type
        text status
        timestamptz created_at
    }

    copy_status_history {
        bigint id PK
        bigint copy_id FK
        text from_status
        text to_status
        text reason
        bigint changed_by FK
        timestamptz changed_at
    }

    title_files {
        uuid id PK
        bigint title_id FK
        text kind
        text access_level
        text original_name
        uuid storage_key UK
        text mime
        bigint size
        text sha256
        bigint uploaded_by FK
        timestamptz uploaded_at
        timestamptz deleted_at
    }
```

### Phân hệ C: Lưu thông, Giữ chỗ, Phạt & Thông báo (7 bảng)

```mermaid
erDiagram
    readers ||--o{ loans : "borrows"
    users ||--o{ loans : "processed_by"
    loans ||--o{ loan_items : "contains"
    book_copies ||--o{ loan_items : "lent_in"
    loan_items ||--o{ loan_renewals : "renewed"
    users ||--o{ loan_renewals : "renewed_by"
    readers ||--o{ reservations : "reserves"
    titles ||--o{ reservations : "reserved_for"
    book_copies o|--o{ reservations : "assigned_copy"
    readers ||--o{ fines : "charged"
    loan_items o|--o{ fines : "incurs"
    users o|--o{ fines : "waived_by"
    fines ||--o{ fine_payments : "settled_by"
    users ||--o{ fine_payments : "collected_by"
    readers ||--o{ notifications : "receives"

    loans {
        bigint id PK
        bigint reader_id FK
        bigint staff_id FK
        text loan_type
        timestamptz borrowed_at
    }

    loan_items {
        bigint id PK
        bigint loan_id FK
        bigint copy_id FK
        timestamptz borrowed_at
        timestamptz due_at
        timestamptz returned_at
        text status
        text return_condition
        int renewal_count
    }

    loan_renewals {
        bigint id PK
        bigint loan_item_id FK
        timestamptz old_due_at
        timestamptz new_due_at
        bigint renewed_by FK
        timestamptz renewed_at
    }

    reservations {
        bigint id PK
        bigint reader_id FK
        bigint title_id FK
        bigint assigned_copy_id FK
        text status
        timestamptz requested_at
        timestamptz ready_at
        timestamptz expires_at
    }

    fines {
        bigint id PK
        bigint reader_id FK
        bigint loan_item_id FK
        text type
        numeric amount
        text status
        text waive_reason
        bigint waived_by FK
        timestamptz waived_at
        timestamptz created_at
    }

    fine_payments {
        bigint id PK
        bigint fine_id FK
        text kind
        numeric amount
        text method
        text receipt_no UK
        bigint processed_by FK
        timestamptz paid_at
    }

    notifications {
        bigint id PK
        bigint reader_id FK
        text type
        bigint ref_id
        text message
        boolean is_read
        timestamptz created_at
    }
```

### Phân hệ D: Nhập Excel, Chuẩn hoá, Hành vi & Hệ thống (9 bảng còn lại)

```mermaid
erDiagram
    users ||--o{ import_batches : "uploads"
    import_batches ||--o{ import_rows : "parses"
    titles o|--o{ import_rows : "resolves_to"
    titles ||--o{ title_field_flags : "flagged"
    users ||--o{ title_field_flags : "flagged_by"
    titles o|--o{ catalog_edits : "audited"
    users ||--o{ catalog_edits : "edited_by"
    users o|--o{ catalog_edits : "undone_by"
    readers o|--o{ search_logs : "searches"
    search_logs o|--o{ title_views : "leads_to"
    titles ||--o{ title_views : "viewed"
    users o|--o{ title_views : "viewed_by"
    readers ||--o{ bookmarks : "saves"
    titles ||--o{ bookmarks : "bookmarked_in"
    readers o|--o{ purchase_requests : "requests"
    titles o|--o{ purchase_requests : "linked_title"
    users o|--o{ purchase_requests : "handled_by"

    import_batches {
        bigint id PK
        text file_name
        text sha256 UK
        uuid storage_key UK
        text status
        bigint uploaded_by FK
        timestamptz uploaded_at
    }

    import_rows {
        bigint id PK
        bigint batch_id FK
        text sheet_name
        int row_no
        jsonb raw_data
        text status
        text message
        bigint title_id FK
    }

    title_field_flags {
        bigint title_id PK,FK
        text field_name PK
        text flag_type
        text note
        bigint flagged_by FK
        timestamptz flagged_at
    }

    catalog_edits {
        bigint id PK
        uuid batch_edit_id
        bigint title_id FK
        text entity_type
        bigint entity_id
        text field_name
        text old_value
        text new_value
        bigint edited_by FK
        timestamptz edited_at
        boolean is_undone
        bigint undone_by FK
        timestamptz undone_at
    }

    search_logs {
        bigint id PK
        bigint reader_id FK
        text query_text
        jsonb filters
        int result_count
        timestamptz searched_at
    }

    title_views {
        bigint id PK
        bigint title_id FK
        bigint user_id FK
        bigint search_log_id FK
        text action
        timestamptz viewed_at
    }

    bookmarks {
        bigint reader_id PK,FK
        bigint title_id PK,FK
        timestamptz created_at
    }

    purchase_requests {
        bigint id PK
        bigint reader_id FK
        text source_type
        text requested_title
        text requested_author
        text reason
        int supporter_count
        text status
        text reject_reason
        bigint linked_title_id FK
        bigint handled_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    schema_migrations {
        varchar version PK
        varchar description
        timestamp applied_at
    }
```

---

## 3. Ràng buộc chuẩn hoá, Partial Indexes & Views

### 3.1. Tuân thủ chuẩn hoá 3NF / BCNF
- **1NF:** Tách đa tác giả/GVHD/chủ biên ra `authors` + `title_contributors`; tách bản sao ra `book_copies`; tách giao dịch thu/hoàn tiền ra `fine_payments`. Các cột `authors_raw`, `supervisor_raw`, `publisher_raw` trên `titles` chỉ giữ tạm cho dữ liệu demo `003_sample_catalog.sql` trước khi chạy migration `v1 → v2` tách hoàn toàn từ Excel.
- **2NF:** Mọi bảng khoá ghép (`title_contributors`, `title_field_flags`, `bookmarks`) có thuộc tính không khoá phụ thuộc đầy đủ vào toàn bộ khoá chính.
- **3NF / BCNF:**
  - Tách chính sách mượn/phạt khỏi `readers` sang `reader_types`.
  - Tách định danh đăng nhập (`users`) và thẻ bạn đọc (`readers`, `user_id` UNIQUE FK) để không lặp `full_name`/`email`.
  - Tách bảng danh mục (`categories`, `publishers`, `faculties`, `shelves`).
  - Không lưu các cột tính được (`available_count`, `is_overdue`, `is_expired`, `total_debt`, `created_date`).

### 3.2. Ràng buộc & Partial Unique Indexes trọng yếu

| Đối tượng | Ràng buộc / Index | Mục đích nghiệp vụ |
| --- | --- | --- |
| `loan_items` | `UNIQUE (copy_id) WHERE status = 'borrowed'` | Chống 2 thủ thư mượn trùng bản cuối cùng lúc (`409`) |
| `reservations` | `UNIQUE (reader_id, title_id) WHERE status IN ('waiting', 'ready')` | Chặn một bạn đọc giữ chỗ trùng đầu sách |
| `title_files` | `UNIQUE (sha256) WHERE deleted_at IS NULL` | Một file vật lý không trùng giữa các bản ghi hoạt động (`409`) |
| `title_files` | `UNIQUE (title_id) WHERE kind = 'cover' AND deleted_at IS NULL` | Mỗi đầu tài liệu chỉ có 1 ảnh bìa đang dùng |
| `notifications` | `UNIQUE (reader_id, type, ref_id, ((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date))` | Chạy lại job hằng ngày không sinh thông báo trùng |
| `fines` | `CHECK (type = 'card_fee' OR loan_item_id IS NOT NULL)` và `CHECK (status <> 'waived' OR length(trim(waive_reason)) > 0)` | Đảm bảo miễn phạt phải có lý do; phí làm thẻ không cần `loan_item_id` |
| `titles` | `CHECK (doc_type IN ('dissertation','thesis','graduation_thesis','research_report') OR (degree_level IS NULL AND education_system IS NULL AND cohort IS NULL AND survey_org IS NULL AND report_kind IS NULL))` | Ngăn điền nhầm thuộc tính luận văn/BCKH cho sách thường |
| `readers` | `CHECK (status = 'pending' OR (reader_type_id IS NOT NULL AND faculty_id IS NOT NULL AND card_no IS NOT NULL AND length(trim(card_no)) > 0))` | Cho phép hồ sơ tự đăng ký `pending` chưa có thẻ/khoa/loại bạn đọc; bắt buộc đầy đủ khi duyệt |
| `users` | `UNIQUE (lower(email)) WHERE email IS NOT NULL` | Chống trùng email không phân biệt chữ hoa/thường |

### 3.3. 4 Index hiệu năng & 3 Views
- **Performance Indexes:**
  1. `idx_loan_items_due_at_borrowed`: `(due_at) WHERE status = 'borrowed'` (báo cáo S3 & job thông báo).
  2. `idx_loans_reader_borrowed_at`: `(reader_id, borrowed_at DESC)` (lịch sử mượn & B5).
  3. `idx_titles_title_trgm`: `GIN (fn_normalize_vi_text(title) gin_trgm_ops)` (tra cứu không dấu & kiểm tra trùng tên).
  4. `idx_search_logs_searched_at`: `(searched_at)` (báo cáo hành vi B1, B2, B4).
- **Views:**
  - `v_title_availability`: tính `total`, `lend_total`, `lend_available`, `out_of_service`, `earliest_due_at`, `waiting_count`, `shelves`.
  - `v_title_quality`: tính mảng trường thiếu `missing_fields` và điểm đầy đủ `completeness_score` (0–100%) cho cả 6 `doc_type`, bỏ qua trường đã đánh dấu `unknown` trong `title_field_flags`.
  - `v_reader_debt`: tính tổng nợ còn lại (`debt_total`) của từng `reader_id` = tổng `GREATEST(amount - tổng fine_payments kind = 'payment' của phiếu đó, 0)` trên các phiếu có `status` khác `waived`, `refunded` (migration `006`); bạn đọc chưa có phiếu phạt được `0`.
