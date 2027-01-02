import calendar
from datetime import date, datetime, timezone
from decimal import Decimal
import re
import secrets

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.security import hash_password
from backend.app.modules.readers import repository
from backend.app.modules.readers.repository import VN_TZ
from backend.app.modules.readers.schemas import (
    ApproveReaderRequest,
    BehaviorCategoryOut,
    CardActionResponse,
    CreateReaderRequest,
    CreateReaderResponse,
    LockCardRequest,
    ReaderBehaviorOut,
    ReaderFineOut,
    ReaderListItemOut,
    ReaderListResponse,
    ReaderLoanOut,
    ReaderProfileResponse,
    ReaderReservationOut,
    ReaderStatusHistoryOut,
    ReissueCardRequest,
    RenewCardRequest,
    ResetPasswordResponse,
)

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _add_months(base: date, months: int) -> date:
    month_idx = (base.month - 1) + months
    year = base.year + month_idx // 12
    month = (month_idx % 12) + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(base.day, last_day))


CARD_NO_RETRY_ATTEMPTS = 5


def _generate_card_no(today_vn: date) -> str:
    return f"DG-{today_vn.year}-{secrets.token_hex(4).upper()}"


def _is_card_no_unique_violation(exc: IntegrityError) -> bool:
    orig = exc.orig
    if getattr(orig, "sqlstate", None) != "23505":
        return False
    diag = getattr(orig, "diag", None)
    constraint = getattr(diag, "constraint_name", None) or ""
    if constraint == "readers_card_no_key":
        return True
    return "readers_card_no_key" in str(orig)


def _generate_temp_password() -> str:
    return secrets.token_urlsafe(9)


def list_readers(
    db: Session,
    *,
    q: str | None = None,
    status: str | None = None,
    faculty: str | None = None,
) -> ReaderListResponse:
    if repository.auto_unlock_expired_readers(db) > 0:
        db.commit()
    today_vn = datetime.now(timezone.utc).astimezone(VN_TZ).date()
    rows = repository.list_readers(db, q=q, status=status, faculty=faculty)
    return ReaderListResponse(
        items=[
            ReaderListItemOut(
                id=r["id"],
                user_id=r["user_id"],
                full_name=r["full_name"],
                email=r["email"],
                student_code=r["student_code"],
                card_no=r["card_no"],
                status=r["status"],
                reader_type_id=r["reader_type_id"],
                reader_type=r["reader_type"],
                faculty_id=r["faculty_id"],
                faculty_name=r["faculty_name"],
                card_expiry=r["card_expiry"],
                is_expired=(r["card_expiry"] is not None and r["card_expiry"] < today_vn),
                locked_until=r["locked_until"],
                active_loans_count=r["active_loans_count"],
                total_debt=float(r["total_debt"]),
                created_at=r["created_at"],
            )
            for r in rows
        ]
    )


def get_reader_profile(db: Session, reader_id: int) -> ReaderProfileResponse:
    if repository.auto_unlock_expired_readers(db, reader_id=reader_id) > 0:
        db.commit()
    reader = repository.get_reader_by_id(db, reader_id, for_update=False)
    if reader is None:
        raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc.")

    now_utc = datetime.now(timezone.utc)
    today_vn = now_utc.astimezone(VN_TZ).date()
    debt_total = repository.get_reader_debt_total(db, reader_id)
    details = repository.get_reader_profile_details(db, reader_id, now_utc)

    return ReaderProfileResponse(
        id=reader["id"],
        user_id=reader["user_id"],
        full_name=reader["full_name"],
        email=reader["email"],
        student_code=reader["student_code"],
        card_no=reader["card_no"],
        status=reader["status"],
        reader_type_id=reader["reader_type_id"],
        reader_type=reader["reader_type"],
        faculty_id=reader["faculty_id"],
        faculty_name=reader["faculty_name"],
        card_expiry=reader["card_expiry"],
        is_expired=(reader["card_expiry"] is not None and reader["card_expiry"] < today_vn),
        locked_until=reader["locked_until"],
        total_debt=float(debt_total),
        active_loans=[ReaderLoanOut(**item) for item in details["active_loans"]],
        loan_history=[ReaderLoanOut(**item) for item in details["loan_history"]],
        fines=[
            ReaderFineOut(
                id=f["id"],
                type=f["type"],
                amount=float(f["amount"]),
                paid_amount=float(f["paid_amount"]),
                remaining_amount=float(f["remaining_amount"]),
                status=f["status"],
                waive_reason=f["waive_reason"],
                created_at=f["created_at"],
            )
            for f in details["fines"]
        ],
        reservations=[ReaderReservationOut(**r) for r in details["reservations"]],
        status_history=[ReaderStatusHistoryOut(**h) for h in details["status_history"]],
        behavior=ReaderBehaviorOut(
            top_categories=[BehaviorCategoryOut(**c) for c in details["behavior"]["top_categories"]],
            late_count=details["behavior"]["late_count"],
            avg_late_days=details["behavior"]["avg_late_days"],
            total_fines=details["behavior"]["total_fines"],
        ),
    )


def create_desk_reader(db: Session, payload: CreateReaderRequest, *, staff_id: int) -> CreateReaderResponse:
    email = payload.email.strip().lower()
    student_code = payload.student_code.strip()
    full_name = payload.full_name.strip()
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Địa chỉ email không hợp lệ.")
    if not student_code or not full_name:
        raise HTTPException(422, "Mã sinh viên và họ tên không được để trống.")

    rt = repository.resolve_reader_type(
        db, reader_type_id=payload.reader_type_id, reader_type=payload.reader_type
    )
    if rt is None:
        raise HTTPException(422, "Loại bạn đọc không hợp lệ.")

    fac = repository.resolve_faculty(db, faculty_id=payload.faculty_id, faculty=payload.faculty)
    if fac is None:
        raise HTTPException(422, "Không tìm thấy khoa phù hợp.")

    today_vn = datetime.now(timezone.utc).astimezone(VN_TZ).date()
    if payload.card_expiry is not None and payload.card_expiry < today_vn:
        raise HTTPException(422, "Ngày hết hạn thẻ không được nằm trong quá khứ.")

    temp_password = _generate_temp_password()
    pw_hash = hash_password(temp_password)

    try:
        user_id = int(
            db.execute(
                text(
                    """
                    INSERT INTO users (role_id, email, full_name, password_hash, must_change_password, is_active)
                    SELECT id, :email, :full_name, :pw_hash, TRUE, TRUE
                    FROM roles WHERE name = 'reader'
                    RETURNING id
                    """
                ),
                {"email": email, "full_name": full_name, "pw_hash": pw_hash},
            ).scalar_one()
        )
        reader_id: int | None = None
        card_no = ""
        for attempt in range(CARD_NO_RETRY_ATTEMPTS):
            card_no = _generate_card_no(today_vn)
            try:
                with db.begin_nested():
                    reader_id = int(
                        db.execute(
                            text(
                                """
                                INSERT INTO readers
                                    (user_id, reader_type_id, faculty_id, card_no, student_code, status, card_expiry)
                                VALUES (:uid, :rt_id, :fac_id, :card_no, :sc, 'active', :expiry)
                                RETURNING id
                                """
                            ),
                            {
                                "uid": user_id,
                                "rt_id": rt["id"],
                                "fac_id": fac["id"],
                                "card_no": card_no,
                                "sc": student_code,
                                "expiry": payload.card_expiry,
                            },
                        ).scalar_one()
                    )
                break
            except IntegrityError as exc:
                if _is_card_no_unique_violation(exc) and attempt < CARD_NO_RETRY_ATTEMPTS - 1:
                    continue
                raise
        assert reader_id is not None
        repository.insert_reader_status_history(
            db,
            reader_id=reader_id,
            from_status=None,
            to_status="active",
            action="register",
            reason="Tạo hồ sơ bạn đọc trực tiếp tại quầy",
            new_card_no=card_no,
            changed_by=staff_id,
        )
        db.commit()
        return CreateReaderResponse(
            id=reader_id,
            user_id=user_id,
            full_name=full_name,
            email=email,
            student_code=student_code,
            card_no=card_no,
            status="active",
            reader_type_id=int(rt["id"]),
            reader_type=rt["code"],
            faculty_id=int(fac["id"]),
            faculty_name=fac["name"],
            card_expiry=payload.card_expiry,
            temp_password=temp_password,
        )
    except IntegrityError as exc:
        db.rollback()
        if _is_card_no_unique_violation(exc):
            raise HTTPException(409, "Không thể cấp mã thẻ duy nhất, vui lòng thử lại.") from exc
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Email hoặc mã sinh viên đã tồn tại trong hệ thống.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def approve_reader(db: Session, reader_id: int, payload: ApproveReaderRequest, *, staff_id: int) -> CardActionResponse:
    today_vn = datetime.now(timezone.utc).astimezone(VN_TZ).date()
    if payload.card_expiry is not None and payload.card_expiry < today_vn:
        raise HTTPException(422, "Ngày hết hạn thẻ không được nằm trong quá khứ.")

    try:
        reader = repository.get_reader_by_id(db, reader_id, for_update=True)
        if reader is None:
            raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc.")
        if reader["status"] != "pending":
            raise HTTPException(409, f"Chỉ có thể duyệt hồ sơ đang chờ duyệt (hiện tại: '{reader['status']}').")

        rt = repository.resolve_reader_type(
            db, reader_type_id=payload.reader_type_id, reader_type=payload.reader_type
        )
        if rt is None:
            raise HTTPException(422, "Loại bạn đọc không hợp lệ.")

        fac = repository.resolve_faculty(
            db,
            faculty_id=payload.faculty_id,
            faculty=payload.faculty,
            fallback_faculty_id=reader["faculty_id"],
        )
        if fac is None:
            raise HTTPException(422, "Không tìm thấy khoa phù hợp.")

        card_no = ""
        for attempt in range(CARD_NO_RETRY_ATTEMPTS):
            card_no = reader["card_no"] if (reader["card_no"] and attempt == 0) else _generate_card_no(today_vn)
            try:
                with db.begin_nested():
                    db.execute(
                        text(
                            """
                            UPDATE readers
                            SET status = 'active',
                                reader_type_id = :rt_id,
                                faculty_id = :fac_id,
                                card_no = :card_no,
                                card_expiry = :expiry
                            WHERE id = :rid
                            """
                        ),
                        {
                            "rt_id": rt["id"],
                            "fac_id": fac["id"],
                            "card_no": card_no,
                            "expiry": payload.card_expiry,
                            "rid": reader_id,
                        },
                    )
                break
            except IntegrityError as exc:
                if _is_card_no_unique_violation(exc) and attempt < CARD_NO_RETRY_ATTEMPTS - 1:
                    continue
                raise
        repository.insert_reader_status_history(
            db,
            reader_id=reader_id,
            from_status="pending",
            to_status="active",
            action="approve",
            reason="Duyệt hồ sơ và kích hoạt thẻ tại quầy",
            new_card_no=card_no,
            changed_by=staff_id,
        )
        db.commit()
        return CardActionResponse(
            id=reader_id,
            status="active",
            card_no=card_no,
            card_expiry=payload.card_expiry,
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if _is_card_no_unique_violation(exc):
            raise HTTPException(409, "Không thể cấp mã thẻ duy nhất, vui lòng thử lại.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def renew_card(db: Session, reader_id: int, payload: RenewCardRequest, *, staff_id: int) -> CardActionResponse:
    try:
        repository.auto_unlock_expired_readers(db, reader_id=reader_id)
        reader = repository.get_reader_by_id(db, reader_id, for_update=True)
        if reader is None:
            raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc.")
        if reader["status"] != "active":
            raise HTTPException(409, f"Chỉ có thể gia hạn thẻ đang hoạt động (hiện tại: '{reader['status']}').")

        today_vn = datetime.now(timezone.utc).astimezone(VN_TZ).date()
        if payload.card_expiry is not None:
            if payload.card_expiry < today_vn:
                raise HTTPException(422, "Ngày hết hạn mới không được nằm trong quá khứ.")
            new_expiry = payload.card_expiry
        else:
            months = payload.extend_months or 12
            base = reader["card_expiry"] if (reader["card_expiry"] and reader["card_expiry"] > today_vn) else today_vn
            new_expiry = _add_months(base, months)

        db.execute(
            text("UPDATE readers SET card_expiry = :exp WHERE id = :rid"),
            {"exp": new_expiry, "rid": reader_id},
        )
        repository.insert_reader_status_history(
            db,
            reader_id=reader_id,
            from_status="active",
            to_status="active",
            action="renew_card",
            reason=f"Gia hạn thẻ đến ngày {new_expiry.strftime('%d/%m/%Y')}",
            old_card_no=reader["card_no"],
            new_card_no=reader["card_no"],
            changed_by=staff_id,
        )
        db.commit()
        return CardActionResponse(
            id=reader_id,
            status="active",
            card_no=reader["card_no"],
            card_expiry=new_expiry,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def lock_card(db: Session, reader_id: int, payload: LockCardRequest, *, staff_id: int) -> CardActionResponse:
    reason = payload.reason.strip()
    if not reason:
        raise HTTPException(422, "Vui lòng nhập lý do khoá thẻ.")

    now_utc = datetime.now(timezone.utc)
    locked_until_dt: datetime | None = None
    if isinstance(payload.locked_until, datetime):
        locked_until_dt = (
            payload.locked_until.replace(tzinfo=VN_TZ)
            if payload.locked_until.tzinfo is None
            else payload.locked_until.astimezone(timezone.utc)
        )
    elif isinstance(payload.locked_until, date):
        locked_until_dt = datetime(
            payload.locked_until.year,
            payload.locked_until.month,
            payload.locked_until.day,
            23,
            59,
            59,
            tzinfo=VN_TZ,
        )

    if locked_until_dt is not None and locked_until_dt <= now_utc:
        raise HTTPException(422, "Thời hạn khoá thẻ phải lớn hơn thời điểm hiện tại.")

    try:
        repository.auto_unlock_expired_readers(db, reader_id=reader_id)
        reader = repository.get_reader_by_id(db, reader_id, for_update=True, no_key=True)
        if reader is None:
            raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc.")
        if reader["status"] != "active":
            raise HTTPException(409, f"Chỉ có thể khoá thẻ đang hoạt động (hiện tại: '{reader['status']}').")

        db.execute(
            text("UPDATE readers SET status = 'locked', locked_until = :lu WHERE id = :rid"),
            {"lu": locked_until_dt, "rid": reader_id},
        )
        cancelled_holds = repository.cancel_active_reservations_for_reader(
            db,
            reader_id=reader_id,
            actor_id=staff_id,
            reason_prefix="khoá thẻ bạn đọc",
            now_utc=now_utc,
        )
        if cancelled_holds is None:
            raise HTTPException(409, "Phiếu giữ chỗ của bạn đọc đang thay đổi, vui lòng thử lại.")
        repository.insert_reader_status_history(
            db,
            reader_id=reader_id,
            from_status="active",
            to_status="locked",
            action="lock",
            reason=reason,
            old_card_no=reader["card_no"],
            new_card_no=reader["card_no"],
            changed_by=staff_id,
        )
        db.commit()
        return CardActionResponse(
            id=reader_id,
            status="locked",
            card_no=reader["card_no"],
            card_expiry=reader["card_expiry"],
            locked_until=locked_until_dt,
            cancelled_reservations=cancelled_holds,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def unlock_card(db: Session, reader_id: int, *, staff_id: int) -> CardActionResponse:
    try:
        auto_unlocked = repository.auto_unlock_expired_readers(db, reader_id=reader_id)
        reader = repository.get_reader_by_id(db, reader_id, for_update=True)
        if reader is None:
            raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc.")
        if auto_unlocked > 0:
            db.commit()
            return CardActionResponse(
                id=reader_id,
                status="active",
                card_no=reader["card_no"],
                card_expiry=reader["card_expiry"],
                locked_until=None,
            )
        if reader["status"] != "locked":
            raise HTTPException(409, f"Chỉ có thể mở khoá thẻ đang bị khoá (hiện tại: '{reader['status']}').")

        db.execute(
            text("UPDATE readers SET status = 'active', locked_until = NULL WHERE id = :rid"),
            {"rid": reader_id},
        )
        repository.insert_reader_status_history(
            db,
            reader_id=reader_id,
            from_status="locked",
            to_status="active",
            action="unlock",
            reason="Mở khoá thẻ bạn đọc tại quầy",
            old_card_no=reader["card_no"],
            new_card_no=reader["card_no"],
            changed_by=staff_id,
        )
        db.commit()
        return CardActionResponse(
            id=reader_id,
            status="active",
            card_no=reader["card_no"],
            card_expiry=reader["card_expiry"],
            locked_until=None,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def reissue_card(db: Session, reader_id: int, payload: ReissueCardRequest, *, staff_id: int) -> CardActionResponse:
    try:
        repository.auto_unlock_expired_readers(db, reader_id=reader_id)
        reader = repository.get_reader_by_id(db, reader_id, for_update=True)
        if reader is None:
            raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc.")
        if reader["status"] != "active":
            raise HTTPException(409, f"Chỉ có thể cấp lại thẻ cho bạn đọc đang hoạt động (hiện tại: '{reader['status']}').")

        today_vn = datetime.now(timezone.utc).astimezone(VN_TZ).date()
        old_card = reader["card_no"]
        new_card = ""
        for attempt in range(CARD_NO_RETRY_ATTEMPTS):
            new_card = _generate_card_no(today_vn)
            while new_card == old_card:
                new_card = _generate_card_no(today_vn)
            try:
                with db.begin_nested():
                    db.execute(
                        text("UPDATE readers SET card_no = :card_no WHERE id = :rid"),
                        {"card_no": new_card, "rid": reader_id},
                    )
                break
            except IntegrityError as exc:
                if _is_card_no_unique_violation(exc) and attempt < CARD_NO_RETRY_ATTEMPTS - 1:
                    continue
                raise
        repository.insert_reader_status_history(
            db,
            reader_id=reader_id,
            from_status="active",
            to_status="active",
            action="reissue_card",
            reason=(payload.reason or "Cấp lại thẻ bạn đọc mới").strip(),
            old_card_no=old_card,
            new_card_no=new_card,
            changed_by=staff_id,
        )

        fine_id: int | None = None
        fine_amount = Decimal("0")
        card_fee = Decimal(str(reader["card_fee"] or 0)).quantize(Decimal("0.01"))
        if payload.charge_fee and card_fee > 0:
            fine_amount = card_fee
            fine_id = int(
                db.execute(
                    text(
                        """
                        INSERT INTO fines (reader_id, loan_item_id, type, amount, status)
                        VALUES (:rid, NULL, 'card_fee', :amount, 'unpaid')
                        RETURNING id
                        """
                    ),
                    {"rid": reader_id, "amount": card_fee},
                ).scalar_one()
            )
            db.execute(
                text(
                    """
                    INSERT INTO notifications (reader_id, type, ref_id, message)
                    VALUES (:rid, 'fine_created', :ref_id, :msg)
                    ON CONFLICT DO NOTHING
                    """
                ),
                {
                    "rid": reader_id,
                    "ref_id": fine_id,
                    "msg": f"Phát sinh phí cấp lại thẻ thư viện ({int(card_fee):,} đ).",
                },
            )

        db.commit()
        return CardActionResponse(
            id=reader_id,
            status="active",
            card_no=new_card,
            card_expiry=reader["card_expiry"],
            fine_id=fine_id,
            fine_amount=float(fine_amount),
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if _is_card_no_unique_violation(exc):
            raise HTTPException(409, "Không thể cấp mã thẻ duy nhất, vui lòng thử lại.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def close_card(db: Session, reader_id: int, *, staff_id: int) -> CardActionResponse:
    try:
        repository.auto_unlock_expired_readers(db, reader_id=reader_id)
        reader = repository.get_reader_by_id(db, reader_id, for_update=True, no_key=True)
        if reader is None:
            raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc.")
        if reader["status"] != "active":
            raise HTTPException(409, f"Chỉ có thể đóng thẻ đang hoạt động (hiện tại: '{reader['status']}').")

        active_loans = repository.count_active_loans(db, reader_id)
        debt_total = repository.get_reader_debt_total(db, reader_id)
        blockers: list[str] = []
        if active_loans > 0:
            blockers.append(f"còn {active_loans} sách chưa trả")
        if debt_total > 0:
            blockers.append(f"còn nợ phạt {int(debt_total):,} đ")
        if blockers:
            raise HTTPException(
                409,
                "Không thể đóng thẻ vì bạn đọc chưa hoàn tất nghĩa vụ: " + " và ".join(blockers) + ".",
            )

        now_utc = datetime.now(timezone.utc)
        cancelled_holds = repository.cancel_active_reservations_for_reader(
            db,
            reader_id=reader_id,
            actor_id=staff_id,
            reason_prefix="đóng thẻ bạn đọc",
            now_utc=now_utc,
        )
        if cancelled_holds is None:
            raise HTTPException(409, "Phiếu giữ chỗ của bạn đọc đang thay đổi, vui lòng thử lại.")
        db.execute(
            text("UPDATE readers SET status = 'closed', locked_until = NULL WHERE id = :rid"),
            {"rid": reader_id},
        )
        repository.insert_reader_status_history(
            db,
            reader_id=reader_id,
            from_status="active",
            to_status="closed",
            action="close",
            reason="Xác nhận hoàn tất nghĩa vụ và đóng thẻ",
            old_card_no=reader["card_no"],
            new_card_no=reader["card_no"],
            changed_by=staff_id,
        )
        db.commit()
        return CardActionResponse(
            id=reader_id,
            status="closed",
            card_no=reader["card_no"],
            card_expiry=reader["card_expiry"],
            cancelled_reservations=cancelled_holds,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def reset_reader_password(db: Session, reader_id: int) -> ResetPasswordResponse:
    try:
        repository.auto_unlock_expired_readers(db, reader_id=reader_id)
        reader = repository.get_reader_by_id(db, reader_id, for_update=True)
        if reader is None:
            raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc.")
        if reader["status"] == "closed":
            raise HTTPException(409, "Không thể đặt lại mật khẩu cho thẻ đã đóng.")

        temp_password = _generate_temp_password()
        pw_hash = hash_password(temp_password)
        db.execute(
            text(
                """
                UPDATE users
                SET password_hash = :pw_hash,
                    must_change_password = TRUE,
                    failed_login_attempts = 0,
                    locked_until = NULL
                WHERE id = :uid
                """
            ),
            {"pw_hash": pw_hash, "uid": reader["user_id"]},
        )
        db.commit()
        return ResetPasswordResponse(reader_id=reader_id, temp_password=temp_password)
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
