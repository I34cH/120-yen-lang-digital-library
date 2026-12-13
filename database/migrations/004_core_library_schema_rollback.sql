-- 004_core_library_schema_rollback.sql
-- Rollback cho migration 004 (giữ nguyên các bảng của 001, 002, 003).

BEGIN;

DROP INDEX IF EXISTS idx_fines_reader_status;
DROP INDEX IF EXISTS idx_authors_normalized_trgm;
DROP INDEX IF EXISTS idx_book_copies_title_status;
DROP INDEX IF EXISTS idx_search_logs_searched_at;
DROP INDEX IF EXISTS idx_titles_title_trgm;
DROP INDEX IF EXISTS idx_loans_reader_borrowed_at;
DROP INDEX IF EXISTS idx_loan_items_due_at_borrowed;

DROP VIEW IF EXISTS v_reader_debt;
DROP VIEW IF EXISTS v_title_quality;
DROP VIEW IF EXISTS v_title_availability;

DROP TRIGGER IF EXISTS trg_sync_fine_status_on_payment ON fine_payments;
DROP FUNCTION IF EXISTS fn_sync_fine_status_on_payment();

DROP TRIGGER IF EXISTS trg_check_copy_status_transition ON book_copies;
DROP FUNCTION IF EXISTS fn_check_copy_status_transition();

DROP TABLE IF EXISTS purchase_requests;
DROP TABLE IF EXISTS bookmarks;
ALTER TABLE title_views DROP COLUMN IF EXISTS search_log_id;
DROP TABLE IF EXISTS search_logs;
DROP TABLE IF EXISTS catalog_edits;
DROP TABLE IF EXISTS title_field_flags;
DROP TABLE IF EXISTS import_rows;
DROP TABLE IF EXISTS import_batches;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS fine_payments;
DROP TABLE IF EXISTS fines;
DROP TABLE IF EXISTS reservations;
DROP TABLE IF EXISTS loan_renewals;
DROP TABLE IF EXISTS loan_items;
DROP TABLE IF EXISTS loans;
DROP TABLE IF EXISTS copy_status_history;
DROP TABLE IF EXISTS book_copies;
DROP TABLE IF EXISTS title_contributors;

ALTER TABLE titles
    DROP CONSTRAINT IF EXISTS chk_titles_academic_fields,
    DROP COLUMN IF EXISTS created_at,
    DROP COLUMN IF EXISTS source_sheet,
    DROP COLUMN IF EXISTS report_kind,
    DROP COLUMN IF EXISTS survey_org,
    DROP COLUMN IF EXISTS cohort,
    DROP COLUMN IF EXISTS education_system,
    DROP COLUMN IF EXISTS degree_level,
    DROP COLUMN IF EXISTS summary,
    DROP COLUMN IF EXISTS language,
    DROP COLUMN IF EXISTS isbn,
    DROP COLUMN IF EXISTS pub_year_raw,
    DROP COLUMN IF EXISTS publisher_id,
    DROP COLUMN IF EXISTS category_id;

DROP TABLE IF EXISTS shelves;
DROP TABLE IF EXISTS authors;
DROP TABLE IF EXISTS publishers;
DROP TABLE IF EXISTS categories;

DROP TABLE IF EXISTS reader_status_history;
DROP TABLE IF EXISTS readers;
DROP TABLE IF EXISTS reader_types;
DROP TABLE IF EXISTS faculties;

ALTER TABLE users
    DROP COLUMN IF EXISTS created_at,
    DROP COLUMN IF EXISTS locked_until,
    DROP COLUMN IF EXISTS failed_login_attempts,
    DROP COLUMN IF EXISTS must_change_password,
    DROP COLUMN IF EXISTS password_hash,
    DROP COLUMN IF EXISTS full_name,
    DROP COLUMN IF EXISTS email;

DROP FUNCTION IF EXISTS fn_next_due_date(DATE, INTEGER, DATE);
DROP FUNCTION IF EXISTS fn_normalize_vi_text(TEXT);

DELETE FROM schema_migrations WHERE version = '004';

COMMIT;
