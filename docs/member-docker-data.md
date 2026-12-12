# Tự dựng bộ data và API Docker trên Windows

Theo [Issue #22](https://github.com/I34cH/120-yen-lang-digital-library/issues/22), phụ thuộc [PR #21](https://github.com/I34cH/120-yen-lang-digital-library/pull/21). Mỗi thành viên có PostgreSQL, storage và API riêng trên máy mình; thay đổi dữ liệu không tự đồng bộ. Quy trình này phục vụ development, không thay thế bản nghiệm thu 3 VM.

## 1. Chuẩn bị code và Docker

Cài Git và Docker Desktop, bật WSL 2/Linux containers, mở Docker Desktop tới khi engine hoạt động. Chạy PowerShell; không cần cài Python, PostgreSQL hoặc Node để dùng bộ data/API này.

Trong lúc PR hướng dẫn chưa merge, lấy đúng nhánh có cả dependency PR #21:

```powershell
git clone --branch docs/22-docker-data-guide https://github.com/r3ijun/forking-120YL-digital-library.git library-member
Set-Location library-member
docker version
docker compose version
```

Sau khi cả PR #21 và PR hướng dẫn được merge, có thể clone repo gốc rồi checkout `develop` thay cho nhánh trên. Tất cả lệnh tiếp theo chạy từ root repo, nơi có `compose.member.yaml`. Nếu thư mục đã có công việc dở, dùng clone mới để không thay đổi nhánh đang làm.

## 2. Lấy bộ file mẫu

Tải `sample-files.zip` từ [Drive nội bộ nhóm](https://drive.google.com/drive/folders/1l3r50BtnhMEMO6EoCyuC2_chG5NKQKkM?usp=drive_link). Nếu chưa được cấp quyền hoặc không thấy bộ zip này, yêu cầu Bách (`I34cH`) cấp quyền/xác nhận đúng bộ mẫu; không tự thay bằng danh mục khác. Link nguồn được ghi trong nhánh `chore/team-workflow-docs` của upstream; agent chưa xác nhận quyền truy cập Drive bằng tài khoản thành viên.

Giải nén sao cho có đúng cấu trúc dưới đây (tránh lồng hai thư mục `sample-files/sample-files`):

```text
library-member/
  sample-files/
    manifest.csv
    files/          # PDF/PNG dùng để nạp
    edge-cases/     # chỉ dùng kiểm thử, không nạp vào catalog
```

Phiên bản được kiểm chứng: manifest có 280 file/120 ký hiệu; SHA-256 của `manifest.csv`:

```text
ad9bfb5e0dde87a496a60710c0415e028c045d6948daeb801ad7de44dc9d9689
```

Kiểm tra trên PowerShell:

```powershell
Test-Path sample-files/manifest.csv
Get-FileHash sample-files/manifest.csv -Algorithm SHA256
```

Nếu khác hash, xác nhận phiên bản với người phụ trách data trước khi nạp. Loader kiểm tra lại hash/size/MIME/parser của từng file. Bộ này trích catalog từ PDF mẫu AI sinh; chưa phải nhập Excel gốc ~3.470 dòng, chưa chuẩn hóa quan hệ tác giả. Không commit zip, PDF/ảnh, dump hoặc thông tin đăng nhập.

## 3. Tạo cấu hình riêng

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/local-data/init.ps1
$dc = @('--env-file', 'local/member.env', '-f', 'compose.member.yaml')
docker compose @dc config --quiet
```

`init.ps1` tạo `local/member.env` (Git ignore) với mật khẩu DB và JWT ngẫu nhiên, không in chúng ra terminal. Script từ chối ghi đè file đã tồn tại. Dùng nguyên file này cho các lần sau; không dùng `local/demo.env` của demo cũ.

Mặc định: project `library-member`, PostgreSQL `127.0.0.1:15434`, API `http://127.0.0.1:8002`. Volumes là `library-member_member_db_data` và `library-member_member_files`. Không có `container_name` cố định, nên không đụng `digital_library_db` hoặc demo cũ cổng 15433. Trong Docker, API nối tới `postgres:5432`; `localhost` bên trong container không phải Windows hoặc container PostgreSQL.

Muốn tên project/cổng khác, đặt ngay lúc tạo cấu hình mới:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/local-data/init.ps1 -ProjectName library-member-anh -DbPort 15435 -ApiPort 8003 -EnvFile local/member-anh.env
$dc = @('--env-file', 'local/member-anh.env', '-f', 'compose.member.yaml')
```

Luôn dùng cùng `$dc` cho toàn bộ lệnh của một bộ data. Biến PowerShell mất khi mở terminal mới: đặt lại `$dc`. Nếu đã tự đặt `$env:COMPOSE_PROJECT_NAME`, `MEMBER_DB_PORT`, `MEMBER_API_PORT`, `MEMBER_DB_PASSWORD` hoặc `JWT_SECRET` trong terminal, bỏ chúng trước khi dùng env file vì Compose ưu tiên biến môi trường shell.

## 4. Build, nạp data, chạy API

```powershell
docker compose @dc build api
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
docker compose @dc up -d --wait postgres
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL failed' }
docker compose @dc run --rm loader
if ($LASTEXITCODE -ne 0) { throw 'Data load failed; read loader output before continuing' }
docker compose @dc up -d --wait api
if ($LASTEXITCODE -ne 0) { throw 'API failed' }
docker compose @dc ps
```

Lần đầu cần Internet để tải images và dependencies. Loader dùng image vừa build, chỉ mount bộ mẫu dạng read-only; file UUID được ghi vào volume riêng. API và loader dùng chung volume file và DB. Migrations chỉ chạy bản tiến 001/002/003 còn thiếu, không chạy rollback. Không có API login mới hoặc cơ chế bỏ qua quyền trong cấu hình này.

Kết quả nạp lần đầu dự kiến: `catalog.inserted=120`, `files.inserted=280`, `verified_objects=280`. Chỉ sau khi loader thành công mới dùng API; `/health` tự nó không chứng minh DB có dữ liệu.

## 5. Kiểm tra SQL và API

```powershell
docker compose @dc exec -T postgres psql -U library_demo -d library_sample_demo -c 'SELECT COUNT(*) AS titles FROM public.titles; SELECT COUNT(*) AS active_files FROM public.title_files WHERE deleted_at IS NULL;'
docker compose @dc run --rm --no-deps api python -m database.scripts.load_member_demo --verify-only
Invoke-RestMethod http://127.0.0.1:8002/health
Start-Process http://127.0.0.1:8002/docs
```

SQL phải trả 120 và 280; verify phải trả `verified_objects=280`. Phân bổ file: 120 cover public, 120 full_text member, 20 toc public, 20 abstract public. Nếu đổi port, thay `8002` bằng `MEMBER_API_PORT` tương ứng.

Trong pgAdmin/DBeaver, dùng host `127.0.0.1`, port `15434` (hoặc `MEMBER_DB_PORT`), database `library_sample_demo`, user `library_demo`; password lấy từ `MEMBER_DB_PASSWORD` trong file env riêng. PostgreSQL dùng giao thức SQL, không mở như URL HTTP; `library_sample_demo` là database, bảng cần truy vấn là `public.titles`, `public.title_files`.

Lấy UUID file của bản cài hiện tại (UUID có thể khác giữa các máy):

```sql
SELECT t.call_number, t.title, f.id AS file_id, f.kind, f.access_level, f.sha256
FROM public.titles t JOIN public.title_files f ON f.title_id = t.id
WHERE f.deleted_at IS NULL
ORDER BY t.call_number, f.kind
LIMIT 20;
```

Trong Swagger, gọi `GET /api/v1/files/{file_id}/download`. File public tải được; file member khi chưa xác thực phải trả **401**. Tải một public PDF rồi dùng `Get-FileHash` đối chiếu SHA-256 từ SQL. Chưa có endpoint đăng nhập trong Backend này: UI đăng nhập/tra cứu có thể tồn tại nhưng các API tương ứng vẫn Planned. Không mở file member thành public để thử. Upload yêu cầu JWT hợp lệ của tài khoản librarian/admin; kiểm thử quyền đầy đủ đã có trong bộ pytest, không chia sẻ JWT secret để thay thế login.

## 6. Làm việc và mở lại

API chạy code bên trong image. Sau khi sửa Backend, chạy `docker compose @dc up -d --build api` để cập nhật. Không cần nạp lại data sau mỗi lần sửa code. Kết nối Backend khác chạy trực tiếp trên Windows thì dùng host `127.0.0.1` và port SQL đã publish, không dùng hostname `postgres` của Docker.

Nạp lại bộ mẫu chưa bị sửa:

```powershell
docker compose @dc run --rm loader
```

Kỳ vọng 0 insert, 120 titles/280 files skip. Nếu đã sửa metadata bằng tay, importer sẽ báo `manual reconciliation required` hoặc `Existing hash has different metadata`, không ghi đè công việc của bạn. Giữ dữ liệu đã sửa, đối soát thủ công; muốn bộ mẫu sạch để thử lại thì tạo project/env/port mới, không xóa volume cũ. Không chạy nhiều loader đồng thời. Dừng API và ngừng mọi thao tác SQL ghi khi migration/nạp dữ liệu.

Tạm dừng, rồi mở lại:

```powershell
docker compose @dc stop
docker compose @dc up -d --wait postgres api
```

`stop` và `down` không kèm `-v` giữ named volumes. **`down -v` xóa vĩnh viễn database và các file trong bộ này**; không dùng trong luồng thông thường. Không đổi project name rồi tưởng dữ liệu mất: tên mới dùng volume mới. Không tạo mật khẩu mới khi tiếp tục dùng volume DB cũ.

## 7. Backup cả database và file

Ngừng các phiên SQL ghi và giữ chúng dừng tới khi hoàn tất; dùng thư mục backup mới. Các lệnh dưới đây tránh pipe nhị phân qua Windows PowerShell:

```powershell
$backup = Join-Path (Get-Location) ('local/member-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backup | Out-Null
docker compose @dc stop api
docker compose @dc exec -T postgres pg_dump -U library_demo -d library_sample_demo -Fc -f /tmp/member.dump
if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed' }
$dbContainer = (docker compose @dc ps -q postgres).Trim()
docker cp "${dbContainer}:/tmp/member.dump" (Join-Path $backup 'member.dump')
if ($LASTEXITCODE -ne 0) { throw 'Copy dump failed' }
docker compose @dc run --rm --no-deps --volume "${backup}:/backup" --entrypoint tar api -C /data -czf /backup/title-files.tgz title-files
if ($LASTEXITCODE -ne 0) { throw 'File backup failed' }
docker compose @dc up -d --wait api
```

Lưu an toàn bản copy env riêng cùng backup để giữ cấu hình/JWT, không commit hoặc gửi file env lên Issue. Backup nằm trong `local/`, không trong image. Cần cả `member.dump` lẫn `title-files.tgz` vì DB chỉ lưu metadata. Có thể xóa `/tmp/member.dump` trong container sau khi xác minh bản sao nếu cần giải phóng chỗ.

## 8. Restore vào bộ mới, không ghi đè bộ đang làm

Đặt `$backup` là đường dẫn tuyệt đối tới backup vừa tạo. Tạo project/env/port mới, giữ `$dc` cũ để quay lại khi cần:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/local-data/init.ps1 -ProjectName library-member-restore -DbPort 15436 -ApiPort 8004 -EnvFile local/member-restore.env
$restore = @('--env-file', 'local/member-restore.env', '-f', 'compose.member.yaml')
docker compose @restore build api
if ($LASTEXITCODE -ne 0) { throw 'Restore image build failed' }
docker compose @restore up -d --wait postgres
if ($LASTEXITCODE -ne 0) { throw 'Restore PostgreSQL failed' }
$restoreDb = (docker compose @restore ps -q postgres).Trim()
docker cp (Join-Path $backup 'member.dump') "${restoreDb}:/tmp/member.dump"
if ($LASTEXITCODE -ne 0) { throw 'Copy restore dump failed' }
docker compose @restore exec -T postgres pg_restore -U library_demo -d library_sample_demo --exit-on-error --no-owner --no-privileges /tmp/member.dump
if ($LASTEXITCODE -ne 0) { throw 'Restore DB failed; do not replay against a partially restored DB' }
docker compose @restore run --rm --no-deps --volume "${backup}:/backup:ro" --entrypoint tar api -C /data -xzf /backup/title-files.tgz
if ($LASTEXITCODE -ne 0) { throw 'Restore files failed' }
docker compose @restore run --rm --no-deps api python -m database.scripts.load_member_demo --verify-only
if ($LASTEXITCODE -ne 0) { throw 'Restored objects failed verification' }
docker compose @restore up -d --wait api
```

Project restore phải mới và volumes trống; không chạy loader trước `pg_restore`. Verify phải khớp số lượng từ nguồn backup (bộ mẫu chưa sửa là 120/280). Kiểm tra SQL và tải public/member qua API cổng 8004 theo mục 5. Credentials dùng env mới của project restore; dump không đặt lại mật khẩu PostgreSQL. Đây cũng là cách kiểm chứng backup sử dụng được.

## 9. Xử lý lỗi

| Hiện tượng | Cách xử lý |
| --- | --- |
| Docker API/pipe không tồn tại | Mở Docker Desktop, chờ engine; `docker version` cần có phần Server. |
| Lỗi WSL/engine Windows | Bật WSL 2 backend, dùng Linux containers theo hướng dẫn Docker Desktop. |
| Cổng bị chiếm hoặc Windows báo access permissions | Xem `Get-NetTCPConnection -State Listen` và `netsh interface ipv4 show excludedportrange protocol=tcp`; chọn cổng khác ngoài dải dành riêng trong env file rồi `up -d`. Không cần xóa volume. |
| Không có manifest/source path | Kiểm tra mục 2, vị trí giải nén và Docker Desktop được phép đọc thư mục repo. Không tạo manifest giả. |
| Hash/size/page count sai | Tải lại đúng phiên bản sample; không sửa manifest để bỏ qua lỗi. |
| SQL password authentication failed | Dùng đúng env của project/volume đã tạo; đổi env không đổi mật khẩu trong volume cũ. |
| API 503 hoặc DB thiếu bảng | Xem `docker compose @dc logs --tail 80 api postgres` và kết quả loader; health không xác nhận data đã nạp. |
| `/` hoặc danh sách/chi tiết catalog trả 404 | Chưa triển khai các endpoint này; dùng `/docs` và API file đang có. |
| Member trả 401 | Đúng khi chưa đăng nhập; không phải lỗi nạp data. |
| Thay đổi code không có tác dụng | Build lại service API; không phải xóa data. |

## 10. Xác nhận của thành viên

Ghi vào Issue #22: Windows/Docker version, commit đang dùng, tên project/cổng (không gửi secret), kết quả nạp lần đầu/lặp lại, SQL 120/280, public tải đúng hash/member 401, stop/start và restore. Cần ít nhất một thành viên khác tự thực hiện trên máy riêng; kiểm thử tự động của agent không thay thế bước này.

Kiểm chứng của agent ngày 2026-12-10 trên Windows + Docker Desktop: project mới nạp 120/280, nạp lại 0 insert, hash 280 objects đạt; HTTP 160 public và 120 member với JWT kiểm thử đúng hash, khách bị chặn ở 120 member. Stop/start giữ dữ liệu; dump DB + archive file khôi phục vào project/volumes mới đạt 120/280 và cùng kiểm tra HTTP. Backend 45 passed/1 skipped (MinIO thật); Frontend 41 passed và build đạt. Chưa có xác nhận thành viên khác thực hiện trên máy riêng.
