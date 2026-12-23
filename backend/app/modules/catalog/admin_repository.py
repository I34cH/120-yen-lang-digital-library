from datetime import date
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session


def _escape_like(val: str) -> str:
    return val.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def get_title_admin(db: Session, title_id: int, *, for_update: bool = False) -> dict | None:
    lock = "FOR UPDATE OF t" if for_update else ""
    row = db.execute(
        text(
            f"""
            SELECT
                t.id,
                t.call_number,
                t.doc_type,
                t.title,
                t.category_id,
                c.name AS category_name,
                t.publisher_id,
                p.name AS publisher,
                t.pub_year,
                t.isbn,
                t.language,
                t.summary,
                t.degree_level,
                t.education_system,
                t.cohort,
                t.survey_org,
                t.report_kind
            FROM titles t
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN publishers p ON p.id = t.publisher_id
            WHERE t.id = :tid
            {lock}
            """
        ),
        {"tid": title_id},
    ).mappings().first()
    return dict(row) if row else None


def find_similar_titles(
    db: Session,
    *,
    title: str,
    pub_year: int | None,
    exclude_title_id: int | None = None,
) -> list[dict]:
    if pub_year is None:
        return []
    clauses = [
        "t.pub_year = :pub_year",
        "similarity(fn_normalize_vi_text(t.title), fn_normalize_vi_text(:title)) > 0.8",
    ]
    params: dict[str, object] = {"title": title, "pub_year": pub_year}
    if exclude_title_id is not None:
        clauses.append("t.id <> :excl")
        params["excl"] = exclude_title_id
    rows = db.execute(
        text(
            f"""
            SELECT
                t.id,
                t.call_number,
                t.title,
                t.pub_year,
                ROUND(similarity(fn_normalize_vi_text(t.title), fn_normalize_vi_text(:title))::NUMERIC, 4)::FLOAT AS similarity
            FROM titles t
            WHERE {' AND '.join(clauses)}
            ORDER BY similarity DESC, t.id ASC
            LIMIT 5
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows]


def get_or_create_publisher_by_name(db: Session, name: str) -> int:
    clean = name.strip()
    existing = db.execute(
        text(
            """
            SELECT id FROM publishers
            WHERE normalized_name = fn_normalize_vi_text(:nm)
               OR lower(name) = lower(:nm)
            ORDER BY id ASC
            LIMIT 1
            """
        ),
        {"nm": clean},
    ).scalar_one_or_none()
    if existing is not None:
        return int(existing)
    return int(
        db.execute(
            text(
                """
                INSERT INTO publishers (name, normalized_name)
                VALUES (:nm, fn_normalize_vi_text(:nm))
                ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
                RETURNING id
                """
            ),
            {"nm": clean},
        ).scalar_one()
    )


def get_or_create_author_by_name(db: Session, full_name: str) -> int:
    clean = full_name.strip()
    existing = db.execute(
        text(
            """
            SELECT id FROM authors
            WHERE normalized_name = fn_normalize_vi_text(:nm)
               OR lower(full_name) = lower(:nm)
            ORDER BY id ASC
            LIMIT 1
            """
        ),
        {"nm": clean},
    ).scalar_one_or_none()
    if existing is not None:
        return int(existing)
    return int(
        db.execute(
            text(
                """
                INSERT INTO authors (full_name, normalized_name)
                VALUES (:nm, fn_normalize_vi_text(:nm))
                RETURNING id
                """
            ),
            {"nm": clean},
        ).scalar_one()
    )


def resolve_category_id(db: Session, *, category_id: int | None, category_text: str | None) -> int | None:
    if category_id is not None:
        found = db.execute(text("SELECT id FROM categories WHERE id = :id"), {"id": category_id}).scalar_one_or_none()
        return int(found) if found is not None else -1
    if category_text is not None and category_text.strip():
        clean = category_text.strip()
        found = db.execute(
            text(
                """
                SELECT id FROM categories
                WHERE lower(code) = lower(:val)
                   OR lower(name) = lower(:val)
                   OR fn_normalize_vi_text(name) = fn_normalize_vi_text(:val)
                ORDER BY id ASC
                LIMIT 1
                """
            ),
            {"val": clean},
        ).scalar_one_or_none()
        return int(found) if found is not None else -1
    return None


def resolve_publisher_id(db: Session, *, publisher_id: int | None, publisher_text: str | None) -> int | None:
    if publisher_id is not None:
        found = db.execute(text("SELECT id FROM publishers WHERE id = :id"), {"id": publisher_id}).scalar_one_or_none()
        return int(found) if found is not None else -1
    if publisher_text is not None and publisher_text.strip():
        return get_or_create_publisher_by_name(db, publisher_text.strip())
    return None


def resolve_shelf(db: Session, *, shelf_id: int | None, shelf_code: str | None) -> dict | None:
    if shelf_id is not None:
        row = db.execute(
            text("SELECT id, code, location FROM shelves WHERE id = :id"),
            {"id": shelf_id},
        ).mappings().first()
        return dict(row) if row else None
    if shelf_code is not None and shelf_code.strip():
        row = db.execute(
            text("SELECT id, code, location FROM shelves WHERE lower(code) = lower(:code)"),
            {"code": shelf_code.strip()},
        ).mappings().first()
        return dict(row) if row else None
    return None


def fetch_title_contributors(db: Session, title_id: int) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT a.id AS author_id, a.full_name AS name, tc.role, tc.display_order
            FROM title_contributors tc
            JOIN authors a ON a.id = tc.author_id
            WHERE tc.title_id = :tid
            ORDER BY tc.display_order ASC, tc.role ASC, a.id ASC
            """
        ),
        {"tid": title_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def replace_title_contributors(db: Session, title_id: int, contributors: list[tuple[str, str]]) -> None:
    """Replace title_contributors rows cleanly, deduplicating (author_id, role) while preserving order."""
    db.execute(text("DELETE FROM title_contributors WHERE title_id = :tid"), {"tid": title_id})
    seen: set[tuple[int, str]] = set()
    order = 1
    for name, role in contributors:
        clean = name.strip()
        if not clean:
            continue
        aid = get_or_create_author_by_name(db, clean)
        key = (aid, role)
        if key in seen:
            continue
        seen.add(key)
        db.execute(
            text(
                """
                INSERT INTO title_contributors (title_id, author_id, role, display_order)
                VALUES (:tid, :aid, :role, :ord)
                """
            ),
            {"tid": title_id, "aid": aid, "role": role, "ord": order},
        )
        order += 1


def insert_catalog_edit(
    db: Session,
    *,
    title_id: int | None,
    entity_type: str,
    entity_id: int,
    field_name: str,
    old_value: str | None,
    new_value: str | None,
    edited_by: int,
    batch_edit_id: UUID | None = None,
) -> int:
    return int(
        db.execute(
            text(
                """
                INSERT INTO catalog_edits
                    (batch_edit_id, title_id, entity_type, entity_id, field_name, old_value, new_value, edited_by)
                VALUES
                    (:bid, :tid, :etype, :eid, :fname, :old_v, :new_v, :actor)
                RETURNING id
                """
            ),
            {
                "bid": batch_edit_id,
                "tid": title_id,
                "etype": entity_type,
                "eid": entity_id,
                "fname": field_name,
                "old_v": old_value,
                "new_v": new_value,
                "actor": edited_by,
            },
        ).scalar_one()
    )


def list_title_edits(db: Session, title_id: int) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT
                ce.id,
                ce.batch_edit_id,
                ce.title_id,
                ce.entity_type,
                ce.entity_id,
                ce.field_name,
                ce.old_value,
                ce.new_value,
                u.full_name AS editor_name,
                ce.edited_at,
                ce.is_undone,
                ce.undone_at
            FROM catalog_edits ce
            LEFT JOIN users u ON u.id = ce.edited_by
            WHERE ce.title_id = :tid
            ORDER BY ce.edited_at DESC, ce.id DESC
            LIMIT 200
            """
        ),
        {"tid": title_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def get_copy_with_shelf(db: Session, copy_id: int, *, for_update: bool = False) -> dict | None:
    lock = "FOR UPDATE OF bc" if for_update else ""
    row = db.execute(
        text(
            f"""
            SELECT
                bc.id,
                bc.title_id,
                bc.barcode,
                bc.shelf_id,
                s.code AS shelf,
                bc.source,
                bc.price,
                bc.circulation_type,
                bc.status,
                bc.created_at
            FROM book_copies bc
            JOIN shelves s ON s.id = bc.shelf_id
            WHERE bc.id = :cid
            {lock}
            """
        ),
        {"cid": copy_id},
    ).mappings().first()
    return dict(row) if row else None


def get_max_copy_sequence_for_title(db: Session, title_id: int) -> int:
    return int(
        db.execute(
            text("SELECT COUNT(*)::INTEGER FROM book_copies WHERE title_id = :tid"),
            {"tid": title_id},
        ).scalar_one()
    )


def list_reference_items(db: Session, entity: str, *, q: str | None = None) -> list[dict]:
    params: dict[str, object] = {}
    q_clean = q.strip() if q and q.strip() else None
    if q_clean:
        params["pat"] = f"%{_escape_like(q_clean)}%"

    if entity == "categories":
        where = "WHERE (c.code ILIKE :pat ESCAPE '\\' OR c.name ILIKE :pat ESCAPE '\\')" if q_clean else ""
        sql = f"""
            SELECT c.id, c.code, c.name, COUNT(t.id)::INTEGER AS usage_count
            FROM categories c
            LEFT JOIN titles t ON t.category_id = c.id
            {where}
            GROUP BY c.id
            ORDER BY c.code ASC, c.id ASC
            LIMIT 500
        """
    elif entity == "publishers":
        where = (
            r"WHERE (p.name ILIKE :pat ESCAPE '\' OR p.normalized_name LIKE '%' || "
            r"replace(replace(replace(fn_normalize_vi_text(:q_raw), '\', '\\'), '%', '\%'), '_', '\_') "
            r"|| '%' ESCAPE '\')"
            if q_clean
            else ""
        )
        if q_clean:
            params["q_raw"] = q_clean
        sql = f"""
            SELECT p.id, p.name, COUNT(t.id)::INTEGER AS usage_count
            FROM publishers p
            LEFT JOIN titles t ON t.publisher_id = p.id
            {where}
            GROUP BY p.id
            ORDER BY usage_count DESC, p.name ASC, p.id ASC
            LIMIT 500
        """
    elif entity == "authors":
        where = (
            r"WHERE (a.full_name ILIKE :pat ESCAPE '\' OR a.normalized_name LIKE '%' || "
            r"replace(replace(replace(fn_normalize_vi_text(:q_raw), '\', '\\'), '%', '\%'), '_', '\_') "
            r"|| '%' ESCAPE '\')"
            if q_clean
            else ""
        )
        if q_clean:
            params["q_raw"] = q_clean
        sql = f"""
            SELECT a.id, a.full_name, COUNT(DISTINCT tc.title_id)::INTEGER AS usage_count
            FROM authors a
            LEFT JOIN title_contributors tc ON tc.author_id = a.id
            {where}
            GROUP BY a.id
            ORDER BY usage_count DESC, a.full_name ASC, a.id ASC
            LIMIT 500
        """
    elif entity == "faculties":
        where = "WHERE (f.code ILIKE :pat ESCAPE '\\' OR f.name ILIKE :pat ESCAPE '\\')" if q_clean else ""
        sql = f"""
            SELECT f.id, f.code, f.name, COUNT(r.id)::INTEGER AS usage_count
            FROM faculties f
            LEFT JOIN readers r ON r.faculty_id = f.id
            {where}
            GROUP BY f.id
            ORDER BY f.code ASC, f.id ASC
            LIMIT 500
        """
    elif entity == "shelves":
        where = "WHERE (s.code ILIKE :pat ESCAPE '\\' OR s.location ILIKE :pat ESCAPE '\\')" if q_clean else ""
        sql = f"""
            SELECT s.id, s.code, s.location, COUNT(bc.id)::INTEGER AS usage_count
            FROM shelves s
            LEFT JOIN book_copies bc ON bc.shelf_id = s.id
            {where}
            GROUP BY s.id
            ORDER BY s.code ASC, s.id ASC
            LIMIT 500
        """
    else:
        raise ValueError(f"Unsupported entity: {entity}")

    rows = db.execute(text(sql), params).mappings().all()
    return [dict(r) for r in rows]


def get_reference_usage_count(db: Session, entity: str, item_id: int) -> int:
    queries = {
        "categories": "SELECT COUNT(*)::INTEGER FROM titles WHERE category_id = :id",
        "publishers": "SELECT COUNT(*)::INTEGER FROM titles WHERE publisher_id = :id",
        "authors": "SELECT COUNT(DISTINCT title_id)::INTEGER FROM title_contributors WHERE author_id = :id",
        "faculties": "SELECT COUNT(*)::INTEGER FROM readers WHERE faculty_id = :id",
        "shelves": "SELECT COUNT(*)::INTEGER FROM book_copies WHERE shelf_id = :id",
    }
    return int(db.execute(text(queries[entity]), {"id": item_id}).scalar_one())


def list_quality_queue(
    db: Session,
    *,
    doc_type: str | None = None,
    source_sheet: str | None = None,
    missing_field: str | None = None,
    max_score: float | None = None,
    limit: int = 100,
    offset: int = 0,
) -> tuple[list[dict], int]:
    clauses: list[str] = []
    params: dict[str, object] = {
        "limit": limit,
        "offset": offset,
        "cur_year": date.today().year,
    }

    if doc_type:
        clauses.append("vq.doc_type = :doc_type")
        params["doc_type"] = doc_type
    if source_sheet and source_sheet.strip():
        clauses.append("COALESCE(vq.source_sheet, '') ILIKE :sheet ESCAPE '\\'")
        params["sheet"] = f"%{_escape_like(source_sheet.strip())}%"
    if missing_field and missing_field.strip():
        mf = missing_field.strip().lower()
        if mf == "author":
            mf = "authors"
        clauses.append(":mf = ANY(vq.missing_fields)")
        params["mf"] = mf
    if max_score is not None:
        clauses.append("vq.completeness_score <= :max_score")
        params["max_score"] = max_score
    else:
        # Default queue shows incomplete titles OR titles having automatic warnings / needs_review flags.
        clauses.append(
            """
            (
                vq.completeness_score < 100
                OR length(trim(t.title)) < 3
                OR t.title ~ '^[[:punct:]]'
                OR (t.pub_year IS NOT NULL AND (t.pub_year < 1800 OR t.pub_year > :cur_year))
                OR EXISTS (
                    SELECT 1 FROM title_field_flags ff
                    WHERE ff.title_id = t.id AND ff.flag_type = 'needs_review'
                )
                OR EXISTS (
                    SELECT 1
                    FROM title_contributors tc1
                    JOIN title_contributors tc2
                      ON tc2.title_id = tc1.title_id
                     AND tc2.author_id = tc1.author_id
                    WHERE tc1.title_id = t.id
                      AND tc1.role = 'author'
                      AND tc2.role = 'supervisor'
                )
            )
            """
        )

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    total = int(
        db.execute(
            text(
                f"""
                SELECT COUNT(*)::INTEGER
                FROM v_title_quality vq
                JOIN titles t ON t.id = vq.title_id
                {where_sql}
                """
            ),
            params,
        ).scalar_one()
    )

    if total == 0:
        return [], 0

    rows = db.execute(
        text(
            f"""
            SELECT
                t.id,
                vq.title_id,
                t.call_number,
                t.title,
                vq.doc_type,
                vq.source_sheet,
                vq.completeness_score::FLOAT AS completeness_score,
                vq.missing_fields,
                t.pub_year,
                (
                    COALESCE((
                        SELECT COUNT(*)::INTEGER
                        FROM loan_items li
                        JOIN book_copies bc ON bc.id = li.copy_id
                        WHERE bc.title_id = t.id
                    ), 0)
                    + COALESCE((
                        SELECT COUNT(*)::INTEGER
                        FROM title_views tv
                        WHERE tv.title_id = t.id
                    ), 0)
                )::INTEGER AS usage_score,
                EXISTS (
                    SELECT 1
                    FROM title_contributors tc1
                    JOIN title_contributors tc2
                      ON tc2.title_id = tc1.title_id
                     AND tc2.author_id = tc1.author_id
                    WHERE tc1.title_id = t.id
                      AND tc1.role = 'author'
                      AND tc2.role = 'supervisor'
                ) AS same_author_supervisor,
                EXISTS (
                    SELECT 1
                    FROM title_field_flags ff
                    WHERE ff.title_id = t.id AND ff.flag_type = 'needs_review'
                ) AS has_needs_review
            FROM v_title_quality vq
            JOIN titles t ON t.id = vq.title_id
            {where_sql}
            ORDER BY usage_score DESC, vq.completeness_score ASC, t.id ASC
            LIMIT :limit OFFSET :offset
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows], total
