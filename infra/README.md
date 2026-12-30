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
| **VM 1 — Frontend** | `80`, `443` | Người dùng (công khai / mạng demo) |
| **VM 2 — Backend** | `8000` | Chỉ **VM 1** (reverse proxy `/api/*`) |
| **VM 3 — DB + Storage** | `5432` (PostgreSQL), `9000` (MinIO API) | Chỉ **VM 2** (tuyệt đối **không mở công khai** cổng CSDL và giao diện quản trị MinIO `9001`) |

- **VM 1 (Frontend) tuyệt đối không kết nối trực tiếp tới PostgreSQL trên VM 3.**
- Cổng quản trị MinIO `9001` đã bind cố định `127.0.0.1:9001:9001` trong `infra/vm3-db-storage/compose.yaml`.
- Dữ liệu trên **VM 3** lưu trong Docker named volume bền vững (`postgres_data`, `minio_data`) — khởi động lại container hoặc VM không mất dữ liệu.

### Gợi ý cấu hình tường lửa `ufw` (Ubuntu/Debian) hoặc Security Group tương đương

```bash
# Trên VM 3 (chỉ nhận 5432 & 9000 từ IP nội bộ của VM 2)
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw allow from <VM2_IP> to any port 5432 proto tcp
sudo ufw allow from <VM2_IP> to any port 9000 proto tcp
sudo ufw enable && sudo ufw status verbose

# Trên VM 2 (chỉ nhận 8000 từ IP nội bộ của VM 1)
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw allow from <VM1_IP> to any port 8000 proto tcp
sudo ufw enable && sudo ufw status verbose

# Trên VM 1 (mở HTTP/HTTPS cho người dùng)
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable && sudo ufw status verbose
```

---

## 2. Thứ tự triển khai chuẩn (`VM 3 → VM 2 → VM 1`)

### Bước 1 — Dựng VM 3 (`infra/vm3-db-storage/`)

```bash
cd infra/vm3-db-storage
cp .env.example .env
# Sửa .env: đặt POSTGRES_PASSWORD và MINIO_ROOT_PASSWORD mạnh (KHÔNG commit .env)

docker compose up -d
docker compose ps
```

- Khi khởi tạo volume `postgres_data` lần đầu, `compose.yaml` tự động chạy tường minh 5 file migration tiến (`001`–`005`) và dữ liệu nền `database/seeds/001_sample_data.sql` (tuyệt đối không mount các file `*_rollback.sql`).
- Nếu tái sử dụng volume PostgreSQL cũ chưa có migration mới, áp dụng thủ công theo hướng dẫn tại [database/README.md](../database/README.md).
- MinIO dùng image công khai non-root `cgr.dev/chainguard/minio:latest` (do `minio/minio` đã bị gỡ khỏi Docker Hub). Kiểm tra sẵn sàng qua `curl -fsS http://127.0.0.1:9000/minio/health/live`, sau đó khởi tạo bucket Object Storage (`digital-library-files`, idempotent — bắt buộc trước khi tải tệp PDF/ảnh bìa lên MinIO):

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
  --apply --create-service-uploader --with-sample-files

# Tạo tài khoản demo (admin / librarian / reader) với mật khẩu đặt qua biến môi trường
docker compose run --rm \
  -e DEV_USER_PASSWORD="<MAT_KHAU_MANH>" \
  -v "$(pwd)/../../database:/app/database:ro" \
  backend python -m database.scripts.create_dev_user \
  --email admin@library.local --full-name "Quản trị thư viện" --role admin
```

### Bước 4 — Dựng VM 1 (`infra/vm1-frontend/`)

**Chế độ HTTP (mạng nội bộ / trước khi cấp SSL):**
```bash
cd infra/vm1-frontend
cp nginx.conf.example nginx.conf
# Thay <VM2_IP> trong nginx.conf bằng IP nội bộ của VM 2

docker compose up -d --build
curl -fsS http://127.0.0.1/healthz
```

**Chế độ HTTPS + Tên miền (Cloud, điểm cộng Mục IX.2):**
1. Trỏ bản ghi DNS `A` của `<DOMAIN>` về Public IP của VM 1.
2. Cấp chứng chỉ Let's Encrypt trên VM 1 (vd: `certbot certonly --webroot -w /var/www/certbot -d <DOMAIN>`).
3. Copy `nginx.https.conf.example` → `nginx.conf`, thay `<DOMAIN>` và `<VM2_IP>`.
4. Bỏ comment cổng `443:443` và 2 volume `/etc/letsencrypt`, `/var/www/certbot` trong `infra/vm1-frontend/compose.yaml`, sau đó chạy `docker compose up -d --build`.

---

## 3. Kiểm thử Backup / Restore & độ bền dữ liệu trên VM 3 (Mục III.6)

```bash
cd infra/vm3-db-storage

# 1. Tạo bản sao lưu .dump định dạng custom vào ./backups/
bash backup.sh

# 2. Khôi phục sang database thử nghiệm riêng (mặc định: ${POSTGRES_DB}_restore_test)
#    restore.sh tự validate tên DB, chặn ghi đè POSTGRES_DB và in bảng đếm dòng đối chiếu.
bash restore.sh ./backups/<POSTGRES_DB>_<TIMESTAMP>.dump

# 3. Kiểm chứng độ bền dữ liệu sau restart container (hoặc reboot VM 3)
docker compose restart postgres minio
docker exec digital_library_postgres \
  psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
  -c "SELECT COUNT(*) AS titles FROM titles; SELECT COUNT(*) AS copies FROM book_copies; SELECT COUNT(*) AS files FROM title_files;"

# 4. Dọn database thử nghiệm sau khi đã lưu minh chứng
docker exec digital_library_postgres \
  psql -U "${POSTGRES_USER}" -d postgres \
  -c "DROP DATABASE IF EXISTS \"${POSTGRES_DB}_restore_test\";"
```

---

## 4. Checklist nghiệm thu triển khai 3 VM (Issue #63)

- [ ] 03 VM có hệ điều hành khách và địa chỉ IP riêng (`ip a` / bảng instance Cloud).
- [ ] Từ máy ngoài và từ VM 1 **không thể** kết nối tới `<VM3_IP>:5432`, `<VM3_IP>:9000`, `<VM3_IP>:9001` và `<VM2_IP>:8000` (từ ngoài).
- [ ] Truy cập trình duyệt qua VM 1 chạy thông suốt: đăng nhập, tra cứu 3.400 tài liệu, tải PDF từ MinIO, mượn/trả L1/L2, báo cáo thống kê và Chatbot M12 (VI/EN).
- [ ] Đã chạy thành công `backup.sh`, `restore.sh` sang DB thử nghiệm và restart VM 3 không mất dữ liệu.
- [ ] *(Tuỳ chọn Cloud +0,75đ)* Tên miền hoạt động, chuyển hướng `HTTP → HTTPS` không lỗi mixed content, và workflow CI/CD auto-deploy thành công.
