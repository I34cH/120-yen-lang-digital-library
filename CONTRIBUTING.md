# Hướng dẫn làm việc nhóm trên Git & GitHub

Tài liệu này hướng dẫn từng bước cách **clone, pull code, tạo branch, commit, mở Pull Request (PR) và review** cho 4 thành viên nhóm **120 YÊN LÃNG** để tránh ghi đè code nhau và giữ nhánh `main` luôn chạy ổn định.

---

## 1. Thiết lập lần đầu (chỉ làm 1 lần trên mỗi máy)

```bash
# 1. Clone repo về máy
git clone <url-repo>
cd <ten-thu-muc-repo>

# 2. Cấu hình tên & email Git (trùng với tài khoản GitHub của bạn)
git config user.name "Ten Cua Ban"
git config user.email "email-github@example.com"

# 3. Tạo file .env local từ file mẫu (KHÔNG commit file .env)
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 4. Cài thư viện
python -m pip install -r backend/requirements-dev.txt
cd frontend && npm ci && cd ..
```

### Dữ liệu dùng chung (không có trong Git)

File danh mục gốc `DANH MỤC TƯ LIỆU KHOA.xlsx` và các bộ file lớn (file số mẫu, dump…) **không commit**, để trên Google Drive của nhóm:

- Link: <https://drive.google.com/drive/folders/1l3r50BtnhMEMO6EoCyuC2_chG5NKQKkM?usp=drive_link>
- Chưa có quyền: bấm **Yêu cầu quyền truy cập** trên Drive, Bách (`I34cH`) duyệt.
- Tải về và đặt đúng tên, đúng chỗ để script chạy được: `local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx` (thư mục `local/` đã ignore).
- Không gửi link hoặc file ra ngoài nhóm: trong file có tên tác giả, người hướng dẫn thật.

---

## 2. Mô hình nhánh và môi trường

```text
[Issue] → feat/* ──(PR + CI + Review)──▶ develop  ──▶ môi trường DEV
                                            │
                                   (PR + QA test)
                                            ▼
                                         staging  ──▶ môi trường STAGING
                                            │
                              (Release PR + Trưởng nhóm duyệt)
                                            ▼
                                          main    ──▶ PROD (3 VM) ──▶ Tag vX.Y.Z
```

| Nhánh | Sống lâu? | Ai merge vào | Deploy tới |
|---|---|---|---|
| `develop` | Có, **nhánh mặc định** | Mọi người, qua PR từ `feat/*`, `fix/*`… | Dev: chạy `compose.yaml` trên máy |
| `staging` | Có | Trưởng nhóm, PR `develop → staging` | Staging: bản thử trước khi phát hành |
| `main` | Có | Trưởng nhóm, Release PR `staging → main` | Prod: 3 VM dùng để nghiệm thu, bảo vệ |
| `feat/*`, `fix/*`, `db/*`, `docs/*`, `chore/*` | Không, xoá sau khi merge | – | – |
| `hotfix/*` | Không | Tạo từ `main`, PR vào `main`, sau đó merge `main` ngược về `staging` và `develop` | Prod |

**Không code/push trực tiếp lên `develop`, `staging`, `main`.** Ba nhánh này cần bật branch protection trên GitHub (chủ repo: **Settings → Branches**): bắt buộc PR, CI xanh, ít nhất 1 approve, cấm force-push. Khi chưa bật, GitHub không chặn — mọi người tự giữ luật.

### Mỗi môi trường = một bộ FE + BE + DB + Storage, KHÔNG phải mỗi thành phần một nhánh

Sơ đồ trên bảng (dev env / staging / prod, mỗi khung có FE, BE, DB, FS) mô tả **môi trường triển khai**: mỗi môi trường chạy đủ 4 thành phần, lấy code từ **một** nhánh.

- **Không tạo `develop-fe`, `develop-be`, `develop-db`.** Repo là monorepo: một tính năng thường sửa cả API lẫn giao diện, tách nhánh thì FE và BE lệch nhau, chỉ phát hiện khi merge.
- **Frontend đi đúng quy trình này**, như Backend. Phân biệt bằng tên nhánh và scope commit, không phải bằng nhánh riêng:
  - `feat/fe-catalog-search`, `feat/be-loan-checkout`, `db/add-loans-table`
  - `feat(fe-catalog): add availability badge`
- Một tính năng cần cả BE và FE: làm chung một nhánh `feat/*`, hoặc BE merge trước theo `docs/api-contract.md`, FE làm sau.

### Đặt tên nhánh nhiệm vụ

Mỗi nhiệm vụ tạo **1 nhánh riêng** từ `develop` theo mẫu:
  - `feat/<ten-tinh-nang>` — tính năng mới (VD: `feat/auth-login`, `feat/catalog-search`)
  - `fix/<ten-loi>` — sửa lỗi (VD: `fix/pdf-download-header`)
  - `db/<ten-thay-doi>` — thêm migration/seed SQL (VD: `db/add-books-table`)
  - `docs/<ten-tai-lieu>` — cập nhật tài liệu, Postman collection (VD: `docs/api-contract-v1`)
  - `chore/<ten-viec>` — cấu hình dự án, CI, dependency (VD: `chore/update-gitignore`)

---

## 3. Quy trình cho mỗi nhiệm vụ

### Bước 0: Có Issue trước khi code
- Mọi việc (tính năng, sửa lỗi, tài liệu, cấu hình) đều phải có **một GitHub Issue**: tab **Issues → New issue →** chọn mẫu *Feature Task* hoặc *Bug Report*.
- Issue ghi: việc cần làm, phạm vi (DB/BE/FE), tiêu chí hoàn thành. Gán **Assignees** = người làm, thêm **Labels** (`enhancement`, `bug`, `documentation`).
- Bắt đầu làm thì comment kế hoạch ngắn vào Issue (agent lên plan cũng dán vào đây). Thấy việc khác ngoài phạm vi → tạo Issue mới, không làm lẫn.
- Tên nhánh nên kèm số Issue cho dễ tra: `feat/12-be-loan-checkout`.

### Bước 1: Chuyển về `develop` và kéo code mới nhất về máy
```bash
git checkout develop
git pull origin develop
```

### Bước 2: Tạo nhánh riêng cho nhiệm vụ của bạn
```bash
git checkout -b feat/catalog-search
```
*(Kiểm tra xem đã đúng nhánh chưa bằng `git branch` — dấu `*` phải nằm ở nhánh mới tạo.)*

### Bước 3: Code, chạy thử & chạy test
- Sửa/viết code trong đúng module được giao (`backend/app/modules/...`, `frontend/src/features/...`, `database/migrations/...`).
- Chạy test trước khi commit (giống CI, chạy từ thư mục gốc repo):
  - Backend: `python -m pytest backend/tests -q`
  - Frontend: `cd frontend && npm test && npm run build`

### Bước 4: Kiểm tra file thay đổi & Commit
```bash
# Xem những file nào đã thay đổi (kiểm tra kỹ để không add nhầm file rác)
git status

# Stage file muốn commit
git add backend/app/modules/catalog backend/tests/test_catalog.py

# Commit theo quy ước (xem mục 6)
git commit -m "feat(be-catalog): add search endpoint by title and faculty" -m "Refs #12"
```
- **Không dùng `git add .` / `git add -A`** khi chưa xem `git status`: dễ dính file nháp, file `.env`.
- Mỗi commit một thay đổi có nghĩa (làm xong một bước, test chạy được). Không gom "sửa linh tinh" vào một commit lớn.

### Bước 5: Push nhánh lên GitHub
```bash
# Lần đầu push nhánh này
git push -u origin feat/catalog-search

# Những lần push tiếp theo trên cùng nhánh chỉ cần:
git push
```

### Bước 6: Tạo Pull Request (PR), Review & Merge
1. Vào GitHub → bấm **Compare & pull request** (từ nhánh của bạn → **`develop`**). Kiểm tra lại ô *base* trước khi tạo PR.
2. Điền đầy đủ nội dung theo mẫu PR (mô tả đã làm gì, gắn `Closes #<số-issue>` nếu có, ảnh chụp nếu sửa UI).
3. Ở cột **Reviewers** bên phải, gắn ít nhất **1 thành viên khác** trong nhóm để review.
   - **Quy định bắt buộc của môn học (Mục IV.2):** Người review **phải mở tab `Files changed`**, nêu nhận xét kỹ thuật hoặc ghi rõ kết quả đã chạy thử (API/UI/SQL) — **không chỉ ghi `"OK"`** rồi bấm Approve.
4. Nếu người review góp ý cần sửa: cứ sửa code ngay trên nhánh cũ, `git commit` rồi `git push` — **PR sẽ tự động cập nhật**, không cần mở PR mới.
5. Khi GitHub Actions CI báo xanh (`backend`, `frontend`, `docker`) và đã có **Approve** → bấm **Squash and merge** (hoặc **Merge pull request**) → bấm **Delete branch** trên GitHub.
6. Dọn nhánh cũ ở máy local để chuẩn bị làm task mới:
   ```bash
   git checkout develop
   git pull origin develop
   git branch -d feat/catalog-search
   ```

---

## 3b. Phát hành: `develop` → `staging` → `main` (Trưởng nhóm phụ trách)

**Lên staging** (khi `develop` đủ một nhóm tính năng):
1. Mở PR `develop → staging`, tiêu đề `release: staging YYYY-MM-DD`, liệt kê các PR/Issue có trong đợt.
2. Đầu mối kiểm thử chạy kịch bản QA trên môi trường staging (luồng mượn, trả, biên mục, phân quyền). Ghi kết quả vào PR.
3. Lỗi phát hiện ở staging: sửa bằng nhánh `fix/*` từ `develop`, merge vào `develop`, rồi cập nhật lại PR lên staging. **Không sửa thẳng trên `staging`.**

**Lên prod:**
1. Mở Release PR `staging → main`, Trưởng nhóm duyệt.
2. Merge (dùng **Create a merge commit**, không squash, để lịch sử của từng người vẫn còn).
3. Gắn tag và tạo GitHub Release:
   ```bash
   git checkout main && git pull origin main
   git tag -a v1.0.0 -m "Release v1.0.0"
   git push origin v1.0.0
   ```
4. Triển khai lên 3 VM theo `infra/README.md`, kiểm tra lại các luồng chính.

**Sửa gấp trên prod (hotfix):** tạo `hotfix/*` từ `main` → PR vào `main` → tag bản vá (`v1.0.1`) → mở PR `main → staging` và `staging → develop` để hai nhánh kia có bản sửa.

---

## 4. Đồng bộ code mới khi đang làm dở (tránh Merge Conflict)

Nếu bạn đang làm trên nhánh `feat/catalog-search` được vài ngày và trong lúc đó bạn khác đã merge code mới lên `develop`, hãy kéo `develop` vào nhánh của bạn:

```bash
git fetch origin
git merge origin/develop
```

- Nếu không có xung đột → chạy lại test rồi `git push`.
- Nếu Git báo **CONFLICT**: mở các file bị đánh dấu `<<<<<<<`, chọn giữ lại phần code đúng (hỏi lại người viết phần kia nếu chưa rõ), sau đó:
  ```bash
  git add <file-da-sua-conflict>
  git commit -m "chore: resolve merge conflict with develop"
  git push
  ```

---

## 5. Xử lý nhanh tình huống hay gặp

- **Lỡ code nhầm trên `develop` / `main` (chưa commit):**
  ```bash
  # Tạo nhánh mới ngay — toàn bộ thay đổi chưa commit sẽ đi theo sang nhánh mới
  git checkout -b feat/ten-nhiem-vu
  ```
- **Kiểm tra mình đang đứng ở nhánh nào & trạng thái file:**
  ```bash
  git branch
  git status
  ```
- **Chuyển sang làm thử nhánh của thành viên khác để review/test:**
  ```bash
  git fetch origin
  git checkout <ten-nhanh-cua-ban-khac>
  git pull
  ```

---

## 6. Quy ước Commit Message

Theo chuẩn Conventional Commits: `<type>(<scope>): <mô tả ngắn gọn>` — tiếng Anh hoặc tiếng Việt đều được, viết ở thể mệnh lệnh, không quá ~72 ký tự.

| `type` | Dùng khi |
|---|---|
| `feat` | Thêm tính năng |
| `fix` | Sửa lỗi |
| `db` | Migration, seed, script SQL |
| `test` | Chỉ thêm/sửa test |
| `docs` | Chỉ sửa tài liệu |
| `refactor` | Đổi cấu trúc code, không đổi hành vi |
| `chore` | Cấu hình, CI, dependency, Docker |

**`scope`** cho biết phần nào của hệ thống: `be-<module>` (Backend), `fe-<feature>` (Frontend), `migrations`, `infra`, `ci`, `deps`, `readme`…

- `feat(be-auth): add jwt login endpoint`
- `feat(fe-catalog): add availability badge`
- `fix(be-loans): lock last copy with SELECT ... FOR UPDATE`
- `db(migrations): add 002_create_titles.sql`
- `test(be-catalog): add unit tests for search filter`
- `docs(readme): update local setup steps`
- `chore(deps): add python-multipart to requirements`

**Liên kết với Issue:**
- Trong commit: thêm dòng `Refs #<số>` ở thân commit (lệnh `-m` thứ hai) để Issue hiện lịch sử commit.
- Trong mô tả PR: ghi `Closes #<số>` → merge PR là Issue tự đóng.
- Commit có AI hỗ trợ: vẫn phải hiểu và giải thích được; ghi phạm vi vào `AI_USAGE.md` trong cùng PR.

---

## 6b. Quản lý công việc trên GitHub

| Ở đâu | Dùng để |
|---|---|
| **Issues** | Danh sách việc. Mỗi Issue: 1 người phụ trách, tiêu chí hoàn thành. Lọc việc của mình: `is:open assignee:@me` |
| **Pull requests** | Kết quả của Issue. Review, CI, thảo luận code |
| **Labels** | `enhancement`, `bug`, `documentation`, `question`… |
| **README – Bảng phân công** | Cập nhật cột *Minh chứng* bằng link PR/Issue (môn học yêu cầu) |

- Trạng thái một việc: Issue **mở, chưa assign** = chưa ai nhận · **có assignee** = đang làm · **có PR liên kết** = chờ review · **đóng** = đã merge.
- Mỗi tuần (hoặc trước buổi họp), Trưởng nhóm lọc Issue mở, nhắc việc trễ, gom việc đã merge để lên `staging`.
- Bị chặn (chờ API, chờ schema của bạn khác): comment trong Issue và tag người liên quan, đừng chỉ nhắn riêng — để lại dấu vết cho báo cáo.

---

## 7. File KHÔNG được commit & Quy tắc Database Migration

### File KHÔNG được push lên Git
`.gitignore` đã tự động chặn — tuyệt đối không dùng `git add -f`:
- File bí mật: `.env`, `.env.local`, mật khẩu DB, API key.
- Thư mục cài đặt/build: `node_modules/`, `.venv/`, `__pycache__/`, `dist/`.
- Cấu hình AI cá nhân trên từng máy: `.claude/`, `.cursor/`, `.gemini/`, `.codex/`, `.agent/`, `.mcp.json`, `CLAUDE.local.md`, `graphify-out/`, `AGENTS.md`/`CLAUDE.md` trong thư mục con... (xem đủ ở mục 2 của `.gitignore`).
- File nháp, file AI sinh ra mà chưa muốn chia sẻ, dữ liệu riêng: đặt vào `local/` hoặc `scratch/` (đã ignore sẵn).
- **Ngoại lệ phải commit:**
  - `AI_USAGE.md` (môn học yêu cầu ghi phạm vi dùng AI).
  - `AGENTS.md` và `CLAUDE.md` **ở gốc repo**: luật chung cho agent của cả nhóm (xem mục 8).

---

## 8. Làm việc với AI agent

Mỗi người tự điều khiển agent riêng, nên phải có một nguồn sự thật chung, nếu không mỗi agent sẽ tự lên task và plan khác nhau.

| Thứ gì | Để ở đâu |
|---|---|
| Luật cho agent | `AGENTS.md` (Codex, Cursor, Copilot đọc trực tiếp; `CLAUDE.md` chỉ có dòng `@AGENTS.md` để Claude Code đọc cùng nội dung). Agent khác: tự trỏ cấu hình tới `AGENTS.md` |
| Yêu cầu, thiết kế | `docs/feature-spec.md`, `docs/database-erd.md`, `docs/api-contract.md` |
| Task | GitHub Issues |
| Plan của task | Comment trong Issue hoặc mô tả PR |
| Cấu hình cá nhân | `CLAUDE.local.md`, `.claude/settings.local.json`, `.cursor/`… (ignore) |

- Muốn thêm luật riêng cho agent của mình: ghi vào `CLAUDE.local.md` (hoặc file cá nhân tương đương), **không sửa `AGENTS.md`**. Luật chung cần đổi → mở PR, cả nhóm duyệt (`.github/CODEOWNERS` tự gắn reviewer).
- File plan agent tạo trên máy (`docs/superpowers/`…) chỉ là nháp. Chốt plan thì dán vào Issue.
- PR đổi schema/API mà không cập nhật ERD/API contract thì reviewer không approve (mẫu PR có ô kiểm tra).

**Chỉ muốn ẩn file trên máy mình** (công cụ riêng, không cần cả nhóm biết): thêm vào `.git/info/exclude` thay vì sửa `.gitignore`. File này có cú pháp giống `.gitignore` nhưng không bị commit.

**Lỡ commit một file trước khi nó bị ignore:** thêm vào `.gitignore` chưa đủ, phải gỡ khỏi Git (file trên máy vẫn còn):
```bash
git rm --cached -r .claude/
git commit -m "chore: stop tracking local AI config"
```

Kiểm tra một file có bị ignore không và do dòng nào: `git check-ignore -v <đường-dẫn>`.

### Quy tắc với Database SQL Migration (`database/migrations/`)
- Đánh số tăng dần: `001_init.sql`, `002_create_users.sql`, `003_create_documents.sql`...
- **Không sửa file migration đã merge lên `develop`** — nếu cần chỉnh bảng, tạo file migration mới với số tiếp theo.
- Thông báo trong nhóm khi có migration mới để mọi người chạy đồng bộ trên DB local.
