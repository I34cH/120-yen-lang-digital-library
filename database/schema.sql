-- Bản tổng hợp schema hiện tại của Hệ thống Quản lý Thư viện Số.
-- Nguồn chạy chính thức nằm trong database/migrations/.
-- PostgreSQL/psql entry point for rebuilding the current schema in an EMPTY database.
-- \ir resolves paths relative to this file. Never include *_rollback.sql here.
\ir migrations/001_init.sql
\ir migrations/002_title_files.sql
\ir migrations/003_sample_catalog.sql
\ir migrations/004_core_library_schema.sql
\ir migrations/005_pending_reader_nullable_card.sql
\ir migrations/006_reader_debt_per_fine.sql
