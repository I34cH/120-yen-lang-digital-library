from datetime import date, datetime, timezone

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.modules.borrowing import service as borrowing_service
from backend.app.modules.borrowing.schemas import RenewResponse
from backend.app.modules.purchase_requests import service as purchase_requests_service
from backend.app.modules.reader import repository
from backend.app.modules.reader.repository import VN_TZ
from backend.app.modules.reader.schemas import (
    CreateBookmarkResponse,
    CreateReaderPurchaseRequestPayload,
    CreateReaderReservationResponse,
    ReadAllNotificationsResponse,
    ReaderActiveLoanOut,
    ReaderActiveLoansResponse,
    ReaderBookmarkItemOut,
    ReaderBookmarksResponse,
    ReaderFinesResponse,
    ReaderLoanHistoryItemOut,
    ReaderLoanHistoryResponse,
    ReaderNotificationItemOut,
    ReaderNotificationsResponse,
    ReaderPurchaseRequestOut,
    ReaderPurchaseRequestsResponse,
    ReaderReservationItemOut,
    ReaderReservationsResponse,
)
from backend.app.modules.readers import repository as readers_admin_repo
from backend.app.modules.reservations import service as reservations_service
from backend.app.modules.reservations.schemas import ReservationActionResponse


def _require_reader(db: Session, user_id: int, *, for_update: bool = False) -> dict:
    reader = repository.get_reader_by_user_id(db, user_id, for_update=False)
    if reader is None:
        raise HTTPException(403, "Tài khoản chưa có hồ sơ thẻ bạn đọc.")
    unlocked = 0
    if reader["card_status"] == "locked" and reader["locked_until"] is not None:
        unlocked = readers_admin_repo.auto_unlock_expired_readers(db, reader_id=int(reader["reader_id"]))
        if unlocked > 0:
            db.commit()
    if for_update:
        reader = repository.get_reader_by_user_id(db, user_id, for_update=True)
        if reader is None:
            raise HTTPException(403, "Tài khoản chưa có hồ sơ thẻ bạn đọc.")
    elif unlocked > 0:
        reader = repository.get_reader_by_user_id(db, user_id, for_update=False)
        assert reader is not None
    return reader


def list_own_loans(db: Session, *, user_id: int) -> ReaderActiveLoansResponse:
    reader = _require_reader(db, user_id)
    now_utc = datetime.now(timezone.utc)
    items = repository.list_active_loans(db, reader, now_utc)
    return ReaderActiveLoansResponse(items=[ReaderActiveLoanOut(**i) for i in items])


def list_own_loan_history(
    db: Session,
    *,
    user_id: int,
    status: str | None = None,
    page: int = 1,
    page_size: int = 10,
) -> ReaderLoanHistoryResponse:
    reader = _require_reader(db, user_id)
    rows, total = repository.list_loan_history(
        db, int(reader["reader_id"]), status=status, page=page, page_size=page_size
    )
    return ReaderLoanHistoryResponse(
        items=[ReaderLoanHistoryItemOut(**r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


def renew_own_loan(db: Session, *, user_id: int, loan_item_id: int) -> RenewResponse:
    """Reuse shared M5e renewal logic from borrowing.service without duplicating rules."""
    reader = _require_reader(db, user_id)
    return borrowing_service.renew_loan_item(
        db,
        loan_item_id=loan_item_id,
        actor_user_id=user_id,
        expected_reader_id=int(reader["reader_id"]),
    )


def list_own_reservations(db: Session, *, user_id: int) -> ReaderReservationsResponse:
    reader = _require_reader(db, user_id)
    rows = repository.list_reader_reservations(db, int(reader["reader_id"]))
    return ReaderReservationsResponse(items=[ReaderReservationItemOut(**r) for r in rows])


def create_own_reservation(db: Session, *, user_id: int, title_id: int) -> CreateReaderReservationResponse:
    """Spec M6/M9: atomic reservation creation locking readers -> titles."""
    try:
        reader = _require_reader(db, user_id, for_update=True)
        reader_id = int(reader["reader_id"])
        now_utc = datetime.now(timezone.utc)
        today_vn: date = now_utc.astimezone(VN_TZ).date()

        card_status = reader["card_status"]
        card_expiry: date | None = reader["card_expiry"]
        if card_status == "pending":
            raise HTTPException(403, "Thẻ bạn đọc đang chờ duyệt, chưa thể đặt giữ chỗ.")
        if card_status != "active":
            raise HTTPException(403, f"Thẻ bạn đọc đang ở trạng thái '{card_status}', không thể đặt giữ chỗ.")
        if card_expiry is not None and card_expiry < today_vn:
            raise HTTPException(403, "Thẻ bạn đọc đã hết hạn, vui lòng gia hạn thẻ trước khi đặt giữ chỗ.")

        title = repository.get_title_and_availability_for_update(db, title_id)
        if title is None:
            raise HTTPException(404, "Không tìm thấy đầu tài liệu.")

        # Spec M6.1: only allow reservation when lendable copies exist and none is currently available on shelf.
        if int(title["lend_available"]) > 0:
            raise HTTPException(
                409,
                "Đầu tài liệu hiện còn bản cho mượn trên kệ, vui lòng đến mượn trực tiếp thay vì giữ chỗ.",
            )
        if int(title["lend_total"]) <= 0:
            raise HTTPException(
                409,
                "Đầu tài liệu không có bản sao cho mượn về (chỉ đọc tại chỗ hoặc chưa có bản sao), không thể đặt giữ chỗ.",
            )

        if repository.reader_has_active_reservation_for_title(db, reader_id, title_id):
            raise HTTPException(409, "Bạn đã có phiếu giữ chỗ đang hoạt động cho đầu tài liệu này.")
        if repository.reader_has_active_loan_for_title(db, reader_id, title_id):
            raise HTTPException(409, "Bạn đang mượn một bản sao của chính đầu tài liệu này.")

        active_count = repository.count_active_reservations_for_reader(db, reader_id)
        max_reservations = int(reader["max_reservations"])
        if max_reservations <= 0 or active_count >= max_reservations:
            raise HTTPException(
                422,
                f"Bạn đã đạt giới hạn giữ chỗ tối đa ({active_count}/{max_reservations} phiếu).",
            )

        inserted = db.execute(
            text(
                """
                INSERT INTO reservations (reader_id, title_id, status)
                VALUES (:rid, :tid, 'waiting')
                RETURNING id, requested_at
                """
            ),
            {"rid": reader_id, "tid": title_id},
        ).mappings().one()
        res_id = int(inserted["id"])
        qpos = repository.get_waiting_queue_position(db, title_id, res_id)
        db.commit()

        return CreateReaderReservationResponse(
            id=res_id,
            title_id=title_id,
            title=title["title"],
            status="waiting",
            requested_at=inserted["requested_at"],
            queue_position=qpos,
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Bạn đã có phiếu giữ chỗ đang hoạt động cho đầu tài liệu này.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def cancel_own_reservation(db: Session, *, user_id: int, reservation_id: int) -> ReservationActionResponse:
    """Reuse shared M6 cancellation logic from reservations.service without duplicating rules."""
    reader = _require_reader(db, user_id)
    return reservations_service.cancel_reservation(
        db,
        reservation_id=reservation_id,
        actor_user_id=user_id,
        expected_reader_id=int(reader["reader_id"]),
    )


def list_own_fines(db: Session, *, user_id: int) -> ReaderFinesResponse:
    reader = _require_reader(db, user_id)
    data = repository.list_reader_fines_and_payments(db, int(reader["reader_id"]))
    return ReaderFinesResponse(**data)


def list_own_bookmarks(db: Session, *, user_id: int) -> ReaderBookmarksResponse:
    reader = _require_reader(db, user_id)
    rows = repository.list_bookmarks(db, int(reader["reader_id"]))
    return ReaderBookmarksResponse(items=[ReaderBookmarkItemOut(**r) for r in rows])


def create_own_bookmark(db: Session, *, user_id: int, title_id: int) -> CreateBookmarkResponse:
    """Spec M9: any reader (including pending) can save catalog titles to bookmarks."""
    reader = _require_reader(db, user_id)
    reader_id = int(reader["reader_id"])
    try:
        exists_title = db.execute(text("SELECT id FROM titles WHERE id = :tid"), {"tid": title_id}).scalar_one_or_none()
        if exists_title is None:
            raise HTTPException(404, "Không tìm thấy đầu tài liệu.")

        row = db.execute(
            text(
                """
                INSERT INTO bookmarks (reader_id, title_id)
                VALUES (:rid, :tid)
                RETURNING reader_id, title_id, created_at
                """
            ),
            {"rid": reader_id, "tid": title_id},
        ).mappings().one()
        db.commit()
        return CreateBookmarkResponse(
            reader_id=int(row["reader_id"]),
            title_id=int(row["title_id"]),
            created_at=row["created_at"],
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Tài liệu đã có trong danh sách đọc của bạn.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def delete_own_bookmark(db: Session, *, user_id: int, title_id: int) -> None:
    reader = _require_reader(db, user_id)
    reader_id = int(reader["reader_id"])
    try:
        res = db.execute(
            text("DELETE FROM bookmarks WHERE reader_id = :rid AND title_id = :tid"),
            {"rid": reader_id, "tid": title_id},
        )
        if res.rowcount == 0:
            raise HTTPException(404, "Tài liệu không nằm trong danh sách đọc của bạn.")
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def list_own_purchase_requests(db: Session, *, user_id: int) -> ReaderPurchaseRequestsResponse:
    reader = _require_reader(db, user_id)
    rows = repository.list_reader_purchase_requests(db, int(reader["reader_id"]))
    return ReaderPurchaseRequestsResponse(items=[ReaderPurchaseRequestOut(**r) for r in rows])


def create_own_purchase_request(
    db: Session,
    *,
    user_id: int,
    payload: CreateReaderPurchaseRequestPayload,
) -> tuple[ReaderPurchaseRequestOut, bool]:
    """Reuse shared M10 auto-merge logic without leaking another reader's identity or private reason."""
    reader = _require_reader(db, user_id)
    reader_id = int(reader["reader_id"])
    item, merged = purchase_requests_service.create_or_merge_purchase_request(
        db,
        source_type="reader",
        requested_title=payload.resolved_title,
        requested_author=payload.resolved_author,
        reason=payload.reason,
        reader_id=reader_id,
        handled_by=None,
    )
    safe_reason = item.reason if (not merged or item.reader_id == reader_id) else None
    out = ReaderPurchaseRequestOut(
        id=item.id,
        source_type=item.source_type,
        requested_title=item.requested_title,
        requested_author=item.requested_author,
        reason=safe_reason,
        supporter_count=item.supporter_count,
        status=item.status,
        reject_reason=item.reject_reason,
        linked_title_id=item.linked_title_id,
        created_at=item.created_at,
        updated_at=item.updated_at,
        merged=merged,
    )
    return out, merged


def list_own_notifications(db: Session, *, user_id: int) -> ReaderNotificationsResponse:
    reader = _require_reader(db, user_id)
    rows, unread = repository.list_notifications(db, int(reader["reader_id"]))
    return ReaderNotificationsResponse(
        items=[ReaderNotificationItemOut(**r) for r in rows],
        unread_count=unread,
    )


def mark_own_notification_read(
    db: Session,
    *,
    user_id: int,
    notification_id: int,
) -> ReaderNotificationItemOut:
    reader = _require_reader(db, user_id)
    reader_id = int(reader["reader_id"])
    try:
        row = db.execute(
            text(
                """
                UPDATE notifications
                SET is_read = TRUE
                WHERE id = :nid AND reader_id = :rid
                RETURNING id, type, ref_id, message, is_read, created_at
                """
            ),
            {"nid": notification_id, "rid": reader_id},
        ).mappings().first()
        if row is None:
            raise HTTPException(404, "Không tìm thấy thông báo.")
        db.commit()
        return ReaderNotificationItemOut(**dict(row))
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def mark_all_own_notifications_read(db: Session, *, user_id: int) -> ReadAllNotificationsResponse:
    reader = _require_reader(db, user_id)
    reader_id = int(reader["reader_id"])
    try:
        res = db.execute(
            text("UPDATE notifications SET is_read = TRUE WHERE reader_id = :rid AND NOT is_read"),
            {"rid": reader_id},
        )
        db.commit()
        return ReadAllNotificationsResponse(updated=int(res.rowcount or 0))
    except Exception:
        db.rollback()
        raise
