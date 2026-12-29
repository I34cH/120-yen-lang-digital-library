from datetime import date, datetime, timezone
import re
import secrets
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.modules.catalog import admin_repository as repo
from backend.app.modules.catalog.admin_schemas import (
    ACADEMIC_DOC_TYPES,
    REFERENCE_DEFAULT_DOC_TYPES,
    BatchUpdateRequest,
    BatchUpdateResponse,
    CatalogEditOut,
    CopyAdminOut,
    CreateCopiesBatchRequest,
    CreateCopiesBatchResponse,
    CreateTitleRequest,
    DuplicateWarningOut,
    FlagTitleFieldRequest,
    QualityQueueItemOut,
    QualityQueueResponse,
    ReferenceItemOut,
    ReferenceItemPayload,
    ReferenceListResponse,
    TitleAdminOut,
    TitleEditsListResponse,
    TitleFieldFlagOut,
    UndoBatchEditResponse,
    UndoEditResponse,
    UpdateCopyRequest,
    UpdateTitleRequest,
)
from backend.app.modules.catalog.schemas import ContributorOut
from backend.app.modules.reservations.repository import (
    assign_copy_to_next_waiting_reservation,
    insert_copy_status_history,
)

ACADEMIC_FIELDS = ("degree_level", "education_system", "cohort", "survey_org", "report_kind")
SCALAR_TITLE_FIELDS = (
    "call_number",
    "doc_type",
    "title",
    "category_id",
    "publisher_id",
    "pub_year",
    "isbn",
    "language",
    "summary",
    *ACADEMIC_FIELDS,
)
PUNCT_START_RE = re.compile(r"^[\W_]", re.UNICODE)
CONTRIB_ENTRY_RE = re.compile(r"^(.*)\s+\((author|supervisor|editor)\)$")

# Spec 5.1 allowed manual transitions by librarian.
ALLOWED_MANUAL_COPY_TRANSITIONS: dict[str, set[str]] = {
    "available": {"in_repair", "lost", "withdrawn"},
    "in_repair": {"available", "withdrawn"},
    "lost": {"available", "withdrawn"},
    "on_loan": set(),
    "on_hold": set(),
    "withdrawn": set(),
}


def _clean_opt(val: str | None) -> str | None:
    if val is None:
        return None
    stripped = val.strip()
    return stripped if stripped else None


def _to_str(val: object) -> str | None:
    if val is None:
        return None
    return str(val)


def _format_contributors_audit(rows: list[dict]) -> str | None:
    if not rows:
        return None
    return "; ".join(f"{r['name']} ({r['role']})" for r in rows)


def _parse_contributors_audit(raw: str | None) -> list[tuple[str, str]]:
    if not raw or not raw.strip():
        return []
    out: list[tuple[str, str]] = []
    for part in raw.split(";"):
        clean = part.strip()
        if not clean:
            continue
        m = CONTRIB_ENTRY_RE.match(clean)
        if m:
            out.append((m.group(1).strip(), m.group(2)))
        else:
            out.append((clean, "author"))
    return out


def _extract_contributors_input(
    *,
    contributors: list | None,
    authors: list[str] | None,
) -> list[tuple[str, str]]:
    if contributors is not None:
        return [(c.name.strip(), c.role) for c in contributors if c.name and c.name.strip()]
    if authors is not None:
        return [(a.strip(), "author") for a in authors if a and a.strip()]
    return []


def _build_title_admin_out(
    db: Session,
    title_id: int,
    *,
    warnings: list[dict] | None = None,
) -> TitleAdminOut:
    row = repo.get_title_admin(db, title_id, for_update=False)
    assert row is not None
    contribs = repo.fetch_title_contributors(db, title_id)
    return TitleAdminOut(
        id=int(row["id"]),
        call_number=row["call_number"],
        doc_type=row["doc_type"],
        title=row["title"],
        category_id=row["category_id"],
        category_name=row["category_name"],
        publisher_id=row["publisher_id"],
        publisher=row["publisher"],
        pub_year=row["pub_year"],
        isbn=row["isbn"],
        language=row["language"],
        summary=row["summary"],
        degree_level=row["degree_level"],
        education_system=row["education_system"],
        cohort=row["cohort"],
        survey_org=row["survey_org"],
        report_kind=row["report_kind"],
        contributors=[ContributorOut(name=c["name"], role=c["role"]) for c in contribs],
        duplicate_warnings=[DuplicateWarningOut(**w) for w in (warnings or [])],
    )


def create_title(db: Session, payload: CreateTitleRequest, *, staff_id: int) -> TitleAdminOut:
    acad_values = {f: _clean_opt(getattr(payload, f)) for f in ACADEMIC_FIELDS}
    if payload.doc_type not in ACADEMIC_DOC_TYPES and any(v is not None for v in acad_values.values()):
        raise HTTPException(
            422,
            "Các trường bậc đào tạo, hệ đào tạo, khoá, cơ quan khảo sát chỉ áp dụng cho luận án, luận văn, khoá luận hoặc BCKH.",
        )

    try:
        cat_id = repo.resolve_category_id(db, category_id=payload.category_id, category_text=payload.category)
        if cat_id == -1:
            raise HTTPException(404, "Không tìm thấy chủ đề đã chọn.")
        pub_id = repo.resolve_publisher_id(db, publisher_id=payload.publisher_id, publisher_text=payload.publisher)
        if pub_id == -1:
            raise HTTPException(404, "Không tìm thấy nhà xuất bản đã chọn.")

        new_id = int(
            db.execute(
                text(
                    """
                    INSERT INTO titles (
                        call_number, doc_type, title, category_id, publisher_id,
                        pub_year, pub_year_raw, isbn, language, summary,
                        degree_level, education_system, cohort, survey_org, report_kind
                    )
                    VALUES (
                        :call_number, :doc_type, :title, :category_id, :publisher_id,
                        :pub_year, :pub_year_raw, :isbn, :language, :summary,
                        :degree_level, :education_system, :cohort, :survey_org, :report_kind
                    )
                    RETURNING id
                    """
                ),
                {
                    "call_number": payload.call_number,
                    "doc_type": payload.doc_type,
                    "title": payload.title,
                    "category_id": cat_id,
                    "publisher_id": pub_id,
                    "pub_year": payload.pub_year,
                    "pub_year_raw": str(payload.pub_year) if payload.pub_year is not None else None,
                    "isbn": _clean_opt(payload.isbn),
                    "language": _clean_opt(payload.language),
                    "summary": _clean_opt(payload.summary),
                    **acad_values,
                },
            ).scalar_one()
        )

        contribs_in = _extract_contributors_input(contributors=payload.contributors, authors=payload.authors)
        if contribs_in:
            repo.replace_title_contributors(db, new_id, contribs_in)

        warnings = repo.find_similar_titles(
            db,
            title=payload.title,
            pub_year=payload.pub_year,
            exclude_title_id=new_id,
        )
        db.commit()
        return _build_title_admin_out(db, new_id, warnings=warnings)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, f"Ký hiệu kho '{payload.call_number}' đã tồn tại trong hệ thống.") from exc
        if getattr(exc.orig, "sqlstate", None) == "23514":
            raise HTTPException(422, "Dữ liệu đầu tài liệu không hợp lệ theo ràng buộc nghiệp vụ.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def update_title(db: Session, title_id: int, payload: UpdateTitleRequest, *, staff_id: int) -> TitleAdminOut:
    fields_set = payload.model_fields_set
    try:
        current = repo.get_title_admin(db, title_id, for_update=True)
        if current is None:
            raise HTTPException(404, "Không tìm thấy đầu tài liệu.")

        effective_doc_type = payload.doc_type if "doc_type" in fields_set and payload.doc_type is not None else current["doc_type"]
        updates: dict[str, object] = {}

        if "call_number" in fields_set and payload.call_number is not None:
            updates["call_number"] = payload.call_number
        if "doc_type" in fields_set and payload.doc_type is not None:
            updates["doc_type"] = payload.doc_type
        if "title" in fields_set and payload.title is not None:
            updates["title"] = payload.title
        if "pub_year" in fields_set:
            updates["pub_year"] = payload.pub_year
        if "isbn" in fields_set:
            updates["isbn"] = _clean_opt(payload.isbn)
        if "language" in fields_set:
            updates["language"] = _clean_opt(payload.language)
        if "summary" in fields_set:
            updates["summary"] = _clean_opt(payload.summary)

        if "category_id" in fields_set or "category" in fields_set:
            cat_id = repo.resolve_category_id(db, category_id=payload.category_id, category_text=payload.category)
            if cat_id == -1:
                raise HTTPException(404, "Không tìm thấy chủ đề đã chọn.")
            updates["category_id"] = cat_id

        if "publisher_id" in fields_set or "publisher" in fields_set:
            pub_id = repo.resolve_publisher_id(db, publisher_id=payload.publisher_id, publisher_text=payload.publisher)
            if pub_id == -1:
                raise HTTPException(404, "Không tìm thấy nhà xuất bản đã chọn.")
            updates["publisher_id"] = pub_id

        for f in ACADEMIC_FIELDS:
            if f in fields_set:
                updates[f] = _clean_opt(getattr(payload, f))

        if effective_doc_type is not None and effective_doc_type not in ACADEMIC_DOC_TYPES:
            for f in ACADEMIC_FIELDS:
                if f in updates and updates[f] is not None:
                    raise HTTPException(
                        422,
                        "Các trường luận văn/BCKH không áp dụng cho loại tài liệu sách hoặc kỷ yếu.",
                    )
                if current.get(f) is not None:
                    updates[f] = None

        changed_cols: dict[str, tuple[object, object]] = {}
        for col, new_val in updates.items():
            old_val = current.get(col)
            if old_val != new_val:
                changed_cols[col] = (old_val, new_val)

        if changed_cols:
            set_clauses = [f"{col} = :{col}" for col in changed_cols]
            params = {col: vals[1] for col, vals in changed_cols.items()}
            if "pub_year" in changed_cols:
                set_clauses.append("pub_year_raw = :pub_year_raw")
                params["pub_year_raw"] = str(changed_cols["pub_year"][1]) if changed_cols["pub_year"][1] is not None else None
            params["tid"] = title_id
            db.execute(text(f"UPDATE titles SET {', '.join(set_clauses)} WHERE id = :tid"), params)

            for col, (old_val, new_val) in changed_cols.items():
                repo.insert_catalog_edit(
                    db,
                    title_id=title_id,
                    entity_type="title",
                    entity_id=title_id,
                    field_name=col,
                    old_value=_to_str(old_val),
                    new_value=_to_str(new_val),
                    edited_by=staff_id,
                )

        if "contributors" in fields_set or "authors" in fields_set:
            old_contribs = repo.fetch_title_contributors(db, title_id)
            old_str = _format_contributors_audit(old_contribs)
            new_list = _extract_contributors_input(
                contributors=payload.contributors if "contributors" in fields_set else None,
                authors=payload.authors if "authors" in fields_set else None,
            )
            repo.replace_title_contributors(db, title_id, new_list)
            updated_contribs = repo.fetch_title_contributors(db, title_id)
            new_str = _format_contributors_audit(updated_contribs)
            if old_str != new_str:
                repo.insert_catalog_edit(
                    db,
                    title_id=title_id,
                    entity_type="title",
                    entity_id=title_id,
                    field_name="contributors",
                    old_value=old_str,
                    new_value=new_str,
                    edited_by=staff_id,
                )

        db.commit()
        return _build_title_admin_out(db, title_id)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Ký hiệu kho đã tồn tại trong hệ thống.") from exc
        if getattr(exc.orig, "sqlstate", None) == "23514":
            raise HTTPException(422, "Dữ liệu đầu tài liệu không hợp lệ theo ràng buộc nghiệp vụ.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def delete_title(db: Session, title_id: int) -> None:
    try:
        current = repo.get_title_admin(db, title_id, for_update=True)
        if current is None:
            raise HTTPException(404, "Không tìm thấy đầu tài liệu.")

        copies_cnt = int(
            db.execute(text("SELECT COUNT(*)::INTEGER FROM book_copies WHERE title_id = :tid"), {"tid": title_id}).scalar_one()
        )
        if copies_cnt > 0:
            raise HTTPException(
                409,
                f"Không thể xoá đầu tài liệu vì vẫn còn {copies_cnt} bản sao trong kho.",
            )

        active_files_cnt = int(
            db.execute(
                text("SELECT COUNT(*)::INTEGER FROM title_files WHERE title_id = :tid AND deleted_at IS NULL"),
                {"tid": title_id},
            ).scalar_one()
        )
        if active_files_cnt > 0:
            raise HTTPException(
                409,
                f"Không thể xoá đầu tài liệu vì vẫn còn {active_files_cnt} tệp số đang hoạt động.",
            )

        res_cnt = int(
            db.execute(text("SELECT COUNT(*)::INTEGER FROM reservations WHERE title_id = :tid"), {"tid": title_id}).scalar_one()
        )
        if res_cnt > 0:
            raise HTTPException(409, "Không thể xoá đầu tài liệu vì đã phát sinh lịch sử giữ chỗ.")

        db.execute(text("UPDATE import_rows SET title_id = NULL WHERE title_id = :tid"), {"tid": title_id})
        db.execute(text("UPDATE purchase_requests SET linked_title_id = NULL WHERE linked_title_id = :tid"), {"tid": title_id})
        db.execute(text("DELETE FROM title_files WHERE title_id = :tid AND deleted_at IS NOT NULL"), {"tid": title_id})
        db.execute(text("DELETE FROM title_contributors WHERE title_id = :tid"), {"tid": title_id})
        db.execute(text("DELETE FROM title_field_flags WHERE title_id = :tid"), {"tid": title_id})
        db.execute(text("DELETE FROM bookmarks WHERE title_id = :tid"), {"tid": title_id})
        db.execute(text("DELETE FROM title_views WHERE title_id = :tid"), {"tid": title_id})
        db.execute(text("UPDATE catalog_edits SET title_id = NULL WHERE title_id = :tid"), {"tid": title_id})
        db.execute(text("DELETE FROM titles WHERE id = :tid"), {"tid": title_id})
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Không thể xoá đầu tài liệu do còn dữ liệu tham chiếu liên quan.") from exc
    except Exception:
        db.rollback()
        raise


def list_title_edits(db: Session, title_id: int) -> TitleEditsListResponse:
    exists = db.execute(text("SELECT id FROM titles WHERE id = :tid"), {"tid": title_id}).scalar_one_or_none()
    if exists is None:
        raise HTTPException(404, "Không tìm thấy đầu tài liệu.")
    rows = repo.list_title_edits(db, title_id)
    return TitleEditsListResponse(items=[CatalogEditOut(**r) for r in rows])


def _apply_single_edit_revert(db: Session, edit_row: dict, *, staff_id: int) -> None:
    if edit_row["entity_type"] != "title" or edit_row["title_id"] is None:
        raise HTTPException(409, "Bản ghi chỉnh sửa này không hỗ trợ hoàn tác tự động.")

    title_id = int(edit_row["title_id"])
    field_name = edit_row["field_name"]
    old_val = edit_row["old_value"]

    title_row = repo.get_title_admin(db, title_id, for_update=True)
    if title_row is None:
        raise HTTPException(404, "Đầu tài liệu liên quan không còn tồn tại.")

    if field_name == "contributors":
        repo.replace_title_contributors(db, title_id, _parse_contributors_audit(old_val))
    elif field_name in SCALAR_TITLE_FIELDS:
        parsed_val: object = old_val
        if old_val is None:
            parsed_val = None
        elif field_name in ("category_id", "publisher_id", "pub_year"):
            cleaned_old = old_val.strip()
            try:
                if not cleaned_old.isascii():
                    raise ValueError("non-ascii")
                parsed_val = int(cleaned_old)
            except ValueError as exc:
                raise HTTPException(
                    409,
                    f"Giá trị lịch sử của trường '{field_name}' không hợp lệ để hoàn tác.",
                ) from exc
            if field_name == "category_id":
                ok = db.execute(text("SELECT id FROM categories WHERE id = :id"), {"id": parsed_val}).scalar_one_or_none()
                if ok is None:
                    raise HTTPException(409, "Không thể hoàn tác vì chủ đề cũ không còn tồn tại.")
            elif field_name == "publisher_id":
                ok = db.execute(text("SELECT id FROM publishers WHERE id = :id"), {"id": parsed_val}).scalar_one_or_none()
                if ok is None:
                    raise HTTPException(409, "Không thể hoàn tác vì nhà xuất bản cũ không còn tồn tại.")

        if field_name == "pub_year":
            db.execute(
                text("UPDATE titles SET pub_year = :val, pub_year_raw = :raw WHERE id = :tid"),
                {"val": parsed_val, "raw": old_val, "tid": title_id},
            )
        else:
            db.execute(
                text(f"UPDATE titles SET {field_name} = :val WHERE id = :tid"),
                {"val": parsed_val, "tid": title_id},
            )
    else:
        raise HTTPException(409, f"Không hỗ trợ hoàn tác thao tác '{field_name}'.")

    db.execute(
        text(
            """
            UPDATE catalog_edits
            SET is_undone = TRUE,
                undone_by = :actor,
                undone_at = CURRENT_TIMESTAMP
            WHERE id = :eid
            """
        ),
        {"actor": staff_id, "eid": edit_row["id"]},
    )


def undo_catalog_edit(db: Session, edit_id: int, *, staff_id: int) -> UndoEditResponse:
    try:
        edit_row = db.execute(
            text(
                """
                SELECT id, batch_edit_id, title_id, entity_type, entity_id, field_name, old_value, new_value, is_undone
                FROM catalog_edits
                WHERE id = :eid
                FOR UPDATE
                """
            ),
            {"eid": edit_id},
        ).mappings().first()
        if edit_row is None:
            raise HTTPException(404, "Không tìm thấy lịch sử chỉnh sửa.")
        if edit_row["is_undone"]:
            raise HTTPException(409, "Lần chỉnh sửa này đã được hoàn tác trước đó.")

        _apply_single_edit_revert(db, dict(edit_row), staff_id=staff_id)
        db.commit()
        return UndoEditResponse(
            edit_id=int(edit_row["id"]),
            title_id=edit_row["title_id"],
            field_name=edit_row["field_name"],
            restored_value=edit_row["old_value"],
            is_undone=True,
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Không thể hoàn tác do xung đột ràng buộc dữ liệu hiện tại.") from exc
    except Exception:
        db.rollback()
        raise


def add_copies_batch(
    db: Session,
    title_id: int,
    payload: CreateCopiesBatchRequest,
    *,
    staff_id: int,
) -> CreateCopiesBatchResponse:
    try:
        title = repo.get_title_admin(db, title_id, for_update=True)
        if title is None:
            raise HTTPException(404, "Không tìm thấy đầu tài liệu.")

        shelf = repo.resolve_shelf(db, shelf_id=payload.shelf_id, shelf_code=payload.shelf_code)
        if shelf is None:
            raise HTTPException(404, "Không tìm thấy kệ lưu trữ đã chọn.")

        circ_type = payload.circulation_type or (
            "reference" if title["doc_type"] in REFERENCE_DEFAULT_DOC_TYPES else "lend"
        )
        source_db = payload.normalized_source
        seq = repo.get_max_copy_sequence_for_title(db, title_id)

        created: list[CopyAdminOut] = []
        for idx in range(payload.count):
            row = None
            for attempt in range(5):
                candidate = (
                    f"BC-{title_id:05d}-{seq + idx + 1:03d}"
                    if attempt == 0
                    else f"BC-{title_id:05d}-{secrets.token_hex(3).upper()}"
                )
                try:
                    with db.begin_nested():
                        row = db.execute(
                            text(
                                """
                                INSERT INTO book_copies (title_id, shelf_id, barcode, source, price, circulation_type, status)
                                VALUES (:tid, :sid, :bc, :src, :price, :circ, 'available')
                                RETURNING id, title_id, shelf_id, barcode, source, price, circulation_type, status, created_at
                                """
                            ),
                            {
                                "tid": title_id,
                                "sid": shelf["id"],
                                "bc": candidate,
                                "src": source_db,
                                "price": payload.price,
                                "circ": circ_type,
                            },
                        ).mappings().one()
                    break
                except IntegrityError as exc:
                    if getattr(exc.orig, "sqlstate", None) == "23505" and attempt < 4:
                        continue
                    raise

            assert row is not None
            insert_copy_status_history(
                db,
                copy_id=int(row["id"]),
                from_status=None,
                to_status="available",
                reason=f"Nhập bản sao mới (nguồn: {source_db}, kệ: {shelf['code']})",
                changed_by=staff_id,
            )
            created.append(
                CopyAdminOut(
                    id=int(row["id"]),
                    title_id=int(row["title_id"]),
                    barcode=row["barcode"],
                    shelf_id=int(row["shelf_id"]),
                    shelf=shelf["code"],
                    source=row["source"],
                    price=float(row["price"]),
                    circulation_type=row["circulation_type"],
                    status=row["status"],
                    created_at=row["created_at"],
                )
            )

        db.commit()
        return CreateCopiesBatchResponse(items=created, created_count=len(created))
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def update_copy(
    db: Session,
    copy_id: int,
    payload: UpdateCopyRequest,
    *,
    staff_id: int,
) -> CopyAdminOut:
    try:
        copy = repo.get_copy_with_shelf(db, copy_id, for_update=True)
        if copy is None:
            raise HTTPException(404, "Không tìm thấy bản sao.")

        current_status: str = copy["status"]
        target_status = payload.status
        new_shelf_id = int(copy["shelf_id"])
        new_shelf_code = copy["shelf"]
        shelf_changed = False

        if payload.shelf_id is not None or (payload.shelf_code is not None and payload.shelf_code.strip()):
            if current_status == "withdrawn":
                raise HTTPException(409, "Bản sao đã thanh lý không thể chuyển kệ.")
            shelf = repo.resolve_shelf(db, shelf_id=payload.shelf_id, shelf_code=payload.shelf_code)
            if shelf is None:
                raise HTTPException(404, "Không tìm thấy kệ lưu trữ đích.")
            if int(shelf["id"]) != new_shelf_id:
                new_shelf_id = int(shelf["id"])
                new_shelf_code = shelf["code"]
                shelf_changed = True

        assigned_res_id: int | None = None
        final_status = current_status
        reason_clean = _clean_opt(payload.reason)

        if target_status is not None and target_status != current_status:
            if current_status in ("on_loan", "on_hold"):
                raise HTTPException(
                    409,
                    f"Không thể đổi tay trạng thái bản sao đang ở '{current_status}' (do hệ thống lưu thông/giữ chỗ quản lý).",
                )
            if current_status == "withdrawn":
                raise HTTPException(409, "Bản sao đã thanh lý ('withdrawn') là trạng thái cuối, không thể thay đổi.")
            if target_status in ("on_loan", "on_hold"):
                raise HTTPException(
                    409,
                    f"Không thể chuyển tay bản sao sang '{target_status}'. Trạng thái này chỉ do nghiệp vụ M5/M6 quản lý.",
                )
            if target_status not in ALLOWED_MANUAL_COPY_TRANSITIONS.get(current_status, set()):
                raise HTTPException(
                    409,
                    f"Bước chuyển trạng thái bản sao từ '{current_status}' sang '{target_status}' không hợp lệ theo mục 5.1.",
                )

            if shelf_changed:
                db.execute(
                    text("UPDATE book_copies SET shelf_id = :sid WHERE id = :cid"),
                    {"sid": new_shelf_id, "cid": copy_id},
                )

            if current_status == "in_repair" and target_status == "available":
                # Spec M6.3 & 5.1: repaired lendable copy automatically fulfills the head of the hold queue.
                now_utc = datetime.now(timezone.utc)
                final_status, assigned_res_id = assign_copy_to_next_waiting_reservation(
                    db,
                    copy_id=copy_id,
                    title_id=int(copy["title_id"]),
                    current_copy_status=current_status,
                    circulation_type=copy["circulation_type"],
                    actor_id=staff_id,
                    now_utc=now_utc,
                    reason_prefix=reason_clean or "Sửa chữa bản sao hoàn tất",
                )
            else:
                final_status = target_status
                db.execute(
                    text("UPDATE book_copies SET status = :st WHERE id = :cid"),
                    {"st": final_status, "cid": copy_id},
                )
                insert_copy_status_history(
                    db,
                    copy_id=copy_id,
                    from_status=current_status,
                    to_status=final_status,
                    reason=reason_clean or f"Thủ thư cập nhật trạng thái thủ công ({current_status} -> {final_status})",
                    changed_by=staff_id,
                )
        elif shelf_changed:
            db.execute(
                text("UPDATE book_copies SET shelf_id = :sid WHERE id = :cid"),
                {"sid": new_shelf_id, "cid": copy_id},
            )
            insert_copy_status_history(
                db,
                copy_id=copy_id,
                from_status=current_status,
                to_status=current_status,
                reason=reason_clean or f"Chuyển kệ từ {copy['shelf']} sang {new_shelf_code}",
                changed_by=staff_id,
            )

        db.commit()
        refreshed = repo.get_copy_with_shelf(db, copy_id, for_update=False)
        assert refreshed is not None
        return CopyAdminOut(
            id=int(refreshed["id"]),
            title_id=int(refreshed["title_id"]),
            barcode=refreshed["barcode"],
            shelf_id=int(refreshed["shelf_id"]),
            shelf=refreshed["shelf"],
            source=refreshed["source"],
            price=float(refreshed["price"]),
            circulation_type=refreshed["circulation_type"],
            status=refreshed["status"],
            created_at=refreshed["created_at"],
            assigned_reservation_id=assigned_res_id,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def list_reference_items(db: Session, entity: str, *, q: str | None = None) -> ReferenceListResponse:
    rows = repo.list_reference_items(db, entity, q=q)
    return ReferenceListResponse(items=[ReferenceItemOut(**r) for r in rows])


def _validate_reference_fields(entity: str, payload: ReferenceItemPayload) -> dict[str, str]:
    if entity in ("categories", "faculties"):
        code = _clean_opt(payload.code)
        name = _clean_opt(payload.name)
        if not code or not name:
            raise HTTPException(422, "Cần nhập đầy đủ mã (code) và tên (name).")
        return {"code": code, "name": name}
    if entity == "publishers":
        name = _clean_opt(payload.name)
        if not name:
            raise HTTPException(422, "Tên nhà xuất bản không được để trống.")
        return {"name": name}
    if entity == "authors":
        full_name = _clean_opt(payload.full_name)
        if not full_name:
            raise HTTPException(422, "Họ tên tác giả không được để trống.")
        return {"full_name": full_name}
    if entity == "shelves":
        code = _clean_opt(payload.code)
        location = _clean_opt(payload.location)
        if not code or not location:
            raise HTTPException(422, "Cần nhập đầy đủ mã kệ (code) và vị trí (location).")
        return {"code": code, "location": location}
    raise HTTPException(404, "Danh mục không tồn tại.")


def create_reference_item(db: Session, entity: str, payload: ReferenceItemPayload) -> ReferenceItemOut:
    fields = _validate_reference_fields(entity, payload)
    try:
        if entity == "categories":
            row = db.execute(
                text("INSERT INTO categories (code, name) VALUES (:code, :name) RETURNING id, code, name"),
                fields,
            ).mappings().one()
        elif entity == "faculties":
            row = db.execute(
                text("INSERT INTO faculties (code, name) VALUES (:code, :name) RETURNING id, code, name"),
                fields,
            ).mappings().one()
        elif entity == "publishers":
            row = db.execute(
                text(
                    "INSERT INTO publishers (name, normalized_name) "
                    "VALUES (:name, fn_normalize_vi_text(:name)) RETURNING id, name"
                ),
                fields,
            ).mappings().one()
        elif entity == "authors":
            row = db.execute(
                text(
                    "INSERT INTO authors (full_name, normalized_name) "
                    "VALUES (:full_name, fn_normalize_vi_text(:full_name)) RETURNING id, full_name"
                ),
                fields,
            ).mappings().one()
        else:
            row = db.execute(
                text("INSERT INTO shelves (code, location) VALUES (:code, :location) RETURNING id, code, location"),
                fields,
            ).mappings().one()
        db.commit()
        return ReferenceItemOut(**dict(row), usage_count=0)
    except IntegrityError as exc:
        db.rollback()
        sqlstate = getattr(exc.orig, "sqlstate", None)
        if sqlstate == "23505":
            raise HTTPException(409, "Mã hoặc tên mục danh mục đã tồn tại.") from exc
        if sqlstate == "23514":
            raise HTTPException(422, "Dữ liệu danh mục không hợp lệ theo ràng buộc CSDL.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def update_reference_item(db: Session, entity: str, item_id: int, payload: ReferenceItemPayload) -> ReferenceItemOut:
    fields = _validate_reference_fields(entity, payload)
    params: dict[str, object] = {**fields, "id": item_id}
    try:
        if entity == "categories":
            row = db.execute(
                text("UPDATE categories SET code = :code, name = :name WHERE id = :id RETURNING id, code, name"),
                params,
            ).mappings().first()
        elif entity == "faculties":
            row = db.execute(
                text("UPDATE faculties SET code = :code, name = :name WHERE id = :id RETURNING id, code, name"),
                params,
            ).mappings().first()
        elif entity == "publishers":
            row = db.execute(
                text(
                    "UPDATE publishers SET name = :name, normalized_name = fn_normalize_vi_text(:name) "
                    "WHERE id = :id RETURNING id, name"
                ),
                params,
            ).mappings().first()
        elif entity == "authors":
            row = db.execute(
                text(
                    "UPDATE authors SET full_name = :full_name, normalized_name = fn_normalize_vi_text(:full_name) "
                    "WHERE id = :id RETURNING id, full_name"
                ),
                params,
            ).mappings().first()
        else:
            row = db.execute(
                text("UPDATE shelves SET code = :code, location = :location WHERE id = :id RETURNING id, code, location"),
                params,
            ).mappings().first()

        if row is None:
            raise HTTPException(404, "Không tìm thấy mục danh mục.")
        usage = repo.get_reference_usage_count(db, entity, item_id)
        db.commit()
        return ReferenceItemOut(**dict(row), usage_count=usage)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        sqlstate = getattr(exc.orig, "sqlstate", None)
        if sqlstate == "23505":
            raise HTTPException(409, "Mã hoặc tên mục danh mục đã tồn tại.") from exc
        if sqlstate == "23514":
            raise HTTPException(422, "Dữ liệu danh mục không hợp lệ theo ràng buộc CSDL.") from exc
        raise
    except Exception:
        db.rollback()
        raise


def delete_reference_item(db: Session, entity: str, item_id: int) -> int | None:
    """Returns usage_count (>0) when blocked by references, or None on successful deletion."""
    table_map = {
        "categories": "categories",
        "publishers": "publishers",
        "authors": "authors",
        "faculties": "faculties",
        "shelves": "shelves",
    }
    table = table_map[entity]
    try:
        exists = db.execute(text(f"SELECT id FROM {table} WHERE id = :id FOR UPDATE"), {"id": item_id}).scalar_one_or_none()
        if exists is None:
            raise HTTPException(404, "Không tìm thấy mục danh mục.")

        usage = repo.get_reference_usage_count(db, entity, item_id)
        if usage > 0:
            db.rollback()
            return usage

        db.execute(text(f"DELETE FROM {table} WHERE id = :id"), {"id": item_id})
        db.commit()
        return None
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        usage = max(1, repo.get_reference_usage_count(db, entity, item_id))
        return usage
    except Exception:
        db.rollback()
        raise


def get_quality_queue(
    db: Session,
    *,
    doc_type: str | None = None,
    source_sheet: str | None = None,
    missing_field: str | None = None,
    max_score: float | None = None,
    limit: int = 100,
    offset: int = 0,
) -> QualityQueueResponse:
    rows, total = repo.list_quality_queue(
        db,
        doc_type=doc_type,
        source_sheet=source_sheet,
        missing_field=missing_field,
        max_score=max_score,
        limit=limit,
        offset=offset,
    )
    cur_year = date.today().year
    items: list[QualityQueueItemOut] = []
    for r in rows:
        warnings: list[str] = []
        title_str = (r["title"] or "").strip()
        if len(title_str) < 3:
            warnings.append("Tên tài liệu quá ngắn (< 3 ký tự)")
        if title_str and PUNCT_START_RE.match(title_str):
            warnings.append("Tên tài liệu bắt đầu bằng dấu câu/ký tự đặc biệt")
        if r["pub_year"] is not None and (int(r["pub_year"]) < 1800 or int(r["pub_year"]) > cur_year):
            warnings.append(f"Năm xuất bản ({r['pub_year']}) ngoài khoảng hợp lệ 1800–{cur_year}")
        if r["same_author_supervisor"]:
            warnings.append("Tác giả trùng tên giảng viên hướng dẫn")
        if r["has_needs_review"]:
            warnings.append("Có trường được gắn cờ Cần kiểm tra lại")

        items.append(
            QualityQueueItemOut(
                id=int(r["id"]),
                title_id=int(r["title_id"]),
                call_number=r["call_number"],
                title=r["title"],
                doc_type=r["doc_type"],
                source_sheet=r["source_sheet"],
                completeness_score=float(r["completeness_score"]),
                missing_fields=list(r["missing_fields"] or []),
                warnings=warnings,
                usage_score=int(r["usage_score"]),
            )
        )
    return QualityQueueResponse(items=items, total=total)


def flag_title_field(
    db: Session,
    title_id: int,
    payload: FlagTitleFieldRequest,
    *,
    staff_id: int,
) -> TitleFieldFlagOut:
    try:
        exists = db.execute(text("SELECT id FROM titles WHERE id = :tid"), {"tid": title_id}).scalar_one_or_none()
        if exists is None:
            raise HTTPException(404, "Không tìm thấy đầu tài liệu.")

        row = db.execute(
            text(
                """
                INSERT INTO title_field_flags (title_id, field_name, flag_type, note, flagged_by)
                VALUES (:tid, :fname, :ftype, :note, :actor)
                ON CONFLICT (title_id, field_name)
                DO UPDATE SET
                    flag_type = EXCLUDED.flag_type,
                    note = EXCLUDED.note,
                    flagged_by = EXCLUDED.flagged_by,
                    flagged_at = CURRENT_TIMESTAMP
                RETURNING title_id, field_name, flag_type, note, flagged_at
                """
            ),
            {
                "tid": title_id,
                "fname": payload.resolved_field_name,
                "ftype": payload.resolved_flag_type,
                "note": _clean_opt(payload.note),
                "actor": staff_id,
            },
        ).mappings().one()
        db.commit()
        return TitleFieldFlagOut(**dict(row))
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def batch_update_titles(db: Session, payload: BatchUpdateRequest, *, staff_id: int) -> BatchUpdateResponse:
    """Spec M4b: atomic multi-title update sharing a single batch_edit_id for rollback/undo."""
    ids_sorted = sorted(payload.title_ids)
    upd = payload.updates
    try:
        rows = db.execute(
            text(
                """
                SELECT id, doc_type, publisher_id, category_id, pub_year, degree_level
                FROM titles
                WHERE id = ANY(:ids)
                ORDER BY id ASC
                FOR UPDATE
                """
            ),
            {"ids": ids_sorted},
        ).mappings().all()
        by_id = {int(r["id"]): dict(r) for r in rows}

        missing = [tid for tid in ids_sorted if tid not in by_id]
        if missing:
            raise HTTPException(404, f"Không tìm thấy đầu tài liệu: {', '.join(f'#{m}' for m in missing)}.")

        target_changes: dict[str, object] = {}
        if upd.publisher_id is not None or (upd.publisher is not None and upd.publisher.strip()):
            pub_id = repo.resolve_publisher_id(db, publisher_id=upd.publisher_id, publisher_text=upd.publisher)
            if pub_id == -1:
                raise HTTPException(404, "Không tìm thấy nhà xuất bản đã chọn.")
            target_changes["publisher_id"] = pub_id

        if upd.category_id is not None or (upd.category is not None and upd.category.strip()):
            cat_id = repo.resolve_category_id(db, category_id=upd.category_id, category_text=upd.category)
            if cat_id == -1:
                raise HTTPException(404, "Không tìm thấy chủ đề đã chọn.")
            target_changes["category_id"] = cat_id

        if upd.pub_year is not None:
            target_changes["pub_year"] = upd.pub_year

        if upd.degree_level is not None and upd.degree_level.strip():
            clean_deg = upd.degree_level.strip()
            for tid in ids_sorted:
                if by_id[tid]["doc_type"] not in ACADEMIC_DOC_TYPES:
                    raise HTTPException(
                        422,
                        f"Không thể gán bậc đào tạo cho đầu tài liệu #{tid} (loại '{by_id[tid]['doc_type']}' không phải luận văn/BCKH).",
                    )
            target_changes["degree_level"] = clean_deg

        batch_id = uuid4()
        updated_titles = 0

        for tid in ids_sorted:
            cur = by_id[tid]
            row_diffs = {col: (cur[col], new_v) for col, new_v in target_changes.items() if cur[col] != new_v}
            if not row_diffs:
                continue

            set_parts = [f"{col} = :{col}" for col in row_diffs]
            params: dict[str, object] = {col: vals[1] for col, vals in row_diffs.items()}
            if "pub_year" in row_diffs:
                set_parts.append("pub_year_raw = :pub_year_raw")
                params["pub_year_raw"] = str(row_diffs["pub_year"][1])
            params["tid"] = tid
            db.execute(text(f"UPDATE titles SET {', '.join(set_parts)} WHERE id = :tid"), params)

            for col, (old_v, new_v) in row_diffs.items():
                repo.insert_catalog_edit(
                    db,
                    title_id=tid,
                    entity_type="title",
                    entity_id=tid,
                    field_name=col,
                    old_value=_to_str(old_v),
                    new_value=_to_str(new_v),
                    edited_by=staff_id,
                    batch_edit_id=batch_id,
                )
            updated_titles += 1

        db.commit()
        return BatchUpdateResponse(
            batch_edit_id=batch_id if updated_titles > 0 else None,
            updated_count=updated_titles,
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(422, "Lỗi ràng buộc dữ liệu khi cập nhật hàng loạt; đã hoàn tác toàn bộ lô.") from exc
    except Exception:
        db.rollback()
        raise


def undo_batch_edit(db: Session, batch_edit_id: UUID, *, staff_id: int) -> UndoBatchEditResponse:
    """Spec M4a: revert every edit in a batch atomically in one transaction."""
    try:
        edits = db.execute(
            text(
                """
                SELECT id, batch_edit_id, title_id, entity_type, entity_id, field_name, old_value, new_value, is_undone
                FROM catalog_edits
                WHERE batch_edit_id = :bid
                ORDER BY id ASC
                FOR UPDATE
                """
            ),
            {"bid": batch_edit_id},
        ).mappings().all()
        if not edits:
            raise HTTPException(404, "Không tìm thấy lô chỉnh sửa cần hoàn tác.")

        if all(e["is_undone"] for e in edits):
            raise HTTPException(409, "Lô chỉnh sửa này đã được hoàn tác trước đó.")

        reverted = 0
        for edit in edits:
            if edit["is_undone"]:
                continue
            _apply_single_edit_revert(db, dict(edit), staff_id=staff_id)
            reverted += 1

        db.commit()
        return UndoBatchEditResponse(batch_edit_id=batch_edit_id, reverted_count=reverted)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Không thể hoàn tác lô do xung đột ràng buộc dữ liệu hiện tại.") from exc
    except Exception:
        db.rollback()
        raise
