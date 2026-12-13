# Database Scripts (Demo, Dữ liệu lớn 10k/100k & Đo hiệu năng)

Theo yêu cầu Project cuối kỳ (Mục III):
- **Không commit file SQL dump lớn lên repository.**
- Đặt các script tái tạo dữ liệu tại đây:
  - Script sinh bộ **dữ liệu lớn** (tối thiểu 3 bảng nghiệp vụ `>= 10.000` dòng, ít nhất 1 bảng `>= 100.000` dòng).
  - Script chạy **8 truy vấn nghiệp vụ** và **EXPLAIN (ANALYZE, BUFFERS)** trước/sau khi tạo 2 chỉ mục (Index).
  - Script truy vấn thống kê số dòng từng bảng để lấy minh chứng nộp bài.

## File số mẫu cho `title_files` (`generate_sample_files.py`, Issue #2)

Sinh ~120 tài liệu mẫu (PDF toàn văn 2–10 trang theo loại, ảnh bìa PNG, ~20 file `toc`/`abstract`) và thư mục `edge-cases/` theo bảng trường hợp biên M3c. Mọi trang có watermark "BẢN MẪU – NỘI DUNG DO AI SINH". Đầu ra nằm trong `local/sample-files/` (bị ignore, **không commit**).

```bash
pip install -r backend/requirements-dev.txt
python database/scripts/generate_sample_files.py select   # đọc local/[Bản chuẩn] DANH MỤC TƯ LIỆU KHOA.xlsx -> selection.jsonl
# nội dung thân bài: local/sample-files/content/<ky_hieu>.md (do AI viết theo tasks/PROMPT.md)
python database/scripts/generate_sample_files.py render   # -> files/, edge-cases/, manifest.csv
```

- `manifest.csv`: `ky_hieu, sheet, file_kind, filename, original_name, mime, pages, size, sha256, access_level` — dùng để nạp vào MinIO và `title_files` khi đã có migration.
- Font: dò Times New Roman (Windows) hoặc DejaVu (Linux); máy khác đặt `SAMPLE_FONT=/path/font.ttf`.
- Cố định seed và `reportlab.rl_config.invariant`, nên cùng nội dung `.md` thì chạy lại ra cùng SHA-256.
