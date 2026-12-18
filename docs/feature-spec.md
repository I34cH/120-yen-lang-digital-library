# Đặc tả chức năng – Hệ thống quản lý thư viện số

> Nhóm 120 Yên Lãng · Học phần CSDL Web & HTTT · Bản nháp 01/12/2026
> Công nghệ: PostgreSQL · FastAPI · React · triển khai 3 VM.

## Mục lục

1. [Tổng quan](#1-tổng-quan)
2. [Dữ liệu nguồn](#2-dữ-liệu-nguồn)
3. [Ba luồng nghiệp vụ chính](#3-ba-luồng-nghiệp-vụ-chính)
4. [Các module chức năng](#4-các-module-chức-năng)
5. [Vòng đời trạng thái](#5-vòng-đời-trạng-thái)
6. [Ma trận phân quyền](#6-ma-trận-phân-quyền)
7. [Thống kê và báo cáo](#7-thống-kê-và-báo-cáo)
8. [Thiết kế dữ liệu](#8-thiết-kế-dữ-liệu)
9. [Màn hình](#9-màn-hình)
10. [Phân công](#10-phân-công)
11. [Ngoài phạm vi](#11-ngoài-phạm-vi)
12. [Kết quả audit](#12-kết-quả-audit)

---

## 1. Tổng quan

Hệ thống quản lý thư viện tư liệu của khoa: sách, kỷ yếu, luận án, luận văn, khoá luận, báo cáo khoa học. Phục vụ mượn trả sách giấy, quản lý file số hoá, làm sạch dữ liệu danh mục cũ (đang nằm trong Excel) và thống kê hoạt động bạn đọc.

### Người dùng

| Vai trò | Mô tả ngắn |
|---|---|
| **Khách** | Không đăng nhập. Tra cứu danh mục, xem tình trạng sẵn có, tải file mức công khai, đăng ký tài khoản. |
| **Bạn đọc** | Sinh viên, giảng viên, cán bộ có thẻ. Xem tài khoản của mình, gia hạn, đặt giữ chỗ, lưu danh sách đọc, đề xuất mua sách, tải file mức thành viên. |
| **Thủ thư** | Vận hành hằng ngày: quầy mượn trả, bạn đọc, biên mục, chuẩn hoá dữ liệu, thu phạt, thống kê. |
| **Admin** | Tài khoản nhân viên, chính sách mượn, miễn phạt, gộp trùng danh mục, xem nhật ký thay đổi. |

### Nguyên tắc thiết kế chung

- **Không lưu số liệu tính được.** Số bản còn, trạng thái "quá hạn", "thẻ hết hạn", tổng nợ đều tính từ dữ liệu gốc, không lưu thành cột riêng, để không bị lệch.
- **Không xoá cứng dữ liệu đã phát sinh giao dịch.** Bạn đọc, tài liệu, bản sao đã có lịch sử mượn thì chỉ được khoá hoặc thanh lý.
- **Mọi thay đổi trạng thái quan trọng đều có lịch sử**: ai làm, lúc nào, lý do.
- **Kiểm tra quyền và dữ liệu ở Backend**, không chỉ ẩn nút trên giao diện.

---

## 2. Dữ liệu nguồn

File `DANH MỤC TƯ LIỆU KHOA.xlsx`, 8 sheet, khoảng **3.470 bản ghi thật**.

| Sheet | Loại | Bản ghi | Trường thiếu nhiều nhất |
|---|---|---:|---|
| LA | Luận án | 20 | gần như đủ |
| LV | Luận văn | 393 | Vấn đề 165, Cơ quan 272, Năm 47, Hệ 60 |
| KL | Khoá luận | 778 | Vấn đề 471, Cơ quan 179, Khoá 72 |
| KH | Báo cáo khoa học | 1.037 | Vấn đề 613, Loại hình 588, Cơ quan 672, GVHD 116 |
| KY | Kỷ yếu | 146 | Vấn đề 146 (trống hoàn toàn) |
| S-TV | Sách | 773 | Tác giả 102, NXB 97, Năm 48 |
| HN | Sách Hà Nội | 69 | Năm 69, Tác giả 56 |
| PGS. Vương Đình Quyền | Sách tặng | 256 | Tác giả 163, Năm 19 |

**Các kiểu lỗi** (module M4 phải xử lý được hết):

| Lỗi | Ví dụ | Cách xử lý |
|---|---|---|
| Ký tự giả thay cho ô trống | `.`, `#`, `-` | Chuyển thành NULL khi nhập |
| Dấu câu thừa đầu chuỗi | `'.Văn bản quản lý…'` | Cắt bỏ, đưa vào hàng đợi "cần kiểm tra" |
| Năm không chuẩn | `'1985-2005'`, `'.'` | Lấy năm cuối, giữ chuỗi gốc ở `pub_year_raw` |
| Nhiều người trong 1 ô | `'PGS. A\nTS. B'` | Tách theo dòng / dấu `;` thành nhiều dòng `title_contributors` |
| Tên không thống nhất | `PGS.TS Vũ Thị Phụng` / `Vũ Thị Phụng` | Bỏ học hàm khi so tên, gợi ý gộp trùng |
| Lỗi chính tả, cắt chữ | `'rung'`, `'khoa hộc'` | Cảnh báo tên quá ngắn, thủ thư sửa tay |
| Mất tài liệu | ghi chú `'Ko có TL'` | Nhập metadata nhưng không tạo bản sao |
| Tên cột khác nhau giữa các sheet | `Tên` / `Tên riêng`, `Ký hiệu` / `Ký hiệu mới` | Bảng ánh xạ tên cột đồng nghĩa |

Dữ liệu bạn đọc, giao dịch và hành vi được **sinh giả lập** bằng script, không dùng dữ liệu cá nhân thật.

---

## 3. Ba luồng nghiệp vụ chính

Đây là 3 luồng đăng ký với giảng viên. Các module khác ở mục 4 là phần hỗ trợ.

| # | Luồng | Module | Transaction | Tranh chấp |
|---|---|---|---|---|
| L1 | **Mượn tài liệu**: kiểm tra thẻ, hạn mức, nợ, bản sao; lập phiếu; ghi nhận bản đang mượn | M5 | ghi 4–5 bảng | 2 thủ thư cùng cho mượn bản cuối |
| L2 | **Trả tài liệu và xử lý vi phạm**: nhận trả, tính trễ, hỏng/mất, sinh phạt, chuyển bản cho người giữ chỗ, thu tiền | M5, M6, M7 | ghi 4–6 bảng | 2 bản được trả cùng lúc cho cùng một hàng chờ |
| L3 | **Biên mục và chuẩn hoá dữ liệu**: nhập Excel, phát hiện bản ghi thiếu/sai, sửa (cả hàng loạt), gộp trùng, thêm tài liệu và bản sao | M3, M4 | gộp trùng tác giả | – |

Chi tiết từng bước và các trường hợp biên của mỗi luồng nằm trong module tương ứng.

---

## 4. Các module chức năng

### M1. Tài khoản và đăng nhập

| Chức năng | Mô tả |
|---|---|
| Đăng ký | Khách nhập mã SV/mã cán bộ, họ tên, email, mật khẩu. Tài khoản ở trạng thái **chờ duyệt**, chưa mượn được. |
| Đăng nhập / đăng xuất | JWT. Mật khẩu băm bcrypt. Khoá tạm 15 phút sau 5 lần sai liên tiếp. |
| Đổi mật khẩu | Phải nhập mật khẩu cũ. |
| Đặt lại mật khẩu | Thủ thư/Admin đặt lại tại quầy khi bạn đọc mang thẻ đến (không gửi email). |
| Tài khoản nhân viên | Chỉ Admin tạo tài khoản Thủ thư/Admin. Không tự đăng ký được vai trò nhân viên. |

**Trường hợp biên:**
- Mã SV hoặc email đã tồn tại → báo trùng, không tạo.
- Đăng ký nhưng thủ thư chưa duyệt → đăng nhập được, xem danh mục như bạn đọc, nhưng không gia hạn/giữ chỗ được, và có dòng nhắc "mang thẻ SV đến quầy để kích hoạt".
- Admin tự khoá hoặc hạ quyền chính mình → không cho, phải còn ít nhất 1 Admin hoạt động.

### M2. Quản lý bạn đọc và thẻ

| Chức năng | Mô tả |
|---|---|
| Duyệt đăng ký | Thủ thư đối chiếu thẻ SV, chọn loại bạn đọc và khoa, đặt ngày hết hạn thẻ → `active`. |
| Tạo bạn đọc tại quầy | Thủ thư tạo hồ sơ và tài khoản luôn, mật khẩu tạm buộc đổi ở lần đăng nhập đầu. |
| Tìm bạn đọc | Theo mã thẻ, mã SV, tên, khoa, trạng thái. |
| Hồ sơ bạn đọc | Thông tin thẻ, đang mượn, lịch sử, phiếu phạt, giữ chỗ, lịch sử khoá/mở thẻ, thống kê hành vi (B5). |
| Gia hạn thẻ | Đổi ngày hết hạn (vd SV học thêm năm). |
| Khoá / mở thẻ | Có lý do và thời hạn khoá (vd vi phạm nhiều lần). Hết thời hạn thì tự mở. |
| Cấp lại thẻ | Mất thẻ → sinh mã thẻ mới, mã cũ hết hiệu lực, có thể thu phí làm lại thẻ (tạo phiếu phí loại `card_fee`). |
| Xác nhận hoàn tất nghĩa vụ | SV ra trường: hệ thống kiểm tra không còn sách đang mượn và không còn nợ → in giấy xác nhận, đóng thẻ (`closed`). |

**Trường hợp biên:**
- Thẻ hết hạn (ngày hết hạn < hôm nay) → vẫn đăng nhập, xem lịch sử, trả sách và nộp phạt được; không mượn, gia hạn, giữ chỗ được. "Hết hạn" là trạng thái **tính ra**, không lưu.
- Xoá bạn đọc đã có lịch sử mượn → không cho, chỉ đóng thẻ.
- Đóng thẻ khi còn sách hoặc còn nợ → không cho, liệt kê cụ thể những gì còn thiếu.
- Khoá thẻ khi bạn đọc đang có giữ chỗ → các giữ chỗ bị huỷ, gửi thông báo.
- Đổi loại bạn đọc (SV → cán bộ) → hạn mức mới áp dụng cho lượt mượn sau, không đổi hạn trả của sách đang mượn.

### M3. Biên mục: tài liệu, bản sao, file số, danh mục

**a) Đầu tài liệu (`titles`)**

- Thêm/sửa: loại tài liệu, ký hiệu kho (vd `LV.01`, duy nhất), tên, tác giả/GVHD/chủ biên (nhiều người), NXB, năm, chủ đề, ISBN (nếu có), ngôn ngữ, tóm tắt. Với luận văn/luận án/khoá luận/BCKH thêm: bậc đào tạo, hệ, khoá, cơ quan khảo sát.
- **Kiểm tra trùng trước khi lưu**: cùng ký hiệu → chặn; tên gần giống (similarity > 0,8) + cùng năm → cảnh báo "có thể đã có, thêm bản sao thay vì tạo mới?".
- Xoá: chỉ khi chưa có bản sao và chưa có file. Ngược lại phải thanh lý hết bản sao.
- Mọi lần sửa ghi `catalog_edits` (trường, giá trị cũ → mới, ai, lúc nào). Thủ thư xem lịch sử và **hoàn tác** một lần sửa.

**b) Bản sao (`book_copies`)**

- Thêm N bản cùng lúc: sinh mã vạch tự động, chọn kệ, nguồn (mua/tặng/đền bù), giá (dùng tính tiền đền), **loại lưu thông**: `lend` (cho mượn về) hoặc `reference` (chỉ đọc tại chỗ). Mặc định luận án/luận văn/kỷ yếu/từ điển là `reference`.
- Tab "Bản sao" trong trang tài liệu: mã vạch, kệ, trạng thái, người đang mượn, hạn trả.
- Đổi trạng thái thủ công, chuyển kệ, thanh lý – theo vòng đời ở mục 5.1. Mọi thay đổi ghi `copy_status_history`.

**c) File số (`title_files`)**

- Một tài liệu có nhiều file: `cover` (ảnh bìa), `full_text` (PDF số hoá), `toc` (mục lục), `abstract` (tóm tắt).
- Mỗi file có **mức truy cập**: `public` (khách tải được) hoặc `member` (phải đăng nhập bạn đọc). Mặc định: bìa `public`, toàn văn `member`.
- File thật lưu ở **storage trên VM3**, tên file đổi thành UUID. CSDL lưu tên gốc, loại, MIME, dung lượng, SHA-256, người tải lên, thời điểm.
- Tải về luôn đi qua Backend (kiểm tra quyền, ghi `title_views` với `action = download`), không lộ đường dẫn storage.
- Xoá mềm (`deleted_at`); script định kỳ dọn file thật. Backup phải gồm cả thư mục file.

**Trường hợp biên (file):**
- Sai định dạng (kiểm tra cả magic bytes, không chỉ đuôi file), vượt 20 MB → từ chối.
- Trùng SHA-256 với file đã có → cảnh báo, hỏi có muốn gắn file có sẵn không.
- Storage lỗi khi đang tải lên → không tạo dòng CSDL. Ghi file trước, ghi CSDL sau; CSDL lỗi thì xoá file vừa ghi.
- Tài liệu chỉ được có 1 ảnh bìa đang dùng: tải bìa mới thì bìa cũ chuyển sang đã xoá.

**d) Danh mục**

- CRUD chủ đề, NXB, tác giả, khoa, kệ.
- Xoá một mục đang được dùng → không cho, hiện số tài liệu/bạn đọc đang dùng. Muốn bỏ thì dùng chức năng gộp (M4c).

### M4. Chuẩn hoá dữ liệu và nhập Excel

**a) Nhập dữ liệu**

1. Thủ thư tải file Excel/CSV (≤ 5 MB) → tạo `import_batches`, lưu file vào storage.
2. Backend đọc từng sheet, nhận cột theo bảng tên đồng nghĩa, lưu nguyên văn từng dòng vào `import_rows.raw_data` (JSONB).
3. Chuẩn hoá theo bảng lỗi ở mục 2, rồi ghi vào `titles`, `authors`, `title_contributors`, `publishers`, `categories`.
4. Mỗi dòng có kết quả `imported` / `warning` (vào được nhưng thiếu trường) / `skipped` (trùng ký hiệu) / `rejected` (thiếu tên tài liệu) + lý do.
5. Màn hình kết quả: số dòng theo từng kết quả, lọc xem dòng lỗi, tải danh sách lỗi về CSV.

**Trường hợp biên:** tải lại đúng file cũ (trùng SHA-256) → cảnh báo; dòng trùng ký hiệu với tài liệu đã có → bỏ qua và báo, không ghi đè dữ liệu thủ thư đã sửa; sheet không nhận ra cột tên tài liệu → bỏ cả sheet, báo rõ; một dòng lỗi không làm hỏng cả lô.

**b) Hàng đợi bản ghi thiếu dữ liệu**

- View `v_title_quality`: mỗi tài liệu thiếu trường nào, **điểm đầy đủ** 0–100%. Trường bắt buộc tuỳ loại: sách cần tác giả, NXB, năm, chủ đề; luận văn cần tác giả, GVHD, năm, bậc đào tạo, chủ đề.
- Lọc theo loại, sheet nguồn, trường bị thiếu, khoảng điểm. Sắp theo lượt mượn/xem giảm dần để sửa tài liệu hay dùng trước.
- Sửa nhanh trên dòng, hoặc mở form đầy đủ (M3a).
- **Sửa hàng loạt**: chọn nhiều tài liệu → gán cùng NXB/chủ đề/năm/bậc đào tạo. Ghi `catalog_edits` cho từng tài liệu, hoàn tác được theo lô.
- **Đánh dấu trường** (`title_field_flags`): "Không xác định được" (hết hiện trong hàng đợi, không bị trừ điểm nữa) hoặc "Cần kiểm tra lại" (nghi sai).
- Cảnh báo tự động: tên < 3 ký tự, bắt đầu bằng dấu câu, năm ngoài 1800–nay, tác giả trùng tên GVHD.

**c) Gộp trùng danh mục** (Admin)

- Danh sách cặp tác giả / NXB / chủ đề có tên gần giống (`pg_trgm`), đã bỏ học hàm khi so.
- Chọn bản giữ lại → **1 transaction**: chuyển mọi tham chiếu sang bản giữ, xoá bản trùng, ghi `catalog_edits`.
- Nếu sau khi chuyển một tài liệu có cùng một người 2 lần với cùng vai trò → bỏ dòng lặp (PK `title_id, author_id, role` chặn sẵn).

### M5. Mượn – trả – gia hạn (luồng L1, L2)

**a) Mượn về (L1)**

1. Thủ thư quét mã thẻ. Hệ thống kiểm tra và hiện kết quả từng điều kiện:
   - Thẻ `active` và chưa hết hạn.
   - Không có sách đang quá hạn.
   - Tổng nợ chưa trả ≤ `max_debt` của loại bạn đọc.
   - Số bản đang mượn < `max_items`.
2. Quét từng bản sao. Mỗi bản kiểm tra:
   - Bản sao tồn tại, trạng thái `available`, loại lưu thông `lend`.
   - Bạn đọc chưa đang mượn một bản khác của cùng đầu tài liệu.
   - Không bị giữ cho người khác. Nếu đang `on_hold` cho **chính bạn đọc này** thì cho mượn và đóng giữ chỗ (`fulfilled`).
3. Hạn trả = hôm nay + `loan_days`. Nếu rơi vào Chủ nhật thì lùi sang thứ Hai. Nếu sau ngày hết hạn thẻ thì lấy ngày hết hạn thẻ.
4. Xác nhận → **1 transaction**: `loans` + `loan_items` + `book_copies.status = on_loan` + `copy_status_history` (+ `reservations` nếu có). Hiện/in phiếu mượn.

**b) Đọc tại chỗ**

Bản `reference` (luận văn, kỷ yếu…) chỉ được mượn với `loan_type = in_library`: hạn trả là giờ đóng cửa cùng ngày, không được gia hạn. Dùng chung bảng `loans`/`loan_items` nên thống kê được lượt đọc tại chỗ.

**c) Trả (L2)**

1. Thủ thư quét mã vạch → tìm `loan_items` đang mở của bản đó. Ai mang trả cũng được, nghĩa vụ vẫn thuộc người mượn.
2. Chọn tình trạng khi nhận: bình thường / hỏng nhẹ / hỏng nặng.
3. Tính phạt (M7): trễ hạn, hỏng.
4. Cập nhật bản sao: bình thường → có người chờ thì `on_hold` cho người đầu hàng (M6), không thì `available`; hỏng nhẹ → `in_repair`; hỏng nặng → `withdrawn`.
5. **1 transaction**: `loan_items` (returned_at, tình trạng) + `fines` + `book_copies` + `copy_status_history` + `reservations` + `notifications`. Trả hết các bản thì đóng `loans`.

**d) Báo mất khi đang mượn**

Bạn đọc báo mất tại quầy → `loan_items` kết thúc với trạng thái `lost`, bản sao → `lost`, sinh phạt mất (giá bản sao + phí xử lý). Nếu bạn đọc đền bằng một cuốn cùng loại: thủ thư nhận cuốn đó làm bản sao mới (nguồn `đền bù`), phiếu phạt chuyển `waived` với lý do "đền bằng sách", chỉ thu phí xử lý.

**e) Gia hạn**

Bạn đọc tự gia hạn trên web, hoặc thủ thư gia hạn tại quầy. Điều kiện:
- Chưa quá hạn, loại mượn không phải `in_library`.
- Số lần đã gia hạn < `max_renewals`.
- Không có ai đang chờ giữ chỗ đầu tài liệu đó.
- Thẻ còn hiệu lực. Hạn mới = hạn cũ + `renew_days`, không vượt ngày hết hạn thẻ.

Mỗi lần gia hạn ghi `loan_renewals` (hạn cũ, hạn mới, ai gia hạn).

**Trường hợp biên của M5:**

| Trường hợp | Xử lý |
|---|---|
| Thẻ chờ duyệt / bị khoá / đã đóng / hết hạn | Chặn, hiện lý do cụ thể |
| Đang có sách quá hạn | Chặn, liệt kê sách quá hạn |
| Nợ vượt ngưỡng | Chặn, hiện số nợ, có nút chuyển sang thu tiền |
| Vượt hạn mức | Báo "còn được mượn N bản", chặn các bản vượt |
| Mã vạch không tồn tại / bản đã thanh lý / đang sửa / mất / đang mượn | Báo đúng tình trạng của bản đó |
| Quét cùng một bản 2 lần trong một phiếu | Bỏ qua lần thứ hai |
| Hai bản của cùng một đầu sách trong một phiếu | Chặn bản thứ hai |
| Bản đang giữ cho người khác | Chặn, hiện "đang giữ cho bạn đọc khác đến ngày …" |
| **Hai thủ thư cùng cho mượn bản cuối cùng** | Khoá dòng `SELECT … FOR UPDATE` trên bản sao + unique index một phần trên `loan_items(copy_id) WHERE returned_at IS NULL`. Bên đến sau nhận lỗi 409 |
| Lỗi ở bản thứ 3 của phiếu 3 bản | Rollback cả phiếu, 2 bản đầu vẫn `available` |
| Trả một bản không đang được mượn | Báo "bản này không có lượt mượn mở", hiện trạng thái hiện tại |
| Quét trả 2 lần liên tiếp | Lần sau báo "đã trả lúc …", không tính phạt lại |
| Trả một phần phiếu | Phiếu vẫn mở đến khi trả hết |
| Đọc tại chỗ quá giờ đóng cửa | Tính là trễ 1 ngày |

### M6. Đặt giữ chỗ

1. Chỉ đặt được khi đầu tài liệu **không còn bản `lend` nào `available`**. Còn bản thì đi mượn luôn.
2. Hàng chờ theo thời điểm đặt. Mỗi bạn đọc tối đa `max_reservations` giữ chỗ đang hoạt động.
3. Khi có bản được trả (M5c) hoặc sửa xong (M3b): gán cho người đầu hàng → bản sao `on_hold`, giữ chỗ `ready`, hạn lấy = hôm nay + `hold_days`, gửi thông báo.
4. Bạn đọc đến lấy → mượn như M5a, giữ chỗ `fulfilled`.
5. Quá hạn lấy → giữ chỗ `expired`, bản chuyển cho người kế tiếp, hoặc về `available` nếu hết hàng chờ.
6. Bạn đọc huỷ được khi còn `waiting` hoặc `ready`.

**Trường hợp biên:**
- Đặt trùng một đầu tài liệu đang chờ, hoặc đang mượn chính đầu tài liệu đó → chặn.
- Bản `on_hold` bị phát hiện hỏng/mất → bản về `in_repair`/`lost`, giữ chỗ quay lại `waiting` ở đầu hàng.
- **Hai bản cùng được trả một lúc khi hàng chờ có 2 người** → lấy người đầu hàng bằng `FOR UPDATE SKIP LOCKED`, mỗi bản gán cho một người khác nhau, không ai bị gán 2 lần.
- Thẻ bị khoá/đóng khi đang chờ → huỷ giữ chỗ (M2).
- Việc quét hạn lấy chạy trong job định kỳ hằng ngày (cùng job với M8).

### M7. Phạt và thu phí

**Loại phí**

| Loại | Cách tính | Gắn với |
|---|---|---|
| `late` | số ngày trễ × `fine_per_day`, tối đa bằng giá bản sao | `loan_items` |
| `damaged` | hỏng nhẹ 30% / hỏng nặng 100% giá bản sao | `loan_items` |
| `lost` | 100% giá bản sao + `lost_fee` | `loan_items` |
| `card_fee` | phí làm lại thẻ | bạn đọc (không gắn lượt mượn) |

**Thu tiền**

- Thủ thư mở danh sách nợ của một bạn đọc, chọn phiếu, nhập số tiền thu, hình thức (tiền mặt/chuyển khoản), số biên lai → tạo `fine_payments`.
- **Cho thu nhiều lần**: trạng thái phiếu là `unpaid` → `partial` → `paid` theo tổng đã thu.
- **Miễn phạt** (chỉ Admin): bắt buộc có lý do → `waived`.
- **Hoàn tiền**: sách đã báo mất và đã đền, sau đó tìm thấy → tạo `fine_payments` loại `refund`, phiếu → `refunded`, bản sao về `available`.
- Bạn đọc xem nợ và lịch sử nộp của mình trên web (không thanh toán online).

**Trường hợp biên:**
- Thu quá số còn nợ → chặn.
- Phiếu đã `paid` / `waived` / `refunded` → không sửa được số tiền.
- **Hai thủ thư cùng thu một phiếu** → khoá dòng phiếu phạt khi ghi thanh toán.
- Trả muộn khi thẻ đã hết hạn → vẫn sinh phạt; nợ vẫn chặn việc đóng thẻ (M2).
- Tổng nợ được tính bằng truy vấn (`SUM(amount) − SUM(đã thu)`), không lưu cột riêng.

### M8. Thông báo trong ứng dụng

Thông báo hiện ở biểu tượng chuông trên web, không gửi email/SMS.

| Loại | Khi nào | Sinh bởi |
|---|---|---|
| `due_soon` | Còn 3 ngày đến hạn trả | Job hằng ngày |
| `overdue` | Ngày đầu tiên quá hạn, sau đó mỗi 7 ngày | Job hằng ngày |
| `hold_ready` | Bản giữ chỗ đã sẵn sàng | Sự kiện trả sách |
| `hold_expired` | Giữ chỗ hết hạn lấy | Job hằng ngày |
| `fine_created` | Có phiếu phạt mới | Sự kiện trả sách |
| `card_expiring` | Thẻ còn 30 ngày hết hạn | Job hằng ngày |
| `request_updated` | Đề xuất mua sách đổi trạng thái | Sự kiện M10 |

- Job chạy lại nhiều lần trong ngày không tạo thông báo trùng: unique `(reader_id, type, ref_id, ngày)`.
- Bạn đọc đánh dấu đã đọc từng cái hoặc tất cả.

### M9. Tra cứu và trang bạn đọc

**Tra cứu (khách và bạn đọc)**

- Tìm theo từ khoá (tên, tác giả, ký hiệu), có tìm gần đúng không dấu (`unaccent` + `pg_trgm`).
- Lọc theo loại tài liệu, chủ đề, năm, "chỉ hiện còn bản". Sắp xếp theo liên quan / năm / lượt mượn. Phân trang.
- Trang chi tiết: metadata, tác giả (bấm vào ra các tài liệu khác của người đó), tình trạng sẵn có (mục 5.6), danh sách kệ, file được phép tải, nút giữ chỗ / lưu danh sách đọc.
- Mỗi lượt tìm ghi `search_logs`, mỗi lượt xem/tải ghi `title_views`.

**Trang của tôi (bạn đọc)**

Đang mượn (hạn trả, nút gia hạn) · Lịch sử mượn · Giữ chỗ (huỷ) · Nợ phí và lịch sử nộp · Danh sách đọc (`bookmarks`) · Đề xuất mua sách của tôi · Thông báo · Đổi mật khẩu.

**Trường hợp biên:** từ khoá rỗng → không ghi `search_logs`; khách thấy metadata và tình trạng nhưng không thấy ai đang mượn; bạn đọc chỉ xem được dữ liệu của chính mình (Backend lọc theo `reader_id` lấy từ token, không lấy từ tham số URL).

### M10. Thống kê và đề xuất mua sách

- Các trang thống kê: xem mục 7.
- **Đề xuất mua sách** (`purchase_requests`):
  - Bạn đọc gửi đề xuất (tên, tác giả, lý do).
  - Thủ thư tạo đề xuất trực tiếp từ báo cáo B2 (từ khoá không có kết quả) hoặc S7 (cầu vượt cung).
  - Trạng thái: `new` → `approved` / `rejected` (kèm lý do) → `ordered` → `received` (gắn với `titles` vừa biên mục).
  - Đề xuất trùng tên với đề xuất đang mở → gộp, tăng số người đề xuất thay vì tạo mới.

### M11. Cấu hình (Admin)

- **Chính sách theo loại bạn đọc** (`reader_types`): `max_items`, `loan_days`, `max_renewals`, `renew_days`, `max_reservations`, `hold_days`, `fine_per_day`, `lost_fee`, `max_debt`.
- Đổi chính sách chỉ áp dụng cho giao dịch mới, không tính lại hạn trả hay phiếu phạt đã có.
- Nhật ký thay đổi: xem gộp `catalog_edits`, `copy_status_history`, `reader_status_history` theo người thực hiện và khoảng thời gian.

### M12. Trợ lý hỏi đáp thư viện (Chatbot – điểm cộng)

Nhóm quyết định đưa vào phạm vi ngày 13/12/2026 (Issue #26). Người phụ trách: Hoàng Phi Hùng.

- Khách và bạn đọc hỏi bằng tiếng Việt hoặc tiếng Anh qua widget nổi ở các trang công khai: giờ mở cửa, quy định mượn trả, cách tra cứu, gợi ý tài liệu theo chủ đề.
- Câu trả lời gợi ý tài liệu phải kèm **nguồn** là các đầu tài liệu có thật trong danh mục (`titles`: id, tên, ký hiệu xếp giá) để người dùng bấm sang trang chi tiết. Trợ lý không bịa tài liệu không có trong danh mục.
- Gửi kèm tối đa 6 lượt hội thoại gần nhất làm ngữ cảnh. Không lưu hội thoại vào CSDL.
- Trợ lý chỉ đọc dữ liệu công khai (metadata, tình trạng sẵn có mục 5.6). Không trả lời dữ liệu cá nhân của bạn đọc (đang mượn, nợ phí), kể cả khi đã đăng nhập.
- API: `POST /api/v1/chat/ask` (xem `docs/api-contract.md`).

**Trường hợp biên:** câu hỏi rỗng hoặc dài quá 500 ký tự → `422`, Frontend chặn trước; gửi quá nhiều trong thời gian ngắn → `429`; dịch vụ AI lỗi hoặc hết hạn mức → `503`, widget báo lỗi và gợi ý dùng trang Tra cứu; không tìm thấy tài liệu phù hợp → trả lời rõ là không có, không đưa nguồn.

---

## 5. Vòng đời trạng thái

Mỗi đối tượng chỉ có **một** cột trạng thái lưu trong CSDL. Những trạng thái in nghiêng là **tính ra**, không lưu.

### 5.1. Bản sao (`book_copies.status`)

| Từ | Sang | Ai / sự kiện |
|---|---|---|
| (mới) | `available` | Thủ thư thêm bản sao |
| `available` | `on_loan` | Mượn (M5a) |
| `on_loan` | `available` / `on_hold` / `in_repair` / `withdrawn` | Trả (M5c) |
| `on_loan` | `lost` | Báo mất khi đang mượn (M5d) |
| `on_hold` | `on_loan` | Người giữ chỗ đến lấy |
| `on_hold` | `available` / `on_hold` (người kế) | Hết hạn lấy (M6) |
| `available` | `in_repair` | Thủ thư: gửi sửa |
| `in_repair` | `available` / `on_hold` | Thủ thư: sửa xong |
| `available` | `lost` | Thủ thư: không thấy trên kệ |
| `lost` | `available` | Thủ thư: tìm thấy (kèm hoàn tiền nếu đã đền) |
| `available` / `in_repair` / `lost` | `withdrawn` | Thủ thư: thanh lý |

- Thủ thư **không được đổi tay** sang hoặc ra khỏi `on_loan`, `on_hold`. Hai trạng thái này chỉ do M5, M6 thay đổi.
- `withdrawn` là trạng thái cuối.
- Backend chặn mọi bước chuyển không có trong bảng. Mọi bước ghi `copy_status_history`.

### 5.2. Lượt mượn (`loan_items.status`)

`borrowed` → `returned` hoặc `lost`. *Quá hạn* = `borrowed` và `due_at < now()`.

### 5.3. Giữ chỗ (`reservations.status`)

`waiting` → `ready` → `fulfilled`; `waiting`/`ready` → `cancelled`; `ready` → `expired`; `ready` → `waiting` (bản giữ bị hỏng/mất).

### 5.4. Phiếu phạt (`fines.status`)

`unpaid` → `partial` → `paid`; `unpaid`/`partial` → `waived`; `paid` → `refunded`.

### 5.5. Thẻ bạn đọc (`readers.status`)

`pending` → `active` ⇄ `locked`; `active` → `closed`. *Hết hạn* = `card_expiry < today`. Mọi thay đổi ghi `reader_status_history`.

### 5.6. Tình trạng sẵn có của đầu tài liệu (tính từ view `v_title_availability`)

| Hiển thị | Điều kiện |
|---|---|
| 🟢 **Còn 2/5 bản** · Kệ B2-04 | có bản `lend` đang `available` |
| 🟡 **Hết bản** · dự kiến có lại 15/12 · 2 người chờ | có bản `lend` nhưng không bản nào `available`; ngày = hạn trả sớm nhất |
| 🔵 **Chỉ đọc tại chỗ** | chỉ có bản `reference` |
| 🔴 **Tạm không phục vụ** | còn bản nhưng tất cả đang `in_repair` / `lost` |
| ⚪ **Chưa có bản** | chỉ có metadata (vd dòng "Ko có TL") |

`total` = số bản trừ `withdrawn`. Không ai gõ con số này: nó tự đổi khi trạng thái bản sao đổi.

---

## 6. Ma trận phân quyền

| Chức năng | Khách | Bạn đọc | Thủ thư | Admin |
|---|:-:|:-:|:-:|:-:|
| Tra cứu, xem chi tiết, xem tình trạng sẵn có | ✓ | ✓ | ✓ | ✓ |
| Hỏi trợ lý thư viện (M12) | ✓ | ✓ | ✓ | ✓ |
| Tải file mức `public` | ✓ | ✓ | ✓ | ✓ |
| Tải file mức `member` | | ✓ | ✓ | ✓ |
| Đăng ký tài khoản | ✓ | | | |
| Xem dữ liệu của mình, gia hạn, giữ chỗ, danh sách đọc, đề xuất mua | | ✓ | | |
| Duyệt/tạo bạn đọc, gia hạn/khoá/cấp lại thẻ, xác nhận ra trường | | | ✓ | ✓ |
| Xem hồ sơ và hành vi của một bạn đọc | | | ✓ | ✓ |
| Mượn, trả, gia hạn hộ, báo mất | | | ✓ | ✓ |
| Thu phí, hoàn tiền | | | ✓ | ✓ |
| Miễn phạt | | | | ✓ |
| Thêm/sửa tài liệu, bản sao, file, danh mục | | | ✓ | ✓ |
| Nhập Excel, hàng đợi chuẩn hoá, sửa hàng loạt, hoàn tác | | | ✓ | ✓ |
| Gộp trùng danh mục | | | | ✓ |
| Xử lý đề xuất mua sách | | | ✓ | ✓ |
| Xem thống kê | | | ✓ | ✓ |
| Tài khoản nhân viên, chính sách mượn, nhật ký thay đổi | | | | ✓ |

Kiểm tra bằng dependency FastAPI theo vai trò. Với dữ liệu cá nhân, Backend lọc theo `reader_id` trong token.

---

## 7. Thống kê và báo cáo

Đã gộp các báo cáo trùng nhau (xem mục 12). Ba báo cáo **in đậm** là báo cáo chính trên giao diện (yêu cầu ≥ 2).

### 7.1. Mượn trả và kho

| # | Báo cáo | Kỹ thuật SQL |
|---|---|---|
| S1 | Tổng quan hôm nay: lượt mượn/trả, đang mượn, quá hạn, giữ chỗ chờ lấy, nợ chưa thu | nhiều `COUNT … FILTER` |
| **S2** | **Lượt mượn theo tháng × loại tài liệu × khoa** | `date_trunc`, GROUP BY, JOIN 5 bảng |
| **S3** | **Danh sách quá hạn kèm nợ của bạn đọc**, lọc theo khoa/số ngày trễ | JOIN, subquery tính nợ, phân trang |
| S4 | Top tài liệu mượn nhiều theo từng chủ đề | `RANK() OVER (PARTITION BY category_id)` |
| S5 | Tình trạng kho theo trạng thái và kệ | GROUP BY + FILTER |
| S6 | Tài liệu không ai mượn trong 2 năm (gợi ý thanh lý) | `NOT EXISTS` |
| S7 | Cầu vượt cung: (lượt mượn + lượt chờ + lượt xem) / số bản | CTE nhiều bước |

### 7.2. Hành vi bạn đọc

Dữ liệu: `search_logs` (từ khoá, bộ lọc, số kết quả), `title_views` (xem/tải, có đến từ lượt tìm nào), `bookmarks`, `loan_items`.

| # | Báo cáo | Kỹ thuật SQL | Thủ thư dùng để |
|---|---|---|---|
| B1 | Top từ khoá theo tuần/tháng, so với kỳ trước | GROUP BY + `LAG()` | Biết bạn đọc đang cần gì |
| B2 | Từ khoá tìm không ra kết quả | lọc `result_count = 0` | Tạo đề xuất mua (M10) |
| B3 | Chủ đề được quan tâm theo khoa / loại bạn đọc (gộp tìm + xem + mượn) | CTE + UNION ALL + JOIN | Phân bổ ngân sách theo khoa |
| B4 | Giờ cao điểm: lượt tìm và lượt mượn theo giờ × thứ | `extract(hour/dow)` | Xếp lịch trực quầy |
| B5 | Hồ sơ một bạn đọc: chủ đề hay mượn, số lần trễ, số ngày trễ trung bình, tổng phạt | JOIN + `RANK() OVER (PARTITION BY reader_id)` | Theo dõi, nhắc nhở cá nhân |
| B6 | Phân nhóm bạn đọc: tích cực / ít hoạt động / thẻ còn hạn nhưng 12 tháng không mượn / hay trễ hạn | CTE + `CASE` | Nhắc nhở, chăm sóc theo nhóm |

Chỉ B5 hiện thông tin cá nhân, và chỉ Thủ thư/Admin xem được. Các báo cáo khác chỉ hiện số tổng hợp.

> Khi bảo vệ: `search_logs`, `title_views` là **dữ liệu hành vi phục vụ thống kê nghiệp vụ** (báo cáo B1–B4, S7, đề xuất mua sách), không phải log kỹ thuật (log request, log lỗi).

### 7.3. Chất lượng dữ liệu

| # | Báo cáo | Kỹ thuật SQL |
|---|---|---|
| **Q1** | **% đầy đủ từng trường theo loại và sheet nguồn; tiến độ làm sạch theo tuần** | view `v_title_quality` + CTE trên `catalog_edits` |

---

## 8. Thiết kế dữ liệu

### 8.1. Danh sách bảng

| # | Bảng | Vai trò | Demo | Lớn | Nguồn |
|---:|---|---|---:|---:|---|
| | **Danh mục** | | | | |
| 1 | `categories` | Chủ đề ("Vấn đề": VB, LS, LT, CC…) | 40 | 40 | Excel |
| 2 | `publishers` | Nhà xuất bản | 50 | 150 | Excel |
| 3 | `authors` | Người: tác giả, GVHD, chủ biên | 200 | 2.000 | Excel |
| 4 | `faculties` | Khoa/đơn vị của bạn đọc | 10 | 15 | Nhập tay |
| 5 | `shelves` | Kho, kệ | 20 | 80 | Nhập tay |
| 6 | `reader_types` | Loại bạn đọc + chính sách mượn/phạt | 3 | 3 | Admin |
| | **Tài liệu** | | | | |
| 7 | `titles` | Đầu tài liệu, mọi loại (`doc_type`) | 300 | 3.500 | **Thật** |
| 8 | `title_contributors` | N-N tài liệu ↔ người, có `role` | 400 | 5.000 | Excel |
| 9 | `book_copies` | Bản sao: mã vạch, kệ, giá, loại lưu thông, trạng thái | 600 | **11.000** | Sinh |
| 10 | `copy_status_history` | Lịch sử trạng thái bản sao | 400 | **280.000** | Sinh cùng mượn trả |
| 11 | `title_files` | Metadata file số (file thật ở VM3) | 50 | 3.000 | Upload/sinh |
| | **Bạn đọc** | | | | |
| 12 | `readers` | Hồ sơ bạn đọc, thẻ, liên kết `users` | 50 | **12.000** | Giả lập |
| 13 | `reader_status_history` | Lịch sử duyệt/khoá/mở/đóng thẻ, cấp lại thẻ | 60 | **15.000** | Giả lập |
| | **Lưu thông** | | | | |
| 14 | `loans` | Phiếu mượn | 100 | **60.000** | Giả lập 3 năm |
| 15 | `loan_items` | Từng bản trong phiếu | 200 | **130.000** | Giả lập · **bảng đo hiệu năng chính** |
| 16 | `loan_renewals` | Lịch sử gia hạn | 30 | **20.000** | Giả lập |
| 17 | `reservations` | Giữ chỗ | 10 | 8.000 | Giả lập |
| 18 | `fines` | Phiếu phạt / phí | 20 | 9.000 | Giả lập |
| 19 | `fine_payments` | Lần thu / hoàn tiền | 15 | 8.000 | Giả lập |
| 20 | `notifications` | Thông báo trong ứng dụng | 50 | **40.000** | Sinh |
| | **Biên mục và chất lượng dữ liệu** | | | | |
| 21 | `import_batches` | Mỗi lần tải file Excel | 2 | 10 | Thật |
| 22 | `import_rows` | Dòng Excel thô + kết quả nhập | 300 | 3.500 | Thật |
| 23 | `title_field_flags` | Đánh dấu trường "không xác định" / "cần kiểm tra" | 30 | 2.000 | Thủ thư |
| 24 | `catalog_edits` | Lịch sử sửa metadata, hoàn tác | 50 | 5.000 | Giả lập |
| | **Hành vi và phản hồi** | | | | |
| 25 | `search_logs` | Lượt tìm kiếm | 500 | **200.000** | Giả lập · bảng đo hiệu năng thứ hai |
| 26 | `title_views` | Lượt xem / tải file | 800 | **150.000** | Giả lập |
| 27 | `bookmarks` | Danh sách đọc | 60 | **15.000** | Giả lập |
| 28 | `purchase_requests` | Đề xuất mua sách | 10 | 500 | Giả lập |

Bảng hệ thống, không tính là nghiệp vụ: `users`, `roles`, `schema_migrations`.

→ **28 bảng nghiệp vụ**, 11 bảng ≥ 10.000 dòng, 4 bảng ≥ 100.000 dòng (`copy_status_history`, `loan_items`, `search_logs`, `title_views`).

### 8.2. Ràng buộc chính

| Bảng | Ràng buộc |
|---|---|
| `titles` | `call_number` UNIQUE; `doc_type` CHECK 6 giá trị; trường luận văn (`degree_level`, `cohort`…) chỉ khác NULL khi `doc_type` là luận án/luận văn/khoá luận/BCKH; `pub_year` CHECK 1800–năm hiện tại, cho phép NULL, giữ `pub_year_raw` |
| `title_contributors` | PK `(title_id, author_id, role)`; `role` CHECK (`author`, `supervisor`, `editor`) |
| `book_copies` | `barcode` UNIQUE; `status`, `circulation_type` CHECK; `price >= 0`; FK `title_id` ON DELETE RESTRICT |
| `readers` | `card_no` UNIQUE; `student_code` UNIQUE; FK `reader_type_id`, `faculty_id`; `status` CHECK |
| `reader_types` | mọi số lượng/số ngày > 0; tiền ≥ 0 |
| `loan_items` | `due_at > borrowed_at`; `returned_at >= borrowed_at`; `status` CHECK; **unique một phần `(copy_id) WHERE status = 'borrowed'`** |
| `reservations` | unique một phần `(reader_id, title_id) WHERE status IN ('waiting','ready')` |
| `fines` | `amount > 0`; `type` CHECK; `loan_item_id` bắt buộc khi `type <> 'card_fee'`; `waived` bắt buộc có `waive_reason` |
| `fine_payments` | `amount > 0`; `kind` CHECK (`payment`, `refund`); `receipt_no` UNIQUE |
| `title_files` | `sha256` UNIQUE trong các file chưa xoá; unique một phần `(title_id) WHERE kind = 'cover' AND deleted_at IS NULL` |
| `notifications` | UNIQUE `(reader_id, type, ref_id, created_date)` |

Các quy tắc cần nhiều bảng (hạn mức, nợ, quá hạn, bước chuyển trạng thái) kiểm tra ở Backend trong cùng transaction với thao tác ghi.

### 8.3. View

- `v_title_availability`: số bản theo trạng thái, hạn trả sớm nhất, số người chờ. Dùng cho trang tra cứu và chi tiết.
- `v_title_quality`: trường thiếu, điểm đầy đủ. Dùng cho hàng đợi chuẩn hoá và Q1.
- `v_reader_debt`: tổng nợ còn lại của từng bạn đọc. Dùng khi kiểm tra điều kiện mượn và báo cáo S3.

### 8.4. Chỉ mục (đo EXPLAIN ANALYZE trước/sau)

1. `loan_items (due_at) WHERE status = 'borrowed'` – báo cáo quá hạn S3, job thông báo.
2. `loans (reader_id, borrowed_at DESC)` – lịch sử mượn, hồ sơ bạn đọc.
3. GIN `pg_trgm` trên `unaccent(titles.title)` – tìm kiếm gần đúng, gợi ý trùng.
4. `search_logs (searched_at)` – báo cáo B1, B2, B4 trên 200k dòng.

### 8.5. Transaction và tranh chấp

| Nghiệp vụ | Bảng ghi trong 1 transaction | Ca kiểm thử |
|---|---|---|
| Mượn (L1) | `loans`, `loan_items`, `book_copies`, `copy_status_history`, `reservations` | Thành công; lỗi ở bản thứ 3 → rollback toàn bộ |
| Trả (L2) | `loan_items`, `fines`, `book_copies`, `copy_status_history`, `reservations`, `notifications` | Trả muộn sinh phạt; có người chờ → `on_hold` |
| Gộp trùng (L3) | `title_contributors`, `authors`, `catalog_edits` | Lỗi giữa chừng → không mất liên kết nào |
| Thu tiền | `fine_payments`, `fines` | Thu nhiều lần; thu quá số nợ bị chặn |

**Tranh chấp chính để demo:** 2 kết nối cùng mượn bản sao cuối cùng, chạy song song bằng script (`asyncio` + 2 connection). Kết quả mong đợi: đúng 1 phiếu thành công, bên kia nhận 409, CSDL không có 2 lượt mượn mở cho cùng bản sao.

### 8.6. Migration trên dữ liệu đã có

- **v1:** nhập Excel, GVHD lưu dạng text `titles.supervisor_raw`.
- **v2:** tách `supervisor_raw` thành `authors` + `title_contributors (role = 'supervisor')`, kiểm tra số người trước/sau, rồi bỏ cột cũ. Có script rollback dựng lại cột text từ bảng mới.

### 8.7. Truy vấn nghiệp vụ (yêu cầu ≥ 8)

| # | Truy vấn | Kỹ thuật |
|---|---|---|
| 1 | Tra cứu có lọc + phân trang | view, ILIKE/trgm, LIMIT/OFFSET |
| 2 | Kiểm tra điều kiện mượn | EXISTS, subquery, view nợ |
| 3 | Lượt mượn theo tháng × loại × khoa (S2) | JOIN 5 bảng, GROUP BY |
| 4 | Quá hạn kèm nợ (S3) | JOIN, subquery, phân trang |
| 5 | Top theo chủ đề (S4) | hàm cửa sổ `RANK` |
| 6 | Tài liệu ngủ đông (S6) | `NOT EXISTS` |
| 7 | Cầu vượt cung (S7) | CTE nhiều bước |
| 8 | Từ khoá tăng mạnh so với kỳ trước (B1) | `LAG` |
| 9 | Phân nhóm bạn đọc (B6) | CTE + CASE |
| 10 | Hàng đợi thiếu dữ liệu (Q1) | view + CTE |
| 11 | Gợi ý gộp trùng tác giả | `similarity()` + self-join |

---

## 9. Màn hình

**Khách / bạn đọc**
- Trang chủ + ô tìm kiếm
- Giới thiệu, Dịch vụ (quy định mượn đọc), Liên hệ (thông tin liên hệ, câu hỏi thường gặp): trang nội dung, không cần CSDL
- Kết quả tra cứu
- Chi tiết tài liệu
- Đăng ký / đăng nhập
- Trang của tôi: đang mượn, lịch sử, giữ chỗ, nợ phí, danh sách đọc, đề xuất, thông báo, đổi mật khẩu
- Widget Trợ lý hỏi đáp (M12) trên các trang công khai

**Thủ thư**
- Tổng quan (S1)
- **Quầy lưu thông**: một màn hình, quét thẻ → mượn / trả / gia hạn / báo mất / thu tiền
- Bạn đọc: danh sách, duyệt đăng ký, hồ sơ (kèm B5), thao tác thẻ
- Tài liệu: danh sách, thêm/sửa, tab Bản sao, tab File số, tab Lịch sử sửa
- Hàng đợi chuẩn hoá, sửa hàng loạt
- Nhập Excel và kết quả nhập
- Danh mục: chủ đề, NXB, tác giả, khoa, kệ
- Phiếu phạt
- Giữ chỗ chờ lấy
- Đề xuất mua sách
- Thống kê: lưu thông (S2–S7), hành vi bạn đọc (B1–B6), chất lượng dữ liệu (Q1)

**Admin**
- Tài khoản nhân viên
- Chính sách theo loại bạn đọc
- Gộp trùng danh mục
- Nhật ký thay đổi

Mọi danh sách có trạng thái đang tải / rỗng / lỗi. Mọi thao tác ghi có thông báo thành công/thất bại rõ ràng.

**Ngôn ngữ và thiết bị**
- Phía Khách / Bạn đọc có hai ngôn ngữ **Việt và Anh** cho chữ trên giao diện (nhãn, tiêu đề, nội dung của các trang nội dung). Người dùng tự chọn, lựa chọn lưu ở trình duyệt. Dữ liệu trong CSDL (tên tài liệu, tác giả…) và thông báo lỗi từ Backend **không dịch**. Phía Thủ thư / Admin chỉ có tiếng Việt.
- Phía Khách / Bạn đọc dùng được trên điện thoại (bề ngang từ 360px, không phải cuộn ngang). Phía Thủ thư / Admin thiết kế cho màn hình máy tính.
- Phía Khách / Bạn đọc có chế độ **sáng và tối**: mặc định theo cài đặt của thiết bị, người dùng đổi được và lựa chọn lưu ở trình duyệt.

---

## 10. Phân công

Theo phân công trong form đăng ký đề tài:

| Thành viên | Vai trò |
|---|---|
| Trần Quang Ngọc | Trưởng nhóm; Backend; tích hợp và phát hành |
| Hoàng Phi Hùng | Chatbot hỏi đáp; hỗ trợ Frontend |
| Lê Thái Hùng Anh | CSDL; Backend; nghiệp vụ dữ liệu |
| Nguyễn Văn Bách | Frontend |

Việc cụ thể theo từng module (M1–M12) do nhóm tự chia và ghi trên GitHub Issues, mỗi Issue có người làm và người kiểm tra. Lưu ý từ thông báo môn học: mỗi thành viên phải tự làm một phần chạy được **có truy vấn SQL và kiểm thử** để trả lời phần CSDL khi bảo vệ cá nhân.

---

## 11. Ngoài phạm vi

| Không làm | Lý do |
|---|---|
| Thanh toán online / QR | Thủ thư ghi nhận thu tiền tại quầy là đủ cho nghiệp vụ |
| Gửi email / SMS | Thông báo trong ứng dụng |
| Trình đọc sách online, DRM | Chỉ tải file qua Backend có kiểm tra quyền |
| Lịch nghỉ lễ | Chỉ lùi hạn trả khi rơi vào Chủ nhật |
| Nhập bạn đọc hàng loạt từ file | Có thể dùng lại cơ chế import của M4 nếu cần |
| Kiểm kê kho bằng máy quét | Làm sau nếu dư thời gian (thêm 2 bảng `inventory_sessions`, `inventory_items`) |

Nếu dư thời gian, ưu tiên điểm cộng rẻ trước: tên miền + HTTPS (+0,5), CI/CD (+0,25), báo cáo LaTeX (+0,5).

---

## 12. Kết quả audit

So với bản nháp trước:

**Đã thêm (trước đó còn thiếu):**
- M1 đăng ký, duyệt tài khoản, đổi/đặt lại mật khẩu, khoá khi đăng nhập sai nhiều lần.
- M2 toàn bộ quản lý bạn đọc: duyệt, gia hạn thẻ, khoá/mở, cấp lại thẻ, xác nhận ra trường.
- Đọc tại chỗ cho tài liệu tham khảo (trước chỉ ghi "chỉ đọc tại chỗ" mà không có cách phục vụ).
- Báo mất khi đang mượn, đền bằng sách, tìm thấy sau khi đã đền (hoàn tiền).
- Thu tiền nhiều lần, hoàn tiền, khoá dòng khi hai người cùng thu.
- Vòng đời đầy đủ cho giữ chỗ, phiếu phạt, thẻ (trước chỉ có bản sao).
- Thông báo: định nghĩa loại, thời điểm, chống trùng.
- Đề xuất mua sách: nối báo cáo B2/S7 với hành động cụ thể.
- Danh mục: CRUD và quy tắc xoá.
- Trường hợp biên cho từng module.

**Đã gộp (trước đó bị trùng):**

| Trùng | Gộp thành |
|---|---|
| R8 (hành vi trễ hạn) và B6/B7 | B5, B6 |
| R6 (cầu vượt cung) và B4 (phễu tìm → mượn) | S7 |
| Thanh lý ở "thêm bản sao" và ở "quản lý bản sao" | Vòng đời 5.1 |
| Ảnh bìa trong form tài liệu và file `cover` | Chỉ `title_files` |
| Thu phạt trong luồng trả và ở mục phạt | M7 |
| Gia hạn nằm trong luồng trả | M5e |
| `access_level` ở cả tài liệu và file | Chỉ ở file; metadata tài liệu luôn công khai |
| `readers.reader_type` (CHECK) và bảng `reader_types` | Chỉ FK tới `reader_types` |
| Hạn mức ghi cứng trong luồng mượn ("SV 5 bản/14 ngày") | Đọc từ `reader_types` |
| "Quá hạn", "hết hạn thẻ", "số bản còn", "tổng nợ" lưu thành cột | Tính ra từ dữ liệu gốc |
| Nợ "dưới ngưỡng" mơ hồ | `reader_types.max_debt` |
