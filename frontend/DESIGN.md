# DESIGN.md: Hệ Thiết Kế Thư Viện Số (MIT Libraries Crisp)

> Tài liệu chuẩn hoá ngôn ngữ giao diện và quy ước tổ chức Frontend cho toàn nhóm (`120-yen-lang-digital-library`).
> Nguồn sự thật token CSS: [`frontend/src/styles.css`](src/styles.css).

---

## 1. Tinh thần thẩm mỹ & Rào chắn công nghệ

- **Phong cách:** **MIT Libraries Primo NDE sắc nét, tương phản cao**, ưu tiên độ đọc dài lâu chuẩn **WCAG 2.1 AA (≥ 4.5:1)**. Chế độ Sáng dùng nền đọc trắng tinh (`#ffffff`), nền phụ ấm nhẹ (`#f8f7f7` / `#eceae9`), chữ đen than (`#1c1b1b`), đường viền hairline (`#e2e0e0` / `#c4c7c7`), điểm nhấn đỏ MIT (`#c8102e`) kết hợp xanh cobalt tương tác (`#005fcc`). Chế độ Tối dùng nền đen tương phản cao (`#0b0b0c`, đầu và chân trang `#000000`), chữ trắng (`#ffffff` / `#f2f2f2`), điểm nhấn đỏ sáng (`#ff3b47` / `#d61f33`) và xanh dương sáng (`#4da3ff`). Trạng thái bản sao và nhãn nghiệp vụ hiển thị bằng **chữ có màu nổi bật không chấm tròn/không hộp pastel** gọn gàng.
- **Stack khoá cứng:** React `18.2.0` + Vite `7.1.7` + React Router `v7` + **JavaScript JSX thuần** + **CSS thuần & CSS Custom Properties**. Không dùng TypeScript, Tailwind CSS, thư viện UI/biểu đồ ngoài, hay mock data cứng trong giao diện.
- **Hai không gian vai trò tách biệt:**
  - **Public / Bạn đọc (`PublicLayout`):** Song ngữ **Việt / Anh** (`vi.js` & `en.js` khớp 100% key), hỗ trợ **Sáng / Tối** (`[data-theme="dark"]`, áp trước first-paint qua `public/theme-init.js`), tối ưu điện thoại từ `360px` không cuộn ngang.
  - **Backoffice Thủ thư / Admin (`BackofficeLayout`):** Chỉ dùng **tiếng Việt**, ưu tiên màn hình máy tính (`>= 1024px`) với thanh bên trái `--bo-sidebar-w: 248px`.

---

## 2. Bảng Token Màu (Light & Dark)

| Nhóm | Token CSS | Light (`:root`) | Dark (`[data-theme="dark"]`) | Mục đích sử dụng |
|---|---|---:|---:|---|
| **Bề mặt** | `--paper` | `#ffffff` | `#0b0b0c` | Nền đọc chính, thẻ nội dung |
| | `--surface` | `#f8f7f7` | `#141416` | Khối nền phụ, ô lọc |
| | `--surface-strong` | `#eceae9` | `#1e1e22` | Trạng thái hover / elevated |
| | `--bo-sidebar-bg` | `#f8f7f7` | `#111113` | Thanh bên trái Backoffice |
| | `--header-bg` | `#ffffff` | `#000000` | Dải điều hướng đầu trang |
| | `--footer-bg` / `--footer-bar-bg` | `#8c1722` / `#6b1019` | `#000000` / `#0b0b0c` | Chân trang công khai và dải đáy |
| **Chữ & Viền** | `--ink` | `#1c1b1b` | `#ffffff` | Tiêu đề chính |
| | `--text` | `#1c1b1b` | `#f2f2f2` | Văn bản thân bài |
| | `--text-soft` | `#4a4949` | `#c8c8cc` | Văn bản phụ, mô tả |
| | `--muted` | `#5e5e5e` | `#9e9ea6` | Chú thích, metadata |
| | `--line` / `--line-strong` | `#e2e0e0` / `#c4c7c7` | `#2a2a2e` / `#45454c` | Đường kẻ phân cách |
| **Thương hiệu** | `--accent` / `--accent-btn` | `#c8102e` | `#ff3b47` / `#d61f33` | Điểm nhấn đỏ MIT, nút hành động chính |
| | `--accent-warm` / `--link` | `#005fcc` | `#4da3ff` | Liên kết, điểm nhấn tương tác |
| | `--loan-cta` | `#c8102e` | `#d61f33` | Hành động mượn / xác nhận chính |
| **Trạng thái 5.6** | `--badge-available-*` | `#e6f5ec` / `#13542d` | `#102e1f` / `#86efac` | Còn bản cho mượn |
| | `--badge-out-*` | `#fef4e2` / `#7a4107` | `#36240a` / `#fcd34d` | Hết bản / đang chờ |
| | `--badge-reference-*` | `#e8f1fc` / `#174078` | `#132847` / `#93c5fd` | Chỉ đọc tại chỗ |
| | `--badge-unavailable-*` | `#fdecec` / `#8f1d24` | `#3a151b` / `#fca5a5` | Tạm không phục vụ / lỗi |
| | `--badge-none-*` | `#edf1f6` / `#3b4b63` | `#1e2a3d` / `#cbd5e1` | Chưa có bản sao |

---

## 3. Hệ Chữ, Nhịp Bố Cục & Bo Góc

- **Typography (hệ 9 bậc token chuẩn `--text-xs`..`--text-display`):**
  - Tiêu đề hiển thị (`--font-display`): `"Source Serif 4", Georgia, "Times New Roman", serif`
  - Giao diện & nội dung (`--font`): `"Be Vietnam Pro", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
  - Mã số / ký hiệu (`--font-mono`): `"JetBrains Mono", ui-monospace, "Cascadia Mono", "Segoe UI Mono", Consolas, monospace`
  - Thang cỡ chữ 9 bậc thống nhất trên toàn bộ 14 file CSS: `--text-xs` (`0.75rem`), `--text-sm` (`0.8125rem`), `--text-md` (`0.875rem`), `--text-base` (`0.9375rem`), `--text-lg` (`1.0625rem`), `--text-xl` (`1.25rem`), `--text-2xl` (`1.5rem`), `--text-3xl` (`1.875rem`), `--text-display` (`clamp(2rem, 3.2vw, 2.75rem)`), cùng `--leading-*` an toàn dấu tiếng Việt.
  - **Bắt buộc `tabular-nums`** (class `.tabular` / `.num`) cho mọi mã thẻ, mã vạch, ký hiệu kho, năm xuất bản, số lượng, tiền VND và ngày tháng.
- **Lưới & Khoảng cách:**
  - Container công khai: `--container-max: clamp(1140px, 84vw, 1340px)`, `--fluid-gutter: clamp(16px, 3vw, 36px)`.
  - Thang spacing: `--space-1` (`4px`) → `--space-8` (`64px`).
  - Header cao `--header-h: 72px`; Backoffice sidebar rộng `--bo-sidebar-w: 248px`.
- **Bo góc:**
  - Ảnh bìa / media lưu trữ: `--radius-media: 0px` (vuông sắc nét).
  - Nút / input / thẻ chuẩn: `--radius-sm: 2px`, `--radius: 2px`.
  - Panel nổi / ô tìm kiếm: `--radius-lg: 3px`; badge/pill: `--radius-pill: 999px`.
- **Chuyển động:** Tiết chế, chỉ dùng `--duration-fast: 150ms` và `--duration-base: 220ms` với `--ease: cubic-bezier(0.16, 1, 0.3, 1)`.

---

## 4. Kiến trúc 3 tầng & Quy tắc Co-location

Phụ thuộc đi đúng **1 chiều: `features → shared → core`**.

1. **`src/core/`** — Hạ tầng lõi: `apiClient.js` (cổng fetch duy nhất, chuẩn hoá lỗi `4xx`/`5xx`, bắt `401`), `auth/AuthContext.jsx`, `i18n/`, `theme/`.
2. **`src/shared/`** — Tái sử dụng chéo: `components/` (`States.jsx`, `ConfirmDialog.jsx`, `ErrorBoundary.jsx`, `ToastContext.jsx`), `layouts/`, `hooks/`, `utils/` (`csv.js`).
3. **`src/features/<feature>/`** — Cô lập theo miền nghiệp vụ:
   - `*Api.js`: **JavaScript thuần** (không import React/DOM) chứa validator, URL builder, mapper, gọi `apiClient` → test trực tiếp bằng `node --test`.
   - `*Page.jsx` + sub-components co-located (`< 250` dòng mỗi file) + hook riêng nếu màn hình có nhiều nguồn dữ liệu.
   - `*.css`: chỉ dùng token khai báo tại `styles.css`.

---

## 5. Checklist Chất lượng Bắt buộc Trước PR

- [ ] **Đủ 4 trạng thái dữ liệu:** `Loading` (skeleton), `EmptyState`, `ErrorState` (có nút thử lại), `Loaded`.
- [ ] **URL là nguồn sự thật** cho bộ lọc, tab, phân trang (`useSearchParams`).
- [ ] **Chống double-submit** ở mọi form/nút ghi (`disabled={submitting || busy}`).
- [ ] **An toàn Pentest:** không dùng `dangerouslySetInnerHTML`, không inline `<script>`, escape CSV Formula Injection qua `shared/utils/csv.js`, kiểm tra relative path ở redirect & link tải file.
- [ ] **Kiểm chứng tự động:** `cd frontend ; npm test ; npm run build` (0 lỗi, không giảm số test) + quét mã thừa `@el4cteo/shrink-anything`.
