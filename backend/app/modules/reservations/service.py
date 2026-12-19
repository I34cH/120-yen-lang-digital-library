from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.modules.borrowing import service as borrowing_service
from backend.app.modules.reservations import repository
from backend.app.modules.reservations.schemas import (
    ReservationActionResponse,
    ReservationItemOut,
    ReservationListResponse,
)


def list_reservations(
    db: Session,
    *,
    status: str | None = None,
    q: str | None = None,
) -> ReservationListResponse:
    rows = repository.list_reservations(db, status=status, q=q)
    return ReservationListResponse(items=[ReservationItemOut(**r) for r in rows])


def fulfill_reservation(db: Session, *, reservation_id: int, staff_id: int) -> ReservationActionResponse:
    try:
        res = repository.get_reservation_for_update(db, reservation_id)
        if res is None:
            raise HTTPException(404, "Không tìm thấy phiếu giữ chỗ.")
        if res["status"] != "ready":
            raise HTTPException(409, f"Chỉ có thể giao sách cho phiếu giữ chỗ đang sẵn sàng (hiện tại: {res['status']}).")
        if res["assigned_copy_id"] is None or not res["copy_barcode"]:
            raise HTTPException(409, "Phiếu giữ chỗ chưa được gán bản sao cụ thể.")

        card_identifier = res["card_no"] or res["student_code"]
        checkout = borrowing_service.checkout_loans(
            db,
            card_no=card_identifier,
            barcodes=[res["copy_barcode"]],
            loan_type="home",
            staff_id=staff_id,
            commit=False,
        )
        db.commit()
        return ReservationActionResponse(
            id=int(res["id"]),
            status="fulfilled",
            assigned_copy_id=int(res["assigned_copy_id"]),
            loan_id=checkout.loan_id,
            next_copy_status="on_loan",
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def expire_reservation(db: Session, *, reservation_id: int, staff_id: int) -> ReservationActionResponse:
    try:
        res = repository.get_reservation_for_update(db, reservation_id)
        if res is None:
            raise HTTPException(404, "Không tìm thấy phiếu giữ chỗ.")
        if res["status"] != "ready":
            raise HTTPException(409, f"Chỉ có thể đánh dấu hết hạn với phiếu giữ chỗ đang sẵn sàng (hiện tại: {res['status']}).")

        now_utc = datetime.now(timezone.utc)
        db.execute(
            text("UPDATE reservations SET status = 'expired' WHERE id = :rid"),
            {"rid": res["id"]},
        )
        repository.insert_notification_dedup(
            db,
            reader_id=int(res["reader_id"]),
            notif_type="hold_expired",
            ref_id=int(res["id"]),
            message=f"Phiếu giữ chỗ cho tài liệu \"{res['title']}\" đã hết hạn lấy.",
        )

        next_copy_status: str | None = None
        reassigned_id: int | None = None
        if res["assigned_copy_id"] is not None:
            copy = db.execute(
                text(
                    "SELECT id, title_id, status, circulation_type FROM book_copies "
                    "WHERE id = :cid FOR UPDATE"
                ),
                {"cid": res["assigned_copy_id"]},
            ).mappings().first()
            if copy is not None and copy["status"] == "on_hold":
                next_copy_status, reassigned_id = repository.assign_copy_to_next_waiting_reservation(
                    db,
                    copy_id=int(copy["id"]),
                    title_id=int(copy["title_id"]),
                    current_copy_status=copy["status"],
                    circulation_type=copy["circulation_type"],
                    actor_id=staff_id,
                    now_utc=now_utc,
                    reason_prefix=f"Hết hạn giữ chỗ #{res['id']}",
                )

        db.commit()
        return ReservationActionResponse(
            id=int(res["id"]),
            status="expired",
            assigned_copy_id=res["assigned_copy_id"],
            next_copy_status=next_copy_status,
            reassigned_reservation_id=reassigned_id,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def cancel_reservation(
    db: Session,
    *,
    reservation_id: int,
    actor_user_id: int,
    expected_reader_id: int | None = None,
) -> ReservationActionResponse:
    """Shared M6 cancellation logic reused by both librarian desk (#51) and reader portal (#52)."""
    try:
        res = repository.get_reservation_for_update(db, reservation_id)
        if res is None:
            raise HTTPException(404, "Không tìm thấy phiếu giữ chỗ.")
        if expected_reader_id is not None and int(res["reader_id"]) != expected_reader_id:
            raise HTTPException(404, "Không tìm thấy phiếu giữ chỗ.")
        if res["status"] not in ("waiting", "ready"):
            raise HTTPException(409, f"Không thể huỷ phiếu giữ chỗ ở trạng thái '{res['status']}'.")

        prev_status = res["status"]
        now_utc = datetime.now(timezone.utc)
        db.execute(
            text("UPDATE reservations SET status = 'cancelled' WHERE id = :rid"),
            {"rid": res["id"]},
        )

        next_copy_status: str | None = None
        reassigned_id: int | None = None
        if prev_status == "ready" and res["assigned_copy_id"] is not None:
            copy = db.execute(
                text(
                    "SELECT id, title_id, status, circulation_type FROM book_copies "
                    "WHERE id = :cid FOR UPDATE"
                ),
                {"cid": res["assigned_copy_id"]},
            ).mappings().first()
            if copy is not None and copy["status"] == "on_hold":
                next_copy_status, reassigned_id = repository.assign_copy_to_next_waiting_reservation(
                    db,
                    copy_id=int(copy["id"]),
                    title_id=int(copy["title_id"]),
                    current_copy_status=copy["status"],
                    circulation_type=copy["circulation_type"],
                    actor_id=actor_user_id,
                    now_utc=now_utc,
                    reason_prefix=f"Huỷ giữ chỗ #{res['id']}",
                )

        db.commit()
        return ReservationActionResponse(
            id=int(res["id"]),
            status="cancelled",
            assigned_copy_id=res["assigned_copy_id"],
            next_copy_status=next_copy_status,
            reassigned_reservation_id=reassigned_id,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
