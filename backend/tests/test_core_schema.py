import os
import re
from datetime import date, datetime, timezone
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

MIGRATIONS = (
    "001_init.sql",
    "002_title_files.sql",
    "003_sample_catalog.sql",
    "004_core_library_schema.sql",
    "005_pending_reader_nullable_card.sql",
    "006_reader_debt_per_fine.sql",
)

EXPECTED_TABLES = {
    "schema_migrations",
    "roles",
    "users",
    "faculties",
    "reader_types",
    "readers",
    "reader_status_history",
    "categories",
    "publishers",
    "authors",
    "shelves",
    "titles",
    "title_contributors",
    "book_copies",
    "copy_status_history",
    "title_files",
    "loans",
    "loan_items",
    "loan_renewals",
    "reservations",
    "fines",
    "fine_payments",
    "notifications",
    "import_batches",
    "import_rows",
    "title_field_flags",
    "catalog_edits",
    "search_logs",
    "title_views",
    "bookmarks",
    "purchase_requests",
}

EXPECTED_VIEWS = {"v_title_availability", "v_title_quality", "v_reader_debt"}


def test_migration_and_seed_sql_definitions_cover_full_spec() -> None:
    sql_text = "\n".join(
        Path("database/migrations", name).read_text(encoding="utf-8") for name in MIGRATIONS
    )
    created = set(re.findall(r"CREATE TABLE(?:\s+IF NOT EXISTS)?\s+([a-z_]+)", sql_text))
    assert EXPECTED_TABLES.issubset(created), f"Missing tables: {sorted(EXPECTED_TABLES - created)}"

    views = set(re.findall(r"CREATE OR REPLACE VIEW\s+([a-z_]+)", sql_text))
    assert EXPECTED_VIEWS == views

    schema_entry = Path("database/schema.sql").read_text(encoding="utf-8")
    for filename in MIGRATIONS:
        assert f"migrations/{filename}" in schema_entry
    assert "rollback" not in schema_entry.lower() or "never include *_rollback.sql" in schema_entry.lower()

    seed_sql = Path("database/seeds/001_sample_data.sql").read_text(encoding="utf-8")
    assert "password" not in seed_sql.lower()
    assert "secret" not in seed_sql.lower()
    assert "reader_types" in seed_sql and "faculties" in seed_sql and "shelves" in seed_sql


def _exec_sql_file(autocommit_conn, path: Path) -> None:
    """Execute a multi-statement .sql file via raw psycopg (params=None) so PL/pgSQL '%' is not parsed as pyformat."""
    sql = path.read_text(encoding="utf-8")
    raw = autocommit_conn.connection
    driver = getattr(raw, "driver_connection", raw)
    driver.execute(sql)


@pytest.fixture
def core_pg_db():
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL for isolated PostgreSQL schema integration tests")
    schema = "test_core_schema_" + uuid4().hex
    admin = create_engine(url)
    with admin.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    engine = create_engine(url, connect_args={"options": f"-csearch_path={schema},public"})
    try:
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
            for filename in MIGRATIONS:
                _exec_sql_file(connection, Path("database/migrations", filename))
            _exec_sql_file(connection, Path("database/seeds/001_sample_data.sql"))
        with Session(engine) as db:
            yield db
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        admin.dispose()


def test_core_schema_tables_views_constraints_and_rollback(core_pg_db: Session) -> None:
    db = core_pg_db

    tables = {
        row[0]
        for row in db.execute(
            text(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'"
            )
        )
    }
    assert EXPECTED_TABLES.issubset(tables)

    views = {
        row[0]
        for row in db.execute(
            text("SELECT table_name FROM information_schema.views WHERE table_schema = current_schema()")
        )
    }
    assert EXPECTED_VIEWS.issubset(views)

    # 1. Verify fn_next_due_date pushes Sunday (2026-12-20) to Monday (2026-12-21)
    due_sunday = db.execute(
        text("SELECT fn_next_due_date(:start_d, :days, :exp_d)"),
        {"start_d": date(2026, 12, 6), "days": 14, "exp_d": date(2027, 6, 1)},
    ).scalar_one()
    assert due_sunday == date(2026, 12, 21)

    # 2. Setup reader, staff, title, copy
    staff_id = db.execute(
        text("INSERT INTO users (role_id, email, full_name) SELECT id, 'staff@test.local', 'Staff' FROM roles WHERE name='librarian' RETURNING id")
    ).scalar_one()
    reader_user_id = db.execute(
        text("INSERT INTO users (role_id, email, full_name) SELECT id, 'reader@test.local', 'Reader' FROM roles WHERE name='reader' RETURNING id")
    ).scalar_one()
    reader_id = db.execute(
        text(
            "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
            "VALUES (:uid, (SELECT id FROM reader_types WHERE code='student'), "
            "(SELECT id FROM faculties WHERE code='MIM'), 'DG-2026-000001', '23001494', 'active', '2027-12-31') RETURNING id"
        ),
        {"uid": reader_user_id},
    ).scalar_one()
    cat_id = db.execute(text("SELECT id FROM categories WHERE code='CSDL'")).scalar_one()
    shelf_id = db.execute(text("SELECT id FROM shelves WHERE code='B1-11'")).scalar_one()
    title_id = db.execute(
        text(
            "INSERT INTO titles (call_number, title, doc_type, category_id, pub_year) "
            "VALUES ('LV.001', 'Nghiên cứu CSDL', 'thesis', :cat, 2025) RETURNING id"
        ),
        {"cat": cat_id},
    ).scalar_one()
    copy_id = db.execute(
        text(
            "INSERT INTO book_copies (title_id, shelf_id, barcode, price, circulation_type, status) "
            "VALUES (:tid, :sid, 'BC-000001', 100000, 'lend', 'available') RETURNING id"
        ),
        {"tid": title_id, "sid": shelf_id},
    ).scalar_one()
    db.commit()

    # Check v_title_availability & v_title_quality
    avail = db.execute(text("SELECT * FROM v_title_availability WHERE title_id = :tid"), {"tid": title_id}).mappings().one()
    assert avail["total"] == 1 and avail["lend_available"] == 1 and avail["shelves"] == ["B1-11"]

    quality_before = db.execute(text("SELECT * FROM v_title_quality WHERE title_id = :tid"), {"tid": title_id}).mappings().one()
    assert set(quality_before["missing_fields"]) == {"authors", "supervisor", "degree_level"}

    db.execute(
        text(
            "INSERT INTO title_field_flags (title_id, field_name, flag_type, flagged_by) "
            "VALUES (:tid, 'degree_level', 'unknown', :uid)"
        ),
        {"tid": title_id, "uid": staff_id},
    )
    db.commit()
    quality_after = db.execute(text("SELECT * FROM v_title_quality WHERE title_id = :tid"), {"tid": title_id}).mappings().one()
    assert "degree_level" not in quality_after["missing_fields"]

    # 3. Partial unique index prevents active double-borrowing of the same copy
    loan_id = db.execute(
        text("INSERT INTO loans (reader_id, staff_id, loan_type) VALUES (:rid, :sid, 'home') RETURNING id"),
        {"rid": reader_id, "sid": staff_id},
    ).scalar_one()
    now = datetime.now(timezone.utc)
    loan_item_id = db.execute(
        text(
            "INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, status) "
            "VALUES (:lid, :cid, :b, :d, 'borrowed') RETURNING id"
        ),
        {"lid": loan_id, "cid": copy_id, "b": now, "d": now.replace(year=now.year + 1)},
    ).scalar_one()
    db.commit()

    with pytest.raises(IntegrityError):
        db.execute(
            text(
                "INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, status) "
                "VALUES (:lid, :cid, :b, :d, 'borrowed')"
            ),
            {"lid": loan_id, "cid": copy_id, "b": now, "d": now.replace(year=now.year + 1)},
        )
        db.commit()
    db.rollback()

    # 4. Copy lifecycle trigger blocks invalid transitions (e.g. withdrawn -> available)
    db.execute(text("UPDATE book_copies SET status = 'withdrawn' WHERE id = :cid"), {"cid": copy_id})
    db.commit()
    with pytest.raises(DBAPIError):
        db.execute(text("UPDATE book_copies SET status = 'available' WHERE id = :cid"), {"cid": copy_id})
        db.commit()
    db.rollback()

    # 5. Fine trigger syncs partial -> paid, blocks overpayment, and updates v_reader_debt
    assert db.execute(text("SELECT debt_total FROM v_reader_debt WHERE reader_id = :rid"), {"rid": reader_id}).scalar_one() == 0
    fine_id = db.execute(
        text("INSERT INTO fines (reader_id, loan_item_id, type, amount) VALUES (:rid, :liid, 'late', 50000) RETURNING id"),
        {"rid": reader_id, "liid": loan_item_id},
    ).scalar_one()
    db.execute(
        text(
            "INSERT INTO fine_payments (fine_id, kind, amount, method, receipt_no, processed_by) "
            "VALUES (:fid, 'payment', 20000, 'cash', 'PT-001', :sid)"
        ),
        {"fid": fine_id, "sid": staff_id},
    )
    db.commit()
    assert db.execute(text("SELECT status FROM fines WHERE id = :fid"), {"fid": fine_id}).scalar_one() == "partial"
    assert db.execute(text("SELECT debt_total FROM v_reader_debt WHERE reader_id = :rid"), {"rid": reader_id}).scalar_one() == 30000

    with pytest.raises(DBAPIError):
        db.execute(
            text(
                "INSERT INTO fine_payments (fine_id, kind, amount, method, receipt_no, processed_by) "
                "VALUES (:fid, 'payment', 40000, 'cash', 'PT-OVER', :sid)"
            ),
            {"fid": fine_id, "sid": staff_id},
        )
        db.commit()
    db.rollback()

    db.execute(
        text(
            "INSERT INTO fine_payments (fine_id, kind, amount, method, receipt_no, processed_by) "
            "VALUES (:fid, 'payment', 30000, 'cash', 'PT-002', :sid)"
        ),
        {"fid": fine_id, "sid": staff_id},
    )
    db.commit()
    assert db.execute(text("SELECT status FROM fines WHERE id = :fid"), {"fid": fine_id}).scalar_one() == "paid"
    assert db.execute(text("SELECT debt_total FROM v_reader_debt WHERE reader_id = :rid"), {"rid": reader_id}).scalar_one() == 0

    # 5b. Migration 006: debt is computed per fine (waived/refunded fines and their payments are excluded)
    def _fine(amount: int) -> int:
        return db.execute(
            text("INSERT INTO fines (reader_id, loan_item_id, type, amount) VALUES (:rid, :liid, 'late', :amt) RETURNING id"),
            {"rid": reader_id, "liid": loan_item_id, "amt": amount},
        ).scalar_one()

    def _pay(fid: int, kind: str, amount: int, receipt: str) -> None:
        db.execute(
            text(
                "INSERT INTO fine_payments (fine_id, kind, amount, method, receipt_no, processed_by) "
                "VALUES (:fid, :kind, :amt, 'cash', :rc, :sid)"
            ),
            {"fid": fid, "kind": kind, "amt": amount, "rc": receipt, "sid": staff_id},
        )

    waived_fine = _fine(50000)
    _pay(waived_fine, "payment", 40000, "PT-W01")
    db.execute(
        text("UPDATE fines SET status = 'waived', waive_reason = 'Miễn phần còn lại', waived_by = :sid, waived_at = now() WHERE id = :fid"),
        {"fid": waived_fine, "sid": staff_id},
    )
    _fine(60000)
    db.commit()
    assert db.execute(text("SELECT debt_total FROM v_reader_debt WHERE reader_id = :rid"), {"rid": reader_id}).scalar_one() == 60000

    _pay(_fine(20000), "payment", 10000, "PT-P01")
    _pay(fine_id, "refund", 50000, "PT-R01")
    db.commit()
    assert db.execute(text("SELECT status FROM fines WHERE id = :fid"), {"fid": fine_id}).scalar_one() == "refunded"
    debt_row = db.execute(text("SELECT * FROM v_reader_debt WHERE reader_id = :rid"), {"rid": reader_id}).mappings().one()
    assert (debt_row["total_charged"], debt_row["total_paid"], debt_row["total_refunded"], debt_row["debt_total"]) == (
        130000,
        100000,
        50000,
        70000,
    )

    # 6. Verify migration 005 constraints (pending allows null card/type/faculty, active rejects nulls) & rollback
    pending_uid = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name) "
            "SELECT id, 'pending@test.local', 'Pending Reader' FROM roles WHERE name='reader' RETURNING id"
        )
    ).scalar_one()
    db.execute(
        text("INSERT INTO readers (user_id, student_code, status) VALUES (:uid, '23009999', 'pending')"),
        {"uid": pending_uid},
    )
    db.commit()

    with pytest.raises(IntegrityError):
        db.execute(text("UPDATE readers SET status = 'active' WHERE user_id = :uid"), {"uid": pending_uid})
        db.commit()
    db.rollback()

    # Case-insensitive email uniqueness (users_email_lower_idx)
    with pytest.raises(IntegrityError):
        db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name) "
                "SELECT id, 'PENDING@test.local', 'Dup Email' FROM roles WHERE name='reader'"
            )
        )
        db.commit()
    db.rollback()

    # Remove pending null-card row before testing 005 -> 004 rollback reversibility
    db.execute(text("DELETE FROM readers WHERE user_id = :uid"), {"uid": pending_uid})
    db.execute(text("DELETE FROM users WHERE id = :uid"), {"uid": pending_uid})
    db.commit()

    engine = db.get_bind()
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        _exec_sql_file(conn, Path("database/migrations/006_reader_debt_per_fine_rollback.sql"))
    # Rolling back 006 restores the 004 formula (payments of waived/refunded fines are subtracted again)
    assert db.execute(text("SELECT debt_total FROM v_reader_debt WHERE reader_id = :rid"), {"rid": reader_id}).scalar_one() == 30000
    assert db.execute(text("SELECT count(*) FROM schema_migrations WHERE version = '006'")).scalar_one() == 0
    db.commit()
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        _exec_sql_file(conn, Path("database/migrations/006_reader_debt_per_fine.sql"))
    assert db.execute(text("SELECT debt_total FROM v_reader_debt WHERE reader_id = :rid"), {"rid": reader_id}).scalar_one() == 70000
    db.commit()
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        _exec_sql_file(conn, Path("database/migrations/006_reader_debt_per_fine_rollback.sql"))
        _exec_sql_file(conn, Path("database/migrations/005_pending_reader_nullable_card_rollback.sql"))
        _exec_sql_file(conn, Path("database/migrations/004_core_library_schema_rollback.sql"))
    assert db.execute(text("SELECT count(*) FROM schema_migrations WHERE version IN ('004', '005', '006')")).scalar_one() == 0
    db.commit()
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        _exec_sql_file(conn, Path("database/migrations/004_core_library_schema.sql"))
        _exec_sql_file(conn, Path("database/migrations/005_pending_reader_nullable_card.sql"))
        _exec_sql_file(conn, Path("database/migrations/006_reader_debt_per_fine.sql"))
    assert db.execute(text("SELECT count(*) FROM schema_migrations WHERE version IN ('004', '005', '006')")).scalar_one() == 3
