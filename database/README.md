# Database (PostgreSQL — SQL thuần)

## Cấu trúc

- `migrations/`: Các file SQL thay đổi cấu trúc bảng, đánh số tăng dần (`001_init.sql`, `002_create_users.sql`, ...).
- `seeds/`: Các file SQL nạp dữ liệu mẫu sạch để dev/test local.
- `schema.sql`: Bản tổng hợp schema hiện tại để dễ tra cứu.

## Quy tắc

1. **Không sửa** file migration đã được merge vào `main`. Muốn chỉnh sửa bảng, hãy tạo file migration mới với số thứ tự tiếp theo.
2. Mọi file trong `migrations/` nên viết an toàn (ưu tiên `IF NOT EXISTS` khi phù hợp).
3. Với `docker compose --profile with-db up -d postgres`, PostgreSQL chạy các migration tiến được mount rõ ràng trong `compose.yaml` khi khởi tạo volume lần đầu. **Không mount toàn bộ thư mục migrations** vì chứa cả rollback. Thêm migration mới thì thêm mount tương ứng; DB đã có volume phải chạy migration mới thủ công.

## M3c: file số

- `002_title_files.sql` tạo `title_files`, các bảng phụ thuộc tối thiểu và download log; có rollback riêng, chỉ chạy thủ công khi chấp nhận mất dữ liệu các bảng đó.
- `schema.sql` là entry point psql (`\\ir`) dựng schema từ các migration tiến, chỉ dùng cho DB rỗng: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.sql`. URL psql dùng `postgresql://`, không có `+psycopg`.
- Nạp manifest, test upload và các phụ thuộc: xem [docs/title-files.md](../docs/title-files.md).

## Demo từ PDF mẫu, không cần Excel

Chạy `python -m database.scripts.setup_sample_demo --apply` từ root sau khi bật Docker: tạo DB demo riêng, áp migration tiến còn thiếu, trích catalog PDF, tạo tài khoản dịch vụ nạp và nạp manifest. Cấu hình riêng nằm ở `local/demo.env`, không ghi đè env của dự án. Migration 003 bổ sung metadata nguyên văn và nguồn trích xuất; không tự điền dữ liệu thiếu. File thực nằm ở `local/demo-title-files`; hướng dẫn API và kết quả nạp trong `docs/title-files.md`.

## Schema lõi đầy đủ (Migration 004–006 & Seed nền)

- `004_core_library_schema.sql` (+ `004_core_library_schema_rollback.sql`) mở rộng `users`, `titles`, `title_views` từ `002`/`003` và tạo đủ 28 bảng nghiệp vụ (+ 3 bảng hệ thống), 3 Views (`v_title_availability`, `v_title_quality`, `v_reader_debt`), các Partial Unique Index chống tranh chấp và Triggers vòng đời.
- `005_pending_reader_nullable_card.sql` (+ `005_pending_reader_nullable_card_rollback.sql`) cho phép `readers.card_no`, `readers.reader_type_id`, `readers.faculty_id` nhận `NULL` khi hồ sơ ở trạng thái `pending` (phục vụ tự đăng ký M1) và bắt buộc `NOT NULL` khi thẻ chuyển sang `active`/`locked`/`closed`.
- `006_reader_debt_per_fine.sql` (+ `006_reader_debt_per_fine_rollback.sql`) sửa `v_reader_debt.debt_total`: tính theo từng phiếu phạt chưa `waived`/`refunded` (`GREATEST(amount - đã thu, 0)`), không trừ tiền đã thu của phiếu đã miễn vào phiếu khác.
- `database/seeds/001_sample_data.sql` nạp dữ liệu nền phát triển (`reader_types`, `faculties`, `shelves`, `categories`), không chứa mật khẩu hay dữ liệu cá nhân thật.
- Khi khởi tạo mới bằng `compose.yaml` (`--profile with-db`), `001`–`006` và `001_sample_data.sql` được mount tự động. **Nếu đã có volume Docker cũ từ trước**, áp dụng thủ công các migration còn thiếu — đặc biệt là `005_pending_reader_nullable_card.sql`, `006_reader_debt_per_fine.sql` (cùng `004_core_library_schema.sql` và `seeds/001_sample_data.sql` nếu chưa chạy), ví dụ:
  `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/005_pending_reader_nullable_card.sql`.

## Nạp danh mục thực từ Excel/CSV (M4a/M4b) & nối 120 bộ file mẫu

- Script CLI `database/scripts/import_catalog_excel.py` dùng chung parser với API `POST /api/v1/catalog/imports` (hỗ trợ 8 sheet `LA`, `LV`, `KL`, `KH`, `KY`, `S-TV`, `HN`, `PGS. Vương Đình Quyền` và CSV, giữ nguyên dữ liệu gốc vào `*_raw` / `source_metadata`, gắn cờ `title_field_flags` cho các dòng cần hậu kiểm và tự tạo bản sao vật lý `book_copies`).
- Kiểm tra trước không ghi DB (dry-run):
  `python -m database.scripts.import_catalog_excel --file "local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx"`
- Nạp thật vào PostgreSQL (idempotent theo SHA-256 & `call_number`) và tự động gắn 280 tệp số mẫu của 120 tài liệu khớp `call_number`:
  `python -m database.scripts.import_catalog_excel --file "local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx" --apply --create-service-uploader --with-sample-files`
