-- 005_pending_reader_nullable_card_rollback.sql
-- Rollback migration 005 (yêu cầu không còn dòng readers nào có NULL ở reader_type_id/faculty_id/card_no).

BEGIN;

DROP INDEX IF EXISTS users_email_lower_idx;

ALTER TABLE readers
    DROP CONSTRAINT IF EXISTS chk_readers_active_card_fields;

ALTER TABLE readers
    ALTER COLUMN reader_type_id SET NOT NULL,
    ALTER COLUMN faculty_id SET NOT NULL,
    ALTER COLUMN card_no SET NOT NULL;

DELETE FROM schema_migrations WHERE version = '005';

COMMIT;
