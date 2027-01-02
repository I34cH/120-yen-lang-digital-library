# Kiến trúc & Hướng dẫn triển khai 03 Máy ảo (3 VM — Yêu cầu bắt buộc)

Theo yêu cầu Project cuối kỳ (Mục V & III.6), hệ thống hoàn chỉnh phải chạy trên **03 VM tách biệt có hệ điều hành khách và địa chỉ IP riêng** (không tính 3 container/3 port trên cùng 1 VM).

```text
[Trình duyệt người dùng]
          │ HTTP/HTTPS (80 / 443)
          ▼
┌──────────────────────────────┐
│ VM 1 — Frontend (Nginx+React)│  infra/vm1-frontend/
└──────────────┬───────────────┘
               │ /api/* -> http://<VM2_IP>:8000/ (mạng nội bộ)
               ▼
┌──────────────────────────────┐
│ VM 2 — Backend (FastAPI)     │  infra/vm2-backend/
└──────────────┬───────────────┘
               │ SQL (5432) + Object Storage S3/MinIO (9000) (mạng nội bộ)
               ▼
┌──────────────────────────────┐
│ VM 3 — DB + Storage          │  infra/vm3-db-storage/
│  • PostgreSQL 16             │
│  • MinIO (lưu PDF/tài liệu)  │
│  • Backup / Restore scripts  │
└──────────────────────────────┘
```

---

## 1. Quy tắc mạng & tường lửa bắt buộc

| Máy ảo | Cổng mở | Ai được phép truy cập |
| --- | --- | --- |
| **VM 1 — Frontend** | `80`, `443`; SSH (`22` hoặc `DEPLOY_SSH_PORT`) | `80`/`443`: người dùng (công khai / mạng demo); SSH: máy quản trị & GitHub Actions CI/CD |
| **VM 2 — Backend** | `8000`; SSH (`22` hoặc `DEPLOY_SSH_PORT`) | `8000`: chỉ **VM 1** (reverse proxy `/api/*`); SSH: máy quản trị & GitHub Actions CI/CD |
| **VM 3 — DB + Storage** | `5432` (PostgreSQL), `9000` (MinIO API); SSH (`22`) | `5432`/`9000`: chỉ **VM 2** (tuyệt đối **không mở công khai** cổng CSDL và giao diện quản trị MinIO `9001`); SSH: chỉ máy quản trị |

- **VM 1 (Frontend) tuyệt đối không kết nối trực tiếp tới PostgreSQL trên VM 3.**
- Cổng quản trị MinIO `9001` đã bind cố định `127.0.0.1:9001:9001` trong `infra/vm3-db-storage/compose.yaml`.
- Dữ liệu trên **VM 3** lưu trong Docker named volume bền vững (`postgres_data`, `minio_data`) — khởi động lại container hoặc VM không mất dữ liệu.

### Cấu hình tường lửa (Lưu ý quan trọng về Docker và `ufw`)

> **Cảnh báo:** Docker chèn rule `DNAT`/`FORWARD` trước chuỗi `INPUT` của `ufw` ([Docker and UFW](https://docs.docker.com/engine/network/packet-filtering-firewalls/#docker-and-ufw)), nên **chỉ bật `ufw` sẽ KHÔNG chặn được các cổng do Docker publish (`5432`, `9000`, `8000`)**.

- **Trường hợp 1 — Triển khai trên Cloud (AWS / GCP / DigitalOcean / Vultr / Azure — khuyến nghị):**
  Cấu hình **Cloud Firewall / Security Group** ở lớp mạng ngoài VM theo đúng bảng trên (VM 1 mở `80, 443`; VM 2 chỉ mở `8000` từ `<VM1_IP>/32`; VM 3 chỉ mở `5432, 9000` từ `<VM2_IP>/32`). Khi dùng Cloud Security Group làm lớp chặn chính, không cần dựa vào `ufw` để chặn cổng Docker.
- **Trường hợp 2 — VM tự quản / local VM không có Cloud Firewall (Ubuntu 22.04/24.04, Debian 12):**
  Kết hợp `ufw` (bảo vệ cổng host như SSH) với chuỗi **`DOCKER-USER`** khai báo trực tiếp trong `/etc/ufw/after.rules` để bền vững qua reboot và `ufw reload` *(không cài `iptables-persistent` vì trên Ubuntu 24.04 / Debian 12 gói này gỡ bỏ `ufw`)*:

```bash
# Tìm tên card mạng đi về VM đối diện (vd: eth0, ens33, enp0s3)
ip -o route get <VM2_IP>

# Bật ufw trên từng VM (VM 1 mở thêm 80/443; VM 2 & VM 3 chỉ mở OpenSSH trên host)
sudo ufw default deny incoming && sudo ufw allow OpenSSH
# Riêng VM 1: sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
sudo ufw enable
```

Thêm khối sau vào **cuối file `/etc/ufw/after.rules`** trên **VM 3** (thay `<CARD_MANG>` và `<VM2_IP>`), rồi chạy `sudo ufw reload`:

```text
*filter
:DOCKER-USER - [0:0]
-A DOCKER-USER -i <CARD_MANG> -p tcp -m conntrack --ctstate NEW -m multiport --dports 5432,9000 ! -s <VM2_IP> -j DROP
COMMIT
```

Làm tương tự ở cuối `/etc/ufw/after.rules` trên **VM 2** cho cổng `8000` (thay `<CARD_MANG>` và `<VM1_IP>`), rồi chạy `sudo ufw reload`:

```text
*filter
:DOCKER-USER - [0:0]
-A DOCKER-USER -i <CARD_MANG> -p tcp -m conntrack --ctstate NEW --dport 8000 ! -s <VM1_IP> -j DROP
COMMIT
```

---

## 2. Thứ tự triển khai chuẩn (`VM 3 → VM 2 → VM 1`)

### Bước 1 — Dựng VM 3 (`infra/vm3-db-storage/`)

```bash
cd infra/vm3-db-storage
cp .env.example .env
# Sửa .env: đặt POSTGRES_PASSWORD và MINIO_ROOT_PASSWORD mạnh (KHÔNG commit .env)
# Lưu ý: tránh dùng &, ;, $, dấu cách, dấu nháy trong mật khẩu.

docker compose up -d
docker compose ps
```

- Khi khởi tạo volume `postgres_data` lần đầu, `compose.yaml` tự động chạy tường minh 6 file migration tiến (`001`–`006`) và dữ liệu nền `database/seeds/001_sample_data.sql` (tuyệt đối không mount các file `*_rollback.sql`).
- Nếu tái sử dụng volume PostgreSQL cũ chưa có migration mới, áp dụng thủ công theo hướng dẫn tại [database/README.md](../database/README.md).
- MinIO dùng image công khai non-root `cgr.dev/chainguard/minio:latest` (do `minio/minio` đã bị gỡ khỏi Docker Hub). Kiểm tra sẵn sàng và khởi tạo bucket Object Storage (`digital-library-files`, idempotent — bắt buộc trước khi tải tệp PDF/ảnh bìa lên MinIO):

```bash
curl -fsS http://127.0.0.1:9000/minio/health/live
bash init-minio.sh
```

### Bước 2 — Dựng VM 2 (`infra/vm2-backend/`)

```bash
cd infra/vm2-backend
cp .env.example .env
# Sinh JWT_SECRET ngẫu nhiên >= 32 byte:
openssl rand -hex 32
```

Điền đầy đủ các giá trị thật trong `infra/vm2-backend/.env` (KHÔNG commit):
- `APP_ENV=production`
- `DATABASE_URL=postgresql+psycopg://<POSTGRES_USER>:<POSTGRES_PASSWORD>@<VM3_IP>:5432/digital_library`
- `STORAGE_BACKEND=s3`
- `STORAGE_ENDPOINT=http://<VM3_IP>:9000`
- `STORAGE_ACCESS_KEY` & `STORAGE_SECRET_KEY`: khớp `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` (hoặc cặp service key tạo riêng trên MinIO VM 3)
- `STORAGE_BUCKET=digital-library-files`
- `CORS_ORIGINS=http://<VM1_IP>,https://<YOUR_DOMAIN>`
- `TRUSTED_PROXY_IPS=127.0.0.1,::1,<VM1_IP>/32` *(để rate limiter của Chatbot M12 đọc đúng IP khách sau Nginx VM 1 và chặn giả mạo `X-Forwarded-For`)*

Khởi chạy và kiểm tra healthcheck:

```bash
docker compose up -d --build
curl -fsS http://127.0.0.1:8000/health
```

### Bước 3 — Nạp danh mục thật (~3.470 dòng Excel), 120 bộ file mẫu lên MinIO và tạo tài khoản demo

Đặt bộ dữ liệu nguồn (`local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx` và `local/sample-files/` sinh theo `database/scripts/generate_sample_files.py`) vào thư mục `local/` ở gốc repo trên **VM 2**, sau đó chạy one-shot bằng chính image `backend` (đã có sẵn `.env` kết nối VM 3 và đủ thư viện Python):

```bash
cd infra/vm2-backend

# Kiểm tra trước (dry-run, không ghi DB)
docker compose run --rm \
  -v "$(pwd)/../../database:/app/database:ro" \
  -v "$(pwd)/../../local:/app/local:ro" \
  backend python -m database.scripts.import_catalog_excel \
  --file "/app/local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx"

# Nạp thật vào PostgreSQL VM 3 + tải 280 tệp mẫu (120 tài liệu) lên MinIO VM 3
docker compose run --rm \
  -v "$(pwd)/../../database:/app/database:ro" \
  -v "$(pwd)/../../local:/app/local:ro" \
  backend python -m database.scripts.import_catalog_excel \
  --file "/app/local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx" \
  --apply --create-service-uploader --with-sample-files \
  --manifest "/app/local/sample-files/manifest.csv"

# Tạo tài khoản demo (admin / librarian / reader) với mật khẩu đặt qua biến môi trường
docker compose run --rm \
  -e DEV_USER_PASSWORD="<MAT_KHAU_MANH>" \
  -v "$(pwd)/../../database:/app/database:ro" \
  backend python -m database.scripts.create_dev_user \
  --email admin@library.local --full-name "Quản trị thư viện" --role admin \
  --password-env DEV_USER_PASSWORD
```

### Bước 4 — Dựng VM 1 (`infra/vm1-frontend/`)

**Chế độ HTTP (mạng nội bộ hoặc bước đệm trước khi xin SSL Let's Encrypt):**
```bash
sudo mkdir -p /var/www/certbot
cd infra/vm1-frontend
cp nginx.conf.example nginx.conf
# Thay <VM2_IP> trong nginx.conf bằng IP nội bộ của VM 2

docker compose up -d --build
curl -fsS http://127.0.0.1/healthz
```

**Chế độ HTTPS + Tên miền (Cloud, điểm cộng Mục IX.2):**
1. Trỏ bản ghi DNS `A` của `<DOMAIN>` về Public IP của VM 1.
2. Trong khi Nginx HTTP đang chạy (đã mở `/.well-known/acme-challenge/` và mount `/var/www/certbot`), cấp chứng chỉ Let's Encrypt trên VM 1:
   ```bash
   sudo certbot certonly --webroot -w /var/www/certbot -d <DOMAIN>
   ```
3. Copy `nginx.https.conf.example` → `nginx.conf`, thay `<DOMAIN>` và `<VM2_IP>`.
4. Copy tệp override HTTPS (nằm trong `.gitignore` nên không bị `git reset --hard` trong `deploy.yml` xoá mất khi deploy tự động), sau đó dựng lại container:
   ```bash
   cp compose.https.override.yaml.example compose.override.yaml
   docker compose up -d --build
   ```

---

## 3. Kiểm thử Backup / Restore (DB + MinIO files) & độ bền dữ liệu trên VM 3 (Mục III.6)

```bash
cd infra/vm3-db-storage
set -a; source .env; set +a

# 1. Tạo đồng thời bản sao lưu PostgreSQL (.dump) và toàn bộ tệp MinIO (_files.tar.gz)
#    trong ./backups/ với quyền 0600 (umask 077)
#    Nếu bước MinIO lỗi, script thoát với mã lỗi nhưng vẫn giữ file .dump (in đường dẫn ra stderr)
#    và không tạo _files.tar.gz; khi MinIO chạy lại thì chạy lại backup.sh để có bản đủ cả hai file.
bash backup.sh

# 2. Khôi phục sang database thử nghiệm riêng (${POSTGRES_DB}_restore_test)
#    và bucket MinIO thử nghiệm riêng (${MINIO_BUCKET}-restore-test).
#    restore.sh tự validate định dạng tên, chặn ghi đè DB/bucket chính,
#    tự phát hiện file _files.tar.gz cùng dấu thời gian và in đối chiếu số dòng/object.
bash restore.sh ./backups/<POSTGRES_DB>_<TIMESTAMP>.dump

# 3. Kiểm chứng độ bền dữ liệu sau restart container (hoặc reboot VM 3)
docker compose restart postgres minio
docker exec digital_library_postgres \
  psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
  -c "SELECT COUNT(*) AS titles FROM titles; SELECT COUNT(*) AS copies FROM book_copies; SELECT COUNT(*) AS files FROM title_files;"

# 4. Dọn database & bucket thử nghiệm sau khi đã lưu minh chứng
docker exec digital_library_postgres \
  psql -U "${POSTGRES_USER}" -d postgres \
  -c "DROP DATABASE IF EXISTS \"${POSTGRES_DB}_restore_test\";"
MC_CLEAN_VOL="minio_clean_$$"
docker volume create "${MC_CLEAN_VOL}" >/dev/null
docker run --rm --network container:digital_library_storage -v "${MC_CLEAN_VOL}:/home/nonroot" \
  cgr.dev/chainguard/minio-client:latest --config-dir /home/nonroot/.mc \
  alias set local http://127.0.0.1:9000 "${MINIO_ROOT_USER}" "${MINIO_ROOT_PASSWORD}" >/dev/null
docker run --rm --network container:digital_library_storage -v "${MC_CLEAN_VOL}:/home/nonroot" \
  cgr.dev/chainguard/minio-client:latest --config-dir /home/nonroot/.mc \
  rb --force "local/${MINIO_BUCKET:-digital-library-files}-restore-test"
docker volume rm -f "${MC_CLEAN_VOL}" >/dev/null
```

---

## 4. Thiết lập CI/CD Auto-Deploy (`.github/workflows/deploy.yml`, điểm cộng `+0,25đ`)

Workflow [deploy.yml](../.github/workflows/deploy.yml) chỉ tự động chạy khi `CI` xanh cho sự kiện **`push` lên `main`** của chính repository (bỏ qua Pull Request/fork và tự bỏ qua commit cũ nếu `main` đã có commit mới hơn), hoặc bấm chạy tay qua `workflow_dispatch` với tuỳ chọn `ref` và `target`. Quy trình deploy theo thứ tự **VM 2 (Backend) → kiểm tra `/health` + kết nối DB `/api/v1/documents?page=1&page_size=1` → VM 1 (Frontend) → kiểm tra `/healthz` → smoke test công khai `SITE_URL`**, và **tuyệt đối không chạm hay xoá dữ liệu trên VM 3**.

> **Lưu ý quan trọng khi có migration mới:** Vì CI/CD chủ đích không tự động thao tác trên VM 3, trước khi hợp nhất một PR chứa migration SQL mới (vd: `006_*.sql`) lên `main`, quản trị viên cần áp dụng migration thủ công trên VM 3 trước (`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/<migration>.sql`) rồi mới chạy deploy.

1. Tạo cặp SSH key riêng cho deploy **bên ngoài thư mục repo** để tránh commit nhầm khóa bí mật:
   ```bash
   ssh-keygen -t ed25519 -C "github-actions-deploy" -f ~/.ssh/digital_library_deploy_key -N ""
   ```
   Thêm `~/.ssh/digital_library_deploy_key.pub` vào `~/.ssh/authorized_keys` trên **VM 1** và **VM 2** (không thêm vào VM 3). Mở cổng SSH (`22` hoặc `DEPLOY_SSH_PORT`) trong Security Group của VM 1 & VM 2 cho runner triển khai. *(Ngoài ra `.gitignore` cũng đã chặn sẵn `deploy_key*` / `*_deploy_key*` làm lớp phòng vệ phụ.)*
2. Khai báo **GitHub Actions Secrets** (*Settings → Secrets and variables → Actions*):

| Secret / Variable | Bắt buộc | Mô tả |
| --- | --- | --- |
| `VM1_HOST` | Có | Public IP hoặc hostname SSH của VM 1 |
| `VM2_HOST` | Có | IP hoặc hostname SSH của VM 2 |
| `DEPLOY_USER` | Có | Tài khoản Linux chạy Docker trên VM 1 & VM 2 (vd: `ubuntu`) |
| `DEPLOY_SSH_KEY` | Có | Nội dung private key `~/.ssh/digital_library_deploy_key` |
| `SITE_URL` | Khuyên dùng | URL công khai để chạy smoke test sau deploy (vd: `https://<DOMAIN>`) |
| `VM1_KNOWN_HOSTS`, `VM2_KNOWN_HOSTS` | Khuyên dùng | Output `ssh-keyscan -H <HOST>` để bật `StrictHostKeyChecking=yes` |
| `DEPLOY_SSH_PORT`, `DEPLOY_REPO_DIR` | Tuỳ chọn | Mặc định cổng `22` và thư mục `~/120-yen-lang-digital-library` |
| `DEPLOY_MIN_TITLES` *(Variable)* | Tuỳ chọn | Ngưỡng số đầu tài liệu cho smoke test CI (mặc định `1`; đặt `3400` sau khi nạp Excel) |

*(Nếu nhánh `main` chưa khai báo Secrets, job `preflight` tự động bỏ qua kèm thông báo thay vì làm đỏ CI; khi chạy tay `workflow_dispatch` sẽ báo rõ danh sách Secret còn thiếu.)*

---

## 5. Kiểm chứng nghiệm thu tự động 3 VM (`infra/verify-3vm.sh`)

Sau khi dựng đủ 3 VM (và nạp 3.400 tài liệu + 280 file mẫu), chạy 1 lệnh từ máy ngoài để kiểm chứng toàn diện Frontsite, OWASP headers, chặn `/.env`, HTTPS redirect + HSTS, `/api/health`, danh mục PostgreSQL, tải tệp MinIO (`200` public / `401` member), Chatbot M12 và kiểm tra tường lửa đóng các cổng nội bộ:

```bash
# Chế độ Cloud HTTPS + Tên miền (kiểm tra đủ cả firewall VM 2 & VM 3)
bash infra/verify-3vm.sh \
  --site-url "https://<DOMAIN>" \
  --vm2-ip "<VM2_PUBLIC_OR_ACCESSIBLE_IP>" \
  --vm3-ip "<VM3_PUBLIC_OR_ACCESSIBLE_IP>" \
  --min-titles 3400

# Chế độ HTTP (chưa gắn SSL)
bash infra/verify-3vm.sh --site-url "http://<VM1_IP>" --min-titles 3400
```

---

## 6. Checklist nghiệm thu triển khai 3 VM (Issue #63)

- [ ] 03 VM có hệ điều hành khách và địa chỉ IP riêng (`ip a` / bảng instance Cloud).
- [ ] Từ máy ngoài và từ VM 1 **không thể** kết nối tới `<VM3_IP>:5432`, `<VM3_IP>:9000`, `<VM3_IP>:9001` và `<VM2_IP>:8000` (từ ngoài).
- [ ] Truy cập trình duyệt qua VM 1 chạy thông suốt và `bash infra/verify-3vm.sh` đạt toàn bộ kiểm tra (đăng nhập, tra cứu 3.400 tài liệu, tải PDF từ MinIO, mượn/trả L1/L2, báo cáo thống kê và Chatbot M12 VI/EN).
- [ ] Đã chạy thành công `backup.sh` (cả `.dump` và `_files.tar.gz`), `restore.sh` sang DB + bucket thử nghiệm và restart/reboot VM 3 không mất dữ liệu.
- [ ] *(Điểm cộng Cloud `+0,75đ`)* Tên miền hoạt động, chuyển hướng `HTTP → HTTPS` không lỗi mixed content, và workflow `.github/workflows/deploy.yml` chạy thành công ít nhất 1 lần.
