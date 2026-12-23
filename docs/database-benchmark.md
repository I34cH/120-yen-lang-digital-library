# Báo cáo Benchmark Hiệu năng CSDL & `EXPLAIN (ANALYZE, BUFFERS)`

Tài liệu minh chứng cho **Issue #64**, đáp ứng yêu cầu bắt buộc **Mục III.2** (quy mô dữ liệu lớn: tối thiểu 03 bảng nghiệp vụ ≥ 10.000 dòng, ít nhất 01 bảng ≥ 100.000 dòng) và **Mục III.5** (đo `EXPLAIN (ANALYZE, BUFFERS)` trước/sau chỉ mục trên PostgreSQL 16) theo thiết kế tại [docs/feature-spec.md](./feature-spec.md) (mục 8.1, 8.4) và [docs/database-erd.md](./database-erd.md) (mục 3.3).

- **Script tái lập:** [database/scripts/benchmark_reports.py](../database/scripts/benchmark_reports.py) (chạy trong schema tạm tự sinh và tự dọn, không cần commit file SQL dump lớn và không làm thay đổi dữ liệu trong schema `public`).
- **Thời điểm đo:** `2026-12-22T07:46:49Z` (UTC).

---

## 1. Cấu hình môi trường đo

| Thành phần | Giá trị thực tế khi đo |
|---|---|
| Hệ điều hành host | Microsoft Windows 11 Home |
| CPU | AMD Ryzen 7 H 255 w/ Radeon 780M Graphics (16 luồng logic) |
| RAM | 23,3 GB |
| Container runtime | Docker 29.9.3 (`postgres:16-alpine`) |
| Phiên bản PostgreSQL | `PostgreSQL 16.16 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit` |
| `shared_buffers` | `128MB` (mặc định container PostgreSQL 16) |
| `work_mem` | `4MB` |
| `effective_cache_size` | `4GB` |
| `random_page_cost` | `4` |
| `max_parallel_workers_per_gather` | `2` |
| Phương pháp đo | Chạy `ANALYZE` sau mỗi giai đoạn (trước và sau khi tạo lại 4 chỉ mục hiệu năng); mỗi truy vấn chạy **5 lượt** lấy **trung vị (median)** thời gian `Execution Time`, sau đó trích xuất trọn bộ kế hoạch `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)` |

### Lệnh tái lập dành cho thành viên kiểm tra chéo

```bash
# 1. Dựng container PostgreSQL 16 sạch ở cổng tạm (không đụng DB phát triển)
docker run -d --name pg-bench-verify \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=library_bench \
  -p 15498:5432 postgres:16-alpine

# 2. Chạy benchmark đầy đủ (130k loan_items, 200k search_logs, 5 lượt/truy vấn)
python database/scripts/benchmark_reports.py \
  --db-url "postgresql+psycopg://postgres:postgres@127.0.0.1:15498/library_bench" \
  --runs 5 --include-plans

# 3. Xuất JSON đầy đủ (gồm thông số PG, số dòng từng bảng và plan text)
python database/scripts/benchmark_reports.py \
  --db-url "postgresql+psycopg://postgres:postgres@127.0.0.1:15498/library_bench" \
  --runs 5 --json

# 4. Dọn container tạm sau khi kiểm chứng
docker rm -f pg-bench-verify
```

---

## 2. Thống kê số dòng từng bảng (Bộ demo thực tế vs Bộ dữ liệu lớn benchmark)

Đối chiếu giữa bộ dữ liệu demo/danh mục thực (nạp từ `database/seeds/001_sample_data.sql` + pipeline Excel 8 sheet [Issue #49](../database/scripts/import_catalog_excel.py) + 120 bộ tệp mẫu) và bộ dữ liệu lớn sinh bằng `generate_series` trong `benchmark_reports.py`:

| # | Bảng | Phân loại | Bộ demo / danh mục thực | Bộ dữ liệu lớn benchmark (`COUNT(*)`) | Ghi chú đạt ngưỡng Mục III.2 |
|---|---|---|---:|---:|---|
| 1 | `reader_types` | Nghiệp vụ (danh mục) | 3 | 3 | Seed chuẩn (`student`, `lecturer`, `staff`) |
| 2 | `faculties` | Nghiệp vụ (danh mục) | 6 | 6 | Seed chuẩn 6 đơn vị |
| 3 | `shelves` | Nghiệp vụ (danh mục) | 6 | 6 | Seed chuẩn 6 kệ |
| 4 | `categories` | Nghiệp vụ (danh mục) | 6 | 6 | Seed chuẩn 6 chủ đề |
| 5 | `publishers` | Nghiệp vụ (danh mục) | Nạp theo Excel | 0 | Không tham gia 4 chỉ mục đo |
| 6 | `authors` | Nghiệp vụ (danh mục) | Nạp theo Excel | 0 | Không tham gia 4 chỉ mục đo |
| 7 | `titles` | Nghiệp vụ (biên mục) | 3.400 | **3.500** | Đích đo chỉ mục GIN `idx_titles_title_trgm` |
| 8 | `title_contributors` | Nghiệp vụ (biên mục) | Nạp theo Excel | 0 | Không tham gia 4 chỉ mục đo |
| 9 | `book_copies` | Nghiệp vụ (kho bản sao) | 3.351 | **11.000** | **≥ 10.000 dòng** (200 bản `on_loan`, 10.800 `available`) |
| 10 | `copy_status_history` | Nghiệp vụ (lịch sử kho) | Phát sinh khi giao dịch | 0 | Không tham gia 4 chỉ mục đo |
| 11 | `title_files` | Nghiệp vụ (tệp số) | 280 (120 đầu tài liệu) | 0 | Tệp mẫu ở MinIO / `local/title-files` |
| 12 | `readers` | Nghiệp vụ (bạn đọc) | Tài khoản demo | **12.000** | **≥ 10.000 dòng** |
| 13 | `reader_status_history` | Nghiệp vụ (lịch sử thẻ) | Phát sinh khi duyệt/khoá | 0 | Không tham gia 4 chỉ mục đo |
| 14 | `loans` | Nghiệp vụ (lưu thông) | Phát sinh khi giao dịch | **60.000** | **≥ 10.000 dòng** (trải đều 3 năm, đích đo `idx_loans_reader_borrowed_at`) |
| 15 | `loan_items` | Nghiệp vụ (lưu thông) | Phát sinh khi giao dịch | **130.000** | **≥ 100.000 dòng** (129.800 `returned` + 200 `borrowed` quá hạn; đích đo `idx_loan_items_due_at_borrowed`) |
| 16 | `loan_renewals` | Nghiệp vụ (lưu thông) | Phát sinh khi gia hạn | 0 | Không tham gia 4 chỉ mục đo |
| 17 | `reservations` | Nghiệp vụ (giữ chỗ) | Phát sinh khi giữ chỗ | 0 | Không tham gia 4 chỉ mục đo |
| 18 | `fines` | Nghiệp vụ (phạt/phí) | Phát sinh khi phạt | **9.000** | Tham gia nhánh `LATERAL` tính nợ trong S3 |
| 19 | `fine_payments` | Nghiệp vụ (thu/hoàn) | Phát sinh khi thu tiền | 0 | Tham gia subquery tính nợ trong S3 |
| 20 | `notifications` | Nghiệp vụ (thông báo) | Phát sinh khi nhắc hạn | 0 | Không tham gia 4 chỉ mục đo |
| 21 | `import_batches` | Nghiệp vụ (nhập liệu) | 1 (bộ Excel 8 sheet) | 0 | Không tham gia 4 chỉ mục đo |
| 22 | `import_rows` | Nghiệp vụ (nhập liệu) | 3.472 (3.400 hợp lệ + 72 rỗng) | 0 | Không tham gia 4 chỉ mục đo |
| 23 | `title_field_flags` | Nghiệp vụ (chất lượng) | Gắn cờ hậu kiểm Excel | 0 | Không tham gia 4 chỉ mục đo |
| 24 | `catalog_edits` | Nghiệp vụ (lịch sử sửa) | Phát sinh khi biên mục | 0 | Không tham gia 4 chỉ mục đo |
| 25 | `search_logs` | Nghiệp vụ (hành vi) | Phát sinh khi tra cứu | **200.000** | **≥ 100.000 dòng** (2 năm, ~2% trong 14 ngày gần nhất, ~5% `result_count = 0`; đích đo `idx_search_logs_searched_at`) |
| 26 | `title_views` | Nghiệp vụ (hành vi) | Phát sinh khi xem/tải | 0 | Không tham gia 4 chỉ mục đo |
| 27 | `bookmarks` | Nghiệp vụ (hành vi) | Phát sinh khi lưu đọc | 0 | Không tham gia 4 chỉ mục đo |
| 28 | `purchase_requests` | Nghiệp vụ (đề xuất) | Phát sinh khi đề xuất | 0 | Tham gia nhánh `EXISTS` trong B2 |
| — | `roles` | Hệ thống (không tính 28 bảng) | 3 | 3 | `reader`, `librarian`, `admin` |
| — | `users` | Hệ thống (không tính 28 bảng) | Tài khoản demo | 12.001 | 12.000 bạn đọc + 1 thủ thư benchmark |

> **Kết luận quy mô (Mục III.2):** Bộ benchmark đạt **05 bảng nghiệp vụ ≥ 10.000 dòng** (`book_copies`: 11.000; `readers`: 12.000; `loans`: 60.000; `loan_items`: 130.000; `search_logs`: 200.000 — vượt mức tối thiểu 03 bảng) và **02 bảng nghiệp vụ ≥ 100.000 dòng** (`loan_items`: 130.000; `search_logs`: 200.000 — vượt mức tối thiểu 01 bảng). Tổng cộng **425.521** bản ghi nghiệp vụ (+ **12.004** bản ghi hệ thống) được tạo và dọn sạch tự động trong schema tạm.

---

## 3. Tổng hợp kết quả trước và sau 04 chỉ mục hiệu năng

Bốn chỉ mục hiệu năng định nghĩa trong [004_core_library_schema.sql](../database/migrations/004_core_library_schema.sql) được gỡ bỏ cục bộ trong schema tạm để đo giai đoạn **Trước chỉ mục**, sau đó tạo lại và chạy `ANALYZE` để đo giai đoạn **Sau chỉ mục**:

1. `idx_loan_items_due_at_borrowed`: `CREATE INDEX idx_loan_items_due_at_borrowed ON loan_items (due_at) WHERE status = 'borrowed'`
2. `idx_search_logs_searched_at`: `CREATE INDEX idx_search_logs_searched_at ON search_logs (searched_at)`
3. `idx_loans_reader_borrowed_at`: `CREATE INDEX idx_loans_reader_borrowed_at ON loans (reader_id, borrowed_at DESC)`
4. `idx_titles_title_trgm`: `CREATE INDEX idx_titles_title_trgm ON titles USING gin (fn_normalize_vi_text(title) gin_trgm_ops)`

| Truy vấn | Chỉ mục đánh giá | Trước (ms, median 5 lượt) | Sau (ms, median 5 lượt) | Hệ số tăng tốc | Blocks đọc (`shared hit`, Trước → Sau) | Giảm Blocks | Quét chính trên bảng đích (Trước → Sau) |
|---|---|---:|---:|---:|---:|---:|---|
| **S3:** Quá hạn kèm tổng nợ bạn đọc (trang 1, 10 dòng) | `idx_loan_items_due_at_borrowed` | 4,10 | 0,41 | **10,1x** | 2.568 → 280 | **-89,1%** | `Bitmap Index Scan(loan_items_active_copy_idx)` + `Hash Join(book_copies)` + `Sort` → `Index Scan(idx_loan_items_due_at_borrowed)` + `Incremental Sort` |
| **B2:** Từ khoá tìm không ra kết quả (14 ngày gần nhất) | `idx_search_logs_searched_at` | 22,80 | 1,76 | **13,0x** | 2.049 → 691 | **-66,3%** | `Parallel Seq Scan(search_logs)` → `Bitmap Index Scan(idx_search_logs_searched_at)` |
| **B4:** Khung giờ cao điểm tra cứu (14 ngày gần nhất) | `idx_search_logs_searched_at` | 14,31 | 3,20 | **4,5x** | 2.012 → 691 | **-65,7%** | `Seq Scan(search_logs)` → `Bitmap Index Scan(idx_search_logs_searched_at)` |
| **B5/Loans:** Lịch sử phiếu mượn của 1 bạn đọc (`ORDER BY borrowed_at DESC LIMIT 20`) | `idx_loans_reader_borrowed_at` | 2,91 | 0,05 | **55,9x** | 500 → 4 | **-99,2%** | `Seq Scan(loans)` + `Sort` → `Index Scan(idx_loans_reader_borrowed_at)` |
| **Catalog:** Tra cứu tiếng Việt không dấu gần đúng (`LIKE '%...%'`) | `idx_titles_title_trgm` | 16,01 | 0,65 | **24,6x** | 69 → 60 | -13,0% | `Seq Scan(titles)` → `Bitmap Index Scan(idx_titles_title_trgm)` |

---

## 4. Chi tiết SQL, tham số và kế hoạch `EXPLAIN (ANALYZE, BUFFERS)` từng truy vấn

### 4.1. S3 — Danh sách bản sao quá hạn kèm tổng nợ bạn đọc (`idx_loan_items_due_at_borrowed`)

- **Tham số:** `now_utc = '2026-12-22T07:46:49.434755+00:00'`
- **Kết quả đo:** `4,095 ms → 0,407 ms` (**10,1x**), `2.568 → 280` blocks (`shared hit`), trả về `10` dòng.

```sql
WITH paged AS (
    SELECT
        li.id AS loan_item_id,
        l.reader_id,
        rd.card_no,
        u.full_name AS reader_name,
        f.name AS faculty_name,
        t.title,
        bc.barcode,
        li.due_at,
        GREATEST(1, FLOOR(EXTRACT(EPOCH FROM (:now_utc - li.due_at)) / 86400.0))::INTEGER AS days_overdue
    FROM loan_items li
    JOIN loans l ON l.id = li.loan_id
    JOIN readers rd ON rd.id = l.reader_id
    JOIN users u ON u.id = rd.user_id
    LEFT JOIN faculties f ON f.id = rd.faculty_id
    JOIN book_copies bc ON bc.id = li.copy_id
    JOIN titles t ON t.id = bc.title_id
    WHERE li.status = 'borrowed' AND li.due_at < :now_utc
    ORDER BY li.due_at ASC, li.id ASC
    LIMIT 10 OFFSET 0
)
SELECT p.*, COALESCE(vd.debt_total, 0) AS reader_debt
FROM paged p
LEFT JOIN LATERAL (
    SELECT
        GREATEST(
            COALESCE(SUM(fi.amount) FILTER (WHERE fi.status <> 'waived'), 0)
            - COALESCE((
                SELECT SUM(fp.amount)
                FROM fine_payments fp
                JOIN fines fi2 ON fi2.id = fp.fine_id
                WHERE fi2.reader_id = p.reader_id AND fp.kind = 'payment'
            ), 0),
            0
        )::NUMERIC(12, 2) AS debt_total
    FROM fines fi
    WHERE fi.reader_id = p.reader_id
) vd ON TRUE
ORDER BY p.due_at ASC, p.loan_item_id ASC;
```

**Kế hoạch TRƯỚC chỉ mục (`idx_loan_items_due_at_borrowed` đã gỡ):**
```text
Nested Loop Left Join  (cost=2647.29..2720.86 rows=10 width=181) (actual time=3.571..3.593 rows=10 loops=1)
  Buffers: shared hit=2568
  ->  Limit  (cost=2606.59..2606.61 rows=10 width=149) (actual time=3.546..3.549 rows=10 loops=1)
        Buffers: shared hit=2552
        ->  Sort  (cost=2606.59..2607.14 rows=222 width=149) (actual time=3.545..3.548 rows=10 loops=1)
              Sort Key: li.due_at, li.id
              Sort Method: top-N heapsort  Memory: 30kB
              Buffers: shared hit=2552
              ->  Nested Loop  (cost=404.97..2601.79 rows=222 width=149) (actual time=2.613..3.482 rows=200 loops=1)
                    Buffers: shared hit=2552
                    ->  Hash Join  (cost=404.69..2525.87 rows=222 width=94) (actual time=2.591..3.243 rows=200 loops=1)
                          Hash Cond: (li.copy_id = bc.id)
                          Buffers: shared hit=1952
                          ->  Nested Loop Left Join  (cost=10.19..2130.79 rows=222 width=81) (actual time=0.056..0.672 rows=200 loops=1)
                                Join Filter: (f.id = rd.faculty_id)
                                Rows Removed by Join Filter: 1000
                                Buffers: shared hit=1805
                                ->  Nested Loop  (cost=10.19..2112.11 rows=222 width=68) (actual time=0.050..0.559 rows=200 loops=1)
                                      Buffers: shared hit=1804
                                      ->  Nested Loop  (cost=9.90..2029.49 rows=222 width=58) (actual time=0.038..0.341 rows=200 loops=1)
                                            Buffers: shared hit=1204
                                            ->  Nested Loop  (cost=9.62..1959.45 rows=222 width=32) (actual time=0.027..0.205 rows=200 loops=1)
                                                  Buffers: shared hit=604
                                                  ->  Bitmap Heap Scan on loan_items li  (cost=9.33..627.19 rows=222 width=32) (actual time=0.016..0.044 rows=200 loops=1)
                                                        Recheck Cond: (status = 'borrowed'::text)
                                                        Filter: (due_at < '2026-12-22 07:46:49.434755+00'::timestamp with time zone)
                                                        Heap Blocks: exact=3
                                                        Buffers: shared hit=4
                                                        ->  Bitmap Index Scan on loan_items_active_copy_idx  (cost=0.00..9.27 rows=225 width=0) (actual time=0.011..0.012 rows=200 loops=1)
                                                              Buffers: shared hit=1
                                                  ->  Index Scan using loans_pkey on loans l  (cost=0.29..6.00 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=200)
                                                        Index Cond: (id = li.loan_id)
                                                        Buffers: shared hit=600
                                            ->  Index Scan using readers_pkey on readers rd  (cost=0.29..0.32 rows=1 width=34) (actual time=0.000..0.000 rows=1 loops=200)
                                                  Index Cond: (id = l.reader_id)
                                                  Buffers: shared hit=600
                                      ->  Index Scan using users_pkey on users u  (cost=0.29..0.37 rows=1 width=26) (actual time=0.001..0.001 rows=1 loops=200)
                                            Index Cond: (id = rd.user_id)
                                            Buffers: shared hit=600
                                ->  Materialize  (cost=0.00..1.09 rows=6 width=29) (actual time=0.000..0.000 rows=6 loops=200)
                                      Buffers: shared hit=1
                                      ->  Seq Scan on faculties f  (cost=0.00..1.06 rows=6 width=29) (actual time=0.002..0.003 rows=6 loops=1)
                                            Buffers: shared hit=1
                          ->  Hash  (cost=257.00..257.00 rows=11000 width=29) (actual time=2.465..2.465 rows=11000 loops=1)
                                Buckets: 16384  Batches: 1  Memory Usage: 816kB
                                Buffers: shared hit=147
                                ->  Seq Scan on book_copies bc  (cost=0.00..257.00 rows=11000 width=29) (actual time=0.004..1.236 rows=11000 loops=1)
                                      Buffers: shared hit=147
                    ->  Index Scan using titles_pkey on titles t  (cost=0.28..0.33 rows=1 width=67) (actual time=0.001..0.001 rows=1 loops=200)
                          Index Cond: (id = bc.title_id)
                          Buffers: shared hit=600
  ->  Memoize  (cost=40.71..40.73 rows=1 width=16) (actual time=0.004..0.004 rows=1 loops=10)
        Cache Key: l.reader_id, l.reader_id
        Cache Mode: binary
        Hits: 2  Misses: 8  Evictions: 0  Overflows: 0  Memory Usage: 1kB
        Buffers: shared hit=16
        ->  Aggregate  (cost=40.70..40.72 rows=1 width=16) (actual time=0.004..0.004 rows=1 loops=8)
              Buffers: shared hit=16
              InitPlan 1 (returns $2)
                ->  Aggregate  (cost=9.31..9.32 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=8)
                      ->  Nested Loop  (cost=0.29..9.31 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=8)
                            ->  Seq Scan on fine_payments fp  (cost=0.00..0.00 rows=1 width=24) (actual time=0.000..0.000 rows=0 loops=8)
                                  Filter: (kind = 'payment'::text)
                            ->  Index Scan using fines_pkey on fines fi2  (cost=0.29..8.30 rows=1 width=8) (never executed)
                                  Index Cond: (id = fp.fine_id)
                                  Filter: (reader_id = l.reader_id)
              ->  Index Scan using idx_fines_reader_status on fines fi  (cost=0.29..31.30 rows=15 width=11) (actual time=0.002..0.002 rows=0 loops=8)
                    Index Cond: (reader_id = l.reader_id)
                    Buffers: shared hit=16
Planning:
  Buffers: shared hit=48
Planning Time: 2.656 ms
Execution Time: 3.978 ms
```

**Kế hoạch SAU chỉ mục (`idx_loan_items_due_at_borrowed`):**
```text
Nested Loop Left Join  (cost=56.51..268.51 rows=10 width=181) (actual time=0.225..0.245 rows=10 loops=1)
  Buffers: shared hit=280
  ->  Limit  (cost=15.81..154.27 rows=10 width=149) (actual time=0.207..0.209 rows=10 loops=1)
        Buffers: shared hit=264
        ->  Incremental Sort  (cost=15.81..3269.61 rows=235 width=149) (actual time=0.206..0.208 rows=10 loops=1)
              Sort Key: li.due_at, li.id
              Presorted Key: li.due_at
              Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 29kB  Peak Memory: 29kB
              Buffers: shared hit=264
              ->  Nested Loop  (cost=1.57..3259.24 rows=235 width=149) (actual time=0.089..0.188 rows=17 loops=1)
                    Buffers: shared hit=264
                    ->  Nested Loop  (cost=1.29..3178.88 rows=235 width=94) (actual time=0.070..0.151 rows=17 loops=1)
                          Buffers: shared hit=213
                          ->  Nested Loop Left Join  (cost=1.00..2455.80 rows=235 width=81) (actual time=0.060..0.122 rows=17 loops=1)
                                Join Filter: (f.id = rd.faculty_id)
                                Rows Removed by Join Filter: 85
                                Buffers: shared hit=162
                                ->  Nested Loop  (cost=1.00..2436.08 rows=235 width=68) (actual time=0.050..0.104 rows=17 loops=1)
                                      Buffers: shared hit=161
                                      ->  Nested Loop  (cost=0.72..2348.62 rows=235 width=58) (actual time=0.038..0.069 rows=17 loops=1)
                                            Buffers: shared hit=110
                                            ->  Nested Loop  (cost=0.43..2274.48 rows=235 width=32) (actual time=0.028..0.047 rows=17 loops=1)
                                                  Buffers: shared hit=59
                                                  ->  Index Scan using idx_loan_items_due_at_borrowed on loan_items li  (cost=0.14..886.21 rows=235 width=32) (actual time=0.013..0.018 rows=17 loops=1)
                                                        Index Cond: (due_at < '2026-12-22 07:46:49.434755+00'::timestamp with time zone)
                                                        Buffers: shared hit=8
                                                  ->  Index Scan using loans_pkey on loans l  (cost=0.29..5.91 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=17)
                                                        Index Cond: (id = li.loan_id)
                                                        Buffers: shared hit=51
                                            ->  Index Scan using readers_pkey on readers rd  (cost=0.29..0.32 rows=1 width=34) (actual time=0.001..0.001 rows=1 loops=17)
                                                  Index Cond: (id = l.reader_id)
                                                  Buffers: shared hit=51
                                      ->  Index Scan using users_pkey on users u  (cost=0.29..0.37 rows=1 width=26) (actual time=0.002..0.002 rows=1 loops=17)
                                            Index Cond: (id = rd.user_id)
                                            Buffers: shared hit=51
                                ->  Materialize  (cost=0.00..1.09 rows=6 width=29) (actual time=0.000..0.001 rows=6 loops=17)
                                      Buffers: shared hit=1
                                      ->  Seq Scan on faculties f  (cost=0.00..1.06 rows=6 width=29) (actual time=0.006..0.006 rows=6 loops=1)
                                            Buffers: shared hit=1
                          ->  Index Scan using book_copies_pkey on book_copies bc  (cost=0.29..3.08 rows=1 width=29) (actual time=0.001..0.001 rows=1 loops=17)
                                Index Cond: (id = li.copy_id)
                                Buffers: shared hit=51
                    ->  Index Scan using titles_pkey on titles t  (cost=0.28..0.33 rows=1 width=67) (actual time=0.001..0.001 rows=1 loops=17)
                          Index Cond: (id = bc.title_id)
                          Buffers: shared hit=51
  ->  Memoize  (cost=40.71..40.73 rows=1 width=16) (actual time=0.003..0.003 rows=1 loops=10)
        Cache Key: l.reader_id, l.reader_id
        Cache Mode: binary
        Hits: 2  Misses: 8  Evictions: 0  Overflows: 0  Memory Usage: 1kB
        Buffers: shared hit=16
        ->  Aggregate  (cost=40.70..40.72 rows=1 width=16) (actual time=0.003..0.003 rows=1 loops=8)
              Buffers: shared hit=16
              InitPlan 1 (returns $2)
                ->  Aggregate  (cost=9.31..9.32 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=8)
                      ->  Nested Loop  (cost=0.29..9.31 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=8)
                            ->  Seq Scan on fine_payments fp  (cost=0.00..0.00 rows=1 width=24) (actual time=0.000..0.000 rows=0 loops=8)
                                  Filter: (kind = 'payment'::text)
                            ->  Index Scan using fines_pkey on fines fi2  (cost=0.29..8.30 rows=1 width=8) (never executed)
                                  Index Cond: (id = fp.fine_id)
                                  Filter: (reader_id = l.reader_id)
              ->  Index Scan using idx_fines_reader_status on fines fi  (cost=0.29..31.30 rows=15 width=11) (actual time=0.002..0.002 rows=0 loops=8)
                    Index Cond: (reader_id = l.reader_id)
                    Buffers: shared hit=16
Planning:
  Buffers: shared hit=56
Planning Time: 1.997 ms
Execution Time: 0.420 ms
```

---

### 4.2. B2 — Từ khoá tra cứu không có kết quả trong 14 ngày gần nhất (`idx_search_logs_searched_at`)

- **Tham số:** `dt_from = '2026-12-08T07:46:49.434755+00:00'`, `dt_to = '2026-12-23T07:46:49.434755+00:00'`
- **Kết quả đo:** `22,801 ms → 1,761 ms` (**13,0x**), `2.049 → 691` blocks (`shared hit`), trả về `2` nhóm từ khoá.

```sql
WITH grouped AS (
    SELECT
        fn_normalize_vi_text(sl.query_text) AS norm_q,
        MIN(trim(sl.query_text)) AS query_text,
        COUNT(*)::INTEGER AS search_count,
        MAX(sl.searched_at) AS last_searched_at
    FROM search_logs sl
    WHERE sl.result_count = 0
      AND sl.searched_at >= :dt_from
      AND sl.searched_at < :dt_to
    GROUP BY fn_normalize_vi_text(sl.query_text)
    HAVING COUNT(*) >= 1
)
SELECT
    g.query_text,
    g.search_count,
    g.last_searched_at,
    EXISTS (
        SELECT 1 FROM purchase_requests pr
        WHERE pr.status IN ('new', 'approved', 'ordered')
          AND fn_normalize_vi_text(pr.requested_title) = g.norm_q
    ) AS has_purchase_request
FROM grouped g
ORDER BY g.search_count DESC, g.last_searched_at DESC
LIMIT 20;
```

**Kế hoạch TRƯỚC chỉ mục:**
```text
Limit  (cost=5154.11..5154.16 rows=20 width=45) (actual time=19.325..24.335 rows=2 loops=1)
  Buffers: shared hit=2049
  ->  Sort  (cost=5154.11..5154.23 rows=50 width=45) (actual time=19.324..24.333 rows=2 loops=1)
        Sort Key: g.search_count DESC, g.last_searched_at DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=2049
        ->  Subquery Scan on g  (cost=5109.07..5152.78 rows=50 width=45) (actual time=19.265..24.321 rows=2 loops=1)
              Buffers: shared hit=2049
              ->  GroupAggregate  (cost=5109.07..5152.28 rows=50 width=76) (actual time=19.256..24.309 rows=2 loops=1)
                    Group Key: (fn_normalize_vi_text(sl.query_text))
                    Filter: (count(*) >= 1)
                    Buffers: shared hit=2049
                    ->  Gather Merge  (cost=5109.07..5134.94 rows=227 width=64) (actual time=19.174..24.211 rows=200 loops=1)
                          Workers Planned: 1
                          Workers Launched: 1
                          Buffers: shared hit=2049
                          ->  Sort  (cost=4109.06..4109.39 rows=134 width=64) (actual time=5.303..5.309 rows=100 loops=2)
                                Sort Key: (fn_normalize_vi_text(sl.query_text))
                                Sort Method: quicksort  Memory: 42kB
                                Buffers: shared hit=2049
                                Worker 0:  Sort Method: quicksort  Memory: 25kB
                                ->  Parallel Seq Scan on search_logs sl  (cost=0.00..4104.32 rows=134 width=64) (actual time=0.032..5.173 rows=100 loops=2)
                                      Filter: ((searched_at >= '2026-12-08 07:46:49.434755+00'::timestamp with time zone) AND (searched_at < '2026-12-23 07:46:49.434755+00'::timestamp with time zone) AND (result_count = 0))
                                      Rows Removed by Filter: 99900
                                      Buffers: shared hit=2012
              SubPlan 1
                ->  Seq Scan on purchase_requests pr  (cost=0.00..0.00 rows=1 width=0) (actual time=0.002..0.003 rows=0 loops=2)
                      Filter: ((status = ANY ('{new,approved,ordered}'::text[])) AND (fn_normalize_vi_text(requested_title) = g.norm_q))
Planning:
  Buffers: shared hit=2
Planning Time: 0.146 ms
Execution Time: 24.434 ms
```

**Kế hoạch SAU chỉ mục (`idx_search_logs_searched_at`):**
```text
Limit  (cost=2229.53..2229.58 rows=20 width=45) (actual time=1.594..1.595 rows=2 loops=1)
  Buffers: shared hit=691
  ->  Sort  (cost=2229.53..2229.66 rows=49 width=45) (actual time=1.593..1.594 rows=2 loops=1)
        Sort Key: g.search_count DESC, g.last_searched_at DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=691
        ->  Subquery Scan on g  (cost=2210.29..2228.23 rows=49 width=45) (actual time=1.562..1.587 rows=2 loops=1)
              Buffers: shared hit=691
              ->  GroupAggregate  (cost=2210.29..2227.74 rows=49 width=76) (actual time=1.558..1.581 rows=2 loops=1)
                    Group Key: (fn_normalize_vi_text(sl.query_text))
                    Filter: (count(*) >= 1)
                    Buffers: shared hit=691
                    ->  Sort  (cost=2210.29..2210.83 rows=217 width=64) (actual time=1.528..1.536 rows=200 loops=1)
                          Sort Key: (fn_normalize_vi_text(sl.query_text))
                          Sort Method: quicksort  Memory: 42kB
                          Buffers: shared hit=691
                          ->  Bitmap Heap Scan on search_logs sl  (cost=59.72..2201.87 rows=217 width=64) (actual time=0.227..1.485 rows=200 loops=1)
                                Recheck Cond: ((searched_at >= '2026-12-08 07:46:49.434755+00'::timestamp with time zone) AND (searched_at < '2026-12-23 07:46:49.434755+00'::timestamp with time zone))
                                Filter: (result_count = 0)
                                Rows Removed by Filter: 3800
                                Heap Blocks: exact=684
                                Buffers: shared hit=691
                                ->  Bitmap Index Scan on idx_search_logs_searched_at  (cost=0.00..59.66 rows=4337 width=0) (actual time=0.137..0.137 rows=4000 loops=1)
                                      Index Cond: ((searched_at >= '2026-12-08 07:46:49.434755+00'::timestamp with time zone) AND (searched_at < '2026-12-23 07:46:49.434755+00'::timestamp with time zone))
                                      Buffers: shared hit=7
              SubPlan 1
                ->  Seq Scan on purchase_requests pr  (cost=0.00..0.00 rows=1 width=0) (actual time=0.001..0.001 rows=0 loops=2)
                      Filter: ((status = ANY ('{new,approved,ordered}'::text[])) AND (fn_normalize_vi_text(requested_title) = g.norm_q))
Planning:
  Buffers: shared hit=5
Planning Time: 0.142 ms
Execution Time: 1.674 ms
```

---

### 4.3. B4 — Khung giờ cao điểm tra cứu trong 14 ngày gần nhất (`idx_search_logs_searched_at`)

- **Tham số:** `dt_from = '2026-12-08T07:46:49.434755+00:00'`, `dt_to = '2026-12-23T07:46:49.434755+00:00'`
- **Kết quả đo:** `14,313 ms → 3,199 ms` (**4,5x**), `2.012 → 691` blocks (`shared hit`), trả về `168` ô `(thứ, giờ)`.

```sql
SELECT
    EXTRACT(DOW FROM (sl.searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::INTEGER AS dow,
    EXTRACT(HOUR FROM (sl.searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::INTEGER AS hour,
    COUNT(*)::INTEGER AS search_count
FROM search_logs sl
WHERE sl.searched_at >= :dt_from
  AND sl.searched_at < :dt_to
GROUP BY 1, 2
ORDER BY 1 ASC, 2 ASC;
```

**Kế hoạch TRƯỚC chỉ mục:**
```text
Sort  (cost=5342.84..5349.77 rows=2772 width=12) (actual time=13.618..13.624 rows=168 loops=1)
  Sort Key: ((EXTRACT(dow FROM (searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::integer), ((EXTRACT(hour FROM (searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::integer)
  Sort Method: quicksort  Memory: 31kB
  Buffers: shared hit=2012
  ->  HashAggregate  (cost=5108.10..5184.33 rows=2772 width=12) (actual time=13.532..13.552 rows=168 loops=1)
        Group Key: (EXTRACT(dow FROM (searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::integer, (EXTRACT(hour FROM (searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::integer
        Batches: 1  Memory Usage: 129kB
        Buffers: shared hit=2012
        ->  Seq Scan on search_logs sl  (cost=0.00..5076.06 rows=4271 width=8) (actual time=0.027..13.127 rows=4000 loops=1)
              Filter: ((searched_at >= '2026-12-08 07:46:49.434755+00'::timestamp with time zone) AND (searched_at < '2026-12-23 07:46:49.434755+00'::timestamp with time zone))
              Rows Removed by Filter: 196000
              Buffers: shared hit=2012
Planning Time: 0.119 ms
Execution Time: 13.866 ms
```

**Kế hoạch SAU chỉ mục (`idx_search_logs_searched_at`):**
```text
Sort  (cost=2472.52..2479.51 rows=2798 width=12) (actual time=3.043..3.047 rows=168 loops=1)
  Sort Key: ((EXTRACT(dow FROM (searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::integer), ((EXTRACT(hour FROM (searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::integer)
  Sort Method: quicksort  Memory: 31kB
  Buffers: shared hit=691
  ->  HashAggregate  (cost=2235.39..2312.33 rows=2798 width=12) (actual time=2.994..3.009 rows=168 loops=1)
        Group Key: (EXTRACT(dow FROM (searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::integer, (EXTRACT(hour FROM (searched_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::integer
        Batches: 1  Memory Usage: 129kB
        Buffers: shared hit=691
        ->  Bitmap Heap Scan on search_logs sl  (cost=60.75..2202.86 rows=4337 width=8) (actual time=0.191..2.658 rows=4000 loops=1)
              Recheck Cond: ((searched_at >= '2026-12-08 07:46:49.434755+00'::timestamp with time zone) AND (searched_at < '2026-12-23 07:46:49.434755+00'::timestamp with time zone))
              Heap Blocks: exact=684
              Buffers: shared hit=691
              ->  Bitmap Index Scan on idx_search_logs_searched_at  (cost=0.00..59.66 rows=4337 width=0) (actual time=0.145..0.146 rows=4000 loops=1)
                    Index Cond: ((searched_at >= '2026-12-08 07:46:49.434755+00'::timestamp with time zone) AND (searched_at < '2026-12-23 07:46:49.434755+00'::timestamp with time zone))
                    Buffers: shared hit=7
Planning:
  Buffers: shared hit=3
Planning Time: 0.110 ms
Execution Time: 3.168 ms
```

---

### 4.4. B5/Loans — Lịch sử phiếu mượn của một bạn đọc (`idx_loans_reader_borrowed_at`)

- **Tham số:** `rid = 1`
- **Kết quả đo:** `2,906 ms → 0,052 ms` (**55,9x**), `500 → 4` blocks (`shared hit`), trả về `5` phiếu mượn.

```sql
SELECT l.id, l.borrowed_at, l.loan_type
FROM loans l
WHERE l.reader_id = :rid
ORDER BY l.borrowed_at DESC
LIMIT 20;
```

**Kế hoạch TRƯỚC chỉ mục:**
```text
Limit  (cost=1250.06..1250.07 rows=5 width=21) (actual time=2.372..2.374 rows=5 loops=1)
  Buffers: shared hit=500
  ->  Sort  (cost=1250.06..1250.07 rows=5 width=21) (actual time=2.371..2.372 rows=5 loops=1)
        Sort Key: borrowed_at DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=500
        ->  Seq Scan on loans l  (cost=0.00..1250.00 rows=5 width=21) (actual time=0.005..2.344 rows=5 loops=1)
              Filter: (reader_id = '1'::smallint)
              Rows Removed by Filter: 59995
              Buffers: shared hit=500
Planning Time: 0.057 ms
Execution Time: 2.403 ms
```

**Kế hoạch SAU chỉ mục (`idx_loans_reader_borrowed_at`):**
```text
Limit  (cost=0.41..15.50 rows=5 width=21) (actual time=0.041..0.044 rows=5 loops=1)
  Buffers: shared hit=4
  ->  Index Scan using idx_loans_reader_borrowed_at on loans l  (cost=0.41..15.50 rows=5 width=21) (actual time=0.040..0.043 rows=5 loops=1)
        Index Cond: (reader_id = '1'::smallint)
        Buffers: shared hit=4
Planning Time: 0.047 ms
Execution Time: 0.071 ms
```

---

### 4.5. Catalog — Tra cứu tên tài liệu tiếng Việt không dấu gần đúng (`idx_titles_title_trgm`)

- **Tham số:** không (biểu thức cố định tìm chuỗi con không dấu)
- **Kết quả đo:** `16,006 ms → 0,652 ms` (**24,6x**), `69 → 60` blocks (`shared hit`), trả về `20` đầu tài liệu.

```sql
SELECT id, call_number, title
FROM titles
WHERE fn_normalize_vi_text(title) LIKE '%co so du lieu nang cao tap 12%'
ORDER BY id ASC
LIMIT 20;
```

**Kế hoạch TRƯỚC chỉ mục:**
```text
Limit  (cost=987.76..987.76 rows=1 width=76) (actual time=15.992..15.994 rows=20 loops=1)
  Buffers: shared hit=69
  ->  Sort  (cost=987.76..987.76 rows=1 width=76) (actual time=15.990..15.991 rows=20 loops=1)
        Sort Key: id
        Sort Method: quicksort  Memory: 27kB
        Buffers: shared hit=69
        ->  Seq Scan on titles  (cost=0.00..987.75 rows=1 width=76) (actual time=14.452..15.943 rows=20 loops=1)
              Filter: (fn_normalize_vi_text(title) ~~ '%co so du lieu nang cao tap 12%'::text)
              Rows Removed by Filter: 3480
              Buffers: shared hit=69
Planning Time: 0.144 ms
Execution Time: 16.050 ms
```

**Kế hoạch SAU chỉ mục (`idx_titles_title_trgm`):**
```text
Limit  (cost=307.31..307.36 rows=20 width=76) (actual time=0.489..0.491 rows=20 loops=1)
  Buffers: shared hit=60
  ->  Sort  (cost=307.31..307.40 rows=35 width=76) (actual time=0.489..0.490 rows=20 loops=1)
        Sort Key: id
        Sort Method: quicksort  Memory: 27kB
        Buffers: shared hit=60
        ->  Bitmap Heap Scan on titles  (cost=238.74..306.42 rows=35 width=76) (actual time=0.396..0.484 rows=20 loops=1)
              Recheck Cond: (fn_normalize_vi_text(title) ~~ '%co so du lieu nang cao tap 12%'::text)
              Heap Blocks: exact=4
              Buffers: shared hit=60
              ->  Bitmap Index Scan on idx_titles_title_trgm  (cost=0.00..238.73 rows=35 width=0) (actual time=0.346..0.346 rows=20 loops=1)
                    Index Cond: (fn_normalize_vi_text(title) ~~ '%co so du lieu nang cao tap 12%'::text)
                    Buffers: shared hit=56
Planning:
  Buffers: shared hit=1
Planning Time: 0.079 ms
Execution Time: 0.607 ms
```

---

## 5. Phân tích kỹ thuật & nhận xét trung thực

1. **Tương tác giữa Partial Unique Index và Partial Performance Index trên `loan_items` (S3):**
   - Ngay cả khi đã gỡ `idx_loan_items_due_at_borrowed`, PostgreSQL vẫn tận dụng được partial unique index chống mượn trùng (`loan_items_active_copy_idx (copy_id) WHERE status = 'borrowed'`) để lọc nhanh 200 dòng đang mượn trong tổng 130.000 dòng. Tuy nhiên, vì index này sắp theo `copy_id` chứ không phải `due_at`, bộ tối ưu buộc phải nối toàn bộ 200 dòng (kèm `Hash Join` quét 11.000 dòng `book_copies`) rồi mới `top-N heapsort` để lấy 10 dòng đầu.
   - Khi có `idx_loan_items_due_at_borrowed (due_at) WHERE status = 'borrowed'`, PostgreSQL đọc đúng thứ tự `due_at ASC`, kết hợp `Incremental Sort` + `Limit 10` nên chỉ cần kéo **17 dòng** thay vì 200 dòng, bỏ hẳn `Hash Join` trên `book_copies`, giảm **89,1% số block** (`2.568 → 280`) và tăng tốc **10,1x**.
2. **Loại bỏ hoàn toàn cả `Seq Scan` lẫn `Sort` với Composite Index (B5/Loans):**
   - Nhờ khoá ghép `(reader_id, borrowed_at DESC)` khớp đồng thời mệnh đề `WHERE reader_id = :rid` và `ORDER BY borrowed_at DESC LIMIT 20`, kế hoạch rút gọn còn 1 node `Index Scan` đọc đúng **4 block** thay vì quét 500 block (`59.995` dòng bị loại) + bước `Sort` → nhanh hơn **55,9x** (`2,91 ms → 0,05 ms`).
3. **Chỉ mục GIN `pg_trgm` trên biểu thức `fn_normalize_vi_text(title)` tiết kiệm chủ yếu CPU (Catalog):**
   - Bảng `titles` (3.500 dòng) chỉ chiếm 69 block nên tổng số block đọc chỉ giảm nhẹ (`69 → 60`), nhưng thời gian thực thi giảm tới **24,6x** (`16,01 ms → 0,65 ms`). Nguyên nhân thực sự là trước khi có chỉ mục, PostgreSQL phải gọi hàm chuẩn hoá tiếng Việt `fn_normalize_vi_text(title)` trên cả 3.500 dòng; sau khi có chỉ mục biểu thức GIN, bộ tối ưu chỉ cần recheck đúng 20 dòng ứng viên.
4. **Độ chọn lọc theo khoảng thời gian và phân bố heap của `search_logs` (B2, B4):**
   - Với cửa sổ 14 ngày (~4.000 / 200.000 dòng = 2% bảng), `idx_search_logs_searched_at` giúp **B2** nhanh hơn **13,0x** (không còn phải khởi chạy `Parallel Seq Scan` + worker) và **B4** nhanh hơn **4,5x**.
   - **Hạn chế cần lưu ý:** Trong B4, 4.000 dòng nằm rải trên 684/2.012 heap block (~34% trang vật lý), nên nếu người dùng mở rộng bộ lọc thời gian lên 6–12 tháng (độ chọn lọc giảm mạnh), PostgreSQL có thể chủ động chuyển về `Seq Scan` vì chi phí `Bitmap Heap Scan` không còn rẻ hơn — đây là hành vi đúng của Cost-Based Optimizer, không phải lỗi chỉ mục.
5. **Trạng thái bộ đệm nóng (warm cache) & đánh đổi ghi (write overhead):**
   - Toàn bộ phép đo đều thực hiện ngay sau khi nạp dữ liệu và chạy `ANALYZE` trong container nên mọi trang dữ liệu nằm trong bộ nhớ (`shared read = 0`, toàn bộ là `shared hit`). Trên VM sản xuất ở trạng thái cold cache (đọc từ đĩa thật), độ trễ tuyệt đối sẽ cao hơn, nhưng tỷ lệ giảm số block đọc (`-66%` đến `-99%`) vẫn bảo đảm cải thiện I/O tương ứng.
   - 04 chỉ mục (đặc biệt là chỉ mục GIN `idx_titles_title_trgm`) làm tăng chi phí `INSERT`/`UPDATE` và dung lượng lưu trữ một phần; mức đánh đổi này hoàn toàn phù hợp vì thư viện có tỷ lệ đọc/tra cứu áp đảo so với biên mục, còn `loan_items` chỉ lập partial index cho tập nhỏ bản sao đang mượn (`status = 'borrowed'`).
