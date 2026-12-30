#!/usr/bin/env bash
set -euo pipefail

# Backup PostgreSQL (custom format) từ container trên VM 3 vào ./backups/
# Cách dùng: bash backup.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/.env}"
if [ ! -f "${ENV_FILE}" ]; then
  echo "Loi: Khong tim thay file moi truong ${ENV_FILE}. Hay copy .env.example -> .env truoc." >&2
  exit 1
fi
# shellcheck source=/dev/null
source "${ENV_FILE}"

CONTAINER_NAME="${POSTGRES_CONTAINER:-digital_library_postgres}"
BACKUP_DIR="${BACKUP_DIR:-${SCRIPT_DIR}/backups}"
mkdir -p "${BACKUP_DIR}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/${POSTGRES_DB}_${TIMESTAMP}.dump"
TMP_FILE="${OUT_FILE}.tmp"

cleanup() {
  rm -f "${TMP_FILE}"
}
trap cleanup EXIT

docker exec "${CONTAINER_NAME}" \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc > "${TMP_FILE}"

if [ ! -s "${TMP_FILE}" ]; then
  echo "Loi: File backup rong, huy thao tac." >&2
  exit 1
fi

mv "${TMP_FILE}" "${OUT_FILE}"
trap - EXIT

echo "Backup thanh cong: ${OUT_FILE}"
ls -lh "${OUT_FILE}"
