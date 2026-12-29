from datetime import datetime

from sqlalchemy import text
from sqlalchemy.orm import Session

PROFILE_SELECT = """
SELECT
    u.id,
    u.email,
    u.full_name,
    u.is_active,
    u.must_change_password,
    u.password_hash,
    u.failed_login_attempts,
    u.locked_until,
    r.name AS role,
    rd.id AS reader_id,
    rd.status AS reader_status,
    rd.locked_until AS reader_locked_until,
    rd.student_code,
    rd.card_no,
    rd.card_expiry,
    CASE
        WHEN rd.card_expiry IS NOT NULL AND rd.card_expiry < CURRENT_DATE THEN TRUE
        ELSE FALSE
    END AS is_expired
FROM users u
JOIN roles r ON r.id = u.role_id
LEFT JOIN readers rd ON rd.user_id = u.id
"""


def get_user_profile_by_id(db: Session, user_id: int) -> dict | None:
    row = db.execute(
        text(f"{PROFILE_SELECT} WHERE u.id = :user_id"),
        {"user_id": user_id},
    ).mappings().first()
    return dict(row) if row else None


def get_user_for_password_change(db: Session, user_id: int) -> dict | None:
    row = db.execute(
        text(
            "SELECT id, password_hash, is_active FROM users WHERE id = :user_id FOR UPDATE"
        ),
        {"user_id": user_id},
    ).mappings().first()
    return dict(row) if row else None


def find_user_for_login_locked(db: Session, identifier: str) -> dict | None:
    # Lock only the non-nullable users row so concurrent brute-force attempts serialize cleanly.
    row = db.execute(
        text(
            f"{PROFILE_SELECT} "
            "WHERE lower(u.email) = lower(:identifier) OR rd.student_code = :identifier "
            "ORDER BY CASE WHEN lower(u.email) = lower(:identifier) THEN 0 ELSE 1 END, u.id "
            "LIMIT 1 "
            "FOR UPDATE OF u"
        ),
        {"identifier": identifier},
    ).mappings().first()
    return dict(row) if row else None


def email_or_student_code_exists(db: Session, email: str, student_code: str) -> bool:
    row = db.execute(
        text(
            "SELECT 1 FROM users WHERE lower(email) = lower(:email) "
            "UNION ALL "
            "SELECT 1 FROM readers WHERE student_code = :student_code "
            "LIMIT 1"
        ),
        {"email": email, "student_code": student_code},
    ).first()
    return row is not None


def insert_pending_reader_account(
    db: Session,
    *,
    email: str,
    full_name: str,
    password_hash: str,
    student_code: str,
) -> int:
    user_id = db.execute(
        text(
            "INSERT INTO users (role_id, email, full_name, password_hash, is_active, must_change_password) "
            "SELECT id, :email, :full_name, :password_hash, TRUE, FALSE FROM roles WHERE name = 'reader' "
            "RETURNING id"
        ),
        {
            "email": email,
            "full_name": full_name,
            "password_hash": password_hash,
        },
    ).scalar_one()

    reader_id = db.execute(
        text(
            "INSERT INTO readers (user_id, student_code, status) "
            "VALUES (:user_id, :student_code, 'pending') "
            "RETURNING id"
        ),
        {"user_id": user_id, "student_code": student_code},
    ).scalar_one()

    db.execute(
        text(
            "INSERT INTO reader_status_history (reader_id, from_status, to_status, action, reason, changed_by) "
            "VALUES (:reader_id, NULL, 'pending', 'register', 'Self-registration via web', :changed_by)"
        ),
        {"reader_id": reader_id, "changed_by": user_id},
    )
    return user_id


def update_login_failure(
    db: Session,
    user_id: int,
    *,
    failed_attempts: int,
    locked_until: datetime | None,
) -> None:
    db.execute(
        text(
            "UPDATE users "
            "SET failed_login_attempts = :attempts, locked_until = :locked_until "
            "WHERE id = :user_id"
        ),
        {
            "user_id": user_id,
            "attempts": failed_attempts,
            "locked_until": locked_until,
        },
    )


def reset_login_failures(db: Session, user_id: int) -> None:
    db.execute(
        text(
            "UPDATE users SET failed_login_attempts = 0, locked_until = NULL "
            "WHERE id = :user_id AND (failed_login_attempts <> 0 OR locked_until IS NOT NULL)"
        ),
        {"user_id": user_id},
    )


def update_password_hash(db: Session, user_id: int, password_hash: str) -> None:
    db.execute(
        text(
            "UPDATE users SET password_hash = :password_hash, must_change_password = FALSE "
            "WHERE id = :user_id"
        ),
        {"user_id": user_id, "password_hash": password_hash},
    )
