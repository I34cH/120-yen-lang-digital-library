from datetime import date, datetime, timezone
import re

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.security import MAX_BCRYPT_BYTES, hash_password
from backend.app.modules.admin import repository
from backend.app.modules.admin.schemas import (
    AuditLogItemOut,
    AuditLogListResponse,
    CreateStaffRequest,
    DuplicateListResponse,
    DuplicatePairOut,
    MergeDuplicatesRequest,
    MergeDuplicatesResponse,
    ReaderTypeListResponse,
    ReaderTypePolicyOut,
    StaffItemOut,
    StaffListResponse,
    UpdateReaderTypeRequest,
)

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _to_policy_out(r: dict) -> ReaderTypePolicyOut:
    return ReaderTypePolicyOut(
        id=r["id"],
        code=r["code"],
        name=r["name"],
        max_items=int(r["max_items"]),
        loan_days=int(r["loan_days"]),
        max_renewals=int(r["max_renewals"]),
        renew_days=int(r["renew_days"]),
        max_reservations=int(r["max_reservations"]),
        hold_days=int(r["hold_days"]),
        fine_per_day=float(r["fine_per_day"]),
        lost_fee=float(r["lost_fee"]),
        card_fee=float(r["card_fee"]),
        max_debt=float(r["max_debt"]),
        updated_at=r["updated_at"],
    )


def list_staff(db: Session) -> StaffListResponse:
    rows = repository.list_staff(db)
    return StaffListResponse(items=[StaffItemOut(**r) for r in rows])


def create_staff(db: Session, payload: CreateStaffRequest) -> StaffItemOut:
    full_name = payload.full_name.strip()
    email = payload.email.strip().lower()
    if not full_name:
        raise HTTPException(422, "Họ tên nhân viên không được để trống.")
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Email nhân viên không hợp lệ.")
    if len(payload.password.encode("utf-8")) > MAX_BCRYPT_BYTES:
        raise HTTPException(422, "Mật khẩu không được vượt quá 72 byte UTF-8.")

    pw_hash = hash_password(payload.password)
    try:
        user_id = int(
            db.execute(
                text(
                    """
                    INSERT INTO users (role_id, email, full_name, password_hash, must_change_password, is_active)
                    SELECT id, :email, :full_name, :pw_hash, TRUE, TRUE
                    FROM roles WHERE name = :role
                    RETURNING id
                    """
                ),
                {"email": email, "full_name": full_name, "pw_hash": pw_hash, "role": payload.role},
            ).scalar_one()
        )
        db.commit()
        created = repository.get_staff_by_id(db, user_id)
        assert created is not None
        return StaffItemOut(**created)
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Email nhân viên đã tồn tại trong hệ thống.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def update_staff_status(
    db: Session,
    staff_id: int,
    *,
    is_active: bool,
    current_admin_id: int,
) -> StaffItemOut:
    if staff_id == current_admin_id and not is_active:
        raise HTTPException(409, "Admin không thể tự khoá tài khoản của chính mình.")

    try:
        # Lock active admins first in deterministic order so two concurrent locks cannot leave 0 active admins.
        active_admin_ids = repository.lock_active_admin_ids(db)
        target = repository.get_staff_by_id(db, staff_id, for_update=True)
        if target is None:
            raise HTTPException(404, "Không tìm thấy tài khoản nhân viên.")

        if not is_active and target["role"] == "admin" and target["is_active"]:
            if len(active_admin_ids) <= 1:
                raise HTTPException(409, "Không thể khoá tài khoản Admin hoạt động cuối cùng của hệ thống.")

        db.execute(
            text("UPDATE users SET is_active = :active WHERE id = :id"),
            {"active": is_active, "id": staff_id},
        )
        db.commit()
        updated = repository.get_staff_by_id(db, staff_id)
        assert updated is not None
        return StaffItemOut(**updated)
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def list_reader_types(db: Session) -> ReaderTypeListResponse:
    rows = repository.list_reader_types(db)
    return ReaderTypeListResponse(items=[_to_policy_out(r) for r in rows])


def update_reader_type(db: Session, type_id: int, payload: UpdateReaderTypeRequest) -> ReaderTypePolicyOut:
    try:
        existing = repository.get_reader_type_by_id(db, type_id)
        if existing is None:
            raise HTTPException(404, "Không tìm thấy loại bạn đọc.")

        card_fee_val = payload.card_fee if payload.card_fee is not None else existing["card_fee"]
        now_utc = datetime.now(timezone.utc)
        db.execute(
            text(
                """
                UPDATE reader_types
                SET max_items = :max_items,
                    loan_days = :loan_days,
                    max_renewals = :max_renewals,
                    renew_days = :renew_days,
                    max_reservations = :max_reservations,
                    hold_days = :hold_days,
                    fine_per_day = :fine_per_day,
                    lost_fee = :lost_fee,
                    card_fee = :card_fee,
                    max_debt = :max_debt,
                    updated_at = :now_utc
                WHERE id = :id
                """
            ),
            {
                "max_items": payload.max_items,
                "loan_days": payload.loan_days,
                "max_renewals": payload.max_renewals,
                "renew_days": payload.renew_days,
                "max_reservations": payload.max_reservations,
                "hold_days": payload.hold_days,
                "fine_per_day": payload.fine_per_day,
                "lost_fee": payload.lost_fee,
                "card_fee": card_fee_val,
                "max_debt": payload.max_debt,
                "now_utc": now_utc,
                "id": type_id,
            },
        )
        db.commit()
        updated = repository.get_reader_type_by_id(db, type_id)
        assert updated is not None
        return _to_policy_out(updated)
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def list_audit_logs(
    db: Session,
    *,
    q: str | None = None,
    source_table: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> AuditLogListResponse:
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(422, "Ngày bắt đầu không được lớn hơn ngày kết thúc.")
    rows = repository.list_audit_logs(
        db,
        q=q,
        source_table=source_table,
        date_from=date_from,
        date_to=date_to,
    )
    return AuditLogListResponse(items=[AuditLogItemOut(**r) for r in rows])


def list_duplicates(db: Session, *, entity: str) -> DuplicateListResponse:
    rows = repository.list_duplicate_pairs(db, entity)
    return DuplicateListResponse(
        items=[
            DuplicatePairOut(
                source_id=int(r["source_id"]),
                source_name=r["source_name"],
                source_count=int(r["source_count"]),
                target_id=int(r["target_id"]),
                target_name=r["target_name"],
                target_count=int(r["target_count"]),
                similarity=float(r["similarity"]),
                overlap_count=int(r["overlap_count"]),
                sample_titles=list(r["sample_titles"] or []),
            )
            for r in rows
        ]
    )


def merge_duplicates(
    db: Session,
    payload: MergeDuplicatesRequest,
    *,
    admin_id: int,
) -> MergeDuplicatesResponse:
    """Spec M4c: atomic duplicate merge locking both entities in deterministic id ASC order."""
    if payload.source_id == payload.target_id:
        raise HTTPException(422, "Không thể gộp một bản ghi với chính nó.")

    entity = payload.entity
    ids_sorted = sorted([payload.source_id, payload.target_id])
    table_cfg = {
        "authors": ("authors", "full_name", "author"),
        "publishers": ("publishers", "name", "publisher"),
        "categories": ("categories", "name", "category"),
    }
    table, name_col, audit_entity = table_cfg[entity]

    try:
        locked = db.execute(
            text(f"SELECT id, {name_col} AS name FROM {table} WHERE id = ANY(:ids) ORDER BY id ASC FOR UPDATE"),
            {"ids": ids_sorted},
        ).mappings().all()
        by_id = {int(r["id"]): r["name"] for r in locked}
        if payload.source_id not in by_id or payload.target_id not in by_id:
            raise HTTPException(404, "Không tìm thấy bản ghi nguồn hoặc bản ghi đích để gộp.")

        source_name = by_id[payload.source_id]
        target_name = by_id[payload.target_id]
        deduplicated_rows = 0

        if entity == "authors":
            # Drop rows that would violate PK (title_id, author_id, role) after reassigning source -> target.
            del_overlap = db.execute(
                text(
                    """
                    DELETE FROM title_contributors src
                    WHERE src.author_id = :src_id
                      AND EXISTS (
                          SELECT 1 FROM title_contributors tgt
                          WHERE tgt.title_id = src.title_id
                            AND tgt.author_id = :tgt_id
                            AND tgt.role = src.role
                      )
                    """
                ),
                {"src_id": payload.source_id, "tgt_id": payload.target_id},
            )
            deduplicated_rows = int(del_overlap.rowcount or 0)
            upd = db.execute(
                text("UPDATE title_contributors SET author_id = :tgt_id WHERE author_id = :src_id"),
                {"tgt_id": payload.target_id, "src_id": payload.source_id},
            )
            merged_references = int(upd.rowcount or 0)
        elif entity == "publishers":
            upd = db.execute(
                text("UPDATE titles SET publisher_id = :tgt_id WHERE publisher_id = :src_id"),
                {"tgt_id": payload.target_id, "src_id": payload.source_id},
            )
            merged_references = int(upd.rowcount or 0)
        else:
            upd = db.execute(
                text("UPDATE titles SET category_id = :tgt_id WHERE category_id = :src_id"),
                {"tgt_id": payload.target_id, "src_id": payload.source_id},
            )
            merged_references = int(upd.rowcount or 0)

        db.execute(text(f"DELETE FROM {table} WHERE id = :src_id"), {"src_id": payload.source_id})
        db.execute(
            text(
                """
                INSERT INTO catalog_edits (title_id, entity_type, entity_id, field_name, old_value, new_value, edited_by)
                VALUES (NULL, :etype, :eid, 'merge', :old_v, :new_v, :actor)
                """
            ),
            {
                "etype": audit_entity,
                "eid": payload.target_id,
                "old_v": f"#{payload.source_id} {source_name}",
                "new_v": f"#{payload.target_id} {target_name}",
                "actor": admin_id,
            },
        )
        db.commit()
        return MergeDuplicatesResponse(
            merged_references=merged_references,
            deduplicated_rows=deduplicated_rows,
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Không thể gộp trùng do xung đột ràng buộc dữ liệu.") from exc
    except Exception:
        db.rollback()
        raise
