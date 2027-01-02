-- 006_reader_debt_per_fine_rollback.sql
-- Rollback migration 006: trả v_reader_debt về định nghĩa của 004.

BEGIN;

CREATE OR REPLACE VIEW v_reader_debt AS
WITH fine_totals AS (
    SELECT
        f.reader_id,
        COALESCE(SUM(f.amount) FILTER (WHERE f.status <> 'waived'), 0)::NUMERIC(12, 2) AS total_charged
    FROM fines f
    GROUP BY f.reader_id
),
payment_totals AS (
    SELECT
        f.reader_id,
        COALESCE(SUM(fp.amount) FILTER (WHERE fp.kind = 'payment'), 0)::NUMERIC(12, 2) AS total_paid,
        COALESCE(SUM(fp.amount) FILTER (WHERE fp.kind = 'refund'), 0)::NUMERIC(12, 2) AS total_refunded
    FROM fine_payments fp
    JOIN fines f ON f.id = fp.fine_id
    GROUP BY f.reader_id
)
SELECT
    r.id AS reader_id,
    COALESCE(ft.total_charged, 0)::NUMERIC(12, 2) AS total_charged,
    COALESCE(pt.total_paid, 0)::NUMERIC(12, 2) AS total_paid,
    COALESCE(pt.total_refunded, 0)::NUMERIC(12, 2) AS total_refunded,
    GREATEST(COALESCE(ft.total_charged, 0) - COALESCE(pt.total_paid, 0), 0)::NUMERIC(12, 2) AS debt_total
FROM readers r
LEFT JOIN fine_totals ft ON ft.reader_id = r.id
LEFT JOIN payment_totals pt ON pt.reader_id = r.id;

DELETE FROM schema_migrations WHERE version = '006';

COMMIT;
