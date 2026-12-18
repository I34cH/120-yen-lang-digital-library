"""Create a local development account (admin / librarian / active reader) without hardcoding passwords.

Usage (PowerShell):
  $env:DEV_USER_PASSWORD = "<min-8-chars>"
  backend\\.venv\\Scripts\\python.exe -m database.scripts.create_dev_user ^
      --role admin --email admin@library.local --full-name "Admin Local" --password-env DEV_USER_PASSWORD
"""
import argparse
import getpass
import os
import sys
from datetime import date, timedelta

from sqlalchemy import text

from backend.app.core.database import SessionLocal
from backend.app.core.security import hash_password


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--role", choices=("admin", "librarian", "reader"), required=True)
    parser.add_argument("--email", required=True)
    parser.add_argument("--full-name", required=True)
    parser.add_argument("--password-env", help="Environment variable holding the account password")
    parser.add_argument("--student-code", help="Required when --role=reader")
    parser.add_argument("--card-no", help="Optional card number when --role=reader (defaults to DG-DEV-<student_code>)")
    parser.add_argument("--reader-type", default="student", help="reader_types.code for reader accounts")
    parser.add_argument("--faculty", default="MIM", help="faculties.code for reader accounts")
    args = parser.parse_args()

    password = os.getenv(args.password_env) if args.password_env else getpass.getpass("Password (>= 8 chars): ")
    if not password or len(password) < 8 or not password.strip():
        sys.exit("Password must be at least 8 non-blank characters.")

    if args.role == "reader" and not args.student_code:
        sys.exit("--student-code is required when --role=reader.")

    email = args.email.strip().lower()
    hashed = hash_password(password)

    with SessionLocal() as db:
        existing = db.execute(text("SELECT id FROM users WHERE lower(email) = :email"), {"email": email}).scalar_one_or_none()
        if existing is not None:
            sys.exit(f"User already exists with email {email} (id={existing}).")

        user_id = db.execute(
            text(
                "INSERT INTO users (role_id, email, full_name, password_hash, is_active, must_change_password) "
                "SELECT id, :email, :full_name, :password_hash, TRUE, FALSE FROM roles WHERE name = :role "
                "RETURNING id"
            ),
            {"email": email, "full_name": args.full_name.strip(), "password_hash": hashed, "role": args.role},
        ).scalar_one()

        if args.role == "reader":
            card_no = args.card_no or f"DG-DEV-{args.student_code.strip()}"
            expiry = date.today() + timedelta(days=365)
            reader_id = db.execute(
                text(
                    "INSERT INTO readers (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry) "
                    "VALUES (:uid, (SELECT id FROM reader_types WHERE code = :rt), "
                    "(SELECT id FROM faculties WHERE code = :fac), :card_no, :student_code, 'active', :expiry) "
                    "RETURNING id"
                ),
                {
                    "uid": user_id,
                    "rt": args.reader_type,
                    "fac": args.faculty,
                    "card_no": card_no,
                    "student_code": args.student_code.strip(),
                    "expiry": expiry,
                },
            ).scalar_one()
            db.execute(
                text(
                    "INSERT INTO reader_status_history (reader_id, from_status, to_status, action, reason, changed_by) "
                    "VALUES (:rid, NULL, 'active', 'approve', 'Local dev bootstrap', :uid)"
                ),
                {"rid": reader_id, "uid": user_id},
            )

        db.commit()
        print(f"Created {args.role} user id={user_id} email={email}")


if __name__ == "__main__":
    main()
