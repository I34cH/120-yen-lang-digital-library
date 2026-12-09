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
