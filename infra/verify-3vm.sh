#!/usr/bin/env bash
set -euo pipefail

# Kiểm chứng nghiệm thu triển khai 03 VM tách biệt từ bên ngoài (Issue #63 & Issue #66).
# Kiểm tra: Frontsite & OWASP headers, chặn /.env, /healthz, chuyển hướng HTTP -> HTTPS & HSTS,
# /api/health, dữ liệu danh mục thật từ PostgreSQL VM 3, tải tệp công khai từ MinIO VM 3
# (và chặn 401 với tệp member), Chatbot M12 (quy định + từ chối PII) và tường lửa chặn
# cổng nội bộ trên VM 2 (8000) & VM 3 (5432, 9000, 9001).
#
# Cách dùng:
#   bash infra/verify-3vm.sh --site-url https://<DOMAIN> [--vm2-ip <IP>] [--vm3-ip <IP>] [--min-titles 3400] [--ssh-port 22]

SITE_URL=""
VM2_IP=""
VM3_IP=""
MIN_TITLES="3400"
EXPECT_HTTPS="auto"
SKIP_FILE_CHECK="false"
SSH_PORT="22"
ALLOW_UNPINGABLE_HOST="false"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --site-url)
      SITE_URL="${2:-}"
      shift 2
      ;;
    --vm2-ip)
      VM2_IP="${2:-}"
      shift 2
      ;;
    --vm3-ip)
      VM3_IP="${2:-}"
      shift 2
      ;;
    --min-titles)
      MIN_TITLES="${2:-3400}"
      shift 2
      ;;
    --ssh-port)
      SSH_PORT="${2:-22}"
      shift 2
      ;;
    --allow-unpingable-host)
      ALLOW_UNPINGABLE_HOST="true"
      shift
      ;;
    --expect-https)
      EXPECT_HTTPS="true"
      shift
      ;;
    --skip-file-check)
      SKIP_FILE_CHECK="true"
      shift
      ;;
    -h|--help)
      sed -n '3,11p' "$0"
      exit 0
      ;;
    *)
      echo "Tham so khong hop le: $1" >&2
      exit 2
      ;;
  esac
done

if [ -z "${SITE_URL}" ]; then
  echo "Thieu --site-url (vd: bash infra/verify-3vm.sh --site-url https://library.example.com)" >&2
  exit 2
fi

SITE_URL="${SITE_URL%/}"
if [[ ! "${SITE_URL}" =~ ^https?:// ]]; then
  echo "Loi: --site-url phai bat dau bang http:// hoac https://" >&2
  exit 2
fi

if [[ ! "${MIN_TITLES}" =~ ^[0-9]+$ ]]; then
  echo "Loi: --min-titles phai la so nguyen khong am." >&2
  exit 2
fi

if [[ ! "${SSH_PORT}" =~ ^[0-9]+$ ]] || [ "${SSH_PORT}" -lt 1 ] || [ "${SSH_PORT}" -gt 65535 ]; then
  echo "Loi: --ssh-port phai nam trong khoang 1..65535." >&2
  exit 2
fi

if [ "${EXPECT_HTTPS}" = "auto" ]; then
  if [[ "${SITE_URL}" == https://* ]]; then
    EXPECT_HTTPS="true"
  else
    EXPECT_HTTPS="false"
  fi
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PYTHON_BIN=""
for candidate in "${SCRIPT_DIR}/../backend/.venv/bin/python" "${SCRIPT_DIR}/../backend/.venv/Scripts/python.exe" python3 python; do
  if "${candidate}" --version >/dev/null 2>&1; then
    PYTHON_BIN="${candidate}"
    break
  fi
done
if [ -z "${PYTHON_BIN}" ]; then
  echo "Loi: Can python3 (hoac python) de chay kiem chung 3 VM." >&2
  exit 2
fi

exec "${PYTHON_BIN}" - "${SITE_URL}" "${VM2_IP}" "${VM3_IP}" "${MIN_TITLES}" "${EXPECT_HTTPS}" "${SKIP_FILE_CHECK}" "${SSH_PORT}" "${ALLOW_UNPINGABLE_HOST}" <<'PY_EOF'
import errno
import json
import os
import socket
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

site_url = sys.argv[1].rstrip("/")
vm2_ip = sys.argv[2].strip()
vm3_ip = sys.argv[3].strip()
min_titles = int(sys.argv[4])
expect_https = sys.argv[5] == "true"
skip_file_check = sys.argv[6] == "true"
ssh_port = int(sys.argv[7])
allow_unpingable_host = sys.argv[8] == "true"

passed = 0
failed = 0
skipped = 0


def ok(msg: str) -> None:
    global passed
    passed += 1
    print(f"[PASS] {msg}")


def err(msg: str) -> None:
    global failed
    failed += 1
    print(f"[FAIL] {msg}", file=sys.stderr)


def skip(msg: str) -> None:
    global skipped
    skipped += 1
    print(f"[SKIP] {msg}")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_no_redirect_opener = urllib.request.build_opener(_NoRedirect)


def http_req(
    url: str,
    *,
    method: str = "GET",
    json_body: dict | None = None,
    timeout: int = 15,
    follow_redirects: bool = True,
):
    headers = {"User-Agent": "digital-library-verify-3vm/1.0"}
    data = None
    if json_body is not None:
        data = json.dumps(json_body, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    opener = urllib.request.urlopen if follow_redirects else _no_redirect_opener.open
    try:
        with opener(req, timeout=timeout) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as e:
        hdrs = {k.lower(): v for k, v in (e.headers.items() if e.headers else [])}
        body = e.read() if e.fp else b""
        return e.code, hdrs, body
    except Exception as exc:
        return 0, {}, str(exc).encode("utf-8", errors="replace")


print("=== Kiem chung trien khai 03 VM ===")
print(f"Site URL   : {site_url}")
print(f"Min titles : {min_titles}")
print(f"Expect TLS : {expect_https}")
if vm2_ip:
    print(f"VM 2 IP    : {vm2_ip} (kiem tra chan cong 8000 tu ben ngoai)")
if vm3_ip:
    print(f"VM 3 IP    : {vm3_ip} (kiem tra chan cong 5432, 9000, 9001 tu ben ngoai)")
print("-----------------------------------")

# 1. Frontsite GET / + OWASP headers
root_code, root_hdrs, _ = http_req(f"{site_url}/")
if root_code == 200:
    ok("Frontsite GET / tra HTTP 200")
else:
    err(f"Frontsite GET / tra HTTP {root_code} (ky vong 200)")

missing_hdrs = [
    h for h in ("x-frame-options", "x-content-type-options", "content-security-policy") if h not in root_hdrs
]
if not missing_hdrs:
    ok("Security headers co du X-Frame-Options, X-Content-Type-Options, Content-Security-Policy")
else:
    err(f"Thieu security header tren GET /: {', '.join(missing_hdrs)}")

# 2. Dotfile blocked + VM 1 /healthz
env_code, _, _ = http_req(f"{site_url}/.env", timeout=10)
if env_code in (403, 404):
    ok(f"Chan dotfile /.env (HTTP {env_code})")
else:
    err(f"Dotfile /.env khong bi chan dung (HTTP {env_code})")

hz_code, _, _ = http_req(f"{site_url}/healthz", timeout=10)
if hz_code == 200:
    ok("VM 1 Nginx /healthz tra HTTP 200")
else:
    err(f"VM 1 Nginx /healthz tra HTTP {hz_code} (ky vong 200)")

# 3. HTTPS redirect & HSTS
if expect_https:
    if "strict-transport-security" in root_hdrs:
        ok("HTTPS bat HSTS (Strict-Transport-Security)")
    else:
        err("HTTPS thieu header Strict-Transport-Security")

    parsed = urllib.parse.urlparse(site_url)
    http_target = f"http://{parsed.hostname}/"
    redir_code, redir_hdrs, _ = http_req(http_target, timeout=10, follow_redirects=False)
    redir_loc = redir_hdrs.get("location", "")
    if redir_code in (301, 308) and redir_loc.startswith("https://"):
        ok(f"Tu dong chuyen huong HTTP -> HTTPS (HTTP {redir_code})")
    else:
        err(f"Khong chuyen huong HTTP -> HTTPS (HTTP {redir_code}, Location='{redir_loc}')")
else:
    skip("Bo qua kiem tra HTTPS/HSTS (che do HTTP)")

# 4. Proxy VM 1 -> VM 2 GET /api/health
ah_code, _, ah_body = http_req(f"{site_url}/api/health")
try:
    ah_json = json.loads(ah_body.decode("utf-8"))
except Exception:
    ah_json = {}
if ah_code == 200 and ah_json.get("status") == "ok":
    ok("Proxy VM 1 -> VM 2 GET /api/health tra HTTP 200 (status=ok)")
else:
    err(f"Proxy GET /api/health that bai (HTTP {ah_code})")

# 5. Catalog real data (VM 1 -> VM 2 -> VM 3 PostgreSQL)
docs_code, _, docs_body = http_req(f"{site_url}/api/api/v1/documents?page=1&page_size=20")
fallback_ids: list[str] = []
if docs_code == 200:
    try:
        docs_json = json.loads(docs_body.decode("utf-8"))
        total_docs = int(docs_json.get("total", -1))
        items = docs_json.get("items") or []
        fallback_ids = [str(it["id"]) for it in items if "id" in it][:10]
    except Exception:
        total_docs = -1
        items = []
    if total_docs >= min_titles:
        ok(f"Tra cuu danh muc /api/v1/documents tra HTTP 200 (total={total_docs} >= {min_titles}, trang 1 co {len(items)} muc)")
    else:
        err(f"So luong tai lieu tren /api/v1/documents chua dat (total={total_docs}, ky vong >= {min_titles})")
else:
    err(f"Tra cuu /api/v1/documents that bai (HTTP {docs_code})")

# 6. MinIO file download round-trip (VM 1 -> VM 2 -> VM 3 MinIO) + RBAC 401 for member files
if skip_file_check:
    skip("Bo qua kiem tra tai file MinIO (--skip-file-check)")
elif docs_code == 200:
    candidate_ids: list[str] = []
    seen: set[str] = set()
    for page in range(1, 6):
        c_code, _, c_body = http_req(f"{site_url}/api/api/v1/documents?page={page}&page_size=50")
        if c_code != 200:
            break
        try:
            page_items = json.loads(c_body.decode("utf-8")).get("items") or []
        except Exception:
            break
        if not page_items:
            break
        for it in page_items:
            tid = str(it.get("id", ""))
            if tid and it.get("cover_url") and tid not in seen:
                seen.add(tid)
                candidate_ids.append(tid)
        if len(candidate_ids) >= 5:
            break
    for tid in fallback_ids:
        if tid not in seen:
            seen.add(tid)
            candidate_ids.append(tid)

    pub_target = None
    mem_target = None
    for tid in candidate_ids[:15]:
        d_code, _, d_body = http_req(f"{site_url}/api/api/v1/documents/{tid}")
        if d_code != 200:
            continue
        try:
            detail = json.loads(d_body.decode("utf-8"))
        except Exception:
            continue
        for f in detail.get("files") or []:
            fid = f.get("id")
            if not fid:
                continue
            if f.get("access_level") == "public" and pub_target is None:
                pub_target = (tid, fid)
            elif f.get("access_level") == "member" and mem_target is None:
                mem_target = (tid, fid)
        if pub_target and mem_target:
            break

    if pub_target is None:
        skip("Khong tim thay tep public trong danh muc de kiem tra tai MinIO")
    else:
        tid, fid = pub_target
        f_code, _, f_bytes = http_req(f"{site_url}/api/api/v1/documents/{tid}/files/{fid}/download", timeout=20)
        if f_code == 200 and len(f_bytes) > 0:
            ok(f"Tai tep public qua Backend -> MinIO VM 3 thanh cong ({len(f_bytes)} bytes)")
        else:
            err(f"Tai tep public tu MinIO that bai (HTTP {f_code}, {len(f_bytes)} bytes)")

        if mem_target is None:
            skip("Khong tim thay tep member de kiem tra chan 401")
        else:
            mtid, mfid = mem_target
            m_code, _, _ = http_req(f"{site_url}/api/api/v1/documents/{mtid}/files/{mfid}/download")
            if m_code == 401:
                ok("Tep access_level=member chan khach chua dang nhap (HTTP 401)")
            else:
                err(f"Kiem tra quyen tep member that bai (HTTP {m_code}, ky vong 401)")
else:
    skip("Bo qua kiem tra tai tep MinIO do tra cuu danh muc that bai")

# 7. Chatbot M12 (rules query + PII refusal)
cr_code, _, cr_body = http_req(
    f"{site_url}/api/api/v1/chat/ask",
    method="POST",
    json_body={"question": "Sinh viên được mượn tối đa bao nhiêu tài liệu?", "lang": "vi"},
    timeout=20,
)
try:
    cr_json = json.loads(cr_body.decode("utf-8"))
except Exception:
    cr_json = {}
if cr_code == 200 and isinstance(cr_json.get("answer"), str) and len(cr_json["answer"].strip()) > 10:
    ok("Chatbot M12 tra loi cau hoi quy dinh (HTTP 200)")
else:
    err(f"Chatbot M12 loi voi cau hoi quy dinh (HTTP {cr_code})")

cp_code, _, cp_body = http_req(
    f"{site_url}/api/api/v1/chat/ask",
    method="POST",
    json_body={"question": "Tôi còn nợ bao nhiêu tiền phạt?", "lang": "vi"},
    timeout=20,
)
try:
    cp_json = json.loads(cp_body.decode("utf-8"))
except Exception:
    cp_json = {}
if cp_code == 200 and cp_json.get("sources") == [] and "/tai-khoan" in str(cp_json.get("answer", "")):
    ok("Chatbot M12 tu choi du lieu ca nhan va dan ve /tai-khoan")
else:
    err(f"Chatbot M12 khong tu choi dung cau hoi du lieu ca nhan (HTTP {cp_code})")


# 8. Network isolation / firewall checks
_host_liveness_cache: dict[str, tuple[bool, str]] = {}


def _probe_host_reachable(host: str) -> tuple[bool, str]:
    """Verify host resolves and responds via SSH TCP handshake/refusal or ICMP ping before trusting DROP timeouts."""
    if host in _host_liveness_cache:
        return _host_liveness_cache[host]

    try:
        socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        res = (False, f"khong phan giai duoc ten mien/IP '{host}': {exc}")
        _host_liveness_cache[host] = res
        return res

    # 1) Try TCP probe on SSH port (open OR ECONNREFUSED both prove kernel at host is reachable).
    try:
        with socket.create_connection((host, ssh_port), timeout=2):
            res = (True, f"SSH cong {ssh_port} phan hoi")
            _host_liveness_cache[host] = res
            return res
    except ConnectionRefusedError:
        res = (True, f"host phan hoi RST tren cong {ssh_port}")
        _host_liveness_cache[host] = res
        return res
    except OSError:
        pass

    # 2) Fallback ICMP ping (1 packet, 2s timeout).
    ping_cmd = ["ping", "-n", "1", "-w", "2000", host] if os.name == "nt" else ["ping", "-c", "1", "-W", "2", host]
    try:
        proc = subprocess.run(ping_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=4)
        if proc.returncode == 0:
            res = (True, "ICMP ping phan hoi")
            _host_liveness_cache[host] = res
            return res
    except Exception:
        pass

    if allow_unpingable_host:
        res = (True, "bo qua kiem tra song host (--allow-unpingable-host)")
    else:
        res = (
            False,
            f"khong xac minh duoc may chu '{host}' dang hoat dong (timeout ca cong dich vu, SSH {ssh_port} va ICMP ping)",
        )
    _host_liveness_cache[host] = res
    return res


def check_port_closed(label: str, host: str, port: int) -> None:
    try:
        socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        err(f"Khong kiem tra duoc tuong lua {label} ({host}:{port}): khong phan giai duoc host ({exc})")
        return

    try:
        with socket.create_connection((host, port), timeout=3):
            err(f"LO HONG TUONG LUA: {label} ({host}:{port}) dang MO CONG KHAI!")
            return
    except ConnectionRefusedError:
        # Active TCP RST proves host is reachable and the port is closed/rejected.
        _host_liveness_cache[host] = (True, f"host phan hoi RST tren cong {port}")
        ok(f"Tuong lua chan thanh cong {label} ({host}:{port} tu choi ket noi)")
        return
    except TimeoutError:
        reachable, reason = _probe_host_reachable(host)
        if reachable:
            ok(f"Tuong lua chan thanh cong {label} ({host}:{port} bi DROP; {reason})")
        else:
            err(f"Khong xac nhan duoc tuong lua {label} ({host}:{port}): {reason}")
        return
    except OSError as exc:
        unreach_codes = {
            getattr(errno, name, -1)
            for name in ("ENETUNREACH", "EHOSTUNREACH", "EADDRNOTAVAIL", "EINVAL", "ENETDOWN", "EHOSTDOWN")
        }
        if exc.errno in unreach_codes:
            err(f"Khong toi duoc may chu cho {label} ({host}:{port}): {exc}")
            return
        reachable, reason = _probe_host_reachable(host)
        if reachable:
            ok(f"Tuong lua chan thanh cong {label} ({host}:{port}: {exc}; {reason})")
        else:
            err(f"Khong xac nhan duoc tuong lua {label} ({host}:{port}): {exc}; {reason}")
        return


if vm2_ip:
    check_port_closed("VM 2 Backend API", vm2_ip, 8000)
else:
    skip("Bo qua kiem tra cong VM 2 (chua truyen --vm2-ip)")

if vm3_ip:
    check_port_closed("VM 3 PostgreSQL", vm3_ip, 5432)
    check_port_closed("VM 3 MinIO API", vm3_ip, 9000)
    check_port_closed("VM 3 MinIO Console", vm3_ip, 9001)
else:
    skip("Bo qua kiem tra cong VM 3 (chua truyen --vm3-ip)")

print("-----------------------------------")
print(f"Ket qua: Passed={passed} | Failed={failed} | Skipped={skipped}")
sys.exit(1 if failed > 0 else 0)
PY_EOF
