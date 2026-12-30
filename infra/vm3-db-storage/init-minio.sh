#!/usr/bin/env bash
set -euo pipefail

# Khởi tạo bucket Object Storage (idempotent) trên container MinIO của VM 3.
# Dùng image cgr.dev/chainguard/minio-client:latest kèm volume cấu hình tạm (tự xoá sau khi chạy).
# Cách dùng: bash init-minio.sh [ten_bucket]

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

CONTAINER_NAME="${MINIO_CONTAINER:-digital_library_storage}"
MC_IMAGE="${MINIO_CLIENT_IMAGE:-cgr.dev/chainguard/minio-client:latest}"
BUCKET_NAME="${1:-${MINIO_BUCKET:-digital-library-files}}"

if [[ ! "${BUCKET_NAME}" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]]; then
  echo "Loi: Ten bucket khong hop le theo chuan S3 ('${BUCKET_NAME}')." >&2
  exit 1
fi

MC_VOL="minio_init_cfg_$$_$(date +%s)"
cleanup() {
  docker volume rm -f "${MC_VOL}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker volume create "${MC_VOL}" >/dev/null

docker run --rm --network "container:${CONTAINER_NAME}" \
  -v "${MC_VOL}:/home/nonroot" \
  "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
  alias set local http://127.0.0.1:9000 "${MINIO_ROOT_USER}" "${MINIO_ROOT_PASSWORD}" >/dev/null

docker run --rm --network "container:${CONTAINER_NAME}" \
  -v "${MC_VOL}:/home/nonroot" \
  "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
  ready local >/dev/null

docker run --rm --network "container:${CONTAINER_NAME}" \
  -v "${MC_VOL}:/home/nonroot" \
  "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
  mb --ignore-existing "local/${BUCKET_NAME}"

docker run --rm --network "container:${CONTAINER_NAME}" \
  -v "${MC_VOL}:/home/nonroot" \
  "${MC_IMAGE}" --config-dir /home/nonroot/.mc \
  ls "local/${BUCKET_NAME}" >/dev/null

echo "San sang MinIO bucket: ${BUCKET_NAME}"
