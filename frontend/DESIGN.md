# DESIGN.md — Hệ Thiết Kế Thư Viện Số (Modern Academic)

> Tài liệu chuẩn hoá ngôn ngữ giao diện và quy ước tổ chức Frontend cho toàn nhóm (`120-yen-lang-digital-library`).
> Nguồn sự thật token CSS: [`frontend/src/styles.css`](src/styles.css).

---

## 1. Tinh thần thẩm mỹ & Rào chắn công nghệ

- **Phong cách:** **Học thuật – Hiện đại (Modern Academic)** — ưu tiên độ đọc dài lâu, tương phản cao chuẩn **WCAG 2.1 AA (≥ 4.5:1)**, bề mặt giấy đọc sáng (`#ffffff`) kết hợp dải giấy ngà ấm (`#f7f4ee` / `#f2ede4`), điểm nhấn xanh hải quân học thuật (`#1b4678`) và vàng đất lưu trữ (`#9a5b13`).
- **Stack khoá cứng:** React `18.2.0` + Vite `7.1.7` + React Router `v7` + **JavaScript JSX thuần** + **CSS thuần & CSS Custom Properties**. Không dùng TypeScript, Tailwind CSS, thư viện UI/biểu đồ ngoài, hay mock data cứng trong giao diện.
- **Hai không gian vai trò tách biệt:**
  - **Public / Bạn đọc (`PublicLayout`):** Song ngữ **Việt / Anh** (`vi.js` & `en.js` khớp 100% key), hỗ trợ **Sáng / Tối** (`[data-theme="dark"]`, áp trước first-paint qua `public/theme-init.js`), tối ưu điện thoại từ `360px` không cuộn ngang.
  - **Backoffice Thủ thư / Admin (`BackofficeLayout`):** Chỉ dùng **tiếng Việt**, ưu tiên màn hình máy tính (`>= 1024px`) với thanh bên trái `--bo-sidebar-w: 248px`.

---

## 2. Bảng Token Màu (Light & Dark)

| Nhóm | Token CSS | Light (`:root`) | Dark (`[data-theme="dark"]`) | Mục đích sử dụng |
|---|---|---:|---:|---|
| **Bề mặt** | `--paper` | `#ffffff` | `#111827` | Nền đọc chính, thẻ nội dung |
| | `--surface` | `#f7f4ee` | `#182234` | Khối nền phụ, sidebar, ô lọc |
| | `--surface-strong` | `#ece6db` | `#222f46` | Trạng thái hover/elevated |
| | `--header-bg` | `#f2ede4` | `#1c273b` | Dải điều hướng đầu trang |
| | `--footer-bg` | `#f2ede4` | `#182234` | Chân trang công khai |
| **Chữ & Viền** | `--ink` | `#132238` | `#f4f7fb` | Tiêu đề chính |
| | `--text` | `#1f2d40` | `#e2e9f3` | Văn bản thân bài |
| | `--text-soft` | `#435266` | `#bcc8db` | Văn bản phụ, mô tả |
| | `--muted` | `#55657a` | `#98a9c2` | Chú thích, metadata |
| | `--line` / `--line-strong` | `#e2dcd0` / `#cabfa9` | `#27364f` / `#394d6e` | Đường kẻ phân cách |
| **Thương hiệu** | `--accent` / `--accent-btn` | `#1b4678` | `#7cb3f2` / `#2a66ad` | Liên kết, nút hành động chính |
| | `--accent-warm` | `#9a5b13` | `#e2aa52` | Điểm nhấn học thuật, viền mảnh |
| | `--loan-cta` | `#166e3a` | `#219449` | Hành động mượn / xác nhận tích cực |
| **Trạng thái 5.6** | `--badge-available-*` | `#e6f5ec` / `#13542d` | `#102e1f` / `#86efac` | Còn bản cho mượn |
| | `--badge-out-*` | `#fef4e2` / `#7a4107` | (dark amber) | Hết bản / đang chờ |
| | `--badge-reference-*` | `#e8f1fc` / `#174078` | (dark blue) | Chỉ đọc tại chỗ |
| | `--badge-unavailable-*` | `#fdecec` / `#8f1d24` | (dark red) | Tạm không phục vụ / lỗi |
| | `--badge-none-*` | `#edf1f6` / `#3b4b63` | (dark slate) | Chưa có bản sao |

---

## 3. Hệ Chữ, Nhịp Bố Cục & Bo Góc

- **Typography:**
  - Tiêu đề hiển thị (`--font-display`): `"Source Serif 4", Georgia, "Times New Roman", serif`
  - Giao diện & nội dung (`--font`): `"Be Vietnam Pro", system-ui, sans-serif`
  - Mã số / ký hiệu (`--font-mono`): `ui-monospace, Consolas, monospace`
  - **Bắt buộc `tabular-nums`** (class `.tabular` / `.num`) cho mọi mã thẻ, mã vạch, ký hiệu kho, năm xuất bản, số lượng, tiền VND và ngày tháng.
- **Lưới & Khoảng cách:**
  - Container công khai: `--container-max: clamp(1140px, 84vw, 1340px)`, `--fluid-gutter: clamp(16px, 3vw, 36px)`.
  - Thang spacing: `--space-1` (`4px`) → `--space-8` (`64px`).
  - Header cao `--header-h: 72px`; Backoffice sidebar rộng `--bo-sidebar-w: 248px`.
- **Bo góc:**
  - Ảnh bìa / media lưu trữ: `--radius-media: 0px` (vuông sắc nét).
  - Nút / input nhỏ: `--radius-sm: 4px`, `--radius: 6px`.
  - Thẻ / panel nổi: `--radius-lg: 10px`; badge/pill: `--radius-pill: 999px`.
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
