# Kiến trúc hệ thống Thư viện Số Trường Đại học

## 1. Tổng quan kiến trúc 3 lớp và triển khai 03 VM

Hệ thống được tách thành ba lớp độc lập để triển khai trên **03 máy ảo tách biệt** (có hệ điều hành khách và địa chỉ IP riêng, chi tiết tại [infra/README.md](../infra/README.md)), đồng thời giảm xung đột mã nguồn khi bốn thành viên phát triển song song:

- **VM 1 (Frontend, `frontend/` và `infra/vm1-frontend/`):** React 18 + Vite 7 + CSS thuần (không dùng TypeScript hay thư viện UI ngoài), đóng gói ảnh tĩnh sau Nginx reverse proxy. Phục vụ giao diện song ngữ Việt/Anh, chế độ sáng/tối và bố cục di động cho phía Khách/Bạn đọc, cùng không gian nghiệp vụ cho Thủ thư/Admin; chuyển tiếp `/api/*` vào VM 2 và tuyệt đối không kết nối trực tiếp tới PostgreSQL.
- **VM 2 (Backend, `backend/` và `infra/vm2-backend/`):** Python 3.12 + FastAPI + SQLAlchemy 2.0 + `psycopg` (v3). Cung cấp REST API dưới tiền tố `/api/v1` (mở rộng qua 12 module nghiệp vụ), thực thi xác thực JWT HS256/bcrypt, phân quyền theo vai trò ở tầng dependency, kiểm soát transaction đa bảng và chống tranh chấp đồng thời (`409`).
- **VM 3 (CSDL và Lưu trữ, `database/` và `infra/vm3-db-storage/`):** PostgreSQL 16 (28 bảng nghiệp vụ, 3 bảng hệ thống, 3 Views, 4 chỉ mục hiệu năng cùng chuỗi migration SQL thuần `001`–`005` kèm rollback) và Object Storage MinIO (`cgr.dev/chainguard/minio`) lưu trữ tệp số (PDF, ảnh bìa) với cơ chế sao lưu/khôi phục nguyên tử (`backup.sh`, `restore.sh`).

## 2. Ánh xạ Module Backend và Feature Frontend

| Nhóm nghiệp vụ (M1–M12) | Backend (`backend/app/modules/`) | Frontend (`frontend/src/features/`) |
| --- | --- | --- |
| Trang công khai, điều hướng, song ngữ & sáng/tối | *(tài nguyên tĩnh & API công khai)* | `site/` |
| M1 (Xác thực, đăng ký, đổi mật khẩu, phân quyền) | `auth/` | `auth/` |
| M2 (Quản lý bạn đọc, thẻ, gia hạn/khoá/đóng thẻ) | `readers/` | `backoffice/` |
| M3a/b/d, M4a/b, M9 (phần tra cứu công khai, biên mục, nhập Excel, hàng đợi chuẩn hoá) | `catalog/` | `catalog/`, `backoffice/` |
| M3c (Lưu trữ, kiểm tra magic bytes & phân quyền tải tệp số) | `documents/` | `catalog/`, `backoffice/` |
| M5 / L1–L2 (Mượn, đọc tại chỗ, trả, gia hạn, báo mất) | `borrowing/` | `borrowing/` |
| M6 (Đặt giữ chỗ và phân bổ hàng chờ `SKIP LOCKED`) | `reservations/` | `backoffice/`, `reader/` |
| M7 (Phiếu phạt, thu nhiều lần, miễn phạt, hoàn tiền) | `fines/` | `backoffice/`, `borrowing/` |
| M8, M9 (phần trang bạn đọc `/tai-khoan`, danh sách đọc, thông báo) | `reader/` | `reader/` |
| M10 (Đề xuất mua sách và gộp trùng đề xuất) | `purchase_requests/` | `backoffice/`, `reader/` |
| M4c, M11 (Gộp trùng danh mục, tài khoản nhân viên, chính sách `reader_types`, nhật ký) | `admin/` | `backoffice/` |
| M10 (14 báo cáo lưu thông, hành vi & chất lượng S1–S7, B1–B6, Q1) | `reports/` | `reports/` |
| M12 (Trợ lý hỏi đáp thư viện, grounded công khai, rate-limit) | `chat/` | `chatbot/` |

## 3. Quy ước cấu trúc một module Backend

Mỗi module trong `backend/app/modules/<ten_module>/` tổ chức theo kiến trúc phân tầng rõ ràng nhằm tách biệt xác thực đầu vào, luồng nghiệp vụ/transaction và truy vấn SQL tham số hoá:

```text
<ten_module>/
├── __init__.py
├── router.py      # Định nghĩa FastAPI routes, dependency phân quyền và mã trạng thái HTTP
├── schemas.py     # Pydantic request / response models và kiểm tra biên đầu vào
├── service.py     # Xử lý logic nghiệp vụ, kiểm soát transaction và quy tắc vòng đời
└── repository.py  # Truy vấn PostgreSQL thuần có tham số hoá qua SQLAlchemy 2.0
```

Các router module được tổng hợp tập trung tại [backend/app/api/router.py](../backend/app/api/router.py) dưới tiền tố `/api/v1`. Mọi nghiệp vụ ghi đa bảng (mượn L1, trả L2, gộp trùng M4c, thu phạt M7) thực thi trong đúng một transaction với thứ tự khoá dòng nhất quán (`readers -> book_copies theo id ASC -> loan_items -> reservations`) để phòng tránh deadlock AB-BA.
