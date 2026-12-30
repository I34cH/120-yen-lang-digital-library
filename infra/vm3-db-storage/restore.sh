#!/usr/bin/env bash
set -euo pipefail

# Khôi phục file .dump sang một database thử nghiệm để kiểm chứng backup (không ghi đè DB chính).
# Cách dùng: bash restore.sh ./backups/<ten-file>.dump [ten_db_thu]

if [ "$#" -lt 1 ]; then
  echo "Cach dung: bash restore.sh <duong-dan-file.dump> [ten_db_thu]" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/.env}"
if [ ! -f "${ENV_FILE}" ]; then
  echo "Loi: Khong tim thay file moi truong ${ENV_FILE}. Hay copy .env.example -> .env truoc." >&2
  exit 1
fi
# shellcheck source=/dev/null
source "${ENV_FILE}"

CONTAINER_NAME="${POSTGRES_CONTAINER:-digital_library_postgres}"
DUMP_FILE="$1"
TARGET_DB="${2:-${POSTGRES_DB}_restore_test}"

if [ ! -f "${DUMP_FILE}" ] || [ ! -s "${DUMP_FILE}" ]; then
  echo "Loi: Khong tim thay file dump hop le tai '${DUMP_FILE}'." >&2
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

docker exec "${CONTAINER_NAME}" \
  psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d postgres \
  -c "DROP DATABASE IF EXISTS \"${TARGET_DB}\";"
docker exec "${CONTAINER_NAME}" \
  psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d postgres \
  -c "CREATE DATABASE \"${TARGET_DB}\";"

# Khôi phục theo 3 pha chuẩn của pg_restore:
# 1) pre-data và data chạy trực tiếp với --exit-on-error (giữ nguyên toàn bộ luồng dữ liệu).
# 2) post-data (chỉ gồm PK/FK/Index/Trigger, không chứa dữ liệu người dùng) giữ search_path=public
#    để chỉ mục biểu thức GIN trên fn_normalize_vi_text() gọi được extension unaccent trong PostgreSQL 16.
docker exec -i "${CONTAINER_NAME}" \
  pg_restore -U "${POSTGRES_USER}" -d "${TARGET_DB}" \
  --section=pre-data --no-owner --no-privileges --exit-on-error < "${DUMP_FILE}"

docker exec -i "${CONTAINER_NAME}" \
  pg_restore -U "${POSTGRES_USER}" -d "${TARGET_DB}" \
  --section=data --no-owner --no-privileges --exit-on-error < "${DUMP_FILE}"

docker exec -i "${CONTAINER_NAME}" \
  pg_restore --section=post-data --no-owner --no-privileges -f - < "${DUMP_FILE}" \
  | sed "s/SELECT pg_catalog.set_config('search_path', '', false);/SELECT pg_catalog.set_config('search_path', 'public', false);/" \
  | docker exec -i "${CONTAINER_NAME}" \
      psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${TARGET_DB}" >/dev/null

echo "Khoi phuc thanh cong vao database thu nghiem: ${TARGET_DB}"
docker exec "${CONTAINER_NAME}" \
  psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${TARGET_DB}" -c "
    SELECT table_name,
           (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM public.%I', table_name), false, true, '')))[1]::text::int AS row_count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name IN ('roles', 'reader_types', 'faculties', 'shelves', 'categories', 'titles', 'book_copies', 'title_files', 'users', 'loans')
    ORDER BY table_name;
  "
