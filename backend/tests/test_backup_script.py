import os
import re
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "infra" / "vm3-db-storage" / "backup.sh"
BASH = shutil.which("bash")
SUCCESS_MESSAGE = "Backup thanh cong"

pytestmark = pytest.mark.skipif(
    os.name == "nt" or BASH is None,
    reason="backup.sh test needs a POSIX bash; on Windows 'bash' may be WSL and cannot use the stub docker",
)

# Stub docker: logs each call, pg_dump / mc mirror behave as STUB_PG / STUB_MINIO say.
STUB_DOCKER = """#!/usr/bin/env bash
printf '%s\\n' "$*" >> "${STUB_LOG}"
case "$*" in
  *pg_dump*)
    [ "${STUB_PG:-ok}" = fail ] && exit 1
    [ "${STUB_PG:-ok}" = empty ] && exit 0
    printf 'PGDMP fake dump' ;;
  *mirror*)
    [ "${STUB_MINIO:-ok}" = fail ] && { echo "stub mc: connection refused" >&2; exit 1; } ;;
  *czf*) printf 'fake tar.gz' ;;
esac
exit 0
"""


def run_backup(tmp_path, **stub_env):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    docker = bin_dir / "docker"
    docker.write_text(STUB_DOCKER)
    docker.chmod(0o755)
    env_file = tmp_path / "test.env"
    env_file.write_text("POSTGRES_DB=testdb\nPOSTGRES_USER=user\nMINIO_ROOT_USER=minio\nMINIO_ROOT_PASSWORD=secret\n")
    backup_dir = tmp_path / "backups"
    log = tmp_path / "docker.log"
    env = {
        **os.environ,
        "PATH": f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}",
        "ENV_FILE": str(env_file),
        "BACKUP_DIR": str(backup_dir),
        "STUB_LOG": str(log),
        **stub_env,
    }
    result = subprocess.run([BASH, str(SCRIPT)], env=env, capture_output=True, text=True, timeout=60)
    files = sorted(p.name for p in backup_dir.iterdir()) if backup_dir.exists() else []
    calls = log.read_text().splitlines() if log.exists() else []
    return result, backup_dir, files, calls


def test_backup_success_writes_dump_and_files_with_same_timestamp(tmp_path):
    result, backup_dir, files, _ = run_backup(tmp_path)

    assert result.returncode == 0, result.stderr
    assert SUCCESS_MESSAGE in result.stdout
    assert len(files) == 2
    match = re.fullmatch(r"testdb_(\d{8}_\d{6})\.dump", files[0])
    assert match
    assert files[1] == f"testdb_{match.group(1)}_files.tar.gz"
    for name in files:
        assert stat.S_IMODE((backup_dir / name).stat().st_mode) == 0o600


def test_backup_keeps_db_dump_when_minio_fails(tmp_path):
    result, backup_dir, files, calls = run_backup(tmp_path, STUB_MINIO="fail")

    assert result.returncode != 0
    assert SUCCESS_MESSAGE not in result.stdout
    assert len(files) == 1 and re.fullmatch(r"testdb_\d{8}_\d{6}\.dump", files[0])
    assert (backup_dir / files[0]).read_text() == "PGDMP fake dump"
    assert str(backup_dir / files[0]) in result.stderr
    assert "MinIO CHUA duoc sao luu" in result.stderr
    assert any(call.startswith("volume rm -f minio_backup_tmp_") for call in calls)


@pytest.mark.parametrize("pg_mode", ["fail", "empty"])
def test_backup_leaves_no_dump_when_pg_dump_fails_or_is_empty(tmp_path, pg_mode):
    result, _, files, calls = run_backup(tmp_path, STUB_PG=pg_mode)

    assert result.returncode != 0
    assert SUCCESS_MESSAGE not in result.stdout
    assert files == []
    assert not any("mirror" in call for call in calls)
