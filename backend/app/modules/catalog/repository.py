import json
from collections import defaultdict

from sqlalchemy import text
from sqlalchemy.orm import Session


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def get_reader_id_by_user(db: Session, user_id: int) -> int | None:
    return db.execute(
        text("SELECT id FROM readers WHERE user_id = :user_id"),
        {"user_id": user_id},
    ).scalar_one_or_none()


def search_documents(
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
) -> tuple[list[dict], int]:
    where_clauses: list[str] = []
    params: dict = {
        "limit": page_size,
        "offset": (page - 1) * page_size,
    }

    if q:
        params["q"] = q
        params["q_like"] = _escape_like(q)
        where_clauses.append(
            r"""(
                fn_normalize_vi_text(t.title) LIKE '%' || fn_normalize_vi_text(:q_like) || '%' ESCAPE '\'
                OR word_similarity(fn_normalize_vi_text(:q), fn_normalize_vi_text(t.title)) >= 0.6
                OR lower(t.call_number) LIKE '%' || lower(:q_like) || '%' ESCAPE '\'
                OR EXISTS (
                    SELECT 1
                    FROM title_contributors tc
                    JOIN authors a ON a.id = tc.author_id
                    WHERE tc.title_id = t.id
                      AND (
                          fn_normalize_vi_text(a.full_name) LIKE '%' || fn_normalize_vi_text(:q_like) || '%' ESCAPE '\'
                          OR word_similarity(fn_normalize_vi_text(:q), a.normalized_name) >= 0.6
                      )
                )
                OR (
                    t.authors_raw IS NOT NULL
                    AND fn_normalize_vi_text(t.authors_raw) LIKE '%' || fn_normalize_vi_text(:q_like) || '%' ESCAPE '\'
                )
            )"""
        )

    if doc_type:
        params["doc_type"] = doc_type
        where_clauses.append("t.doc_type = :doc_type")

    if category_id is not None:
        params["category_id"] = category_id
        where_clauses.append("t.category_id = :category_id")

    if year_from is not None:
        params["year_from"] = year_from
        where_clauses.append("t.pub_year >= :year_from")

    if year_to is not None:
        params["year_to"] = year_to
        where_clauses.append("t.pub_year <= :year_to")

    if available_only:
        where_clauses.append("vta.lend_available > 0")

    where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

    total = db.execute(
        text(
            f"""
            SELECT COUNT(*)::INTEGER
            FROM titles t
            JOIN v_title_availability vta ON vta.title_id = t.id
            {where_sql}
            """
        ),
        params,
    ).scalar_one()

    if total == 0:
        return [], 0

    if q:
        relevance_expr = (
            "(CASE WHEN lower(t.call_number) = lower(:q) THEN 3.0 ELSE 0.0 END "
            r"+ CASE WHEN fn_normalize_vi_text(t.title) LIKE '%' || fn_normalize_vi_text(:q_like) || '%' ESCAPE '\' THEN 1.5 ELSE 0.0 END "
            "+ word_similarity(fn_normalize_vi_text(:q), fn_normalize_vi_text(t.title)))"
        )
    else:
        relevance_expr = "0.0"

    if sort == "year":
        order_sql = "t.pub_year DESC NULLS LAST, t.id DESC"
    elif sort == "loans":
        order_sql = "loan_count DESC, t.pub_year DESC NULLS LAST, t.id DESC"
    elif q:
        order_sql = "relevance_score DESC, t.pub_year DESC NULLS LAST, t.id DESC"
    else:
        order_sql = "t.created_at DESC, t.id DESC"

    rows = db.execute(
        text(
            f"""
            SELECT
                t.id,
                t.doc_type,
                t.call_number,
                t.title,
                t.pub_year,
                t.authors_raw,
                t.supervisor_raw,
                vta.total AS avail_total,
                vta.lend_total AS avail_lend_total,
                vta.lend_available AS avail_lend_available,
                vta.out_of_service AS avail_out_of_service,
                vta.earliest_due_at AS avail_earliest_due_at,
                vta.waiting_count AS avail_waiting_count,
                vta.shelves AS avail_shelves,
                {relevance_expr} AS relevance_score,
                (
                    SELECT COUNT(*)::INTEGER
                    FROM loan_items li
                    JOIN book_copies bc ON bc.id = li.copy_id
                    WHERE bc.title_id = t.id
                ) AS loan_count
            FROM titles t
            JOIN v_title_availability vta ON vta.title_id = t.id
            {where_sql}
            ORDER BY {order_sql}
            LIMIT :limit OFFSET :offset
            """
        ),
        params,
    ).mappings().all()

    return [dict(r) for r in rows], total


def fetch_contributors_by_title_ids(db: Session, title_ids: list[int]) -> dict[int, list[dict]]:
    if not title_ids:
        return {}
    rows = db.execute(
        text(
            """
            SELECT tc.title_id, a.full_name AS name, tc.role
            FROM title_contributors tc
            JOIN authors a ON a.id = tc.author_id
            WHERE tc.title_id = ANY(:title_ids)
            ORDER BY tc.title_id, tc.display_order, tc.role, a.id
            """
        ),
        {"title_ids": title_ids},
    ).mappings().all()
    grouped: dict[int, list[dict]] = defaultdict(list)
    for row in rows:
        grouped[row["title_id"]].append({"name": row["name"], "role": row["role"]})
    return grouped


def fetch_public_covers_by_title_ids(db: Session, title_ids: list[int]) -> dict[int, str]:
    if not title_ids:
        return {}
    rows = db.execute(
        text(
            """
            SELECT title_id, id
            FROM title_files
            WHERE title_id = ANY(:title_ids)
              AND kind = 'cover'
              AND access_level = 'public'
              AND deleted_at IS NULL
            """
        ),
        {"title_ids": title_ids},
    ).mappings().all()
    return {
        row["title_id"]: f"/api/v1/documents/{row['title_id']}/files/{row['id']}/download"
        for row in rows
    }


def log_search(
    db: Session,
    *,
    reader_id: int | None,
    query_text: str,
    filters: dict,
    result_count: int,
) -> None:
    db.execute(
        text(
            """
            INSERT INTO search_logs (reader_id, query_text, filters, result_count)
            VALUES (:reader_id, :query_text, CAST(:filters AS jsonb), :result_count)
            """
        ),
        {
            "reader_id": reader_id,
            "query_text": query_text,
            "filters": json.dumps(filters, ensure_ascii=False),
            "result_count": result_count,
        },
    )


def get_document_detail(db: Session, title_id: int) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT
                t.id,
                t.doc_type,
                t.call_number,
                t.title,
                t.pub_year,
                t.pub_year_raw,
                COALESCE(p.name, t.publisher_raw) AS publisher,
                t.isbn,
                t.language,
                t.summary,
                t.degree_level,
                t.education_system,
                t.cohort,
                t.survey_org,
                t.report_kind,
                t.authors_raw,
                t.supervisor_raw,
                c.id AS category_id,
                c.name AS category_name,
                vta.total AS avail_total,
                vta.lend_total AS avail_lend_total,
                vta.lend_available AS avail_lend_available,
                vta.out_of_service AS avail_out_of_service,
                vta.earliest_due_at AS avail_earliest_due_at,
                vta.waiting_count AS avail_waiting_count,
                vta.shelves AS avail_shelves
            FROM titles t
            JOIN v_title_availability vta ON vta.title_id = t.id
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN publishers p ON p.id = t.publisher_id
            WHERE t.id = :title_id
            """
        ),
        {"title_id": title_id},
    ).mappings().first()
    return dict(row) if row else None


def fetch_public_copies(db: Session, title_id: int) -> list[dict]:
    # Never expose borrower identity in the public catalog endpoint; only expose due_at.
    rows = db.execute(
        text(
            """
            SELECT
                bc.id,
                bc.barcode,
                s.code AS shelf,
                bc.circulation_type,
                bc.status,
                li.due_at
            FROM book_copies bc
            JOIN shelves s ON s.id = bc.shelf_id
            LEFT JOIN loan_items li ON li.copy_id = bc.id AND li.status = 'borrowed'
            WHERE bc.title_id = :title_id
              AND bc.status <> 'withdrawn'
            ORDER BY s.code, bc.barcode
            """
        ),
        {"title_id": title_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def fetch_staff_copies(db: Session, title_id: int) -> list[dict]:
    # Staff view (M3b): includes withdrawn copies and active borrower name for desk management.
    rows = db.execute(
        text(
            """
            SELECT
                bc.id,
                bc.barcode,
                s.code AS shelf,
                bc.circulation_type,
                bc.status,
                li.due_at,
                u.full_name AS borrower_name
            FROM book_copies bc
            JOIN shelves s ON s.id = bc.shelf_id
            LEFT JOIN loan_items li ON li.copy_id = bc.id AND li.status = 'borrowed'
            LEFT JOIN loans l ON l.id = li.loan_id
            LEFT JOIN readers rd ON rd.id = l.reader_id
            LEFT JOIN users u ON u.id = rd.user_id
            WHERE bc.title_id = :title_id
            ORDER BY
                CASE WHEN bc.status = 'withdrawn' THEN 1 ELSE 0 END,
                s.code,
                bc.barcode
            """
        ),
        {"title_id": title_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def fetch_active_title_files(db: Session, title_id: int) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT id, title_id, kind, access_level, original_name, mime, size
            FROM title_files
            WHERE title_id = :title_id
              AND deleted_at IS NULL
            ORDER BY
                CASE kind
                    WHEN 'cover' THEN 0
                    WHEN 'full_text' THEN 1
                    WHEN 'toc' THEN 2
                    ELSE 3
                END,
                uploaded_at DESC
            """
        ),
        {"title_id": title_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def log_title_view(db: Session, *, title_id: int, user_id: int | None) -> None:
    db.execute(
        text(
            "INSERT INTO title_views (title_id, user_id, action) VALUES (:title_id, :user_id, 'view')"
        ),
        {"title_id": title_id, "user_id": user_id},
    )
