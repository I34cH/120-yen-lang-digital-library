# AGENTS.md – Luật chung cho mọi AI agent trong repo này

File này được commit và áp dụng cho **mọi** agent (Claude Code, Codex, Cursor, Copilot, Antigravity…) của cả 4 thành viên. Cấu hình riêng của từng người (model, quyền, skill) để trong `CLAUDE.local.md`, `.claude/`, `.cursor/`… – các file đó bị ignore và **không được ghi đè luật ở đây**.

Dự án: Hệ thống quản lý thư viện số – học phần CSDL Web & HTTT. PostgreSQL · FastAPI · React · triển khai 3 VM.

## 1. Nguồn sự thật – đọc trước khi lên plan

Trước khi lập kế hoạch hay viết code cho bất kỳ task nào, đọc phần liên quan của:

| File | Nội dung | Khi nào phải đọc |
|---|---|---|
| `docs/feature-spec.md` | Yêu cầu: module M1–M11, luồng L1–L3, vòng đời trạng thái, quyền, trường hợp biên | Mọi task |
| `docs/database-erd.md` | Bảng, cột, ràng buộc, view, chỉ mục | Task chạm CSDL hoặc truy vấn |
| `docs/api-contract.md` | Endpoint, request/response, mã lỗi, quyền | Task chạm Backend hoặc gọi API từ Frontend |
| `docs/architecture.md`, `infra/README.md` | 3 VM, môi trường, cấu hình | Task hạ tầng, Docker, CI |
| `CONTRIBUTING.md` | Luồng nhánh, commit, PR | Trước khi tạo nhánh, commit, mở PR |

**Mâu thuẫn giữa task và tài liệu:** dừng lại và hỏi người dùng. Không tự chọn một bên, không tự sửa tài liệu cho khớp với code.

## 2. Task và plan phải nằm trên GitHub, không chỉ trên máy

- Mỗi việc phải có **một GitHub Issue** (người phụ trách, điều kiện hoàn thành). Chưa có thì tạo bằng `gh issue create` theo mẫu `.github/ISSUE_TEMPLATE/feature_task.md`, sau khi người dùng đồng ý.
- **Plan của task ghi vào Issue** (comment) hoặc mô tả PR. File plan/todo agent tạo trên máy (`docs/superpowers/`, `.claude/`, `local/`…) chỉ là nháp, không có giá trị với người khác.
- Không làm việc ngoài phạm vi Issue. Thấy việc khác cần làm → đề xuất tạo Issue mới.

## 3. Thiết kế chỉ đổi qua PR, cùng lúc với code

- Đổi schema (bảng, cột, ràng buộc, chỉ mục) → **cùng PR** phải có: migration mới trong `database/migrations/` (đánh số tiếp theo, không sửa migration đã merge) và cập nhật `docs/database-erd.md`.
- Đổi API (endpoint, tham số, response, mã lỗi, quyền) → **cùng PR** phải cập nhật `docs/api-contract.md`.
- Đổi phạm vi, quy tắc nghiệp vụ → sửa `docs/feature-spec.md` trong PR riêng, cả nhóm duyệt.
- Chỉ dùng tên bảng, tên cột, trạng thái, mã module có trong tài liệu. Không tự đặt tên mới hay thêm trạng thái mới.

## 4. Quy ước code

- Backend: mỗi module một thư mục `backend/app/modules/<module>/`. Truy vấn SQL **luôn tham số hoá**. Kiểm tra quyền ở Backend (dependency theo vai trò), không dựa vào việc ẩn nút ở Frontend.
- Nghiệp vụ ghi nhiều bảng (mượn, trả, gộp trùng, thu tiền) phải chạy trong **một transaction**.
- Frontend: mỗi tính năng một thư mục `frontend/src/features/<feature>/`. Gọi API qua `src/core/apiClient.js`. Màn hình nào cũng có trạng thái đang tải / rỗng / lỗi. Không dùng dữ liệu giả (mock) trong giao diện nộp bài.
- Không đưa bí mật vào code. Biến môi trường mới → thêm vào `.env.example` tương ứng.

## 5. Kiểm thử trước khi báo xong

- Backend: `python -m pytest backend/tests -q`
- Frontend: `cd frontend && npm test && npm run build`
- Logic mới có nhánh rẽ hoặc ghi dữ liệu → có ít nhất một test cho ca thành công và một ca lỗi/biên (lấy từ bảng "trường hợp biên" trong spec).
- Báo cáo đúng sự thật: test nào chưa chạy hoặc đang fail thì nói rõ.

## 6. Git

- Làm trên nhánh `feat/*`, `fix/*`, `db/*`, `docs/*`, `chore/*` tạo từ `develop`. **Không commit hay push thẳng lên `develop`, `staging`, `main`.**
- Commit theo Conventional Commits, có scope: `feat(be-loans): …`, `feat(fe-catalog): …`.
- PR vào `develop`, điền đủ mẫu PR, ghi `Closes #<issue>`.
- Commit có AI hỗ trợ: người làm vẫn phải hiểu và giải thích được khi bảo vệ. Ghi phạm vi hỗ trợ vào `AI_USAGE.md`.
- Không thêm file cấu hình AI cá nhân vào commit. Không dùng `git add -f` để vượt `.gitignore`.
