BEGIN;
ALTER TABLE users ADD COLUMN account_key TEXT UNIQUE;
ALTER TABLE titles
    ADD COLUMN doc_type TEXT CHECK (doc_type IN
        ('book', 'dissertation', 'thesis', 'graduation_thesis', 'proceedings', 'research_report')),
    ADD COLUMN pub_year INTEGER CHECK (pub_year BETWEEN 1800 AND 2100),
    ADD COLUMN authors_raw TEXT,
    ADD COLUMN supervisor_raw TEXT,
    ADD COLUMN publisher_raw TEXT,
    ADD COLUMN source_metadata JSONB;
-- Raw contributor strings are preserved, not guessed into individual author rows.
INSERT INTO schema_migrations (version, description)
VALUES ('003', 'Sample PDF catalog metadata and extraction provenance');
COMMIT;
