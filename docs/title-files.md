# M3c: title_files, manifest và upload

Theo [Issue #1 trên fork](https://github.com/r3ijun/forking-120YL-digital-library/issues/1).

## Trạng thái và phụ thuộc

Đã có migration 002 + rollback, API upload/download, kiểm tra JWT và vai trò từ DB, adapter S3/MinIO, script manifest và test PostgreSQL.

`titles` và `users` mới là phần tối thiểu phục vụ FK, chưa phải catalog/auth đầy đủ. Import danh mục Excel và đăng nhập thuộc task tiếp theo. Không tạo các đầu tài liệu giả trong DB dự án để làm cho manifest chạy qua.

## Chuẩn bị

1. Cài `backend/requirements-dev.txt` cho máy phát triển, `backend/requirements.txt` cho runtime.
2. DB rỗng: chạy migration `001_init.sql`, rồi `002_title_files.sql` bằng psql `-v ON_ERROR_STOP=1`, hoặc PostgreSQL Compose với volume mới. DB đã có 001 thì chỉ chạy 002. Không chạy rollback cùng migration tiến. Không xoá volume cũ để cập nhật schema.
3. Cấu hình `DATABASE_URL`, `JWT_*` và `STORAGE_*` theo env example. `STORAGE_*` khớp quy trình VM2 hiện có; storage nằm ở VM3, không mở bucket công khai. Tạo bucket `digital-library-files` trên MinIO trước khi upload; API không tự tạo bucket hay cấp quyền quản trị.
4. Catalog phải chứa các `titles.call_number` đúng như `manifest.ky_hieu`; tài khoản upload phải là user đang hoạt động có role `librarian/admin`.
5. JWT do thành phần xác thực tin cậy cấp, HS256, subject user ID, bắt buộc issuer/audience/iat/exp. Không tự đặt role bằng header. Task này không thêm endpoint cấp token hoặc mật khẩu demo.

Lưu ý proxy Nginx `/api/` đang bỏ prefix ngoài trước khi chuyển vào Backend: URL trình duyệt qua Nginx là `/api/api/v1/documents/{id}/files`, gọi trực tiếp Backend là `/api/v1/documents/{id}/files`. Đây là quy ước proxy hiện có; chưa đổi routing toàn dự án trong task này. Giới hạn Nginx 21 MiB dành chỗ cho multipart; Backend giới hạn riêng file 20 MiB.

## Nạp manifest

Chạy từ root repo bằng Python trong venv:

```bash
# Chỉ kiểm tra file, không cần PostgreSQL/MinIO
python -m database.scripts.import_title_files --validate-only

# Kiểm tra cả ánh xạ DB, không ghi object/metadata
python -m database.scripts.import_title_files --uploader-id <ID>

# Ghi object UUID vào storage và metadata PostgreSQL
python -m database.scripts.import_title_files --uploader-id <ID> --apply
```

Mặc định đọc `sample-files/manifest.csv`; có thể truyền `--manifest <path>`.
`file_kind` ánh xạ sang `title_files.kind`, `ky_hieu` nối chính xác với `titles.call_number`. Không dùng tên file làm mã: dấu cách/dấu gạch dưới của tên file có thể đã bị thay thế khi sinh bộ mẫu.

Preflight kiểm tra toàn bộ đường dẫn nằm trong thư mục manifest, magic/parser/MIME, hash, size, số trang, quyền, một bìa mỗi đầu tài liệu, FK user và đủ đầu tài liệu trước khi ghi. Không tự nạp thư mục `edge-cases` vì không thuộc manifest chính.

Mỗi file được ghi bằng cùng service upload, transaction riêng; nếu lỗi giữa lô thì các file đã thành công được giữ và lần sau chạy tiếp. Hash đã tồn tại cùng title/kind/access/name được bỏ qua; hash gắn metadata khác thì dừng trước khi ghi. File thay đổi sau preflight bị phát hiện trước lượt ghi của file đó. Không bảo đảm transaction nguyên lô xuyên PostgreSQL/S3.

## Kiểm thử

```bash
# DB kiểm thử phải riêng, không dùng DB sản phẩm; test tạo/xoá schema UUID riêng
TEST_DATABASE_URL=postgresql+psycopg://... python -m pytest backend/tests -q
```

PowerShell: đặt `$env:TEST_DATABASE_URL` trước khi chạy lệnh Python. Khi thiếu URL, các integration test PostgreSQL được skip; CI đã cấu hình PostgreSQL 16 để chạy chúng. Bộ nhị phân sample không commit nên test dành riêng cho 280 file sẽ skip trên CI; test sinh PDF/PNG vẫn kiểm tra API và các ca lỗi cơ bản.

Test round-trip MinIO thật cần thêm `TEST_STORAGE_ENDPOINT`, `TEST_STORAGE_ACCESS_KEY`, `TEST_STORAGE_SECRET_KEY`, `TEST_STORAGE_BUCKET` trỏ tới bucket test đã tồn tại. Chỉ tạo/xoá object UUID riêng trong bucket; không xoá bucket.

Đã kiểm chứng cục bộ trên PostgreSQL 16:

Kết quả 2026-12-09: **40 passed, 1 skipped** (test MinIO thật), 1 cảnh báo deprecation của FastAPI/Starlette TestClient. Frontend `npm test` (1 test), `npm run build`, Python compile và Compose config đều đạt. Chưa chạy full Docker image build/triển khai 3 VM.

- HTTP multipart: staff thành công, khách/reader bị chặn, JWT sai/hết hạn bị chặn.
- Edge-cases: quá 20 MiB → 413; PNG giả PDF/PDF cụt → 415; PDF scan → 201; cặp trùng SHA → 409 ở lượt sau.
- Cover thay thế và hai kết nối upload đồng thời chỉ còn một bìa hoạt động; cùng hash ở hai đầu tài liệu chỉ một lượt thành công.
- Giả lập lỗi storage sau ghi/DB sau insert: rollback metadata, dọn object mới và giữ bìa cũ.
- Nạp 280 file/120 ký hiệu trong **schema test với catalog fixture**, S3 Moto mô phỏng: 280 insert; chạy lại 280 skip; đối chiếu toàn bộ bytes và ký hiệu. Fixture bị xoá khi kết thúc test, không phải danh mục đã nạp vào DB dự án.
- Adapter boto3 round-trip chạy với Moto, chưa chứng minh kết nối MinIO thật. Docker registry từ chối image MinIO trong phiên kiểm thử; test MinIO thật chưa chạy.

## Giới hạn hiện tại

Chưa nạp bộ mẫu vào DB/MinIO dùng cho demo: cần danh mục Excel thật và cấu hình storage/tài khoản upload. Script/job dọn object xoá mềm, API xoá file và chức năng tái dùng file giữa nhiều đầu tài liệu chưa triển khai. Tải file hiện đọc tối đa file hợp lệ 20 MiB vào bộ nhớ; chưa tối ưu streaming. Nếu dọn object sau lỗi DB cũng thất bại, server ghi UUID vào log để xử lý thủ công.
