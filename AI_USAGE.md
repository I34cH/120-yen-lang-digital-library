# Nhật ký sử dụng AI (AI_USAGE.md)

Theo quy định học phần *Cơ sở dữ liệu Web và Hệ thống thông tin*, tài liệu này ghi nhận ngắn gọn phạm vi sử dụng công cụ AI hỗ trợ trong quá trình phát triển Project nhóm **120 YÊN LÃNG** và cách thành viên kiểm chứng lại kết quả.

> **Nguyên tắc nhóm:** Mọi đoạn mã, câu SQL hoặc cấu hình do AI gợi ý đều phải được thành viên đọc hiểu, tự chạy kiểm chứng (test / SQL / Docker / DevTools) và có thể giải thích trực tiếp khi bảo vệ không dùng AI.

---

## Bảng ghi nhận các hạng mục có AI hỗ trợ

| Ngày | Thành viên | Hạng mục / Vấn đề | Công cụ AI | Phần đã dùng / Không dùng | Cách kiểm chứng thực tế |
| --- | --- | --- | --- | --- | --- |
| 2026-11-21 | Nguyễn Văn Bách (`I34cH`) | Khởi tạo cấu trúc repository, `.gitignore`, Dockerfile, khung 3 VM và GitHub Actions CI | Antigravity | Dùng khung thư mục, `.gitignore` và workflow mẫu; bỏ phần cấu hình AI dùng chung để mỗi thành viên tự cấu hình trên máy | Chạy `node --test`, `python -m compileall`, `git check-ignore` và kiểm tra GitHub Actions CI pass xanh |
| *(cập nhật tiếp...)* | | | | | |
| 2026-12-09 | Lê Thái Hùng Anh (`r3ijun`) | [Issue #1 trên fork](https://github.com/r3ijun/forking-120YL-digital-library/issues/1): M3c title_files, manifest, upload/download | OpenCode / GPT-6.1 Sol | AI hỗ trợ thiết kế và viết migration/rollback, API, adapter S3, script nạp, test và tài liệu; không tạo catalog giả trong DB dự án, không push upstream | Agent chạy PostgreSQL 16 riêng, HTTP TestClient với JWT thật, kiểm tra 280 file và nạp lặp trong schema test/S3 Moto; MinIO thật và nạp DB demo chưa thực hiện. Thành viên chưa xác nhận review thủ công; cần đọc hiểu SQL, quyền và transaction trước khi merge/bảo vệ |
| 2026-12-10 | Lê Thái Hùng Anh (`r3ijun`) | Issue #1: hoàn thiện catalog và nạp demo từ sample PDF theo chỉ đạo tạm không phụ thuộc Excel | OpenCode / GPT-6.1 Sol | AI viết extractor trang đầu, migration 003, storage local UUID, bootstrap DB/demo API và tests; giữ NULL khi thiếu dữ liệu, giữ provenance/hash và tên người nguyên văn; không thay file PDF mẫu, không push upstream | Nạp thật PostgreSQL 16 riêng: 120 titles/280 files; chạy lại 0 insert; kiểm tra bytes/hash 280 objects và HTTP 160 public + 120 member; edge-case upload thật và 42 tests đạt/1 skip MinIO. Chưa chuẩn hoá tên người hoặc có review thủ công của thành viên |
| 2026-12-10 | Lê Thái Hùng Anh (`r3ijun`) | Issue #1: khôi phục kết nối PostgreSQL demo | OpenCode / GPT-6.1 Sol | AI xác định Docker chưa chạy và cổng 55433 bị Windows dành riêng; đổi cổng demo sang 15433 trong Compose, bootstrap và cấu hình local, giữ volume/credentials; bổ sung hướng dẫn kết nối SQL và Swagger | Setup lại 0 insert, 120 titles/280 files và hash 280 objects đạt; HTTP 160 public đúng hash, 120 member trả 401 cho khách; backend 42 passed/1 skipped MinIO, frontend test/build và Compose config đạt. Chưa có review thủ công của thành viên |
