from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.modules.fines import repository
from backend.app.modules.fines.schemas import (
    FineItemOut,
    FineListResponse,
    FinePaymentResponse,
    FineRefundResponse,
    FineWaiveResponse,
    PaymentMethod,
)
from backend.app.modules.reservations.repository import VN_TZ, insert_copy_status_history


def list_fines(
    db: Session,
    *,
    status: str | None = None,
    q: str | None = None,
) -> FineListResponse:
    rows = repository.list_fines(db, status=status, q=q)
    return FineListResponse(
        items=[
            FineItemOut(
                id=r["id"],
                reader_id=r["reader_id"],
                reader_name=r["reader_name"],
                card_no=r["card_no"],
                student_code=r["student_code"],
                loan_item_id=r["loan_item_id"],
                title=r["title"],
                type=r["type"],
                amount=float(r["amount"]),
                paid_amount=float(r["paid_amount"]),
                remaining_amount=float(r["remaining_amount"]),
                status=r["status"],
                waive_reason=r["waive_reason"],
                created_at=r["created_at"],
            )
            for r in rows
        ]
    )


def collect_fine_payment(
    db: Session,
    *,
    fine_id: int,
    amount: Decimal,
    method: PaymentMethod,
    receipt_no: str | None,
    staff_id: int,
) -> FinePaymentResponse:
    try:
        amount_q = amount.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError) as exc:
        raise HTTPException(422, "Số tiền thu không hợp lệ.") from exc
    if amount_q <= 0 or amount_q > Decimal("9999999999.99"):
        raise HTTPException(422, "Số tiền thu phải lớn hơn 0 và nằm trong phạm vi cho phép.")

    try:
        fine = repository.lock_fine_for_update(db, fine_id)
        if fine is None:
            raise HTTPException(404, "Không tìm thấy phiếu phạt.")
        if fine["status"] not in ("unpaid", "partial"):
            raise HTTPException(409, f"Phiếu phạt đang ở trạng thái '{fine['status']}', không thể thu thêm tiền.")

        fine_amount = Decimal(str(fine["amount"])).quantize(Decimal("0.01"))
        paid_before = repository.get_paid_amount_for_fine(db, fine_id).quantize(Decimal("0.01"))
        remaining_before = fine_amount - paid_before
        if amount_q > remaining_before:
            raise HTTPException(
                409,
                f"Số tiền thu ({int(amount_q):,} đ) vượt quá số còn nợ ({int(remaining_before):,} đ).",
            )

        now_utc = datetime.now(timezone.utc)
        clean_receipt = receipt_no.strip() if receipt_no and receipt_no.strip() else (
            f"BL-{now_utc.astimezone(VN_TZ).strftime('%Y%m%d')}-{uuid4().hex[:8].upper()}"
        )

        # Trigger trg_sync_fine_status_on_payment updates fines.status to 'partial' or 'paid' automatically.
        payment_row = db.execute(
            text(
                """
                INSERT INTO fine_payments (fine_id, kind, amount, method, receipt_no, processed_by, paid_at)
                VALUES (:fid, 'payment', :amount, :method, :receipt_no, :staff_id, :paid_at)
                RETURNING id, paid_at
                """
            ),
            {
                "fid": fine_id,
                "amount": amount_q,
                "method": method,
                "receipt_no": clean_receipt,
                "staff_id": staff_id,
                "paid_at": now_utc,
            },
        ).mappings().one()

        new_status = db.execute(
            text("SELECT status FROM fines WHERE id = :fid"),
            {"fid": fine_id},
        ).scalar_one()

        db.commit()
        paid_after = paid_before + amount_q
        remaining_after = max(fine_amount - paid_after, Decimal("0"))
        return FinePaymentResponse(
            payment_id=int(payment_row["id"]),
            fine_id=fine_id,
            kind="payment",
            amount=float(amount_q),
            method=method,
            receipt_no=clean_receipt,
            paid_at=payment_row["paid_at"],
            fine_status=new_status,
            paid_amount=float(paid_after),
            remaining_amount=float(remaining_after),
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Số biên lai đã tồn tại, vui lòng nhập số biên lai khác.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def waive_fine(
    db: Session,
    *,
    fine_id: int,
    reason: str,
    admin_id: int,
) -> FineWaiveResponse:
    clean_reason = reason.strip()
    if not clean_reason:
        raise HTTPException(422, "Vui lòng nhập lý do miễn phạt.")

    try:
        fine = repository.lock_fine_for_update(db, fine_id)
        if fine is None:
            raise HTTPException(404, "Không tìm thấy phiếu phạt.")
        if fine["status"] not in ("unpaid", "partial"):
            raise HTTPException(409, f"Chỉ có thể miễn phạt cho phiếu ở trạng thái chưa thu đủ (hiện tại: '{fine['status']}').")

        now_utc = datetime.now(timezone.utc)
        db.execute(
            text(
                """
                UPDATE fines
                SET status = 'waived',
                    waive_reason = :reason,
                    waived_by = :admin_id,
                    waived_at = :waived_at
                WHERE id = :fid
                """
            ),
            {"reason": clean_reason, "admin_id": admin_id, "waived_at": now_utc, "fid": fine_id},
        )
        db.commit()
        return FineWaiveResponse(
            id=fine_id,
            status="waived",
            waive_reason=clean_reason,
            waived_by=admin_id,
            waived_at=now_utc,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def refund_fine(
    db: Session,
    *,
    fine_id: int,
    method: PaymentMethod,
    receipt_no: str | None,
    staff_id: int,
) -> FineRefundResponse:
    try:
        fine = repository.lock_fine_for_update(db, fine_id)
        if fine is None:
            raise HTTPException(404, "Không tìm thấy phiếu phạt.")
        if fine["type"] != "lost":
            raise HTTPException(409, "Chỉ hỗ trợ hoàn tiền cho phiếu phạt làm mất sách.")
        if fine["status"] != "paid":
            raise HTTPException(409, f"Chỉ có thể hoàn tiền cho phiếu phạt đã thanh toán đủ (hiện tại: '{fine['status']}').")

        paid_total = repository.get_paid_amount_for_fine(db, fine_id).quantize(Decimal("0.01"))
        if paid_total <= 0:
            raise HTTPException(409, "Không tìm thấy giao dịch thu tiền hợp lệ để hoàn trả.")

        now_utc = datetime.now(timezone.utc)
        clean_receipt = receipt_no.strip() if receipt_no and receipt_no.strip() else (
            f"HT-{now_utc.astimezone(VN_TZ).strftime('%Y%m%d')}-{uuid4().hex[:8].upper()}"
        )

        # Trigger trg_sync_fine_status_on_payment transitions fines.status -> 'refunded'.
        payment_row = db.execute(
            text(
                """
                INSERT INTO fine_payments (fine_id, kind, amount, method, receipt_no, processed_by, paid_at)
                VALUES (:fid, 'refund', :amount, :method, :receipt_no, :staff_id, :paid_at)
                RETURNING id, paid_at
                """
            ),
            {
                "fid": fine_id,
                "amount": paid_total,
                "method": method,
                "receipt_no": clean_receipt,
                "staff_id": staff_id,
                "paid_at": now_utc,
            },
        ).mappings().one()

        copy_restored = False
        if fine["loan_item_id"] is not None:
            copy_row = db.execute(
                text(
                    """
                    SELECT bc.id, bc.status
                    FROM loan_items li
                    JOIN book_copies bc ON bc.id = li.copy_id
                    WHERE li.id = :item_id
                    FOR UPDATE OF bc
                    """
                ),
                {"item_id": fine["loan_item_id"]},
            ).mappings().first()
            if copy_row is not None and copy_row["status"] == "lost":
                db.execute(
                    text("UPDATE book_copies SET status = 'available' WHERE id = :cid"),
                    {"cid": copy_row["id"]},
                )
                insert_copy_status_history(
                    db,
                    copy_id=int(copy_row["id"]),
                    from_status="lost",
                    to_status="available",
                    reason=f"Tìm thấy sách đã báo mất — hoàn tiền phiếu phạt #{fine_id}",
                    changed_by=staff_id,
                )
                copy_restored = True

        db.commit()
        return FineRefundResponse(
            payment_id=int(payment_row["id"]),
            fine_id=fine_id,
            kind="refund",
            amount=float(paid_total),
            method=method,
            receipt_no=clean_receipt,
            paid_at=payment_row["paid_at"],
            fine_status="refunded",
            copy_restored_to_available=copy_restored,
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Số biên lai hoàn tiền đã tồn tại.") from exc
        raise
    except Exception:
        db.rollback()
        raise
