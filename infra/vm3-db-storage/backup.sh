#!/usr/bin/env bash
set -euo pipefail
umask 077

# Backup đồng bộ cả PostgreSQL (custom format .dump) và toàn bộ tệp số trên MinIO (.tar.gz)
# theo docs/feature-spec.md mục M3c ("Backup phải gồm cả thư mục file").
# Cách dùng: bash backup.sh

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
BUCKET_NAME="${MINIO_BUCKET:-digital-library-files}"
BACKUP_DIR="${BACKUP_DIR:-${SCRIPT_DIR}/backups}"

mkdir -p "${BACKUP_DIR}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
DB_OUT="${BACKUP_DIR}/${POSTGRES_DB}_${TIMESTAMP}.dump"
DB_TMP="${DB_OUT}.tmp"
FILES_OUT="${BACKUP_DIR}/${POSTGRES_DB}_${TIMESTAMP}_files.tar.gz"
FILES_TMP="${FILES_OUT}.tmp"
MC_VOL="minio_backup_tmp_$$_${TIMESTAMP}"

DB_SAVED=0

cleanup() {
  local rc=$?
  rm -f "${DB_TMP}" "${FILES_TMP}"
  docker volume rm -f "${MC_VOL}" >/dev/null 2>&1 || true
  if [ "${DB_SAVED}" = 1 ]; then
    echo "Loi: Sao luu tep MinIO that bai (ma loi ${rc}). Ban backup PostgreSQL van duoc giu tai ${DB_OUT}, nhung tep MinIO CHUA duoc sao luu. Hay chay lai backup.sh khi MinIO hoat dong." >&2
  fi
  exit "${rc}"
}
trap cleanup EXIT

# 1. Sao lưu PostgreSQL (custom format)
docker exec "${PG_CONTAINER}" \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc > "${DB_TMP}"

if [ ! -s "${DB_TMP}" ]; then
  echo "Loi: File backup PostgreSQL rong, huy thao tac." >&2
  exit 1
fi

# Đổi tên ngay để lỗi MinIO phía sau không làm mất bản dump hợp lệ.
mv "${DB_TMP}" "${DB_OUT}"
DB_SAVED=1

# 2. Sao lưu toàn bộ object trong bucket MinIO qua mc mirror + đóng gói .tar.gz
docker volume create "${MC_VOL}" >/dev/null

docker run --rm --network "container:${MINIO_CONT}" \
  -v "${MC_VOL}:/home/nonroot" \
  "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
  alias set local http://127.0.0.1:9000 "${MINIO_ROOT_USER}" "${MINIO_ROOT_PASSWORD}" >/dev/null

docker run --rm --network "container:${MINIO_CONT}" \
  -v "${MC_VOL}:/home/nonroot" \
  "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
  mirror --quiet "local/${BUCKET_NAME}" /home/nonroot/bucket_backup

docker run --rm \
  -v "${MC_VOL}:/src:ro" \
  "${TAR_IMAGE}" sh -eu -c '
    if [ -d /src/bucket_backup ]; then
      tar -C /src/bucket_backup -czf - .
    else
      mkdir -p /tmp/empty_bucket
      tar -C /tmp/empty_bucket -czf - .
    fi
  ' > "${FILES_TMP}"

if [ ! -s "${FILES_TMP}" ]; then
  echo "Loi: File backup MinIO rong, huy thao tac." >&2
  exit 1
fi

mv "${FILES_TMP}" "${FILES_OUT}"
docker volume rm -f "${MC_VOL}" >/dev/null 2>&1 || true
trap - EXIT

echo "Backup thanh cong (DB + MinIO files, quyen 0600):"
ls -lh "${DB_OUT}" "${FILES_OUT}"
