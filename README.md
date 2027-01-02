# Hệ thống Quản lý Thư viện Số cho Trường Đại học

Project cuối kỳ 2026 — Học phần **Cơ sở dữ liệu Web và Hệ thống thông tin** (Ngành Khoa học dữ liệu).

## Thông tin nhóm & Bảng phân công — 120 YÊN LÃNG

> Theo yêu cầu học phần (Mục II.3), bảng phân công ghi rõ người thực hiện, người kiểm tra chéo, sản phẩm bàn giao và liên kết minh chứng (cập nhật khi phân công thay đổi).

| Họ tên / GitHub | MSSV | Vai trò | Hạng mục phụ trách | Người kiểm tra | Sản phẩm bàn giao | Minh chứng |
| --- | :-: | --- | --- | --- | --- | --- |
| Trần Quang Ngọc ([@ngocq6867-png](https://github.com/ngocq6867-png)) | 23001542 | **Trưởng nhóm** (Release/Integration Owner); Backend | Điều phối yêu cầu, quản lý tích hợp `develop -> staging -> main`, phát hành 3 VM & rà soát bảo mật Backend | `@I34cH` (PR #70), `@r3ijun` | Bản tích hợp `staging`, rà soát bảo mật proxy M12, bản phát hành `main` / tag *(cập nhật khi chốt 3 VM thật)* | [PR #70](https://github.com/I34cH/120-yen-lang-digital-library/pull/70), góp ý bảo mật [PR #62](https://github.com/I34cH/120-yen-lang-digital-library/pull/62), điều phối [Issue #31](https://github.com/I34cH/120-yen-lang-digital-library/issues/31) *(các PR code `#34`, `#43`, `#45` do `@r3ijun` thực hiện)* |
| Hoàng Phi Hùng ([@Hoanghung1008](https://github.com/Hoanghung1008)) | 23001522 | Chatbot hỏi đáp; Hỗ trợ Frontend | Giao diện & tích hợp Chatbot M12, đồng bộ hợp đồng & bảo mật Frontend/Nginx VM 1, thiết kế `DESIGN.md`, tối ưu responsive & WCAG 2.1 AA | `@r3ijun` (PR #36), `@I34cH` (PR #19, #38, #40, #42, #71, #78) | `frontend/src/features/chatbot/`, `frontend/DESIGN.md`, `infra/vm1-frontend/` (Nginx HTTPS/headers), tinh gọn & tối ưu UI `frontend/` | [PR #19](https://github.com/I34cH/120-yen-lang-digital-library/pull/19), [PR #36](https://github.com/I34cH/120-yen-lang-digital-library/pull/36), [PR #38](https://github.com/I34cH/120-yen-lang-digital-library/pull/38), [PR #40](https://github.com/I34cH/120-yen-lang-digital-library/pull/40), [PR #42](https://github.com/I34cH/120-yen-lang-digital-library/pull/42), [PR #71](https://github.com/I34cH/120-yen-lang-digital-library/pull/71), [PR #78](https://github.com/I34cH/120-yen-lang-digital-library/pull/78) ([Issue #11](https://github.com/I34cH/120-yen-lang-digital-library/issues/11)–[#18](https://github.com/I34cH/120-yen-lang-digital-library/issues/18), [#35](https://github.com/I34cH/120-yen-lang-digital-library/issues/35), [#37](https://github.com/I34cH/120-yen-lang-digital-library/issues/37), [#39](https://github.com/I34cH/120-yen-lang-digital-library/issues/39), [#41](https://github.com/I34cH/120-yen-lang-digital-library/issues/41)) |
| Lê Thái Hùng Anh ([@r3ijun](https://github.com/r3ijun)) | 23001494 | CSDL; Backend; Nghiệp vụ dữ liệu | Thiết kế ERD 28 bảng, migration `002`–`005`, pipeline nhập 3.472 dòng Excel + 280 tệp số, toàn bộ API Backend M1–M12 (transaction & concurrency `409`), benchmark `EXPLAIN (ANALYZE, BUFFERS)`, gia cố 3 VM/CI/CD/backup-restore & hồ sơ báo cáo | `@I34cH` (PR #43, #50, #57–#62, #68, #69, #72, #73), `@Hoanghung1008` (PR #73), `@ngocq6867-png` (PR #62) | `database/`, `docs/database-erd.md`, `docs/database-benchmark.md`, `docs/chatbot-verification.md`, 12 module `backend/app/modules/`, `backend/tests/`, `infra/` (`verify-3vm.sh`, `backup.sh`, `restore.sh`), `.github/workflows/deploy.yml`, `report/` | [PR #21](https://github.com/I34cH/120-yen-lang-digital-library/pull/21), [PR #23](https://github.com/I34cH/120-yen-lang-digital-library/pull/23), [PR #25](https://github.com/I34cH/120-yen-lang-digital-library/pull/25), [PR #34](https://github.com/I34cH/120-yen-lang-digital-library/pull/34), [PR #43](https://github.com/I34cH/120-yen-lang-digital-library/pull/43), [PR #45](https://github.com/I34cH/120-yen-lang-digital-library/pull/45), [PR #50](https://github.com/I34cH/120-yen-lang-digital-library/pull/50), [PR #57](https://github.com/I34cH/120-yen-lang-digital-library/pull/57)–[#62](https://github.com/I34cH/120-yen-lang-digital-library/pull/62), [PR #68](https://github.com/I34cH/120-yen-lang-digital-library/pull/68), [PR #69](https://github.com/I34cH/120-yen-lang-digital-library/pull/69), [PR #72](https://github.com/I34cH/120-yen-lang-digital-library/pull/72), [PR #73](https://github.com/I34cH/120-yen-lang-digital-library/pull/73) ([Issue #24](https://github.com/I34cH/120-yen-lang-digital-library/issues/24), [#49](https://github.com/I34cH/120-yen-lang-digital-library/issues/49), [#51](https://github.com/I34cH/120-yen-lang-digital-library/issues/51)–[#56](https://github.com/I34cH/120-yen-lang-digital-library/issues/56), [#63](https://github.com/I34cH/120-yen-lang-digital-library/issues/63)–[#66](https://github.com/I34cH/120-yen-lang-digital-library/issues/66)) |
| Nguyễn Văn Bách ([@I34cH](https://github.com/I34cH)) | 23001499 | Frontend | Khởi tạo khung repo/CI/3 VM, đặc tả `feature-spec.md`, bộ sinh 120 tài liệu/280 tệp mẫu, toàn bộ giao diện học thuật song ngữ VI/EN & sáng/tối (Khách, Bạn đọc, Thủ thư, Admin), sửa lỗi nợ/deadlock (migration `006`), review chéo kỹ thuật & phát hành `staging` | `@r3ijun` (PR #3, #5, #8, #10, #28, #48, #67, #77) | `frontend/`, `docs/feature-spec.md`, `database/scripts/generate_sample_files.py`, `database/migrations/006_*`, `CONTRIBUTING.md`, phát hành `staging` (PR #48, #67) | [PR #1](https://github.com/I34cH/120-yen-lang-digital-library/pull/1), [PR #3](https://github.com/I34cH/120-yen-lang-digital-library/pull/3), [PR #5](https://github.com/I34cH/120-yen-lang-digital-library/pull/5), [PR #8](https://github.com/I34cH/120-yen-lang-digital-library/pull/8), [PR #10](https://github.com/I34cH/120-yen-lang-digital-library/pull/10), [PR #28](https://github.com/I34cH/120-yen-lang-digital-library/pull/28), [PR #29](https://github.com/I34cH/120-yen-lang-digital-library/pull/29), [PR #33](https://github.com/I34cH/120-yen-lang-digital-library/pull/33), [PR #46](https://github.com/I34cH/120-yen-lang-digital-library/pull/46), [PR #47](https://github.com/I34cH/120-yen-lang-digital-library/pull/47), [PR #48](https://github.com/I34cH/120-yen-lang-digital-library/pull/48), [PR #67](https://github.com/I34cH/120-yen-lang-digital-library/pull/67), [PR #77](https://github.com/I34cH/120-yen-lang-digital-library/pull/77) ([Issue #2](https://github.com/I34cH/120-yen-lang-digital-library/issues/2), [#4](https://github.com/I34cH/120-yen-lang-digital-library/issues/4), [#6](https://github.com/I34cH/120-yen-lang-digital-library/issues/6), [#7](https://github.com/I34cH/120-yen-lang-digital-library/issues/7), [#26](https://github.com/I34cH/120-yen-lang-digital-library/issues/26), [#27](https://github.com/I34cH/120-yen-lang-digital-library/issues/27), [#32](https://github.com/I34cH/120-yen-lang-digital-library/issues/32), [#76](https://github.com/I34cH/120-yen-lang-digital-library/issues/76)) |

---

## Công nghệ sử dụng

- **Backend:** Python 3.12, FastAPI (`>=0.115,<1`), Pydantic, SQLAlchemy (`>=2.0,<3`) + `psycopg` (v3), Uvicorn
- **Frontend:** JavaScript + JSX *(không dùng TypeScript)*, React (`18.2.0`), Vite (`7.1.7`), CSS thuần (`styles.css`), Node.js (`>=22.12.0`)
- **Database & Storage:** PostgreSQL 16 (schema, migration & index bằng SQL thuần trong `database/`), MinIO Object Storage (lưu file tài liệu số trên VM 3)
- **Đóng gói & Triển khai:** Docker, Docker Compose (`compose.yaml` local & `infra/` cho kiến trúc 03 VM bắt buộc), Nginx reverse proxy
- **Kiểm thử & CI:** `pytest` (Backend), `node --test` (Frontend), GitHub Actions CI (`backend`, `frontend`, `docker`), Swagger UI (`/docs`), Postman (`postman/`, *tùy chọn*)

---

## Cấu trúc thư mục

```text
.
├── backend/                         # Ứng dụng Backend (FastAPI + SQLAlchemy 2.0 + psycopg v3)
│   ├── app/
│   │   ├── main.py                  # Điểm khởi chạy FastAPI, CORS, endpoint /health
│   │   ├── core/                    # Cấu hình lõi toàn hệ thống
│   │   │   ├── config.py            # Đọc biến môi trường từ backend/.env
│   │   │   ├── database.py          # Engine SQLAlchemy, session & hàm get_db()
│   │   │   └── security.py          # Băm mật khẩu bcrypt, JWT HS256 & dependency phân quyền
│   │   ├── api/
│   │   │   └── router.py            # Gom router 12 module nghiệp vụ dưới prefix /api/v1
│   │   ├── shared/
│   │   │   └── schemas.py           # Pydantic schemas dùng chung
│   │   └── modules/                 # Code nghiệp vụ — chia theo chức năng (M1–M12)
│   │       ├── auth/                # M1: đăng ký, đăng nhập, đổi mật khẩu, khoá sau 5 lần sai
│   │       ├── readers/             # M2: quản lý bạn đọc, duyệt/gia hạn/khoá/cấp lại thẻ, B5
│   │       ├── catalog/             # M3a/b/d, M4a/b: tra cứu công khai, biên mục, nhập Excel, hàng đợi chuẩn hoá
│   │       ├── documents/           # M3c: upload/download/xoá mềm tệp số trên MinIO/local
│   │       ├── borrowing/           # M5 (L1/L2): mượn, trả, gia hạn, báo mất, chống tranh chấp 409
│   │       ├── reservations/        # M6: đặt giữ chỗ, hàng chờ SKIP LOCKED, nhận sách/hết hạn
│   │       ├── fines/               # M7: phiếu phạt, thu nhiều lần, miễn phạt, hoàn tiền
│   │       ├── reader/              # M9: cổng bạn đọc /api/v1/reader/* cô lập theo JWT
│   │       ├── purchase_requests/   # M10: đề xuất mua sách và gộp trùng
│   │       ├── admin/               # M4c, M11: gộp trùng danh mục, nhân viên, chính sách, nhật ký
│   │       ├── reports/             # M10: 14 báo cáo S1–S7, B1–B6, Q1
│   │       └── chat/                # M12: trợ lý hỏi đáp thư viện (grounded công khai, rate-limit)
│   ├── tests/                       # Kiểm thử Backend (pytest: schema, hợp đồng OpenAPI, concurrency, M1–M12)
│   ├── Dockerfile                   # Đóng gói image Backend FastAPI
│   ├── requirements.txt             # Thư viện chạy ứng dụng
│   ├── requirements-dev.txt         # Thư viện phát triển & kiểm thử (pytest, httpx)
│   ├── .env.example                 # Mẫu biến môi trường chạy local (copy sang backend/.env)
│   └── .env.docker.example          # Mẫu biến môi trường chạy Docker Compose (copy sang backend/.env.docker)
│
├── frontend/                        # Ứng dụng Frontend (React 18.2.0 + Vite 7.1.7 + CSS thuần)
│   ├── public/                      # File tĩnh (favicon, ảnh logo...)
│   ├── src/
│   │   ├── main.jsx                 # Điểm mount React vào index.html
│   │   ├── App.jsx                  # Component gốc & định tuyến chính
│   │   ├── styles.css               # CSS thuần toàn giao diện
│   │   ├── core/
│   │   │   └── apiClient.js         # Hàm gọi REST API (xử lý JSON, 204, lỗi 4xx/422)
│   │   ├── shared/                  # Thành phần UI tái sử dụng (components/, layouts/, utils/)
│   │   └── features/                # Tách giao diện theo 8 nhóm tính năng (site, catalog, auth, reader, borrowing, reports, backoffice, chatbot)
│   ├── tests/                       # Kiểm thử Frontend bằng node --test
│   ├── Dockerfile                   # Multi-stage build (Node 22 -> Nginx)
│   ├── nginx.conf                   # Reverse proxy /api/ -> backend:8000/ cho bản Docker local
│   ├── package.json                 # Dependencies & scripts (dev, build, preview, test)
│   ├── package-lock.json            # Lockfile để cài đồng nhất bằng npm ci
│   ├── vite.config.js               # Cấu hình Vite (esbuild JSX automatic)
│   └── .env.example                 # Mẫu biến môi trường (copy sang frontend/.env.local)
│
├── database/                        # Quản lý PostgreSQL bằng SQL thuần
│   ├── README.md                    # Quy ước migration & schema_migrations
│   ├── schema.sql                   # Bản tổng hợp schema hiện tại để tra cứu
│   ├── migrations/                  # Các file SQL tăng dần + file rollback (001_init.sql, ...)
│   ├── seeds/                       # Bộ dữ liệu demo gọn (không chứa dữ liệu cá nhân thật)
│   └── scripts/                     # Script sinh dữ liệu lớn (10k/100k dòng) & đo EXPLAIN (ANALYZE, BUFFERS)
│
├── infra/                           # Hạ tầng triển khai bắt buộc 03 Máy ảo (3 VM — Mục V)
│   ├── README.md                    # Sơ đồ mạng 3 VM & quy tắc tường lửa/bảo mật
│   ├── vm1-frontend/                # Compose + nginx.conf.example chạy trên VM 1 (Frontend)
│   ├── vm2-backend/                 # Compose + .env.example chạy trên VM 2 (Backend)
│   └── vm3-db-storage/              # Compose (PostgreSQL + MinIO) + backup.sh / restore.sh trên VM 3
│
├── docs/                            # Đặc tả, ERD 28 bảng, API contract, benchmark EXPLAIN, kiểm chứng M12 & kịch bản bảo vệ
│   ├── feature-spec.md              # Yêu cầu M1–M12, luồng L1–L3, vòng đời trạng thái, phân quyền
│   ├── database-erd.md              # Thiết kế 28 bảng nghiệp vụ (+ 3 bảng hệ thống), 3 Views, ràng buộc
│   ├── api-contract.md              # Hợp đồng REST API /api/v1, mã lỗi & phân quyền
│   ├── database-benchmark.md        # Minh chứng quy mô 10k/100k dòng & EXPLAIN (ANALYZE, BUFFERS)
│   ├── chatbot-verification.md      # Minh chứng kiểm thử an toàn Trợ lý hỏi đáp M12
│   ├── defense-script.md            # Kịch bản demo 15 phút trên 3 VM & phân công vấn đáp cá nhân
│   ├── architecture.md              # Kiến trúc 3 lớp và ánh xạ module Backend <-> Frontend
│   ├── member-docker-data.md        # Hướng dẫn dựng nhanh bộ dữ liệu mẫu & API bằng Docker
│   └── title-files.md               # Đặc tả lưu trữ và kiểm tra tệp số M3c
├── postman/                         # (Tùy chọn) Postman collections — không bắt buộc, có thể test trên /docs
├── report/                          # Mã nguồn LaTeX chuẩn Overleaf báo cáo cuối kỳ & slide Beamer (điểm cộng +0,5)
├── .github/                         # Template PR/Issue & GitHub Actions CI (backend, frontend, docker)
├── AI_USAGE.md                      # Nhật ký phạm vi sử dụng AI & cách kiểm chứng (Mục VIII)
├── compose.yaml                     # Docker Compose chạy cục bộ trên 1 máy (chuẩn Buổi 6)
├── pytest.ini                       # Cấu hình pytest từ thư mục gốc
├── .dockerignore                    # Loại bỏ .env, .venv, node_modules khỏi Docker build context
├── .gitignore                       # Chặn secrets, file cá nhân (local/) và cấu hình AI riêng từng máy
├── .editorconfig                    # Thống nhất UTF-8, LF, indent giữa Windows/macOS
├── CONTRIBUTING.md                  # Hướng dẫn pull, tạo branch, commit, PR & review cho 4 thành viên
└── README.md                        # Tài liệu tổng quan & hướng dẫn cài đặt
```

### Tóm tắt: Viết cái gì thì đặt vào đâu?

| Nhu cầu công việc | Đặt vào đâu |
| --- | --- |
| Viết API, logic, phân quyền, transaction Backend | `backend/app/modules/<ten_module>/` rồi gắn vào `backend/app/api/router.py` |
| Viết test Backend (pytest / contract / concurrency) | `backend/tests/` |
| Làm giao diện 1 màn hình/chức năng | `frontend/src/features/<ten_feature>/` |
| Tạo component UI dùng lại ở nhiều nơi | `frontend/src/shared/components/` hoặc `frontend/src/shared/layouts/` |
| Tạo/sửa bảng PostgreSQL (có quản lý phiên bản) | Thêm file mới + file rollback trong `database/migrations/` (không sửa file cũ đã merge) |
| Viết script sinh dữ liệu 10k/100k dòng & đo `EXPLAIN` | `database/scripts/` (không commit file `.dump` lớn) |
| Cấu hình triển khai 3 VM, backup/restore | `infra/vm1-frontend/`, `infra/vm2-backend/`, `infra/vm3-db-storage/` |
| Lưu file riêng trên máy (`.xlsx`/`.docx` gốc, ghi chú, cấu hình AI cá nhân) | Thư mục `local/` hoặc file trong `.gitignore` — **không push lên Git** |

---

## Hướng dẫn cài đặt & chạy local

Để mỗi thành viên tự dựng **bộ data mẫu 120 tài liệu/280 file và Backend API hoàn toàn trong Docker**, xem [hướng dẫn Windows + Docker Desktop](docs/member-docker-data.md). Quy trình có mật khẩu/volume riêng, Swagger, pgAdmin và backup/restore; không cần Python trên máy host.

### 1. Clone repo và tạo file biến môi trường

```bash
git clone https://github.com/I34cH/120-yen-lang-digital-library.git
cd 120-yen-lang-digital-library

# Copy file mẫu (tuyệt đối không commit file .env / .env.local / .env.docker)
cp .env.example .env
cp backend/.env.example backend/.env
cp backend/.env.docker.example backend/.env.docker
cp frontend/.env.example frontend/.env.local
```

### 2. Chạy phát triển cục bộ (không cần Docker cho FE/BE)

- **PostgreSQL:** Dùng PostgreSQL cài sẵn trên máy, hoặc bật nhanh bằng Docker:
  ```bash
  docker compose --profile with-db up -d postgres
  ```
- **Terminal 1 — Backend (chạy từ thư mục gốc repo):**
  ```bash
  python -m venv .venv
  # Windows PowerShell: .\.venv\Scripts\Activate.ps1
  # macOS / Linux:      source .venv/bin/activate

  python -m pip install -r backend/requirements-dev.txt
  python -m uvicorn backend.app.main:app --reload
  ```
  - Swagger UI: `http://127.0.0.1:8000/docs`
  - Chạy test Backend: `python -m pytest backend/tests -q`

- **Terminal 2 — Frontend:**
  ```bash
  cd frontend
  npm ci
  npm run dev
  ```
  - Giao diện chạy tại: `http://127.0.0.1:5173`
  - Chạy test Frontend: `npm test`

### 3. Chạy đóng gói bằng Docker Compose (chuẩn Buổi 6)

```bash
docker compose up --build
```

- Giao diện qua Nginx: `http://127.0.0.1:8080` (reverse proxy `/api/*` → `backend:8000`)
- API trực tiếp để kiểm tra `/docs`: `http://127.0.0.1:8000/docs`
- Triển khai kiến trúc **03 VM bắt buộc**: xem hướng dẫn tại [infra/README.md](./infra/README.md).

---

## Tài khoản demo & khởi tạo nhanh

Để tuân thủ nguyên tắc bảo mật (không đưa mật khẩu cố định vào mã nguồn hoặc file `database/seeds/001_sample_data.sql`), nhóm cung cấp script [database/scripts/create_dev_user.py](./database/scripts/create_dev_user.py) đọc mật khẩu qua biến môi trường để khởi tạo đủ 03 vai trò trình diễn trên môi trường local hoặc VM 2:

| Vai trò | Email quy ước | Mã sinh viên / Thẻ | Phạm vi trình diễn chính |
| --- | --- | --- | --- |
| **Admin** | `admin@library.local` | *(tài khoản nội bộ)* | Quản lý nhân viên, cấu hình chính sách `reader_types`, miễn phạt, gộp trùng danh mục (M4c, M11) |
| **Thủ thư** | `librarian@library.local` | *(tài khoản nội bộ)* | Quầy lưu thông L1/L2, duyệt bạn đọc M2, biên mục & nhập Excel L3, thu phạt M7, 14 báo cáo S1–S7/B1–B6/Q1 |
| **Bạn đọc** | `reader@library.local` | `SV23001494` / `DG-DEV-SV23001494` | Cổng Bạn đọc `/tai-khoan` (gia hạn, giữ chỗ, nợ phí, danh sách đọc, đề xuất mua), tải tệp `member` |
| **Khách** | *(không cần đăng nhập)* | — | Tra cứu danh mục `/tra-cuu`, xem chi tiết, tải tệp `public`, hỏi Trợ lý thư viện M12, tự đăng ký thẻ |

Lệnh khởi tạo trên máy local (PowerShell — thay `<MAT_KHAU_MANH>` bằng mật khẩu tối thiểu 8 ký tự, không commit lên Git):

```powershell
$env:DEV_USER_PASSWORD = "<MAT_KHAU_MANH>"
python -m database.scripts.create_dev_user --role admin --email admin@library.local --full-name "Quản trị viên Demo" --password-env DEV_USER_PASSWORD
python -m database.scripts.create_dev_user --role librarian --email librarian@library.local --full-name "Thủ thư Demo" --password-env DEV_USER_PASSWORD
python -m database.scripts.create_dev_user --role reader --email reader@library.local --full-name "Bạn đọc Demo" --student-code SV23001494 --password-env DEV_USER_PASSWORD
Remove-Item Env:DEV_USER_PASSWORD
```

> Trên môi trường triển khai **03 VM** khi nộp bài, thông tin đăng nhập tài khoản demo cụ thể được bàn giao riêng theo kênh nộp bài của học phần, không lưu trong repository công khai.

---

## Quy trình làm việc nhóm (Pull, Branch, Commit, PR)

Ba nhánh sống lâu, mỗi nhánh ứng với một môi trường: `develop` (dev) → `staging` (staging) → `main` (prod, 3 VM). Frontend và Backend dùng **chung** các nhánh này, không tách nhánh theo thành phần.

**Không code và không push trực tiếp lên `develop`, `staging`, `main`.** Mỗi nhiệm vụ làm theo 5 bước:

```bash
git checkout develop && git pull origin develop       # 1. Lấy code mới nhất
git checkout -b feat/<ten-nhiem-vu>                   # 2. Tạo nhánh riêng cho task
# ... code & chạy pytest / npm test ...
git add <files> && git commit -m "feat(...): mô tả"   # 3. Commit
git push -u origin feat/<ten-nhiem-vu>                # 4. Đẩy nhánh lên GitHub
# 5. Mở Pull Request vào develop -> 1 bạn review (ghi nhận xét kỹ thuật, không chỉ "OK") -> CI pass -> Merge
```

Đưa `develop` lên `staging` và `main`: Trưởng nhóm làm theo mục 3b trong CONTRIBUTING.

Xem hướng dẫn chi tiết từng bước tại **[CONTRIBUTING.md](./CONTRIBUTING.md)**.
