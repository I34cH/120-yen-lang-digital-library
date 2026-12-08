# Nhật ký sử dụng AI (AI_USAGE.md)

Theo quy định học phần *Cơ sở dữ liệu Web và Hệ thống thông tin*, tài liệu này ghi nhận ngắn gọn phạm vi sử dụng công cụ AI hỗ trợ trong quá trình phát triển Project nhóm **120 YÊN LÃNG** và cách thành viên kiểm chứng lại kết quả.

> **Nguyên tắc nhóm:** Mọi đoạn mã, câu SQL hoặc cấu hình do AI gợi ý đều phải được thành viên đọc hiểu, tự chạy kiểm chứng (test / SQL / Docker / DevTools) và có thể giải thích trực tiếp khi bảo vệ không dùng AI.

---

## Bảng ghi nhận các hạng mục có AI hỗ trợ

| Ngày | Thành viên | Hạng mục / Vấn đề | Công cụ AI | Phần đã dùng / Không dùng | Cách kiểm chứng thực tế |
| --- | --- | --- | --- | --- | --- |
| 2026-11-21 | Nguyễn Văn Bách (`I34cH`) | Khởi tạo cấu trúc repository, `.gitignore`, Dockerfile, khung 3 VM và GitHub Actions CI | Antigravity | Dùng khung thư mục, `.gitignore` và workflow mẫu; bỏ phần cấu hình AI dùng chung để mỗi thành viên tự cấu hình trên máy | Chạy `node --test`, `python -m compileall`, `git check-ignore` và kiểm tra GitHub Actions CI pass xanh |
| 2026-12-08 | Nguyễn Văn Bách (`I34cH`) | Khung giao diện phía Khách/Bạn đọc, 5 trang công khai + Tra cứu, song ngữ Việt/Anh, chế độ sáng/tối, bố cục điện thoại (Issue #6, #7) | Claude Code (điều phối, viết khung, sửa lỗi, kiểm thử); Antigravity/Gemini (chỉnh giao diện, chế độ sáng/tối, logo); skill `design-taste-frontend` để rà giao diện; tác tử phụ tìm ảnh miễn phí bản quyền | Dùng: cấu trúc component, CSS, hai file từ điển, hàm đổi số bản thành nhãn tình trạng, hàm chọn chế độ sáng/tối, đề xuất tham số `GET /api/v1/documents`. Không dùng: dữ liệu giả (khối nào cần API chưa có thì để trống), thư viện animation/i18n, bộ JS và hiệu ứng của skill, video nền (đã bỏ vì tối) | `npm test` (13 test), `npm run build`; mở từng trang bằng trình duyệt thật, cuộn từng nửa màn hình ở 1366/390/360px, hai chế độ sáng/tối, hai ngôn ngữ: không lỗi console, không cuộn ngang, không ảnh hỏng; bấm thử menu, tìm kiếm, bộ lọc, phân trang, đổi ngôn ngữ và chế độ |
