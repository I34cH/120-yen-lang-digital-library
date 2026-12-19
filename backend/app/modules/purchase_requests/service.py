from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.modules.purchase_requests import repository
from backend.app.modules.purchase_requests.schemas import (
    CreatePurchaseRequestPayload,
    MergePurchaseRequestsPayload,
    MergePurchaseRequestsResponse,
    PurchaseRequestItemOut,
    PurchaseRequestListResponse,
    UpdatePurchaseStatusPayload,
)

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "new": {"approved", "rejected"},
    "approved": {"ordered", "rejected"},
    "ordered": {"received"},
    "rejected": set(),
    "received": set(),
}

STATUS_LABELS = {
    "new": "Mới",
    "approved": "Đã duyệt",
    "rejected": "Từ chối",
    "ordered": "Đã đặt mua",
    "received": "Đã nhập kho",
}


def list_purchase_requests(
    db: Session,
    *,
    status: str | None = None,
    q: str | None = None,
) -> PurchaseRequestListResponse:
    rows = repository.list_purchase_requests(db, status=status, q=q)
    return PurchaseRequestListResponse(items=[PurchaseRequestItemOut(**r) for r in rows])


def create_or_merge_purchase_request(
    db: Session,
    *,
    source_type: str,
    requested_title: str,
    requested_author: str | None,
    reason: str | None,
    linked_title_id: int | None = None,
    reader_id: int | None = None,
    handled_by: int | None = None,
) -> tuple[PurchaseRequestItemOut, bool]:
    """Create a purchase request or merge into an existing open request with the same normalized title.

    Returns (item, was_merged). Reused by both staff M10 (#54) and reader portal M9/M10 (#52).
    """
    title_clean = requested_title.strip()
    author_clean = requested_author.strip() if requested_author and requested_author.strip() else None
    reason_clean = reason.strip() if reason and reason.strip() else None
    if not title_clean:
        raise HTTPException(422, "Tên tài liệu đề xuất không được để trống.")

    try:
        validated_title_id: int | None = None
        if linked_title_id is not None:
            exists_title = db.execute(
                text("SELECT id FROM titles WHERE id = :tid"),
                {"tid": linked_title_id},
            ).scalar_one_or_none()
            if exists_title is None:
                raise HTTPException(404, f"Không tìm thấy đầu tài liệu #{linked_title_id}.")
            validated_title_id = int(exists_title)

        existing = repository.find_open_duplicate_request(db, title_clean)
        now_utc = datetime.now(timezone.utc)
        if existing is not None:
            db.execute(
                text(
                    """
                    UPDATE purchase_requests
                    SET supporter_count = supporter_count + 1,
                        linked_title_id = COALESCE(linked_title_id, :linked_title_id),
                        updated_at = :now_utc
                    WHERE id = :id
                    """
                ),
                {"linked_title_id": validated_title_id, "now_utc": now_utc, "id": existing["id"]},
            )
            db.commit()
            updated = repository.get_purchase_request_by_id(db, int(existing["id"]))
            assert updated is not None
            return PurchaseRequestItemOut(**updated, merged=True), True

        new_id = int(
            db.execute(
                text(
                    """
                    INSERT INTO purchase_requests
                        (reader_id, source_type, requested_title, requested_author, reason,
                         supporter_count, status, linked_title_id, handled_by)
                    VALUES
                        (:rid, :src, :title, :author, :reason, 1, 'new', :linked_title_id, :actor)
                    RETURNING id
                    """
                ),
                {
                    "rid": reader_id,
                    "src": source_type,
                    "title": title_clean,
                    "author": author_clean,
                    "reason": reason_clean,
                    "linked_title_id": validated_title_id,
                    "actor": handled_by,
                },
            ).scalar_one()
        )
        db.commit()
        created = repository.get_purchase_request_by_id(db, new_id)
        assert created is not None
        return PurchaseRequestItemOut(**created, merged=False), False
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def create_staff_purchase_request(
    db: Session,
    payload: CreatePurchaseRequestPayload,
    *,
    staff_id: int,
) -> tuple[PurchaseRequestItemOut, bool]:
    return create_or_merge_purchase_request(
        db,
        source_type=payload.source_type,
        requested_title=payload.requested_title,
        requested_author=payload.requested_author,
        reason=payload.reason,
        linked_title_id=payload.linked_title_id,
        reader_id=None,
        handled_by=staff_id,
    )


def update_purchase_request_status(
    db: Session,
    request_id: int,
    payload: UpdatePurchaseStatusPayload,
    *,
    staff_id: int,
) -> PurchaseRequestItemOut:
    try:
        req = repository.get_purchase_request_by_id(db, request_id, for_update=True)
        if req is None:
            raise HTTPException(404, "Không tìm thấy đề xuất mua sách.")

        current_status = req["status"]
        next_status = payload.status
        if next_status not in ALLOWED_TRANSITIONS.get(current_status, set()):
            raise HTTPException(
                409,
                f"Không thể chuyển đề xuất từ trạng thái '{current_status}' sang '{next_status}'.",
            )

        reject_reason = req["reject_reason"]
        linked_title_id = req["linked_title_id"]

        if next_status == "rejected":
            clean_reason = (payload.reject_reason or "").strip()
            if not clean_reason:
                raise HTTPException(422, "Vui lòng nhập lý do từ chối đề xuất.")
            reject_reason = clean_reason

        if next_status == "received":
            if payload.linked_title_id is None:
                raise HTTPException(422, "Vui lòng gắn ID đầu tài liệu đã biên mục khi chuyển sang Đã nhập kho.")
            exists_title = db.execute(
                text("SELECT id FROM titles WHERE id = :tid"),
                {"tid": payload.linked_title_id},
            ).scalar_one_or_none()
            if exists_title is None:
                raise HTTPException(404, f"Không tìm thấy đầu tài liệu #{payload.linked_title_id}.")
            linked_title_id = int(exists_title)

        now_utc = datetime.now(timezone.utc)
        db.execute(
            text(
                """
                UPDATE purchase_requests
                SET status = :status,
                    reject_reason = :reject_reason,
                    linked_title_id = :linked_title_id,
                    handled_by = :staff_id,
                    updated_at = :now_utc
                WHERE id = :id
                """
            ),
            {
                "status": next_status,
                "reject_reason": reject_reason,
                "linked_title_id": linked_title_id,
                "staff_id": staff_id,
                "now_utc": now_utc,
                "id": request_id,
            },
        )

        if req["reader_id"] is not None:
            label = STATUS_LABELS.get(next_status, next_status)
            msg = f"Đề xuất mua sách \"{req['requested_title']}\" đã chuyển sang trạng thái: {label}."
            if next_status == "rejected" and reject_reason:
                msg += f" Lý do: {reject_reason}"
            db.execute(
                text(
                    """
                    INSERT INTO notifications (reader_id, type, ref_id, message)
                    VALUES (:rid, 'request_updated', :ref_id, :msg)
                    ON CONFLICT (reader_id, type, ref_id, ((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date))
                    DO UPDATE SET
                        message = EXCLUDED.message,
                        is_read = FALSE,
                        created_at = CURRENT_TIMESTAMP
                    """
                ),
                {"rid": req["reader_id"], "ref_id": request_id, "msg": msg},
            )

        db.commit()
        updated = repository.get_purchase_request_by_id(db, request_id)
        assert updated is not None
        return PurchaseRequestItemOut(**updated)
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def merge_purchase_requests(
    db: Session,
    payload: MergePurchaseRequestsPayload,
    *,
    staff_id: int,
) -> MergePurchaseRequestsResponse:
    dup_ids = sorted({int(i) for i in payload.duplicate_ids if int(i) != payload.primary_id})
    if not dup_ids:
        raise HTTPException(422, "Vui lòng chọn ít nhất một đề xuất trùng khác với đề xuất chính.")

    all_ids = sorted([payload.primary_id, *dup_ids])
    try:
        rows = db.execute(
            text(
                """
                SELECT id, status, supporter_count
                FROM purchase_requests
                WHERE id = ANY(:ids)
                ORDER BY id ASC
                FOR UPDATE
                """
            ),
            {"ids": all_ids},
        ).mappings().all()
        by_id = {int(r["id"]): dict(r) for r in rows}

        missing = [i for i in all_ids if i not in by_id]
        if missing:
            raise HTTPException(404, f"Không tìm thấy đề xuất mua sách: {', '.join(f'#{m}' for m in missing)}.")

        for rid in all_ids:
            if by_id[rid]["status"] not in ("new", "approved"):
                raise HTTPException(
                    409,
                    f"Chỉ có thể gộp đề xuất đang mở (new/approved); đề xuất #{rid} đang ở trạng thái '{by_id[rid]['status']}'.",
                )

        added_supporters = sum(int(by_id[did]["supporter_count"]) for did in dup_ids)
        new_total = int(by_id[payload.primary_id]["supporter_count"]) + added_supporters
        now_utc = datetime.now(timezone.utc)

        db.execute(
            text(
                """
                UPDATE purchase_requests
                SET supporter_count = :total,
                    handled_by = :staff_id,
                    updated_at = :now_utc
                WHERE id = :pid
                """
            ),
            {"total": new_total, "staff_id": staff_id, "now_utc": now_utc, "pid": payload.primary_id},
        )
        db.execute(
            text("DELETE FROM purchase_requests WHERE id = ANY(:dids)"),
            {"dids": dup_ids},
        )
        db.commit()
        return MergePurchaseRequestsResponse(
            primary_id=payload.primary_id,
            merged_count=len(dup_ids),
            supporter_count=new_total,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
