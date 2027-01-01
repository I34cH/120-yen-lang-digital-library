-- 006_reader_debt_per_fine.sql
-- Sửa v_reader_debt (Issue #76): debt_total tính theo từng phiếu phạt chưa miễn/chưa hoàn,
-- để tiền đã thu của phiếu đã miễn không bị trừ vào phiếu khác. Các cột khác giữ nguyên.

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
),
debt_totals AS (
    SELECT
        f.reader_id,
        SUM(GREATEST(f.amount - COALESCE((
            SELECT SUM(fp.amount)
            FROM fine_payments fp
            WHERE fp.fine_id = f.id AND fp.kind = 'payment'
        ), 0), 0))::NUMERIC(12, 2) AS debt_total
    FROM fines f
    WHERE f.status NOT IN ('waived', 'refunded')
    GROUP BY f.reader_id
)
SELECT
    r.id AS reader_id,
    COALESCE(ft.total_charged, 0)::NUMERIC(12, 2) AS total_charged,
    COALESCE(pt.total_paid, 0)::NUMERIC(12, 2) AS total_paid,
    COALESCE(pt.total_refunded, 0)::NUMERIC(12, 2) AS total_refunded,
    COALESCE(dt.debt_total, 0)::NUMERIC(12, 2) AS debt_total
FROM readers r
LEFT JOIN fine_totals ft ON ft.reader_id = r.id
LEFT JOIN payment_totals pt ON pt.reader_id = r.id
LEFT JOIN debt_totals dt ON dt.reader_id = r.id;

INSERT INTO schema_migrations (version, description)
VALUES ('006', 'Compute v_reader_debt.debt_total per fine, excluding waived and refunded fines')
ON CONFLICT (version) DO NOTHING;

COMMIT;
