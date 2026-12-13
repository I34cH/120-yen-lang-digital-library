# M3c: title_files, manifest và upload

Thành viên muốn tự dựng data + API bằng Docker trên máy riêng: xem [docs/member-docker-data.md](member-docker-data.md) (Issue #22). Quy trình bên dưới dùng PostgreSQL Docker và Python trên host; quy trình mới chạy cả bước nạp và API trong container.

Theo [Issue #1 trên fork](https://github.com/r3ijun/forking-120YL-digital-library/issues/1).

## Trạng thái và phụ thuộc

Đã có migration 002/003 + rollback, API upload/download, kiểm tra JWT và vai trò từ DB, adapter S3/MinIO hoặc local demo, script catalog/manifest và test PostgreSQL. Bộ demo local đã nạp hoàn tất theo phần cuối tài liệu.

`titles` có metadata trích từ PDF mẫu và provenance, chưa phải catalog/auth đầy đủ. Import danh mục Excel, chuẩn hoá quan hệ tác giả và đăng nhập thuộc task tiếp theo. Không dùng các đầu tài liệu placeholder để làm cho manifest chạy qua.

## Chuẩn bị

1. Cài `backend/requirements-dev.txt` cho máy phát triển, `backend/requirements.txt` cho runtime.
2. DB rỗng: chạy migration tiến `001_init.sql`, `002_title_files.sql`, `003_sample_catalog.sql` bằng psql `-v ON_ERROR_STOP=1`, hoặc PostgreSQL Compose với volume mới. DB đã có migration thì chỉ chạy phần còn thiếu. Không chạy rollback cùng migration tiến. Không xoá volume cũ để cập nhật schema.
3. Cấu hình `DATABASE_URL`, `JWT_*` và `STORAGE_*` theo env example. `STORAGE_*` khớp quy trình VM2 hiện có; storage nằm ở VM3, không mở bucket công khai. Tạo bucket `digital-library-files` trên MinIO trước khi upload; API không tự tạo bucket hay cấp quyền quản trị.
4. Catalog phải chứa các `titles.call_number` đúng như `manifest.ky_hieu`; tài khoản upload phải là user đang hoạt động có role `librarian/admin`.
5. JWT do thành phần xác thực tin cậy cấp, HS256, subject user ID, bắt buộc issuer/audience/iat/exp. Không tự đặt role bằng header. Task này không thêm endpoint cấp token hoặc mật khẩu demo.

Lưu ý đồng bộ hợp đồng API (Issue #24): route chuẩn theo `docs/api-contract.md` là `POST /api/v1/catalog/titles/{title_id}/files` và `GET /api/v1/documents/{title_id}/files/{file_id}/download` (các route cũ `/api/v1/documents/{title_id}/files` và `/api/v1/files/{file_id}/download` vẫn được giữ dạng alias `deprecated` để tương thích bản demo Issue #22). Lưu ý proxy Nginx `/api/` đang bỏ prefix ngoài trước khi chuyển vào Backend: URL trình duyệt qua Nginx là `/api/api/v1/...`, gọi trực tiếp Backend là `/api/v1/...`. Giới hạn Nginx 21 MiB dành chỗ cho multipart; Backend giới hạn riêng file 20 MiB.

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

Tại thời điểm triển khai ban đầu chưa có DB/MinIO demo; bản nạp local hoàn thành ngày 2026-12-10 theo phần dưới. Script/job dọn object xoá mềm, API xoá file và chức năng tái dùng file giữa nhiều đầu tài liệu chưa triển khai. Tải file hiện đọc tối đa file hợp lệ 20 MiB vào bộ nhớ; chưa tối ưu streaming. Nếu dọn object sau lỗi DB cũng thất bại, server ghi UUID vào log để xử lý thủ công.

## Bộ demo local đã nạp (2026-12-10)

Theo yêu cầu người dùng, tạm không phụ thuộc Excel: trích trang đầu PDF mẫu để xây dựng catalog. Không coi nội dung AI mẫu là metadata Excel gốc. Dữ liệu chưa chắc chắn được giữ nguyên văn/cảnh báo; thiếu tác giả/năm giữ NULL, không tự điền.

Đã nạp **120 titles, 280 title_files** vào PostgreSQL 16 riêng tại `127.0.0.1:15433/library_sample_demo`. Thành phần lưu file là **storage local thật**, không phải Moto và chưa phải MinIO. Có 120 cover public, 120 full_text member, 20 toc public, 20 abstract public. Mỗi object mang tên UUID trong `local/demo-title-files`, truy cập qua Backend.

Phân loại: 15 luận án, 25 luận văn, 30 khoá luận, 25 báo cáo khoa học, 10 kỷ yếu và 15 sách. Có 6 dòng thiếu tác giả, 7 dòng thiếu năm. Tên người giữ trong cột raw; chưa tuyên bố đã chuẩn hoá/tách danh sách người.

```powershell
# Từ root repo, dùng venv hiện có; tự sinh credential trong local/demo.env nếu chưa có.
.\backend\.venv\Scripts\python.exe -m database.scripts.setup_sample_demo --apply

# Chạy API riêng cho demo, không đổi backend/.env hay API hiện có ở port 8000.
.\backend\.venv\Scripts\python.exe -m database.scripts.run_sample_demo_api
```

Swagger: `http://127.0.0.1:8001/docs`; health: `http://127.0.0.1:8001/health`. Sau khi tích hợp `upstream/develop`, Frontend đã có trang tra cứu nhưng API danh sách/chi tiết catalog và endpoint login chưa triển khai, nên trang tra cứu chưa lấy được bộ dữ liệu demo. `title_id/file_id` xem từ DB; các endpoint upload/download đã có trong Swagger.

Để mở lại DB sau khi tắt Docker: chạy lại lệnh setup; nó chỉ áp migration chưa có, không xoá volume. Volume tên `library-sample-demo_sample_demo_data`; dừng bằng `docker compose --project-name library-sample-demo --env-file local/demo.env -f compose.demo.yaml stop`. Đừng dùng `down -v` nếu muốn giữ dữ liệu. Backup cần cả PostgreSQL volume, `local/demo-title-files` và file cấu hình local được lưu an toàn; không commit credentials.

`local/sample-catalog.json` chứa metadata và nguồn trích xuất để review. `local/demo-load-result.json` ghi kết quả nạp; `local/demo-http-result.json` ghi kiểm tra HTTP. Các đường dẫn này bị Git ignore. Khi nạp lần đầu: 120 titles + 280 files; lần hai: 0 insert, 120/280 skip, đối chiếu hash đủ 280 objects.

Đã kiểm tra qua API đang chạy thật: tải **160 public + 120 member**, đối chiếu SHA-256 toàn bộ; khách bị chặn ở 120 file member. Upload thật vào demo: oversized 413, PNG giả PDF 415, PDF cụt 415, duplicate_a/b đều 409 vì LA.05 đã nạp; không thêm dòng ngoài 280 file. PDF scan được kiểm tra 201 trong database kiểm thử riêng.

Hồi quy mới: **42 passed, 1 skipped** (MinIO thật), một cảnh báo deprecation TestClient. `STORAGE_BACKEND=local` chỉ dùng development/demo, bị từ chối khi `APP_ENV=production`; mặc định vẫn là `s3`. Bản demo này nằm trên máy local, chưa triển khai máy chủ/3 VM.

### Kết nối và xử lý lỗi không thấy kết quả

PostgreSQL dùng giao thức SQL, không mở địa chỉ DB như URL HTTP trong trình duyệt. Kết nối bằng pgAdmin/DBeaver với host `127.0.0.1`, port `15433`, database `library_sample_demo`, user `library_demo`; mật khẩu lấy từ `DEMO_DB_PASSWORD` trong `local/demo.env`. Docker volume `library-sample-demo_sample_demo_data` lưu dữ liệu bền vững, không có trang web riêng.

Cổng cũ `55433` nằm trong dải Windows dành riêng `55421–55520` tại lần kiểm tra 2026-12-10, khiến Docker báo `bind: An attempt was made to access a socket in a way forbidden by its access permissions`. Demo chuyển sang `15433`, giữ nguyên named volume. Nếu đã có `local/demo.env` từ phiên bản cũ, sửa riêng port trong `DATABASE_URL` từ `55433` thành `15433`, giữ nguyên credentials, rồi chạy lại setup và khởi động lại API. Script setup giữ cấu hình đã tồn tại. Có thể kiểm tra dải dành riêng bằng `netsh interface ipv4 show excludedportrange protocol=tcp`.

Trình duyệt truy cập `http://127.0.0.1:8001/docs` để dùng Swagger; `/health` chỉ kiểm tra API đang chạy, không kiểm tra kết nối DB. `/` và `GET /api/v1/documents` chưa có trang/danh sách catalog nên trả 404. Lấy UUID file public bằng SQL bên dưới rồi gọi `GET /api/v1/files/{file_id}/download` trong Swagger để kiểm tra cả DB và storage:

```sql
SELECT COUNT(*) AS titles FROM titles;
SELECT COUNT(*) AS active_files FROM title_files WHERE deleted_at IS NULL;
SELECT t.call_number, t.title, f.id AS file_id, f.kind
FROM titles t JOIN title_files f ON f.title_id = t.id
WHERE f.deleted_at IS NULL AND f.access_level = 'public'
ORDER BY t.call_number, f.kind
LIMIT 10;
```

Kiểm chứng sau khi đổi cổng ngày 2026-12-10: container healthy, setup lại 0 insert, SQL còn 120 titles/280 file hoạt động, hash 280 objects đạt; HTTP tải đủ 160 public đúng hash và chặn 120 member với 401 khi không đăng nhập. Backend 42 passed/1 skipped MinIO thật; frontend test/build và Compose config đạt.

Kiểm thử lại sau khi tích hợp `upstream/develop` cho PR #21: Backend **42 passed, 1 skipped** (MinIO thật); Frontend **13 passed** và build đạt. HTTP với mã nguồn đã tích hợp: 160 public tải đúng hash, 120 member tải đúng hash khi dùng JWT kiểm thử hợp lệ và đều trả 401 cho khách; health/Swagger trả 200. JWT kiểm thử chỉ dùng trong phiên xác minh local, không thêm endpoint cấp token hoặc bypass quyền. Hướng dẫn dựng data + API Docker riêng cho thành viên được theo dõi riêng tại [Issue #22](https://github.com/I34cH/120-yen-lang-digital-library/issues/22).
