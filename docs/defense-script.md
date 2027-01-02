# Kịch bản trình diễn 15 phút và phân công bảo vệ cuối kỳ

Tài liệu điều phối buổi bảo vệ Project cuối kỳ cho nhóm **120 YÊN LÃNG** (học phần Cơ sở dữ liệu Web và Hệ thống thông tin), phục vụ đồng bộ với bộ slide Beamer tại `report/slides/main.tex` và báo cáo LaTeX tại `report/main.tex` (bổ sung ở Đợt 2 của Issue #66, PR #75).

---

## 1. Phân bố thời lượng trình diễn 15 phút

| Mốc thời gian | Thời lượng | Nội dung trình bày và thao tác trực tiếp | Người phụ trách chính | Màn hình hoặc lệnh minh hoạ |
| --- | :-: | --- | --- | --- |
| `00:00–02:00` | 2 phút | Giới thiệu bài toán quản lý tư liệu khoa (`3.472` dòng Excel, 8 sheet), phạm vi M1–M12, kiến trúc 03 VM tách biệt và cấu hình tường lửa | Trần Quang Ngọc (`@ngocq6867-png`) | Slide tổng quan; lệnh `docker compose ps` và kiểm tra cổng giữa VM 1, VM 2, VM 3 |
| `02:00–04:30` | 2,5 phút | Trình diễn phía Khách và Bạn đọc (tra cứu không dấu `pg_trgm`, lọc trạng thái sẵn có `v_title_availability`, đổi song ngữ VI/EN và sáng/tối, tải tệp `public` thành công và chặn `401` với tệp `member`, tự đăng nhập vào `/tai-khoan`) | Nguyễn Văn Bách (`@I34cH`) | Trình duyệt mở địa chỉ VM 1 (`/`, `/tra-cuu`, `/tai-lieu/:id`, `/tai-khoan`) ở khung máy tính và di động (`360px`) |
| `04:30–06:30` | 2 phút | Trình diễn Trợ lý hỏi đáp thư viện M12 (hỏi quy định sinh viên VI/EN, gợi ý sách kèm trích dẫn bấm về `/tai-lieu/:id`, hỏi chủ đề ngoài danh mục không bịa nguồn, đăng nhập Bạn đọc và hỏi nợ phạt bị từ chối truy cập dữ liệu cá nhân) | Hoàng Phi Hùng (`@Hoanghung1008`) | Widget Trợ lý hỏi đáp trên trang công khai; đối chiếu bảng kiểm thử trong [chatbot-verification.md](./chatbot-verification.md) |
| `06:30–10:30` | 4 phút | Trình diễn 03 luồng nghiệp vụ chính L1–L3 trên giao diện Thủ thư/Admin (duyệt thẻ M2, mượn tại quầy L1, trả sách trễ hạn sinh phạt và gán giữ chỗ L2, hàng đợi chuẩn hoá và sửa hàng loạt L3, báo cáo S2/S3/B2/Q1) | Nguyễn Văn Bách & Lê Thái Hùng Anh | `/thu-thu/luu-thong`, `/thu-thu/chuan-hoa`, `/thu-thu/bao-cao`, `/thu-thu/quan-tri` |
| `10:30–13:30` | 3 phút | Chạy kiểm thử CSDL chuyên sâu trực tiếp trên PostgreSQL 16 (tranh chấp 2 thủ thư mượn bản cuối trả `201` và `409`, đối chiếu `EXPLAIN (ANALYZE, BUFFERS)` trên `130.000` `loan_items` và `200.000` `search_logs`, quy trình `backup.sh` và `restore.sh` cho DB cùng tệp số MinIO) | Lê Thái Hùng Anh (`@r3ijun`) | Terminal chạy `pytest -k concurrent`, bảng [database-benchmark.md](./database-benchmark.md) và log `restore.sh` |
| `13:30–15:00` | 1,5 phút | Tổng kết quy trình Git `develop -> staging -> main`, kết quả kiểm thử tự động (Backend `111` ca, Frontend `76` ca, CI 3 job), hạn chế hiện tại và hướng mở rộng | Trần Quang Ngọc (`@ngocq6867-png`) | Slide tổng kết và bảng phân công trên [README.md](../README.md) |

---

## 2. Danh mục chuẩn bị kỹ thuật trước giờ bảo vệ (T-30 phút)

1. Kiểm tra trạng thái chạy sống trên cả ba máy ảo:
   - VM 3: `docker compose ps` xác nhận PostgreSQL 16 `healthy` và MinIO `Up`, kiểm tra sẵn sàng MinIO bằng `curl -fsS http://127.0.0.1:9000/minio/health/live`, đồng thời xác nhận số bản ghi `titles = 3.400`, `book_copies = 3.351`, `title_files = 280`.
   - VM 2: `curl -fsS http://<VM2_IP>:8000/health` trả `{"status":"ok","service":"digital-library-api"}` và `curl -fsS "http://<VM2_IP>:8000/api/v1/documents?page_size=1"` xác nhận kết nối PostgreSQL hoạt động.
   - VM 1: truy cập địa chỉ web (HTTP/HTTPS), kiểm tra `GET /api/v1/documents?page_size=1` đi qua Nginx reverse proxy và xác nhận từ VM 1 không mở được cổng `5432` hay `9000` sang VM 3.
2. Mở sẵn bốn cửa sổ hoặc hồ sơ trình duyệt tách biệt (tránh lẫn JWT giữa các vai trò):
   - Cửa sổ ẩn danh: Khách (trình diễn tra cứu, tải tệp `public`, chặn tệp `member` và Chatbot M12).
   - Hồ sơ Bạn đọc: tài khoản `reader@library.local` có thẻ `active` (trình diễn `/tai-khoan`, gia hạn, đặt giữ chỗ, kiểm tra Chatbot M12 từ chối dữ liệu cá nhân).
   - Hồ sơ Thủ thư: tài khoản `librarian@library.local` (trình diễn quầy lưu thông L1/L2, chuẩn hoá L3, báo cáo S1–S7/B1–B6/Q1).
   - Hồ sơ Admin: tài khoản `admin@library.local` (trình diễn chính sách `reader_types`, miễn phạt, gộp trùng danh mục M4c, nhật ký thay đổi).
3. Chọn trước một đầu tài liệu còn đúng 1 bản sao `available` để trình diễn mượn và đặt giữ chỗ, đồng thời mở sẵn một cửa sổ terminal đặt biến `TEST_DATABASE_URL` trỏ sang một cơ sở dữ liệu PostgreSQL thử nghiệm riêng (tuyệt đối không trỏ vào cơ sở dữ liệu trình diễn) rồi chạy bài kiểm thử tranh chấp song song:
   ```bash
   # Linux / macOS:
   TEST_DATABASE_URL="postgresql+psycopg://<USER>:<PASS>@127.0.0.1:5432/<TEST_DB>" \
     python -m pytest backend/tests/test_borrowing_api.py -k "concurrent" -v
   # Windows PowerShell:
   # $env:TEST_DATABASE_URL = "postgresql+psycopg://<USER>:<PASS>@127.0.0.1:5432/<TEST_DB>"
   # python -m pytest backend/tests/test_borrowing_api.py -k "concurrent" -v
   ```
4. Tạo sẵn một bản sao lưu gần nhất bằng `infra/vm3-db-storage/backup.sh` (gồm `.dump` và `_files.tar.gz`) để sẵn sàng trình bày hoặc chạy khôi phục thử sang cơ sở dữ liệu phụ nếu hội đồng yêu cầu.

---

## 3. Phân công trình bày và trọng tâm vấn đáp cá nhân

Theo yêu cầu học phần, mỗi thành viên cần nắm vững phần nghiệp vụ mình phụ trách và trực tiếp giải thích được truy vấn SQL cùng bài kiểm thử liên quan mà không dùng công cụ AI trong buổi vấn đáp.

### 3.1. Trần Quang Ngọc (`@ngocq6867-png`), Trưởng nhóm, tích hợp và triển khai 3 VM

- **Phạm vi nắm chính:** Kiến trúc mạng 03 VM, luồng phát hành `develop -> staging -> main`, cấu hình biến môi trường, kiểm soát proxy `TRUSTED_PROXY_IPS` và quy tắc tường lửa `DOCKER-USER` / Security Group.
- **SQL và kiểm thử cần giải thích trôi chảy:**
  - Kiểm tra tiến trình API sống ở `/health` (`{"status":"ok","service":"digital-library-api"}`), kiểm tra kết nối PostgreSQL qua `GET /api/v1/documents?page_size=1` và truy vấn bảng `schema_migrations` (`001`–`006`).
  - Cách kiểm chứng cách ly mạng (VM 1 gọi được VM 2 cổng `8000`, bị chặn khi kết nối trực tiếp tới VM 3 cổng `5432`/`9000`; MinIO Console `9001` chỉ nghe trên `127.0.0.1`).
  - Cơ chế duyệt `X-Forwarded-For` từ phải sang trái theo danh sách `TRUSTED_PROXY_IPS` trong `backend/app/modules/chat/router.py` để ngăn vượt ngưỡng `429`.

### 3.2. Lê Thái Hùng Anh (`@r3ijun`), CSDL, Backend nghiệp vụ dữ liệu và hiệu năng

- **Phạm vi nắm chính:** Thiết kế 28 bảng nghiệp vụ (chuẩn hoá 3NF/BCNF, không lưu cột tính được), 3 Views (`v_title_availability`, `v_title_quality`, `v_reader_debt`), pipeline nhập 8 sheet Excel (`SAVEPOINT` cô lập dòng lỗi), transaction đa bảng và benchmark `EXPLAIN (ANALYZE, BUFFERS)`.
- **SQL và kiểm thử cần giải thích trôi chảy:**
  - Thứ tự khoá dòng toàn cục `readers -> book_copies (id ASC) -> loan_items -> reservations` kết hợp chỉ mục duy nhất một phần `loan_items (copy_id) WHERE status = 'borrowed'` chống mượn trùng (`201` và `409`) và chống deadlock AB-BA.
  - Cơ chế `SELECT ... FOR UPDATE SKIP LOCKED` trong phân bổ hàng chờ giữ chỗ M6 khi hai bản sao được trả đồng thời.
  - Kết quả 04 chỉ mục hiệu năng trên `130.000` `loan_items` và `200.000` `search_logs` (S3 nhanh hơn `10,1x`, B2 `13,0x`, B4 `4,5x`, B5/Loans `55,9x`, tra cứu `pg_trgm` `24,6x`) và giải thích nguyên nhân giảm mạnh `shared hit` blocks.
  - Quy trình khôi phục 3 pha (`pre-data`, `data`, `post-data`) trong `infra/vm3-db-storage/restore.sh` khắc phục lỗi `search_path` cho hàm `unaccent` trên PostgreSQL 16.

### 3.3. Nguyễn Văn Bách (`@I34cH`), giao diện học thuật, đặc tả nghiệp vụ và bộ tệp mẫu

- **Phạm vi nắm chính:** Đặc tả 12 module trong [feature-spec.md](./feature-spec.md), thiết kế vòng đời 5 trạng thái, quy trình sinh 120 tài liệu/280 tệp số mẫu (`generate_sample_files.py`), kiến trúc React 18 + CSS thuần (song ngữ VI/EN, sáng/tối, responsive `360px`), tách tầng `apiClient.js` và xử lý đồng bộ trạng thái tải/rỗng/lỗi.
- **SQL và kiểm thử cần giải thích trôi chảy:**
  - Truy vấn view `v_title_availability` trả về các chỉ số tồn kho tính động (`total`, `lend_total`, `lend_available`, `out_of_service`, `earliest_due_at`, `waiting_count`, `shelves`) mà không lưu cột dẫn xuất dư thừa, từ đó hàm `describeAvailability` trong `frontend/src/features/catalog/availability.js` suy ra năm trạng thái hiển thị trên trang Tra cứu và Chi tiết tài liệu.
  - Truy vấn danh mục kèm tham số hoá tìm không dấu `fn_normalize_vi_text` và phân quyền tải tệp `public` so với `member` trên `title_files` (ghi nhận `title_views` với `action = 'download'`).
  - Bộ 76 ca kiểm thử Frontend (`node --test`), bảo đảm khớp khoá từ điển VI/EN, xử lý mã lỗi `401`/`403`/`409`/`422` và không chứa dữ liệu giả.

### 3.4. Hoàng Phi Hùng (`@Hoanghung1008`), Trợ lý hỏi đáp M12, bảo mật Frontend và Nginx VM 1

- **Phạm vi nắm chính:** Giao diện và luồng trạng thái `LibraryChatbotWidget` (`chatbotApi.js`: giới hạn 500 ký tự, lịch sử 6 lượt, gắn trích dẫn bấm về `/tai-lieu/:id`, phân loại lỗi `422`/`429`/`503`), cấu hình Nginx VM 1 (HTTPS, gzip, header bảo mật OWASP, CSP tách `theme-init.js`), chống CSV Formula Injection và tối ưu WCAG 2.1 AA.
- **SQL và kiểm thử cần giải thích trôi chảy:**
  - Truy vấn chỉ đọc công khai của Chatbot M12 trên `titles`, `authors`, `categories`, `v_title_availability` và `reader_types` trong `backend/app/modules/chat/repository.py` (hoàn toàn không truy vấn `readers`, `loans`, `fines`).
  - Minh chứng an toàn Chatbot trong [chatbot-verification.md](./chatbot-verification.md): nguồn trích dẫn khớp bản ghi `titles`, không bịa tài liệu ngoài danh mục, từ chối câu hỏi dữ liệu cá nhân ngay cả khi đã đăng nhập JWT, không lưu `search_logs`/`title_views` và giới hạn tần suất `429`.
  - Kiểm thử đơn vị `chatbotApi.js` và kiểm tra header bảo mật / chặn tệp ẩn (`/.env` trả `404`) trên Nginx VM 1.

---

## 4. Câu hỏi phản biện dự kiến và gợi ý trả lời ngắn gọn

| Chủ đề câu hỏi từ hội đồng | Ý chính cần trả lời dựa trên thiết kế và mã nguồn |
| --- | --- |
| Tại sao không lưu sẵn cột `available_copies`, `is_overdue` hay `total_debt` để truy vấn nhanh hơn? | Lưu cột tính được dễ lệch số liệu khi nhiều luồng cập nhật đồng thời. Hệ thống tính động qua 3 Views (`v_title_availability`, `v_reader_debt`, `v_title_quality`) kết hợp chỉ mục một phần (`idx_loan_items_due_at_borrowed`), vừa giữ tính nhất quán tuyệt đối vừa đạt tốc độ `0,41 ms` cho báo cáo S3 trên `130.000` dòng `loan_items`. |
| Nếu hai thủ thư nhấn xác nhận cho mượn cùng một cuốn sách tại cùng một mili-giây thì sao? | Backend khoá dòng bản sao bằng `SELECT ... FOR UPDATE` trong transaction (theo thứ tự `readers -> book_copies` chống deadlock), đồng thời PostgreSQL có lớp bảo vệ thứ hai là unique index một phần `(copy_id) WHERE status = 'borrowed'`. Giao dịch đến sau nhận `409 Conflict` và rollback sạch. |
| Dữ liệu hành vi `search_logs` và `title_views` có bị nhầm với log kỹ thuật của máy chủ không? | Không. Hai bảng này lưu dữ liệu nghiệp vụ phục vụ trực tiếp báo cáo hành vi B1–B4, tính cầu vượt cung S7 và đề xuất mua sách M10 (như phát hiện từ khoá tìm ra 0 kết quả ở B2). Nhật ký request và lỗi máy chủ nằm ở log Uvicorn/Nginx, không đưa vào CSDL. |
| Chatbot M12 lấy dữ liệu từ đâu và làm sao bảo đảm không bịa sách hoặc lộ nợ của bạn đọc khác? | Endpoint `POST /api/v1/chat/ask` kiểm tra chặn mẫu câu hỏi dữ liệu cá nhân trước khi truy vấn DB, tầng repository chỉ đọc các bảng công khai (`titles`, `reader_types`, `v_title_availability`), còn danh sách `sources` trả về luôn dựng trực tiếp từ bản ghi PostgreSQL vừa truy xuất nên không thể tự sinh `title_id` hay `call_number` ảo. |
| Tại sao trên Ubuntu chạy Docker chỉ bật `ufw` lại chưa đủ để chặn VM 1 truy cập PostgreSQL trên VM 3? | Docker chèn quy tắc `DNAT`/`FORWARD` trước chuỗi `INPUT` của `ufw`, làm gói tin tới cổng đã publish đi vòng qua `ufw`. Do đó nhóm dùng Cloud Security Group (trên môi trường Cloud) hoặc chèn quy tắc vào chuỗi `DOCKER-USER` (trên VM tự quản) để chỉ cho phép địa chỉ IP của VM 2 kết nối cổng `5432` và `9000`. |
| Backup chỉ có `pg_dump` đã đủ để khôi phục toàn bộ thư viện số chưa? | Chưa đủ, vì tệp PDF và ảnh bìa nằm trong MinIO trên VM 3 (CSDL chỉ lưu metadata và `storage_key`). Vì vậy `backup.sh` sao lưu đồng thời cả tệp `.dump` PostgreSQL lẫn gói `_files.tar.gz` từ MinIO với quyền `0600`, còn `restore.sh` khôi phục cả hai sang cơ sở dữ liệu và bucket thử nghiệm độc lập, đồng thời chặn ghi đè trực tiếp hệ thống đang chạy. |
