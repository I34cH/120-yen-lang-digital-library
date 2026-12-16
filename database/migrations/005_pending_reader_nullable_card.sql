-- 005_pending_reader_nullable_card.sql
-- Cho phép reader_type_id, faculty_id, card_no là NULL khi bạn đọc tự đăng ký (status = 'pending'),
-- và ràng buộc bắt buộc đủ 3 trường khi chuyển sang active/locked/closed (M1 + M2).
-- Bổ sung unique index không phân biệt hoa/thường cho users.email.

BEGIN;

ALTER TABLE readers
    ALTER COLUMN reader_type_id DROP NOT NULL,
    ALTER COLUMN faculty_id DROP NOT NULL,
    ALTER COLUMN card_no DROP NOT NULL;

ALTER TABLE readers
    DROP CONSTRAINT IF EXISTS chk_readers_active_card_fields;
ALTER TABLE readers
    ADD CONSTRAINT chk_readers_active_card_fields
    CHECK (
        status = 'pending'
        OR (
            reader_type_id IS NOT NULL
            AND faculty_id IS NOT NULL
            AND card_no IS NOT NULL
            AND length(trim(card_no)) > 0
        )
    );

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx
    ON users (lower(email))
    WHERE email IS NOT NULL;

INSERT INTO schema_migrations (version, description)
VALUES ('005', 'Allow nullable card/type/faculty for pending readers and case-insensitive unique email')
ON CONFLICT (version) DO NOTHING;

COMMIT;
