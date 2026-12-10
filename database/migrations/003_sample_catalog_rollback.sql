BEGIN;
ALTER TABLE users DROP COLUMN account_key;
ALTER TABLE titles DROP COLUMN source_metadata, DROP COLUMN publisher_raw,
    DROP COLUMN supervisor_raw, DROP COLUMN authors_raw, DROP COLUMN pub_year, DROP COLUMN doc_type;
DELETE FROM schema_migrations WHERE version = '003';
COMMIT;
