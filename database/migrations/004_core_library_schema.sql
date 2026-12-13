-- 004_core_library_schema.sql
-- Migration lõi hoàn thiện 28 bảng nghiệp vụ (+ 3 bảng hệ thống), 3 Views,
-- Partial Unique Indexes, Performance Indexes và Functions/Triggers vòng đời
-- theo docs/feature-spec.md, docs/database-erd.md và Issue #9 / Issue #24.
-- Yêu cầu đã chạy trước: 001_init.sql, 002_title_files.sql, 003_sample_catalog.sql.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "unaccent";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Hàm chuẩn hoá văn bản tiếng Việt (IMMUTABLE) phục vụ chỉ mục GIN pg_trgm
CREATE OR REPLACE FUNCTION fn_normalize_vi_text(input_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
AS $$
    SELECT regexp_replace(lower(unaccent(trim(input_text))), '\s+', ' ', 'g');
$$;

-- Hàm tính hạn trả theo M5a: lùi sang thứ Hai nếu rơi Chủ nhật, không vượt card_expiry
CREATE OR REPLACE FUNCTION fn_next_due_date(
    p_start_date DATE,
    p_loan_days INTEGER,
    p_card_expiry DATE
)
RETURNS DATE
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_due DATE;
BEGIN
    IF p_loan_days <= 0 THEN
        RAISE EXCEPTION 'loan_days must be positive';
    END IF;
    v_due := p_start_date + p_loan_days;
    IF EXTRACT(DOW FROM v_due) = 0 THEN
        v_due := v_due + 1;
    END IF;
    IF p_card_expiry IS NOT NULL AND v_due > p_card_expiry THEN
        v_due := p_card_expiry;
    END IF;
    RETURN v_due;
END;
$$;

-- =====================================================================
-- 1. Mở rộng bảng hệ thống users (từ 002/003) & nhóm Bạn đọc / Chính sách
-- =====================================================================
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email TEXT UNIQUE,
    ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS password_hash TEXT,
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
    ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE IF NOT EXISTS faculties (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code TEXT NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
    name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reader_types (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code TEXT NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
    name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
    max_items INTEGER NOT NULL CHECK (max_items > 0),
    loan_days INTEGER NOT NULL CHECK (loan_days > 0),
    max_renewals INTEGER NOT NULL CHECK (max_renewals >= 0),
    renew_days INTEGER NOT NULL CHECK (renew_days > 0),
    max_reservations INTEGER NOT NULL CHECK (max_reservations > 0),
    hold_days INTEGER NOT NULL CHECK (hold_days > 0),
    fine_per_day NUMERIC(12, 2) NOT NULL CHECK (fine_per_day >= 0),
    lost_fee NUMERIC(12, 2) NOT NULL CHECK (lost_fee >= 0),
    card_fee NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (card_fee >= 0),
    max_debt NUMERIC(12, 2) NOT NULL CHECK (max_debt >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS readers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    reader_type_id BIGINT NOT NULL REFERENCES reader_types(id) ON DELETE RESTRICT,
    faculty_id BIGINT NOT NULL REFERENCES faculties(id) ON DELETE RESTRICT,
    card_no TEXT NOT NULL UNIQUE CHECK (length(trim(card_no)) > 0),
    student_code TEXT NOT NULL UNIQUE CHECK (length(trim(student_code)) > 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'locked', 'closed')),
    card_expiry DATE,
    locked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reader_status_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reader_id BIGINT NOT NULL REFERENCES readers(id) ON DELETE RESTRICT,
    from_status TEXT CHECK (from_status IS NULL OR from_status IN ('pending', 'active', 'locked', 'closed')),
    to_status TEXT NOT NULL CHECK (to_status IN ('pending', 'active', 'locked', 'closed')),
    action TEXT NOT NULL CHECK (action IN ('register', 'approve', 'renew_card', 'lock', 'unlock', 'reissue_card', 'close')),
    reason TEXT,
    old_card_no TEXT,
    new_card_no TEXT,
    changed_by BIGINT REFERENCES users(id) ON DELETE RESTRICT,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================================
-- 2. Danh mục nền & Mở rộng titles, title_contributors, book_copies
-- =====================================================================
CREATE TABLE IF NOT EXISTS categories (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code TEXT NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
    name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0)
);

CREATE TABLE IF NOT EXISTS publishers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
    normalized_name TEXT NOT NULL CHECK (length(trim(normalized_name)) > 0)
);

CREATE TABLE IF NOT EXISTS authors (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
    normalized_name TEXT NOT NULL CHECK (length(trim(normalized_name)) > 0)
);

CREATE TABLE IF NOT EXISTS shelves (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code TEXT NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
    location TEXT NOT NULL DEFAULT ''
);

ALTER TABLE titles
    ADD COLUMN IF NOT EXISTS category_id BIGINT REFERENCES categories(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS publisher_id BIGINT REFERENCES publishers(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS pub_year_raw TEXT,
    ADD COLUMN IF NOT EXISTS isbn TEXT,
    ADD COLUMN IF NOT EXISTS language TEXT,
    ADD COLUMN IF NOT EXISTS summary TEXT,
    ADD COLUMN IF NOT EXISTS degree_level TEXT,
    ADD COLUMN IF NOT EXISTS education_system TEXT,
    ADD COLUMN IF NOT EXISTS cohort TEXT,
    ADD COLUMN IF NOT EXISTS survey_org TEXT,
    ADD COLUMN IF NOT EXISTS report_kind TEXT,
    ADD COLUMN IF NOT EXISTS source_sheet TEXT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE titles
    DROP CONSTRAINT IF EXISTS chk_titles_academic_fields;
ALTER TABLE titles
    ADD CONSTRAINT chk_titles_academic_fields
    CHECK (
        doc_type IS NULL
        OR doc_type IN ('dissertation', 'thesis', 'graduation_thesis', 'research_report')
        OR (
            degree_level IS NULL
            AND education_system IS NULL
            AND cohort IS NULL
            AND survey_org IS NULL
            AND report_kind IS NULL
        )
    );

CREATE TABLE IF NOT EXISTS title_contributors (
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
    author_id BIGINT NOT NULL REFERENCES authors(id) ON DELETE RESTRICT,
    role TEXT NOT NULL CHECK (role IN ('author', 'supervisor', 'editor')),
    display_order INTEGER NOT NULL DEFAULT 1 CHECK (display_order > 0),
    PRIMARY KEY (title_id, author_id, role)
);

CREATE TABLE IF NOT EXISTS book_copies (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
    shelf_id BIGINT NOT NULL REFERENCES shelves(id) ON DELETE RESTRICT,
    barcode TEXT NOT NULL UNIQUE CHECK (length(trim(barcode)) > 0),
    source TEXT NOT NULL DEFAULT 'purchase' CHECK (source IN ('purchase', 'donation', 'compensation')),
    price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
    circulation_type TEXT NOT NULL DEFAULT 'lend' CHECK (circulation_type IN ('lend', 'reference')),
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'on_loan', 'on_hold', 'in_repair', 'lost', 'withdrawn')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS copy_status_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    copy_id BIGINT NOT NULL REFERENCES book_copies(id) ON DELETE RESTRICT,
    from_status TEXT CHECK (from_status IS NULL OR from_status IN ('available', 'on_loan', 'on_hold', 'in_repair', 'lost', 'withdrawn')),
    to_status TEXT NOT NULL CHECK (to_status IN ('available', 'on_loan', 'on_hold', 'in_repair', 'lost', 'withdrawn')),
    reason TEXT,
    changed_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================================
-- 3. Lưu thông, Gia hạn, Giữ chỗ, Phạt & Thông báo
-- =====================================================================
CREATE TABLE IF NOT EXISTS loans (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reader_id BIGINT NOT NULL REFERENCES readers(id) ON DELETE RESTRICT,
    staff_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    loan_type TEXT NOT NULL DEFAULT 'home' CHECK (loan_type IN ('home', 'in_library')),
    borrowed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS loan_items (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    loan_id BIGINT NOT NULL REFERENCES loans(id) ON DELETE RESTRICT,
    copy_id BIGINT NOT NULL REFERENCES book_copies(id) ON DELETE RESTRICT,
    borrowed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    due_at TIMESTAMPTZ NOT NULL,
    returned_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'borrowed' CHECK (status IN ('borrowed', 'returned', 'lost')),
    return_condition TEXT CHECK (return_condition IS NULL OR return_condition IN ('normal', 'light_damage', 'heavy_damage')),
    renewal_count INTEGER NOT NULL DEFAULT 0 CHECK (renewal_count >= 0),
    CHECK (due_at > borrowed_at),
    CHECK (returned_at IS NULL OR returned_at >= borrowed_at)
);

-- Chống 2 thủ thư cho mượn trùng cùng bản sao (trả 409 khi xung đột)
CREATE UNIQUE INDEX IF NOT EXISTS loan_items_active_copy_idx
    ON loan_items (copy_id)
    WHERE status = 'borrowed';

CREATE TABLE IF NOT EXISTS loan_renewals (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    loan_item_id BIGINT NOT NULL REFERENCES loan_items(id) ON DELETE RESTRICT,
    old_due_at TIMESTAMPTZ NOT NULL,
    new_due_at TIMESTAMPTZ NOT NULL,
    renewed_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    renewed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (new_due_at > old_due_at)
);

CREATE TABLE IF NOT EXISTS reservations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reader_id BIGINT NOT NULL REFERENCES readers(id) ON DELETE RESTRICT,
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
    assigned_copy_id BIGINT REFERENCES book_copies(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'ready', 'fulfilled', 'cancelled', 'expired')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ready_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ
);

-- Một bạn đọc chỉ có tối đa 1 giữ chỗ đang hoạt động cho cùng đầu tài liệu
CREATE UNIQUE INDEX IF NOT EXISTS reservations_active_reader_title_idx
    ON reservations (reader_id, title_id)
    WHERE status IN ('waiting', 'ready');

CREATE TABLE IF NOT EXISTS fines (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reader_id BIGINT NOT NULL REFERENCES readers(id) ON DELETE RESTRICT,
    loan_item_id BIGINT REFERENCES loan_items(id) ON DELETE RESTRICT,
    type TEXT NOT NULL CHECK (type IN ('late', 'damaged', 'lost', 'card_fee')),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid', 'waived', 'refunded')),
    waive_reason TEXT,
    waived_by BIGINT REFERENCES users(id) ON DELETE RESTRICT,
    waived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (type = 'card_fee' OR loan_item_id IS NOT NULL),
    CHECK (status <> 'waived' OR (waive_reason IS NOT NULL AND length(trim(waive_reason)) > 0))
);

CREATE TABLE IF NOT EXISTS fine_payments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fine_id BIGINT NOT NULL REFERENCES fines(id) ON DELETE RESTRICT,
    kind TEXT NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment', 'refund')),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    method TEXT NOT NULL CHECK (method IN ('cash', 'transfer')),
    receipt_no TEXT NOT NULL UNIQUE CHECK (length(trim(receipt_no)) > 0),
    processed_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reader_id BIGINT NOT NULL REFERENCES readers(id) ON DELETE RESTRICT,
    type TEXT NOT NULL CHECK (type IN ('due_soon', 'overdue', 'hold_ready', 'hold_expired', 'fine_created', 'card_expiring', 'request_updated')),
    ref_id BIGINT NOT NULL,
    message TEXT NOT NULL CHECK (length(trim(message)) > 0),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Chống sinh trùng thông báo trong cùng một ngày theo giờ Việt Nam (đạt 3NF, không lưu cột created_date)
CREATE UNIQUE INDEX IF NOT EXISTS notifications_daily_dedup_idx
    ON notifications (
        reader_id,
        type,
        ref_id,
        ((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)
    );

-- =====================================================================
-- 4. Biên mục, Chuẩn hoá dữ liệu Excel & Hành vi bạn đọc
-- =====================================================================
CREATE TABLE IF NOT EXISTS import_batches (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    file_name TEXT NOT NULL CHECK (length(trim(file_name)) > 0),
    sha256 TEXT NOT NULL UNIQUE CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    storage_key UUID NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed')),
    uploaded_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS import_rows (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    batch_id BIGINT NOT NULL REFERENCES import_batches(id) ON DELETE RESTRICT,
    sheet_name TEXT NOT NULL CHECK (length(trim(sheet_name)) > 0),
    row_no INTEGER NOT NULL CHECK (row_no > 0),
    raw_data JSONB NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('imported', 'warning', 'skipped', 'rejected')),
    message TEXT,
    title_id BIGINT REFERENCES titles(id) ON DELETE RESTRICT,
    UNIQUE (batch_id, sheet_name, row_no)
);

CREATE TABLE IF NOT EXISTS title_field_flags (
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
    field_name TEXT NOT NULL CHECK (length(trim(field_name)) > 0),
    flag_type TEXT NOT NULL CHECK (flag_type IN ('unknown', 'needs_review')),
    note TEXT,
    flagged_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    flagged_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (title_id, field_name)
);

CREATE TABLE IF NOT EXISTS catalog_edits (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    batch_edit_id UUID,
    title_id BIGINT REFERENCES titles(id) ON DELETE RESTRICT,
    entity_type TEXT NOT NULL CHECK (length(trim(entity_type)) > 0),
    entity_id BIGINT NOT NULL,
    field_name TEXT NOT NULL CHECK (length(trim(field_name)) > 0),
    old_value TEXT,
    new_value TEXT,
    edited_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    edited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_undone BOOLEAN NOT NULL DEFAULT FALSE,
    undone_by BIGINT REFERENCES users(id) ON DELETE RESTRICT,
    undone_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS search_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reader_id BIGINT REFERENCES readers(id) ON DELETE RESTRICT,
    query_text TEXT NOT NULL CHECK (length(trim(query_text)) > 0),
    filters JSONB,
    result_count INTEGER NOT NULL CHECK (result_count >= 0),
    searched_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE title_views
    ADD COLUMN IF NOT EXISTS search_log_id BIGINT REFERENCES search_logs(id) ON DELETE RESTRICT;

CREATE TABLE IF NOT EXISTS bookmarks (
    reader_id BIGINT NOT NULL REFERENCES readers(id) ON DELETE RESTRICT,
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (reader_id, title_id)
);

CREATE TABLE IF NOT EXISTS purchase_requests (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reader_id BIGINT REFERENCES readers(id) ON DELETE RESTRICT,
    source_type TEXT NOT NULL DEFAULT 'reader' CHECK (source_type IN ('reader', 'report_b2', 'report_s7')),
    requested_title TEXT NOT NULL CHECK (length(trim(requested_title)) > 0),
    requested_author TEXT,
    reason TEXT,
    supporter_count INTEGER NOT NULL DEFAULT 1 CHECK (supporter_count >= 1),
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'approved', 'rejected', 'ordered', 'received')),
    reject_reason TEXT,
    linked_title_id BIGINT REFERENCES titles(id) ON DELETE RESTRICT,
    handled_by BIGINT REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================================
-- 5. Triggers bảo toàn vòng đời bản sao (5.1) & đồng bộ thanh toán phạt (M7)
-- =====================================================================
CREATE OR REPLACE FUNCTION fn_check_copy_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.status = NEW.status THEN
        RETURN NEW;
    END IF;
    IF OLD.status = 'withdrawn' THEN
        RAISE EXCEPTION 'Copy % is withdrawn and cannot change status to %', OLD.id, NEW.status;
    END IF;
    IF (OLD.status = 'available' AND NEW.status IN ('on_loan', 'in_repair', 'lost', 'withdrawn'))
        OR (OLD.status = 'on_loan' AND NEW.status IN ('available', 'on_hold', 'in_repair', 'lost', 'withdrawn'))
        OR (OLD.status = 'on_hold' AND NEW.status IN ('on_loan', 'available', 'on_hold', 'in_repair', 'lost'))
        OR (OLD.status = 'in_repair' AND NEW.status IN ('available', 'on_hold', 'withdrawn'))
        OR (OLD.status = 'lost' AND NEW.status IN ('available', 'withdrawn')) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Invalid book_copies status transition: % -> %', OLD.status, NEW.status;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_copy_status_transition ON book_copies;
CREATE TRIGGER trg_check_copy_status_transition
    BEFORE UPDATE OF status ON book_copies
    FOR EACH ROW
    EXECUTE FUNCTION fn_check_copy_status_transition();

CREATE OR REPLACE FUNCTION fn_sync_fine_status_on_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_fine fines%ROWTYPE;
    v_paid NUMERIC(12, 2);
BEGIN
    SELECT * INTO v_fine FROM fines WHERE id = NEW.fine_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Fine % not found', NEW.fine_id;
    END IF;

    IF NEW.kind = 'payment' THEN
        IF v_fine.status IN ('paid', 'waived', 'refunded') THEN
            RAISE EXCEPTION 'Fine % is closed (%) and cannot accept payment', v_fine.id, v_fine.status;
        END IF;
        SELECT COALESCE(SUM(amount), 0) INTO v_paid
        FROM fine_payments
        WHERE fine_id = NEW.fine_id AND kind = 'payment';

        IF v_paid > v_fine.amount THEN
            RAISE EXCEPTION 'Total payment (%) exceeds fine amount (%) for fine %', v_paid, v_fine.amount, v_fine.id;
        END IF;

        UPDATE fines
        SET status = CASE WHEN v_paid = v_fine.amount THEN 'paid' ELSE 'partial' END
        WHERE id = NEW.fine_id;
    ELSIF NEW.kind = 'refund' THEN
        IF v_fine.status <> 'paid' THEN
            RAISE EXCEPTION 'Only paid fine % can be refunded (current: %)', v_fine.id, v_fine.status;
        END IF;
        UPDATE fines SET status = 'refunded' WHERE id = NEW.fine_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_fine_status_on_payment ON fine_payments;
CREATE TRIGGER trg_sync_fine_status_on_payment
    AFTER INSERT ON fine_payments
    FOR EACH ROW
    EXECUTE FUNCTION fn_sync_fine_status_on_payment();

-- =====================================================================
-- 6. 3 Views nghiệp vụ (không lưu cột tính được)
-- =====================================================================
CREATE OR REPLACE VIEW v_title_availability AS
SELECT
    t.id AS title_id,
    COUNT(bc.id) FILTER (WHERE bc.status <> 'withdrawn')::INTEGER AS total,
    COUNT(bc.id) FILTER (WHERE bc.circulation_type = 'lend' AND bc.status <> 'withdrawn')::INTEGER AS lend_total,
    COUNT(bc.id) FILTER (WHERE bc.circulation_type = 'lend' AND bc.status = 'available')::INTEGER AS lend_available,
    COUNT(bc.id) FILTER (WHERE bc.status IN ('in_repair', 'lost'))::INTEGER AS out_of_service,
    (
        SELECT MIN(li.due_at)
        FROM loan_items li
        JOIN book_copies bc2 ON bc2.id = li.copy_id
        WHERE bc2.title_id = t.id
          AND bc2.circulation_type = 'lend'
          AND li.status = 'borrowed'
    ) AS earliest_due_at,
    (
        SELECT COUNT(*)::INTEGER
        FROM reservations r
        WHERE r.title_id = t.id
          AND r.status IN ('waiting', 'ready')
    ) AS waiting_count,
    COALESCE(
        ARRAY(
            SELECT DISTINCT s.code
            FROM book_copies bc3
            JOIN shelves s ON s.id = bc3.shelf_id
            WHERE bc3.title_id = t.id
              AND bc3.status = 'available'
            ORDER BY s.code
        ),
        ARRAY[]::TEXT[]
    ) AS shelves
FROM titles t
LEFT JOIN book_copies bc ON bc.title_id = t.id
GROUP BY t.id;

CREATE OR REPLACE VIEW v_title_quality AS
WITH contrib_flags AS (
    SELECT
        title_id,
        BOOL_OR(role IN ('author', 'editor')) AS has_author,
        BOOL_OR(role = 'supervisor') AS has_supervisor
    FROM title_contributors
    GROUP BY title_id
),
unknown_flags AS (
    SELECT
        title_id,
        ARRAY_AGG(field_name) FILTER (WHERE flag_type = 'unknown') AS unknown_fields
    FROM title_field_flags
    GROUP BY title_id
),
field_checks AS (
    SELECT
        t.id AS title_id,
        t.doc_type,
        t.source_sheet,
        COALESCE(uf.unknown_fields, ARRAY[]::TEXT[]) AS unknown_fields,
        ARRAY_REMOVE(ARRAY[
            CASE
                WHEN NOT ('authors' = ANY(COALESCE(uf.unknown_fields, ARRAY[]::TEXT[])))
                     AND COALESCE(cf.has_author, FALSE) = FALSE
                THEN 'authors'
            END,
            CASE
                WHEN t.doc_type IN ('dissertation', 'thesis', 'graduation_thesis')
                     AND NOT ('supervisor' = ANY(COALESCE(uf.unknown_fields, ARRAY[]::TEXT[])))
                     AND COALESCE(cf.has_supervisor, FALSE) = FALSE
                THEN 'supervisor'
            END,
            CASE
                WHEN t.doc_type IN ('book', 'proceedings')
                     AND NOT ('publisher' = ANY(COALESCE(uf.unknown_fields, ARRAY[]::TEXT[])))
                     AND t.publisher_id IS NULL
                THEN 'publisher'
            END,
            CASE
                WHEN NOT ('pub_year' = ANY(COALESCE(uf.unknown_fields, ARRAY[]::TEXT[])))
                     AND t.pub_year IS NULL
                THEN 'pub_year'
            END,
            CASE
                WHEN t.doc_type IN ('dissertation', 'thesis', 'graduation_thesis')
                     AND NOT ('degree_level' = ANY(COALESCE(uf.unknown_fields, ARRAY[]::TEXT[])))
                     AND (t.degree_level IS NULL OR length(trim(t.degree_level)) = 0)
                THEN 'degree_level'
            END,
            CASE
                WHEN t.doc_type = 'research_report'
                     AND NOT ('survey_org' = ANY(COALESCE(uf.unknown_fields, ARRAY[]::TEXT[])))
                     AND (t.survey_org IS NULL OR length(trim(t.survey_org)) = 0)
                THEN 'survey_org'
            END,
            CASE
                WHEN NOT ('category' = ANY(COALESCE(uf.unknown_fields, ARRAY[]::TEXT[])))
                     AND t.category_id IS NULL
                THEN 'category'
            END
        ], NULL) AS missing_fields,
        CASE
            WHEN t.doc_type IN ('dissertation', 'thesis', 'graduation_thesis') THEN 5
            WHEN t.doc_type IN ('book', 'proceedings', 'research_report') THEN 4
            ELSE 3
        END AS required_count
    FROM titles t
    LEFT JOIN contrib_flags cf ON cf.title_id = t.id
    LEFT JOIN unknown_flags uf ON uf.title_id = t.id
)
SELECT
    title_id,
    doc_type,
    source_sheet,
    missing_fields,
    required_count,
    ROUND(
        GREATEST(required_count - COALESCE(ARRAY_LENGTH(missing_fields, 1), 0), 0)::NUMERIC
        * 100.0 / required_count,
        2
    ) AS completeness_score
FROM field_checks;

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

-- =====================================================================
-- 7. 4 Index hiệu năng (mục 8.4 feature-spec) & chỉ mục hỗ trợ JOIN
-- =====================================================================
CREATE INDEX IF NOT EXISTS idx_loan_items_due_at_borrowed
    ON loan_items (due_at)
    WHERE status = 'borrowed';

CREATE INDEX IF NOT EXISTS idx_loans_reader_borrowed_at
    ON loans (reader_id, borrowed_at DESC);

CREATE INDEX IF NOT EXISTS idx_titles_title_trgm
    ON titles USING gin (fn_normalize_vi_text(title) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_search_logs_searched_at
    ON search_logs (searched_at);

CREATE INDEX IF NOT EXISTS idx_book_copies_title_status
    ON book_copies (title_id, status);

CREATE INDEX IF NOT EXISTS idx_authors_normalized_trgm
    ON authors USING gin (normalized_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_fines_reader_status
    ON fines (reader_id, status);

INSERT INTO schema_migrations (version, description)
VALUES ('004', 'Core 28-table library schema, 3 views, partial/performance indexes and lifecycle triggers')
ON CONFLICT (version) DO NOTHING;

COMMIT;
