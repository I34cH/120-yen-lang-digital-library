from fastapi import HTTPException
from sqlalchemy.orm import Session

from backend.app.core.security import Principal
from backend.app.modules.catalog import repository
from backend.app.modules.catalog.schemas import (
    AvailabilityOut,
    CategoryOut,
    ContributorOut,
    CopyHoldingOut,
    DocumentDetailResponse,
    DocumentFileOut,
    DocumentListItem,
    DocumentListResponse,
)


def _build_availability(row: dict) -> AvailabilityOut:
    return AvailabilityOut(
        total=row["avail_total"],
        lend_total=row["avail_lend_total"],
        lend_available=row["avail_lend_available"],
        out_of_service=row["avail_out_of_service"],
        earliest_due_at=row["avail_earliest_due_at"],
        waiting_count=row["avail_waiting_count"],
        shelves=list(row["avail_shelves"] or []),
    )


def _resolve_contributors(normalized: list[dict], authors_raw: str | None, supervisor_raw: str | None) -> list[ContributorOut]:
    if normalized:
        return [ContributorOut(name=item["name"], role=item["role"]) for item in normalized]
    # Read-only display fallback for legacy sample rows imported by migration 003 before normalization.
    fallback: list[ContributorOut] = []
    if authors_raw and authors_raw.strip():
        fallback.append(ContributorOut(name=authors_raw.strip(), role="author"))
    if supervisor_raw and supervisor_raw.strip():
        fallback.append(ContributorOut(name=supervisor_raw.strip(), role="supervisor"))
    return fallback


def list_public_documents(
    db: Session,
    *,
    q: str | None,
    doc_type: str | None,
    category_id: int | None,
    year_from: int | None,
    year_to: int | None,
    available_only: bool,
    sort: str,
    page: int,
    page_size: int,
    user: Principal | None,
) -> DocumentListResponse:
    if year_from is not None and year_to is not None and year_from > year_to:
        raise HTTPException(422, "Năm bắt đầu phải nhỏ hơn hoặc bằng năm kết thúc.")

    clean_q = q.strip() if q else ""
    rows, total = repository.search_documents(
        db,
        q=clean_q or None,
        doc_type=doc_type,
        category_id=category_id,
        year_from=year_from,
        year_to=year_to,
        available_only=available_only,
        sort=sort,
        page=page,
        page_size=page_size,
    )

    title_ids = [row["id"] for row in rows]
    contributors_map = repository.fetch_contributors_by_title_ids(db, title_ids)
    covers_map = repository.fetch_public_covers_by_title_ids(db, title_ids)

    # Spec M9 edge case: only record search_logs when keyword q is non-empty and on page 1 (avoid duplicate logs on pagination).
    if clean_q and page == 1:
        reader_id = repository.get_reader_id_by_user(db, user.id) if user else None
        applied_filters = {
            k: v
            for k, v in {
                "doc_type": doc_type,
                "category_id": category_id,
                "year_from": year_from,
                "year_to": year_to,
                "available_only": available_only or None,
                "sort": sort,
            }.items()
            if v is not None
        }
        repository.log_search(
            db,
            reader_id=reader_id,
            query_text=clean_q,
            filters=applied_filters,
            result_count=total,
        )
        db.commit()

    items = [
        DocumentListItem(
            id=row["id"],
            doc_type=row["doc_type"],
            call_number=row["call_number"],
            title=row["title"],
            pub_year=row["pub_year"],
            cover_url=covers_map.get(row["id"]),
            contributors=_resolve_contributors(
                contributors_map.get(row["id"], []),
                row.get("authors_raw"),
                row.get("supervisor_raw"),
            ),
            availability=_build_availability(row),
        )
        for row in rows
    ]
    return DocumentListResponse(items=items, total=total, page=page, page_size=page_size)


def get_public_document_detail(
    db: Session,
    *,
    title_id: int,
    user: Principal | None,
) -> DocumentDetailResponse:
    row = repository.get_document_detail(db, title_id)
    if row is None:
        raise HTTPException(404, "Document not found")

    contributors_map = repository.fetch_contributors_by_title_ids(db, [title_id])
    is_staff = user is not None and user.role in ("librarian", "admin")
    copies = repository.fetch_staff_copies(db, title_id) if is_staff else repository.fetch_public_copies(db, title_id)
    files_rows = repository.fetch_active_title_files(db, title_id)

    repository.log_title_view(db, title_id=title_id, user_id=user.id if user else None)
    db.commit()

    cover_url = next(
        (
            f"/api/v1/documents/{title_id}/files/{f['id']}/download"
            for f in files_rows
            if f["kind"] == "cover" and f["access_level"] == "public"
        ),
        None,
    )

    categories = (
        [CategoryOut(id=row["category_id"], name=row["category_name"])]
        if row["category_id"] is not None and row["category_name"] is not None
        else []
    )

    files = [
        DocumentFileOut(
            id=f["id"],
            kind=f["kind"],
            original_name=f["original_name"],
            mime_type=f["mime"],
            file_size=f["size"],
            access_level=f["access_level"],
            download_url=f"/api/v1/documents/{title_id}/files/{f['id']}/download",
        )
        for f in files_rows
    ]

    return DocumentDetailResponse(
        id=row["id"],
        doc_type=row["doc_type"],
        call_number=row["call_number"],
        title=row["title"],
        pub_year=row["pub_year"],
        pub_year_raw=row["pub_year_raw"],
        publisher=row["publisher"],
        isbn=row["isbn"],
        language=row["language"],
        summary=row["summary"],
        abstract=row["summary"],
        degree_level=row["degree_level"],
        education_system=row["education_system"],
        program_type=row["education_system"],
        cohort=row["cohort"],
        survey_org=row["survey_org"],
        report_kind=row.get("report_kind"),
        cover_url=cover_url,
        categories=categories,
        contributors=_resolve_contributors(
            contributors_map.get(title_id, []),
            row.get("authors_raw"),
            row.get("supervisor_raw"),
        ),
        availability=_build_availability(row),
        copies=[CopyHoldingOut(**copy) for copy in copies],
        files=files,
    )
