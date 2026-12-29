from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.modules.borrowing import repository
from backend.app.modules.borrowing.schemas import (
    ActiveLoanItemOut,
    CheckoutItemOut,
    CheckoutResponse,
    LoanType,
    ReaderBorrowingProfileResponse,
    RenewResponse,
    ReportLostResponse,
    ReturnCondition,
    ReturnResponse,
    UnpaidFineSummaryOut,
)
from backend.app.modules.reservations.repository import (
    VN_TZ,
    assign_copy_to_next_waiting_reservation,
    insert_copy_status_history,
    insert_notification_dedup,
)

COPY_STATUS_LABELS = {
    "available": "đang trên kệ",
    "on_loan": "đang được mượn",
    "on_hold": "đang giữ chỗ",
    "in_repair": "đang sửa chữa",
    "lost": "đã báo mất",
    "withdrawn": "đã thanh lý",
}

CARD_STATUS_LABELS = {
    "pending": "chờ duyệt",
    "locked": "bị khoá",
    "closed": "đã đóng",
}


def _due_datetime_for_date(due_date: date, now_utc: datetime) -> datetime:
    candidate = datetime(due_date.year, due_date.month, due_date.day, 17, 0, 0, tzinfo=VN_TZ)
    if candidate <= now_utc:
        end_of_day = datetime(due_date.year, due_date.month, due_date.day, 23, 59, 59, tzinfo=VN_TZ)
        candidate = end_of_day if end_of_day > now_utc else (now_utc + timedelta(hours=1))
    return candidate


def _in_library_due_datetime(now_utc: datetime) -> datetime:
    now_vn = now_utc.astimezone(VN_TZ)
    closing = datetime(now_vn.year, now_vn.month, now_vn.day, 17, 0, 0, tzinfo=VN_TZ)
    if closing > now_utc:
        return closing
    end_of_day = datetime(now_vn.year, now_vn.month, now_vn.day, 23, 59, 59, tzinfo=VN_TZ)
    return end_of_day if end_of_day > now_utc else (now_utc + timedelta(hours=1))


def get_reader_borrowing_profile(db: Session, card_or_student_code: str) -> ReaderBorrowingProfileResponse:
    reader = repository.get_reader_by_identifier(db, card_or_student_code, for_update=False)
    if reader is None:
        raise HTTPException(404, "Không tìm thấy hồ sơ bạn đọc tương ứng với mã thẻ hoặc mã sinh viên.")

    now_utc = datetime.now(timezone.utc)
    today_vn = now_utc.astimezone(VN_TZ).date()
    card_expiry: date | None = reader["card_expiry"]
    is_expired = card_expiry is not None and card_expiry < today_vn

    active_loans = repository.list_active_loans_for_reader(db, reader["reader_id"], now_utc)
    unpaid_fines = repository.list_unpaid_fines_for_reader(db, reader["reader_id"])
    debt_total = repository.get_reader_debt_total(db, reader["reader_id"])
    overdue_count = sum(1 for item in active_loans if item["is_overdue"])

    return ReaderBorrowingProfileResponse(
        reader_id=reader["reader_id"],
        full_name=reader["full_name"],
        card_no=reader["card_no"],
        student_code=reader["student_code"],
        reader_type=reader["reader_type"],
        faculty_name=reader["faculty_name"],
        card_status=reader["card_status"],
        card_expiry=card_expiry,
        is_expired=is_expired,
        overdue_count=overdue_count,
        debt_total=float(debt_total),
        max_debt=float(reader["max_debt"]),
        active_loans_count=len(active_loans),
        max_items=int(reader["max_items"]),
        active_loans=[ActiveLoanItemOut(**item) for item in active_loans],
        unpaid_fines=[
            UnpaidFineSummaryOut(
                id=f["id"],
                loan_item_id=f["loan_item_id"],
                type=f["type"],
                amount=float(f["amount"]),
                paid_amount=float(f["paid_amount"]),
                remaining_amount=float(f["remaining_amount"]),
                status=f["status"],
                created_at=f["created_at"],
            )
            for f in unpaid_fines
        ],
    )


def checkout_loans(
    db: Session,
    *,
    card_no: str,
    barcodes: list[str],
    loan_type: LoanType,
    staff_id: int,
    commit: bool = True,
    expected_reservation_id: int | None = None,
    reader_id_override: int | None = None,
) -> CheckoutResponse:
    # Spec M5 edge case: scanning the same barcode twice in one loan slip ignores the second scan.
    deduped_barcodes: list[str] = []
    seen_lower: set[str] = set()
    for raw in barcodes:
        cleaned = raw.strip()
        if not cleaned:
            continue
        key = cleaned.lower()
        if key not in seen_lower:
            seen_lower.add(key)
            deduped_barcodes.append(cleaned)

    if not deduped_barcodes:
        raise HTTPException(422, "Danh sách mã vạch bản sao không được để trống.")
    if reader_id_override is None and not card_no.strip():
        raise HTTPException(422, "Mã thẻ hoặc mã sinh viên không được để trống.")

    try:
        # Global lock order: readers -> book_copies (id ASC) -> reservations
        if reader_id_override is not None:
            reader = repository.get_reader_by_id(db, reader_id_override, for_update=True)
        else:
            reader = repository.get_reader_by_identifier(db, card_no, for_update=True)
        if reader is None:
            raise HTTPException(404, "Không tìm thấy bạn đọc với mã thẻ đã nhập.")

        now_utc = datetime.now(timezone.utc)
        today_vn = now_utc.astimezone(VN_TZ).date()
        card_status = reader["card_status"]
        card_expiry: date | None = reader["card_expiry"]

        if card_status != "active":
            label = CARD_STATUS_LABELS.get(card_status, card_status)
            raise HTTPException(422, f"Thẻ bạn đọc đang ở trạng thái {label}, không thể mượn sách.")

        if card_expiry is not None and card_expiry < today_vn:
            raise HTTPException(422, f"Thẻ bạn đọc đã hết hạn vào ngày {card_expiry.strftime('%d/%m/%Y')}.")

        active_loans = repository.list_active_loans_for_reader(db, reader["reader_id"], now_utc)
        overdue_items = [item for item in active_loans if item["is_overdue"]]
        if overdue_items:
            titles_list = ", ".join(item["title"] for item in overdue_items[:3])
            raise HTTPException(
                422,
                f"Bạn đọc đang có {len(overdue_items)} tài liệu quá hạn chưa trả ({titles_list}).",
            )

        debt_total = repository.get_reader_debt_total(db, reader["reader_id"])
        max_debt = Decimal(str(reader["max_debt"]))
        if debt_total > max_debt:
            raise HTTPException(
                422,
                f"Tổng nợ phạt ({int(debt_total):,} đ) vượt ngưỡng cho phép ({int(max_debt):,} đ). Vui lòng thu phí trước.",
            )

        max_items = int(reader["max_items"])
        remaining_quota = max_items - len(active_loans)
        if remaining_quota <= 0 or len(deduped_barcodes) > remaining_quota:
            raise HTTPException(
                422,
                f"Vượt hạn mức mượn: bạn đọc chỉ còn được mượn tối đa {max(remaining_quota, 0)} bản "
                f"(đang mượn {len(active_loans)}/{max_items} bản).",
            )

        # Lock all copies in deterministic id ASC order to avoid deadlocks and serialize last-copy races.
        locked_copies = repository.lock_copies_by_barcodes(db, [code.lower() for code in deduped_barcodes])
        by_lower = {c["barcode"].lower(): c for c in locked_copies}

        ordered_copies: list[dict] = []
        for code in deduped_barcodes:
            copy = by_lower.get(code.lower())
            if copy is None:
                raise HTTPException(404, f"Không tìm thấy bản sao có mã vạch '{code}'.")
            ordered_copies.append(copy)

        active_title_ids = {item["title_id"] for item in active_loans}
        slip_title_ids: set[int] = set()
        reservations_to_fulfill: list[int] = []

        for copy in ordered_copies:
            title_id = copy["title_id"]
            if title_id in slip_title_ids:
                raise HTTPException(
                    409,
                    f"Không thể mượn hai bản sao của cùng một đầu tài liệu ('{copy['title']}') trong một phiếu.",
                )
            if title_id in active_title_ids:
                raise HTTPException(
                    409,
                    f"Bạn đọc đang mượn một bản sao khác của tài liệu '{copy['title']}'.",
                )
            slip_title_ids.add(title_id)

            if loan_type == "home" and copy["circulation_type"] != "lend":
                raise HTTPException(
                    422,
                    f"Bản sao '{copy['barcode']}' chỉ phục vụ đọc tại chỗ, vui lòng chọn hình thức Đọc tại chỗ.",
                )

            if expected_reservation_id is not None:
                if copy["status"] != "on_hold":
                    status_label = COPY_STATUS_LABELS.get(copy["status"], copy["status"])
                    raise HTTPException(
                        409,
                        f"Bản sao '{copy['barcode']}' không ở trạng thái đang giữ chỗ (hiện tại: {status_label}).",
                    )
                hold = repository.get_reservation_by_id_for_update(db, expected_reservation_id)
                if hold is None:
                    raise HTTPException(404, "Không tìm thấy phiếu giữ chỗ.")
                if hold["status"] != "ready":
                    raise HTTPException(
                        409,
                        f"Chỉ có thể giao sách cho phiếu giữ chỗ đang sẵn sàng (hiện tại: {hold['status']}).",
                    )
                if hold["assigned_copy_id"] != copy["id"] or hold["reader_id"] != reader["reader_id"]:
                    raise HTTPException(
                        409,
                        "Phiếu giữ chỗ đã thay đổi bản sao hoặc không khớp bạn đọc. Vui lòng tải lại.",
                    )
                if hold["expires_at"] is not None and hold["expires_at"] < now_utc:
                    raise HTTPException(
                        409,
                        f"Phiếu giữ chỗ cho bản sao '{copy['barcode']}' đã quá hạn lấy.",
                    )
                reservations_to_fulfill.append(int(hold["id"]))
            elif copy["status"] == "on_hold":
                hold = repository.get_ready_reservation_for_copy(db, copy["id"])
                if hold is None:
                    raise HTTPException(
                        409,
                        f"Bản sao '{copy['barcode']}' đang ở trạng thái giữ chỗ nhưng chưa có phiếu giữ chỗ hợp lệ.",
                    )
                if hold["reader_id"] != reader["reader_id"]:
                    exp_str = (
                        hold["expires_at"].astimezone(VN_TZ).strftime("%d/%m/%Y")
                        if hold["expires_at"] is not None
                        else "chưa xác định"
                    )
                    raise HTTPException(
                        409,
                        f"Bản sao '{copy['barcode']}' đang giữ cho bạn đọc khác đến ngày {exp_str}.",
                    )
                if hold["expires_at"] is not None and hold["expires_at"] < now_utc:
                    raise HTTPException(
                        409,
                        f"Phiếu giữ chỗ cho bản sao '{copy['barcode']}' đã quá hạn lấy.",
                    )
                reservations_to_fulfill.append(int(hold["id"]))
            elif copy["status"] != "available":
                status_label = COPY_STATUS_LABELS.get(copy["status"], copy["status"])
                raise HTTPException(
                    409,
                    f"Bản sao '{copy['barcode']}' hiện {status_label}, không thể cho mượn.",
                )

        if loan_type == "in_library":
            due_at = _in_library_due_datetime(now_utc)
        else:
            due_date = repository.compute_next_due_date(db, today_vn, int(reader["loan_days"]), card_expiry)
            due_at = _due_datetime_for_date(due_date, now_utc)

        loan_row = db.execute(
            text(
                """
                INSERT INTO loans (reader_id, staff_id, loan_type, borrowed_at)
                VALUES (:reader_id, :staff_id, :loan_type, :borrowed_at)
                RETURNING id, borrowed_at
                """
            ),
            {
                "reader_id": reader["reader_id"],
                "staff_id": staff_id,
                "loan_type": loan_type,
                "borrowed_at": now_utc,
            },
        ).mappings().one()
        loan_id = int(loan_row["id"])

        created_items: list[CheckoutItemOut] = []
        for copy in ordered_copies:
            item_id = db.execute(
                text(
                    """
                    INSERT INTO loan_items (loan_id, copy_id, borrowed_at, due_at, status)
                    VALUES (:loan_id, :copy_id, :borrowed_at, :due_at, 'borrowed')
                    RETURNING id
                    """
                ),
                {
                    "loan_id": loan_id,
                    "copy_id": copy["id"],
                    "borrowed_at": now_utc,
                    "due_at": due_at,
                },
            ).scalar_one()

            db.execute(
                text("UPDATE book_copies SET status = 'on_loan' WHERE id = :cid"),
                {"cid": copy["id"]},
            )
            insert_copy_status_history(
                db,
                copy_id=copy["id"],
                from_status=copy["status"],
                to_status="on_loan",
                reason=f"Cho mượn phiếu #{loan_id} ({'đọc tại chỗ' if loan_type == 'in_library' else 'mượn về'})",
                changed_by=staff_id,
            )
            created_items.append(
                CheckoutItemOut(
                    loan_item_id=int(item_id),
                    copy_id=int(copy["id"]),
                    barcode=copy["barcode"],
                    title_id=int(copy["title_id"]),
                    title=copy["title"],
                    due_at=due_at,
                )
            )

        for res_id in reservations_to_fulfill:
            upd = db.execute(
                text("UPDATE reservations SET status = 'fulfilled' WHERE id = :rid AND status = 'ready'"),
                {"rid": res_id},
            )
            if upd.rowcount != 1:
                raise HTTPException(409, "Phiếu giữ chỗ không còn ở trạng thái sẵn sàng để giao sách.")
        if expected_reservation_id is not None and expected_reservation_id not in reservations_to_fulfill:
            raise HTTPException(409, "Không thể xác nhận hoàn tất phiếu giữ chỗ tương ứng.")

        if commit:
            db.commit()

        return CheckoutResponse(
            loan_id=loan_id,
            reader_id=int(reader["reader_id"]),
            card_no=reader["card_no"] or reader["student_code"],
            loan_type=loan_type,
            borrowed_at=loan_row["borrowed_at"],
            due_at=due_at,
            items=created_items,
        )
    except HTTPException:
        if commit:
            db.rollback()
        raise
    except IntegrityError as exc:
        if commit:
            db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(
                409,
                "Bản sao vừa được cho mượn bởi một giao dịch khác. Vui lòng kiểm tra lại.",
            ) from exc
        raise
    except Exception:
        if commit:
            db.rollback()
        raise


def return_copy(
    db: Session,
    *,
    barcode: str,
    condition: ReturnCondition,
    staff_id: int,
) -> ReturnResponse:
    try:
        copy = repository.lock_copy_by_barcode(db, barcode)
        if copy is None:
            raise HTTPException(404, f"Không tìm thấy bản sao có mã vạch '{barcode.strip()}'.")

        loan_item = repository.lock_open_loan_item_for_copy(db, copy["id"])
        if loan_item is None:
            latest = repository.get_latest_closed_loan_item_for_copy(db, copy["id"])
            if latest is not None and latest["status"] == "returned" and latest["returned_at"] is not None:
                ret_str = latest["returned_at"].astimezone(VN_TZ).strftime("%d/%m/%Y %H:%M")
                raise HTTPException(
                    409,
                    f"Bản sao '{copy['barcode']}' đã được trả lúc {ret_str}, không thể ghi nhận trả lại.",
                )
            status_label = COPY_STATUS_LABELS.get(copy["status"], copy["status"])
            raise HTTPException(
                409,
                f"Bản sao '{copy['barcode']}' không có lượt mượn đang mở (trạng thái hiện tại: {status_label}).",
            )

        now_utc = datetime.now(timezone.utc)
        returned_at = max(now_utc, loan_item["borrowed_at"])
        due_at: datetime = loan_item["due_at"]
        copy_price = Decimal(str(copy["price"]))
        fine_per_day = Decimal(str(loan_item["fine_per_day"]))

        days_late = 0
        if returned_at > due_at:
            date_diff = (returned_at.astimezone(VN_TZ).date() - due_at.astimezone(VN_TZ).date()).days
            days_late = max(1, date_diff)

        late_fine_amount = Decimal("0")
        if days_late > 0 and fine_per_day > 0:
            raw_late = (Decimal(days_late) * fine_per_day).quantize(Decimal("0.01"))
            late_fine_amount = min(raw_late, copy_price) if copy_price > 0 else raw_late

        damage_fine_amount = Decimal("0")
        if condition == "light_damage" and copy_price > 0:
            damage_fine_amount = (copy_price * Decimal("0.30")).quantize(Decimal("0.01"))
        elif condition == "heavy_damage" and copy_price > 0:
            damage_fine_amount = copy_price.quantize(Decimal("0.01"))

        db.execute(
            text(
                """
                UPDATE loan_items
                SET status = 'returned',
                    returned_at = :returned_at,
                    return_condition = :condition
                WHERE id = :item_id
                """
            ),
            {"returned_at": returned_at, "condition": condition, "item_id": loan_item["id"]},
        )

        if late_fine_amount > 0:
            fine_id = db.execute(
                text(
                    """
                    INSERT INTO fines (reader_id, loan_item_id, type, amount, status)
                    VALUES (:rid, :item_id, 'late', :amount, 'unpaid')
                    RETURNING id
                    """
                ),
                {"rid": loan_item["reader_id"], "item_id": loan_item["id"], "amount": late_fine_amount},
            ).scalar_one()
            insert_notification_dedup(
                db,
                reader_id=loan_item["reader_id"],
                notif_type="fine_created",
                ref_id=int(fine_id),
                message=f"Phát sinh phiếu phạt trễ hạn {days_late} ngày ({int(late_fine_amount):,} đ) cho tài liệu \"{copy['title']}\".",
            )

        if damage_fine_amount > 0:
            fine_id = db.execute(
                text(
                    """
                    INSERT INTO fines (reader_id, loan_item_id, type, amount, status)
                    VALUES (:rid, :item_id, 'damaged', :amount, 'unpaid')
                    RETURNING id
                    """
                ),
                {"rid": loan_item["reader_id"], "item_id": loan_item["id"], "amount": damage_fine_amount},
            ).scalar_one()
            dmg_label = "hỏng nhẹ" if condition == "light_damage" else "hỏng nặng"
            insert_notification_dedup(
                db,
                reader_id=loan_item["reader_id"],
                notif_type="fine_created",
                ref_id=int(fine_id),
                message=f"Phát sinh phiếu phạt {dmg_label} ({int(damage_fine_amount):,} đ) cho tài liệu \"{copy['title']}\".",
            )

        assigned_res_id: int | None = None
        if condition == "normal":
            next_status, assigned_res_id = assign_copy_to_next_waiting_reservation(
                db,
                copy_id=copy["id"],
                title_id=copy["title_id"],
                current_copy_status=copy["status"],
                circulation_type=copy["circulation_type"],
                actor_id=staff_id,
                now_utc=now_utc,
                reason_prefix=f"Trả sách lượt mượn #{loan_item['id']}",
            )
        elif condition == "light_damage":
            next_status = "in_repair"
            db.execute(text("UPDATE book_copies SET status = 'in_repair' WHERE id = :cid"), {"cid": copy["id"]})
            insert_copy_status_history(
                db,
                copy_id=copy["id"],
                from_status=copy["status"],
                to_status="in_repair",
                reason=f"Trả sách tình trạng hỏng nhẹ (lượt mượn #{loan_item['id']})",
                changed_by=staff_id,
            )
        else:
            next_status = "withdrawn"
            db.execute(text("UPDATE book_copies SET status = 'withdrawn' WHERE id = :cid"), {"cid": copy["id"]})
            insert_copy_status_history(
                db,
                copy_id=copy["id"],
                from_status=copy["status"],
                to_status="withdrawn",
                reason=f"Trả sách tình trạng hỏng nặng — thanh lý (lượt mượn #{loan_item['id']})",
                changed_by=staff_id,
            )

        db.commit()
        total_fine = late_fine_amount + damage_fine_amount
        return ReturnResponse(
            loan_item_id=int(loan_item["id"]),
            copy_id=int(copy["id"]),
            barcode=copy["barcode"],
            title=copy["title"],
            returned_at=returned_at,
            return_condition=condition,
            days_late=days_late,
            fine_amount=float(total_fine),
            late_fine_amount=float(late_fine_amount),
            damage_fine_amount=float(damage_fine_amount),
            next_copy_status=next_status,
            hold_assigned=assigned_res_id is not None,
            assigned_reservation_id=assigned_res_id,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def renew_loan_item(
    db: Session,
    *,
    loan_item_id: int,
    actor_user_id: int,
    expected_reader_id: int | None = None,
) -> RenewResponse:
    """Shared M5e renewal logic reused by both librarian desk (#51) and reader portal (#52)."""
    try:
        item = repository.lock_loan_item_for_update(db, loan_item_id)
        if item is None:
            raise HTTPException(404, "Không tìm thấy lượt mượn.")
        if expected_reader_id is not None and int(item["reader_id"]) != expected_reader_id:
            raise HTTPException(404, "Không tìm thấy lượt mượn.")

        now_utc = datetime.now(timezone.utc)
        today_vn = now_utc.astimezone(VN_TZ).date()

        if item["status"] != "borrowed":
            raise HTTPException(409, "Lượt mượn đã kết thúc, không thể gia hạn.")
        if item["loan_type"] == "in_library":
            raise HTTPException(409, "Tài liệu đọc tại chỗ không được phép gia hạn.")
        if item["due_at"] < now_utc:
            raise HTTPException(409, "Lượt mượn đã quá hạn, không thể gia hạn.")
        if item["card_status"] != "active":
            raise HTTPException(409, "Thẻ bạn đọc không ở trạng thái hoạt động, không thể gia hạn.")
        if item["card_expiry"] is not None and item["card_expiry"] < today_vn:
            raise HTTPException(409, "Thẻ bạn đọc đã hết hạn, không thể gia hạn.")
        if int(item["renewal_count"]) >= int(item["max_renewals"]):
            raise HTTPException(
                409,
                f"Đã đạt giới hạn gia hạn tối đa ({item['renewal_count']}/{item['max_renewals']} lần).",
            )
        if repository.has_active_reservation_for_title(db, int(item["title_id"])):
            raise HTTPException(
                409,
                "Không thể gia hạn vì đang có bạn đọc khác chờ giữ chỗ tài liệu này.",
            )

        old_due_at: datetime = item["due_at"]
        old_due_date = old_due_at.astimezone(VN_TZ).date()
        new_due_date = repository.compute_next_due_date(
            db,
            old_due_date,
            int(item["renew_days"]),
            item["card_expiry"],
        )
        new_due_at = datetime(new_due_date.year, new_due_date.month, new_due_date.day, 17, 0, 0, tzinfo=VN_TZ)
        if new_due_at <= old_due_at:
            raise HTTPException(
                409,
                "Không thể gia hạn vì hạn trả mới không thể vượt quá ngày hết hạn thẻ bạn đọc.",
            )

        new_count = int(item["renewal_count"]) + 1
        db.execute(
            text(
                """
                UPDATE loan_items
                SET due_at = :new_due_at,
                    renewal_count = :new_count
                WHERE id = :item_id
                """
            ),
            {"new_due_at": new_due_at, "new_count": new_count, "item_id": item["id"]},
        )
        db.execute(
            text(
                """
                INSERT INTO loan_renewals (loan_item_id, old_due_at, new_due_at, renewed_by)
                VALUES (:item_id, :old_due_at, :new_due_at, :actor_id)
                """
            ),
            {
                "item_id": item["id"],
                "old_due_at": old_due_at,
                "new_due_at": new_due_at,
                "actor_id": actor_user_id,
            },
        )
        db.commit()
        return RenewResponse(
            loan_item_id=int(item["id"]),
            old_due_at=old_due_at,
            new_due_at=new_due_at,
            renewal_count=new_count,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def report_lost_loan_item(db: Session, *, loan_item_id: int, staff_id: int) -> ReportLostResponse:
    try:
        item = repository.lock_loan_item_for_update(db, loan_item_id)
        if item is None:
            raise HTTPException(404, "Không tìm thấy lượt mượn.")
        if item["status"] != "borrowed":
            raise HTTPException(409, "Lượt mượn đã kết thúc, không thể báo mất.")

        now_utc = datetime.now(timezone.utc)
        returned_at = max(now_utc, item["borrowed_at"])
        copy_price = Decimal(str(item["price"]))
        lost_fee = Decimal(str(item["lost_fee"]))
        fine_amount = (copy_price + lost_fee).quantize(Decimal("0.01"))

        db.execute(
            text(
                """
                UPDATE loan_items
                SET status = 'lost',
                    returned_at = :returned_at
                WHERE id = :item_id
                """
            ),
            {"returned_at": returned_at, "item_id": item["id"]},
        )
        db.execute(
            text("UPDATE book_copies SET status = 'lost' WHERE id = :cid"),
            {"cid": item["copy_id"]},
        )
        insert_copy_status_history(
            db,
            copy_id=int(item["copy_id"]),
            from_status=item["copy_status"],
            to_status="lost",
            reason=f"Bạn đọc báo mất khi đang mượn (lượt mượn #{item['id']})",
            changed_by=staff_id,
        )

        fine_id: int | None = None
        if fine_amount > 0:
            fine_id = int(
                db.execute(
                    text(
                        """
                        INSERT INTO fines (reader_id, loan_item_id, type, amount, status)
                        VALUES (:rid, :item_id, 'lost', :amount, 'unpaid')
                        RETURNING id
                        """
                    ),
                    {"rid": item["reader_id"], "item_id": item["id"], "amount": fine_amount},
                ).scalar_one()
            )
            insert_notification_dedup(
                db,
                reader_id=int(item["reader_id"]),
                notif_type="fine_created",
                ref_id=fine_id,
                message=f"Phát sinh phiếu phạt làm mất sách ({int(fine_amount):,} đ) cho tài liệu \"{item['title']}\".",
            )

        db.commit()
        return ReportLostResponse(
            loan_item_id=int(item["id"]),
            copy_id=int(item["copy_id"]),
            barcode=item["barcode"],
            status="lost",
            fine_id=fine_id,
            fine_amount=float(fine_amount),
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
