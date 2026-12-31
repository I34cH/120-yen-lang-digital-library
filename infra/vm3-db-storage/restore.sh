#!/usr/bin/env bash
set -euo pipefail
umask 077

# Khôi phục file .dump (và file _files.tar.gz tương ứng nếu có) sang database + bucket thử nghiệm
# để kiểm chứng backup mà tuyệt đối không ghi đè DB chính hoặc bucket MinIO chính.
# Cách dùng:
#   bash restore.sh ./backups/<ten-file>.dump [ten_db_thu] [duong-dan-files.tar.gz] [ten_bucket_thu]

if [ "$#" -lt 1 ]; then
  echo "Cach dung: bash restore.sh <duong-dan-file.dump> [ten_db_thu] [duong-dan-files.tar.gz] [ten_bucket_thu]" >&2
  exit 1
fi

load_env_file() {
  local file="$1"
  local line key val
  while IFS= read -r line || [ -n "${line}" ]; do
    line="${line%$'\r'}"
    [[ -z "${line}" || "${line}" =~ ^[[:space:]]*# ]] && continue
    [[ "${line}" != *=* ]] && continue
    key="${line%%=*}"
    val="${line#*=}"
    key="${key#"${key%%[![:space:]]*}"}"
    key="${key%"${key##*[![:space:]]}"}"
    [[ "${key}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    if [[ "${#val}" -ge 2 && "${val:0:1}" = '"' && "${val: -1}" = '"' ]]; then
      val="${val:1:${#val}-2}"
    elif [[ "${#val}" -ge 2 && "${val:0:1}" = "'" && "${val: -1}" = "'" ]]; then
      val="${val:1:${#val}-2}"
    fi
    printf -v "${key}" '%s' "${val}"
  done < "${file}"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/.env}"
if [ ! -f "${ENV_FILE}" ]; then
  echo "Loi: Khong tim thay file moi truong ${ENV_FILE}. Hay copy .env.example -> .env truoc." >&2
  exit 1
fi
load_env_file "${ENV_FILE}"

PG_CONTAINER="${POSTGRES_CONTAINER:-digital_library_postgres}"
MINIO_CONT="${MINIO_CONTAINER:-digital_library_storage}"
MC_IMAGE="${MINIO_CLIENT_IMAGE:-cgr.dev/chainguard/minio-client:latest}"
TAR_IMAGE="${BACKUP_TAR_IMAGE:-postgres:16-alpine}"
PROD_BUCKET="${MINIO_BUCKET:-digital-library-files}"

DUMP_FILE="$1"
TARGET_DB="${2:-${POSTGRES_DB}_restore_test}"
FILES_ARCHIVE="${3:-}"
TARGET_BUCKET="${4:-${PROD_BUCKET}-restore-test}"

if [ -z "${FILES_ARCHIVE}" ]; then
  CANDIDATE_FILES="${DUMP_FILE%.dump}_files.tar.gz"
  if [ -f "${CANDIDATE_FILES}" ]; then
    FILES_ARCHIVE="${CANDIDATE_FILES}"
  fi
fi

if [ ! -f "${DUMP_FILE}" ] || [ ! -s "${DUMP_FILE}" ]; then
  echo "Loi: Khong tim thay file dump hop le tai '${DUMP_FILE}'." >&2
  exit 1
fi

if [ -n "${FILES_ARCHIVE}" ] && { [ ! -f "${FILES_ARCHIVE}" ] || [ ! -s "${FILES_ARCHIVE}" ]; }; then
  echo "Loi: Khong tim thay file backup MinIO hop le tai '${FILES_ARCHIVE}'." >&2
  exit 1
fi

if [[ ! "${TARGET_DB}" =~ ^[a-zA-Z_][a-zA-Z0-9_]{0,62}$ ]]; then
  echo "Loi: Ten TARGET_DB khong hop le ('${TARGET_DB}'). Chi cho phep chu cai, so, dau gach duoi (toi da 63 ky tu, khong bat dau bang so)." >&2
  exit 1
fi

TARGET_LOWER="$(printf '%s' "${TARGET_DB}" | tr '[:upper:]' '[:lower:]')"
PROD_LOWER="$(printf '%s' "${POSTGRES_DB}" | tr '[:upper:]' '[:lower:]')"

if [ "${TARGET_LOWER}" = "${PROD_LOWER}" ] || [ "${TARGET_LOWER}" = "postgres" ] || [ "${TARGET_LOWER}" = "template0" ] || [ "${TARGET_LOWER}" = "template1" ]; then
  echo "Loi: Tu choi ghi de CSDL chinh/he thong ('${TARGET_DB}'). Hay chi dinh ten database thu nghiem khac." >&2
  exit 1
fi

if [ -n "${FILES_ARCHIVE}" ]; then
  if [[ ! "${TARGET_BUCKET}" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]]; then
    echo "Loi: Ten TARGET_BUCKET khong hop le theo chuan S3 ('${TARGET_BUCKET}')." >&2
    exit 1
  fi
  if [ "${TARGET_BUCKET}" = "${PROD_BUCKET}" ]; then
    echo "Loi: Tu choi ghi de bucket MinIO chinh ('${TARGET_BUCKET}'). Hay chi dinh ten bucket thu nghiem khac." >&2
    exit 1
  fi
fi

# 1. Khôi phục PostgreSQL sang TARGET_DB
docker exec "${PG_CONTAINER}" \
  psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d postgres \
  -c "DROP DATABASE IF EXISTS \"${TARGET_DB}\";"
docker exec "${PG_CONTAINER}" \
  psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d postgres \
  -c "CREATE DATABASE \"${TARGET_DB}\";"

# Khôi phục theo 3 pha chuẩn của pg_restore:
# 1) pre-data và data chạy trực tiếp với --exit-on-error (giữ nguyên toàn bộ luồng dữ liệu).
# 2) post-data (chỉ gồm PK/FK/Index/Trigger, không chứa dữ liệu người dùng) giữ search_path=public
#    để chỉ mục biểu thức GIN trên fn_normalize_vi_text() gọi được extension unaccent trong PostgreSQL 16.
docker exec -i "${PG_CONTAINER}" \
  pg_restore -U "${POSTGRES_USER}" -d "${TARGET_DB}" \
  --section=pre-data --no-owner --no-privileges --exit-on-error < "${DUMP_FILE}"

docker exec -i "${PG_CONTAINER}" \
  pg_restore -U "${POSTGRES_USER}" -d "${TARGET_DB}" \
  --section=data --no-owner --no-privileges --exit-on-error < "${DUMP_FILE}"

docker exec -i "${PG_CONTAINER}" \
  pg_restore --section=post-data --no-owner --no-privileges -f - < "${DUMP_FILE}" \
  | sed "s/SELECT pg_catalog.set_config('search_path', '', false);/SELECT pg_catalog.set_config('search_path', 'public', false);/" \
  | docker exec -i "${PG_CONTAINER}" \
      psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${TARGET_DB}" >/dev/null

echo "Khoi phuc thanh cong PostgreSQL vao database thu nghiem: ${TARGET_DB}"
docker exec "${PG_CONTAINER}" \
  psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${TARGET_DB}" -c "
    SELECT table_name,
           (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM public.%I', table_name), false, true, '')))[1]::text::int AS row_count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name IN ('roles', 'reader_types', 'faculties', 'shelves', 'categories', 'titles', 'book_copies', 'title_files', 'users', 'loans')
    ORDER BY table_name;
  "

# 2. Khôi phục tệp số MinIO sang TARGET_BUCKET (nếu có bản sao lưu _files.tar.gz)
if [ -n "${FILES_ARCHIVE}" ]; then
  MC_VOL="minio_restore_tmp_$$_$(date +%s)"
  cleanup() {
    docker volume rm -f "${MC_VOL}" >/dev/null 2>&1 || true
  }
  trap cleanup EXIT

  docker volume create "${MC_VOL}" >/dev/null

  docker run --rm -i \
    -v "${MC_VOL}:/dst" \
    "${TAR_IMAGE}" sh -eu -c '
      mkdir -p /dst/bucket_restore
      tar -C /dst/bucket_restore -xzf -
      chown -R 65532:65532 /dst
    ' < "${FILES_ARCHIVE}"

  docker run --rm --network "container:${MINIO_CONT}" \
    -v "${MC_VOL}:/home/nonroot" \
    "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
    alias set local http://127.0.0.1:9000 "${MINIO_ROOT_USER}" "${MINIO_ROOT_PASSWORD}" >/dev/null

  docker run --rm --network "container:${MINIO_CONT}" \
    -v "${MC_VOL}:/home/nonroot" \
    "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
    rm --recursive --force "local/${TARGET_BUCKET}" >/dev/null 2>&1 || true

  docker run --rm --network "container:${MINIO_CONT}" \
    -v "${MC_VOL}:/home/nonroot" \
    "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
    mb --ignore-existing "local/${TARGET_BUCKET}" >/dev/null

  docker run --rm --network "container:${MINIO_CONT}" \
    -v "${MC_VOL}:/home/nonroot" \
    "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
    mirror --quiet --overwrite /home/nonroot/bucket_restore "local/${TARGET_BUCKET}"

  OBJ_COUNT="$(
    docker run --rm --network "container:${MINIO_CONT}" \
      -v "${MC_VOL}:/home/nonroot" \
      "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
      ls --recursive "local/${TARGET_BUCKET}" | wc -l | tr -d ' '
  )"
  echo "Khoi phuc thanh cong MinIO vao bucket thu nghiem: ${TARGET_BUCKET} (${OBJ_COUNT} object)"
fi
