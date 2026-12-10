-- Minimal dependencies for M3c. Extend titles/users in later migrations.
BEGIN;

CREATE TABLE roles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name IN ('reader', 'librarian', 'admin'))
);
INSERT INTO roles (name) VALUES ('reader'), ('librarian'), ('admin');

CREATE TABLE users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE titles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    call_number TEXT NOT NULL UNIQUE CHECK (length(trim(call_number)) > 0),
    title TEXT NOT NULL CHECK (length(trim(title)) > 0)
);

CREATE TABLE title_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
    kind TEXT NOT NULL CHECK (kind IN ('cover', 'full_text', 'toc', 'abstract')),
    access_level TEXT NOT NULL CHECK (access_level IN ('public', 'member')),
    original_name TEXT NOT NULL CHECK (length(original_name) BETWEEN 1 AND 255),
    storage_key UUID NOT NULL UNIQUE,
    mime TEXT NOT NULL CHECK (mime IN ('application/pdf', 'image/png', 'image/jpeg')),
    size BIGINT NOT NULL CHECK (size BETWEEN 1 AND 20971520),
    sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    uploaded_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ,
    CHECK (deleted_at IS NULL OR deleted_at >= uploaded_at),
    CHECK ((kind = 'cover' AND mime IN ('image/png', 'image/jpeg'))
        OR (kind <> 'cover' AND mime = 'application/pdf'))
);
CREATE UNIQUE INDEX title_files_active_sha256 ON title_files (sha256) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX title_files_active_cover ON title_files (title_id)
    WHERE kind = 'cover' AND deleted_at IS NULL;
CREATE INDEX title_files_title_id ON title_files (title_id) WHERE deleted_at IS NULL;

CREATE TABLE title_views (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE RESTRICT,
    user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL CHECK (action IN ('view', 'download')),
    viewed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO schema_migrations (version, description)
VALUES ('002', 'M3c title_files and minimal catalog/auth/download dependencies');
COMMIT;
