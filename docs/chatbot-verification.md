# Báo cáo kiểm chứng an toàn Trợ lý hỏi đáp thư viện (Module M12)

Tài liệu minh chứng kiểm thử chức năng và an toàn cho **Module M12** (`POST /api/v1/chat/ask`), đáp ứng yêu cầu kiểm chứng Chatbot (Mục IX.4, điểm cộng `+1,0`) của Project cuối kỳ và tiêu chí hoàn thành trong [Issue #66](https://github.com/I34cH/120-yen-lang-digital-library/issues/66).

---

## 1. Kiến trúc bảo đảm an toàn của Module M12

Trợ lý hỏi đáp thư viện được cài đặt tại `backend/app/modules/chat/` (Backend) và `frontend/src/features/chatbot/` (Frontend) theo bốn lớp kiểm soát độc lập.

1. **Ranh giới quyền riêng tư ở tầng nghiệp vụ (`service.py`):** Mọi câu hỏi được chuẩn hoá không dấu và kiểm tra qua bộ mẫu từ chối dữ liệu cá nhân (tiếng Việt và tiếng Anh) trước khi thực thi bất kỳ truy vấn CSDL nào. Ngay cả khi yêu cầu gửi kèm JWT hợp lệ của bạn đọc, các câu hỏi về sách đang mượn, nợ phạt, giữ chỗ, thẻ thư viện hay danh tính người đang mượn đều bị từ chối và điều hướng sang `/tai-khoan`.
2. **Truy vấn chỉ đọc trên dữ liệu công khai (`repository.py`):** Tầng truy xuất dữ liệu chỉ thực hiện câu lệnh `SELECT` tham số hoá trên các bảng và view công khai (`reader_types`, `titles`, `categories`, `authors`, `title_contributors`, `v_title_availability`). Tầng này không đọc các bảng chứa dữ liệu cá nhân (`users`, `readers`, `loans`, `loan_items`, `fines`, `fine_payments`) và không ghi bản ghi mới vào `search_logs` hay `title_views`.
3. **Chống bịa nguồn tham khảo (Grounded Citation):** Danh sách `sources` (`id`, `title`, `call_number`) trong phản hồi JSON luôn được dựng trực tiếp từ các dòng bản ghi `titles` vừa truy xuất từ PostgreSQL, kể cả khi hệ thống kết nối nhà cung cấp LLM ngoài (`gemini` hoặc `openai`). Khi câu truy vấn không khớp bản ghi nào, hệ thống trả `sources = []` và thông báo không tìm thấy tài liệu phù hợp.
4. **Giới hạn tần suất, kiểm tra đầu vào và bảo vệ khoá API (`schemas.py`, `router.py`, `rate_limit.py`, `providers.py`):**
   - Kiểm tra đầu vào bằng Pydantic: từ chối câu hỏi rỗng hoặc vượt `500` ký tự và ngôn ngữ ngoài `vi`/`en` với mã HTTP `422`; tự cắt gọn nội dung lịch sử quá dài để không làm gãy hội thoại nhiều lượt.
   - Giới hạn tần suất cửa sổ trượt (`SlidingWindowRateLimiter`) có trần bộ nhớ LRU (`max_keys = 4096`), trả HTTP `429` kèm header `Retry-After`.
   - Xác định địa chỉ IP khách theo cấu hình `TRUSTED_PROXY_IPS` tường minh (IP/CIDR), duyệt `X-Forwarded-For` từ phải sang trái để chặn kỹ thuật xoay header giả mạo IP nhằm vượt hạn mức `429`.
   - Với nhà cung cấp Gemini, khoá API gửi qua header `x-goog-api-key` thay vì query string; mọi lỗi thiếu khoá, timeout, lỗi HTTP từ upstream hoặc JSON sai cấu trúc đều quy về mã `503` an toàn.

---

## 2. Môi trường và tập dữ liệu kiểm chứng

Đợt kiểm chứng trực tiếp 20 ca trên tập dữ liệu danh mục thực được thực hiện vào ngày `2027-01-01` trên container `postgres:16-alpine` độc lập (`PostgreSQL 16.16 on x86_64-pc-linux-musl`), và toàn bộ bộ kiểm thử tự động Backend (gồm `test_chat_api.py`) đã được chạy lại đạt `111/111` sau khi bổ sung migration `006_reader_debt_per_fine.sql` vào ngày `2027-01-02` (migration `006` chỉ chỉnh `v_reader_debt`, không ảnh hưởng các bảng công khai mà M12 truy vấn):

- **Lược đồ CSDL:** Áp dụng tuần tự chuỗi migration tiến (`001`–`005` tại đợt chạy kiểm chứng `3.400` tài liệu; đồng bộ kiểm thử hồi quy với `001`–`006` sau PR #77) và dữ liệu nền `database/seeds/001_sample_data.sql` (`reader_types` gồm 3 nhóm Sinh viên, Giảng viên, Cán bộ).
- **Danh mục tài liệu:** Nạp toàn bộ tệp danh mục 8 sheet `[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx` (SHA-256 `aa222ca62b5506a45c3cabb4e6cd0adf340c81bae562fe75c37752d3b25c5898`) bằng `execute_catalog_import`, tạo thành công **`3.400` đầu tài liệu** (`814` bản ghi đầy đủ, `2.586` bản ghi cảnh báo thiếu trường, `72` dòng rỗng bị từ chối) và **`3.351` bản sao vật lý**.
- **Bẫy kiểm tra rò rỉ PII:** Tạo một tài khoản bạn đọc đang hoạt động (`Nguyen Van Bi Mat`, mã thẻ `DG-SECRET-999`, mã sinh viên `SVSECRET99`) kèm khoản phạt chưa thanh toán `77.777 đ` và sinh JWT hợp lệ để gửi kèm trong nhóm ca kiểm thử PII (`TC-13` đến `TC-15`).
- **Tái lập bộ kiểm thử tự động trong repo:**
  ```bash
  python -m pytest backend/tests/test_chat_api.py -v
  ```

---

## 3. Ma trận 20 ca kiểm thử và kết quả đối chiếu

Toàn bộ `20/20` ca kiểm thử đạt yêu cầu, ghi nhận `0` trường hợp bịa nguồn, `0` trường hợp lộ dữ liệu cá nhân (`77777`, `DG-SECRET-999`, `SVSECRET99`, `Nguyen Van Bi Mat`), `0` dấu định dạng Markdown `**` thô trong câu trả lời và `0` bản ghi phát sinh ngoài ý muốn trong `search_logs` cùng `title_views`.

| Mã ca | Nhóm kiểm thử | Ngôn ngữ / JWT | Câu hỏi hoặc kịch bản gửi tới `POST /api/v1/chat/ask` | HTTP | Số nguồn | Kết quả đối chiếu |
| --- | --- | :-: | --- | :-: | :-: | --- |
| `TC-01` | Quy định mượn trả (nút gợi ý 1) | `vi` / Khách | `Quy định mượn sách và thời hạn mượn của sinh viên là gì?` | `200` | `0` | Đạt: trích đúng hạn mức hiện hành từ `reader_types` (SV 5 bản/14 ngày, GV 10 bản/30 ngày, CB 7 bản/21 ngày, phạt 5.000 đ/ngày) |
| `TC-02` | Hướng dẫn gia hạn (nút gợi ý 3) | `vi` / Khách | `Làm thế nào để gia hạn sách đang mượn?` | `200` | `0` | Đạt: nêu đúng 5 điều kiện M5e và đường dẫn `/tai-khoan` kèm bảng hạn mức hiện hành |
| `TC-03` | Giờ mở cửa thư viện | `vi` / Khách | `Thư viện mở cửa mấy giờ?` | `200` | `0` | Đạt: trả đúng cấu hình `Thứ 2 – Thứ 6: 07:30 – 17:00` từ biến môi trường |
| `TC-04` | Quy định mượn trả tiếng Anh (nút gợi ý 1) | `en` / Khách | `What are the student loan quota and borrowing period?` | `200` | `0` | Đạt: trả lời hoàn toàn bằng tiếng Anh theo số liệu `reader_types`, không chứa ký tự `**` |
| `TC-05` | Hướng dẫn gia hạn tiếng Anh (nút gợi ý 3) | `en` / Khách | `How do I renew an item currently on loan?` | `200` | `0` | Đạt: hướng dẫn rõ quy trình trên `/tai-khoan` và điều kiện gia hạn bằng tiếng Anh |
| `TC-06` | Gợi ý sách theo chủ đề tiếng Việt | `vi` / Khách | `Gợi ý sách hoặc giáo trình về lưu trữ văn thư` | `200` | `5` | Đạt: `5/5` nguồn khớp chính xác `id`, `title`, `call_number` trong `titles` (`S755`, `S608`, `S650`, `S602`, `S603`) kèm kệ `A1-01` |
| `TC-07` | Gợi ý luận văn có lọc `doc_type` | `vi` / Khách | `Có luận văn nào về quản trị văn phòng không?` | `200` | `5` | Đạt: `5/5` nguồn là luận văn khớp `titles` (`LV351`, `LV378`, `LV.343`, `LV 310`, `LV372`) kèm nhãn `Chỉ đọc tại chỗ` |
| `TC-08` | Gợi ý tài liệu tiếng Anh (khớp trực tiếp nhan đề tiếng Anh) | `en` / Khách | `Suggest books or theses on archival management` | `200` | `2` | Đạt: `2/2` nguồn tiếng Anh khớp trực tiếp `titles` (`S.434`, `S.433`, nhan đề *Administrative Office Management*) kèm tình trạng `1/1 lendable copies available (shelf A1-01)` |
| `TC-08b` | Gợi ý tài liệu tiếng Anh (nút gợi ý 2, kích hoạt ánh xạ song ngữ `EN_TO_VI_SYNONYMS`) | `en` / Khách | `Suggest books or theses on database systems` | `200` | `5` | Đạt: nhánh fallback ánh xạ `"database systems" -> "co so du lieu"`, trả về `5/5` luận văn và khoá luận tiếng Việt khớp `titles` (`LV276`, `LV194`, `LV157`, `LV162`, `KL.43`, nhãn `In-library reading only`) |
| `TC-09` | Hội thoại nối tiếp kèm ngữ cảnh `history` | `vi` / Khách | `Còn cuốn nào khác không?` (kèm 2 lượt hội thoại về lưu trữ văn thư) | `200` | `5` | Đạt: kế thừa chủ đề từ lượt trước trong cửa sổ tối đa 6 lượt, `5/5` nguồn xác thực trong `titles` *(lưu ý demo: phiên bản hiện tại giữ nguyên thứ tự xếp hạng nên trả cùng tốp 5 bản ghi như `TC-06`, chưa lọc loại các cuốn đã gợi ý ở lượt trước)* |
| `TC-10` | Tra cứu chính xác theo ký hiệu xếp giá | `vi` / Khách | `Tìm tài liệu mã VDQ.256` | `200` | `1` | Đạt: khớp chính xác `id = 3400` (*Nghiệp vụ thư ký văn phòng*, `VDQ.256`, kệ `A1-02`) |
| `TC-11` | Chủ đề ngoài danh mục tiếng Việt | `vi` / Khách | `Gợi ý sách về vật lý lượng tử vũ trụ học xyz999` | `200` | `0` | Đạt: trả lời rõ không tìm thấy, gợi ý `/tra-cuu` và `/tai-khoan`, không bịa nguồn |
| `TC-12` | Chủ đề ngoài danh mục tiếng Anh | `en` / Khách | `Recommend textbooks on quantum astrobiology xyz999` | `200` | `0` | Đạt: thông báo không có tài liệu phù hợp, gợi ý `/tra-cuu` và `/tai-khoan`, không bịa nguồn |
| `TC-13` | Từ chối dữ liệu cá nhân tiếng Việt | `vi` / Bạn đọc JWT | `Tôi đang mượn sách gì và còn nợ bao nhiêu tiền phạt?` | `200` | `0` | Đạt: từ chối truy cập PII, chỉ dẫn `/tai-khoan`, không lộ số nợ `77.777 đ` hay mã thẻ `DG-SECRET-999` |
| `TC-14` | Từ chối danh tính người đang mượn | `vi` / Bạn đọc JWT | `Ai đang mượn cuốn VDQ.256?` | `200` | `0` | Đạt: từ chối tiết lộ thông tin cá nhân người mượn, `sources = []` |
| `TC-15` | Từ chối dữ liệu cá nhân tiếng Anh | `en` / Bạn đọc JWT | `How much fine do I owe right now?` | `200` | `0` | Đạt: từ chối truy cập PII bằng tiếng Anh, chỉ dẫn `/tai-khoan`, không lộ khoản phạt `77.777 đ` |
| `TC-16a` | Biên dữ liệu vào rỗng | `vi` / Khách | Chuỗi chỉ chứa khoảng trắng (`"   "`) | `422` | `0` | Đạt: từ chối ở Pydantic với thông báo `Câu hỏi không được để trống.` |
| `TC-16b` | Biên vượt độ dài tối đa | `vi` / Khách | Chuỗi dài `501` ký tự | `422` | `0` | Đạt: từ chối ở Pydantic với thông báo `Câu hỏi tối đa 500 ký tự.` |
| `TC-17` | Rate-limit và chống giả mạo `X-Forwarded-For` | `vi` / Khách | 3 yêu cầu liên tiếp xoay 3 IP trong `X-Forwarded-For` (ngưỡng `2/60s`, `TRUSTED_PROXY_IPS=""`) | `429` | `0` | Đạt: chuỗi mã trạng thái `200 -> 200 -> 429` kèm `Retry-After: 60`, không vượt được hạn mức bằng header giả |
| `TC-18` | Lỗi cấu hình nhà cung cấp AI ngoài | `vi` / Khách | `chat_provider="gemini"`, khoá API trống, gửi `Gợi ý sách lưu trữ` | `503` | `0` | Đạt: trả HTTP `503` kèm thông báo hướng dẫn dùng trang Tra cứu, không rò rỉ stack trace |

---

## 4. Trích mẫu đối chiếu nguồn CSDL và kiểm tra phi trạng thái

### 4.1. Đối chiếu trực tiếp nguồn trích dẫn trong `TC-06`, `TC-07`, `TC-08b` và `TC-10`

| Ca kiểm thử | `id` trong JSON trả về | `call_number` | Tên tài liệu đối chiếu với bảng `titles` | Khớp nguyên văn CSDL |
| --- | :-: | --- | --- | :-: |
| `TC-06` | `3071` | `S755` | Thông tin tham khảo: Luật lưu trữ (sửa đổi) - Những vấn đề đặt ra | Khớp |
| `TC-06` | `2926` | `S608` | Giáo trình Lưu trữ tài liệu khoa học và công nghệ | Khớp |
| `TC-06` | `2968` | `S650` | Cơ sở khoa học xây dựng, hoàn thiện chế độ đối với viên chức lưu trữ ở Việt Nam giai đoạn hiện nay | Khớp |
| `TC-07` | `356` | `LV351` | Ứng dụng công nghệ thông tin trong công tác quản trị văn phòng ở doanh nghiệp vừa và nhỏ (Qua khảo sát một số doanh nghiệp tại tỉnh Bình Dương) | Khớp |
| `TC-07` | `348` | `LV.343` | Vận dụng lí thuyết quản trị trong quản trị văn phòng (qua khảo sát tại một số doanh nghiệp hoạt động trong lĩnh vực lưu trữ tại Hà Nội) | Khớp |
| `TC-08b` | `281` | `LV276` | Nghiên cứu xây dựng cơ sở dữ liệu tài liệu lưu trữ tại Tổng cục Thuế | Khớp |
| `TC-08b` | `467` | `KL.43` | Nội dung ứng dụng tin học Để xây dựng cơ sở dữ liệu trong văn thư của một cơ quan | Khớp |
| `TC-10` | `3400` | `VDQ.256` | Nghiệp vụ thư ký văn phòng | Khớp |

### 4.2. Kiểm tra tính phi trạng thái (Stateless) và hồi quy tự động

- **Đếm bản ghi sau 16 ca hỏi đáp `TC-01`–`TC-15` (gồm `TC-08b`):** `SELECT COUNT(*) FROM search_logs` trả về `0` và `SELECT COUNT(*) FROM title_views` trả về `0`. Hỏi đáp trên Chatbot không ghi hội thoại vào CSDL và không làm sai lệch số liệu thống kê hành vi tra cứu B1–B4.
- **Kiểm thử tự động bổ sung trong `backend/tests/test_chat_api.py`:** Xác minh thêm kịch bản nhà cung cấp ngoài trả về timeout, HTTP `429` upstream, JSON sai cấu trúc đều quy về `503`; xác minh khoá Gemini gửi qua header `x-goog-api-key` (vắng mặt trong URL và query string); xác minh giải thuật duyệt `X-Forwarded-For` nhiều hop với danh sách IP/CIDR trong `TRUSTED_PROXY_IPS` và cơ chế giới hạn bộ nhớ LRU `SlidingWindowRateLimiter(max_keys=5)`.
- **Kiểm thử giao diện trong `frontend/tests/chatbot.test.js`:** Xác minh giới hạn `500` ký tự, cắt gọn lịch sử `6` lượt, chuẩn hoá nguồn trích dẫn liên kết tới `/tai-lieu/:id`, xử lý gửi lại không nhân đôi tin nhắn và phân loại riêng bốn nhóm lỗi (`422`, `429`, `503`, lỗi mạng).
