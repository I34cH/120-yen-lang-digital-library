-- Explicit manual rollback only; never execute with forward migrations.
BEGIN;
DROP TABLE title_views;
DROP TABLE title_files;
DROP TABLE titles;
DROP TABLE users;
DROP TABLE roles;
DELETE FROM schema_migrations WHERE version = '002';
COMMIT;
