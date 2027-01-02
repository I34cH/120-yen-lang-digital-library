# Báo cáo cuối kỳ và Slide bảo vệ bằng LaTeX (điểm cộng `+0,5`)

Thư mục này chứa toàn bộ mã nguồn LaTeX chuẩn Overleaf cho báo cáo cuối kỳ và bộ slide bảo vệ 15 phút của nhóm **120 YÊN LÃNG**.

## 1. Cấu trúc thư mục

```text
report/
├── main.tex                                # Tệp gốc báo cáo (khung thông tin bìa + mục lục + 9 chương + tài liệu tham khảo)
├── references.bib                          # Tài liệu tham khảo chuẩn BibTeX
├── chapters/
│   ├── 01_tong_quan_bai_toan.tex           # Bài toán, dữ liệu 8 sheet Excel (3.472 -> 3.400), 4 vai trò, L1–L3, M1–M12
│   ├── 02_kien_truc_3vm.tex                # Kiến trúc 3 tầng, sơ đồ TikZ 3 VM, tường lửa DOCKER-USER/SG, OWASP/HTTPS
│   ├── 03_thiet_ke_csdl.tex                # Chuẩn hoá 3NF/BCNF, 28 bảng, sơ đồ TikZ 5 phân hệ, 3 Views, vòng đời bản sao
│   ├── 04_truy_van_sql.tex                 # 11 truy vấn SQL nghiệp vụ và báo cáo trích trực tiếp từ Backend
│   ├── 05_benchmark_hieu_nang.tex          # Quy mô 425.521 dòng, bảng và biểu đồ TikZ EXPLAIN (ANALYZE, BUFFERS)
│   ├── 06_transaction_concurrency.tex      # Giao dịch đa bảng, thứ tự khoá toàn cục, SKIP LOCKED, 7 ca tranh chấp 409/deadlock
│   ├── 07_migration_backup_restore.tex     # Chuỗi migration 001–006, sao lưu DB + MinIO quyền 0600, khôi phục 3 pha PG 16
│   ├── 08_kiem_chung_chatbot_m12.tex       # Kiến trúc 4 lớp an toàn và kết quả 20 ca kiểm chứng M12 trên 3.400 tài liệu
│   └── 09_kiem_thu_han_che_ket_luan.tex    # Kết quả kiểm thử (111 BE / 76 FE / CI), phân công nhóm, hạn chế, kết luận
├── slides/
│   └── main.tex                            # Bộ 15 slide Beamer 16:9 đồng bộ kịch bản bảo vệ 15 phút
└── figures/                                # (Tuỳ chọn) Đặt ảnh chụp màn hình 3 VM thực tế khi thay khung ảnh ở Chương 2
```

## 2. Hướng dẫn biên dịch trên Overleaf

Cả `report/main.tex` và `report/slides/main.tex` đều dùng `iftex` nên tương thích sẵn với **cả hai trình biên dịch** trên Overleaf:
- **pdfLaTeX (mặc định của Overleaf):** tự nạp `inputenc[utf8]`, `fontenc[T5]`, `babel[vietnamese]`.
- **XeLaTeX / LuaLaTeX:** tự nạp `fontspec`, `babel[vietnamese]` và phông chữ `Liberation Serif` / `Liberation Sans` / `Liberation Mono` có sẵn trên Overleaf.

### Các bước tạo PDF trên Overleaf
1. Nén toàn bộ thư mục `report/` thành tệp `.zip` (hoặc kết nối trực tiếp repository GitHub từ Overleaf).
2. Mở dự án trên Overleaf và đặt **Main document**:
   - Biên dịch báo cáo: chọn `main.tex` rồi bấm **Recompile** → tải xuống `bao-cao-cuoi-ky.pdf`.
   - Biên dịch slide bảo vệ: chọn `slides/main.tex` rồi bấm **Recompile** → tải xuống `slide-bao-ve.pdf`.
3. Trước khi xuất bản cuối cùng, mở đầu tệp `main.tex` và `slides/main.tex` để điền trực tiếp khung thông tin trường, khoa, giảng viên hướng dẫn và đường dẫn HTTPS 3 VM.
4. Khi đã có ảnh chụp triển khai trực tiếp trên 3 máy ảo đám mây, chép tệp ảnh vào `report/figures/` và thay khối `\ScreenshotPlaceholder{...}` trong `chapters/02_kien_truc_3vm.tex` bằng lệnh `\includegraphics[width=0.92\linewidth]{figures/<ten_anh>.png}`.

## 3. Lưu ý theo quy định học phần
- Nộp kèm đủ mã nguồn `.tex`, `.bib` và file PDF biên dịch cuối cùng để giảng viên có thể biên dịch lại trực tiếp.
- Không chèn nguyên báo cáo dưới dạng ảnh; toàn bộ sơ đồ kiến trúc, phân hệ CSDL, vòng đời trạng thái và biểu đồ benchmark trong báo cáo đều vẽ bằng mã vector TikZ.
- Các minh chứng dài (trọn bộ kế hoạch `EXPLAIN` văn bản và chi tiết 20 ca Chatbot M12) lưu trong `docs/database-benchmark.md` và `docs/chatbot-verification.md`.
