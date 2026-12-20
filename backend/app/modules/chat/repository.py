from sqlalchemy import text
from sqlalchemy.orm import Session


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def fetch_reader_policies(db: Session) -> list[dict]:
    """Read live public circulation policies from reader_types (M11/M12)."""
    rows = db.execute(
        text(
            """
            SELECT
                code,
                name,
                max_items,
                loan_days,
                max_renewals,
                renew_days,
                max_reservations,
                hold_days,
                fine_per_day,
                lost_fee,
                card_fee,
                max_debt
            FROM reader_types
            ORDER BY id ASC
            """
        )
    ).mappings().all()
    return [dict(r) for r in rows]


def _run_catalog_search_query(
    db: Session,
    *,
    query: str,
    doc_type: str | None,
    limit: int,
) -> list[dict]:
    clauses: list[str] = [
        r"""(
            fn_normalize_vi_text(t.title) LIKE '%' || fn_normalize_vi_text(:q_like) || '%' ESCAPE '\'
            OR word_similarity(fn_normalize_vi_text(:q), fn_normalize_vi_text(t.title)) >= 0.55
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
            OR (
                c.name IS NOT NULL
                AND (
                    fn_normalize_vi_text(c.name) LIKE '%' || fn_normalize_vi_text(:q_like) || '%' ESCAPE '\'
                    OR word_similarity(fn_normalize_vi_text(:q), fn_normalize_vi_text(c.name)) >= 0.6
                )
            )
        )"""
    ]
    params: dict[str, object] = {
        "q": query,
        "q_like": _escape_like(query),
        "limit": limit,
    }
    if doc_type:
        clauses.append("t.doc_type = :doc_type")
        params["doc_type"] = doc_type

    where_sql = " AND ".join(clauses)
    rows = db.execute(
        text(
            f"""
            SELECT
                t.id,
                t.call_number,
                t.title,
                t.doc_type,
                t.pub_year,
                c.name AS category_name,
                COALESCE(
                    (
                        SELECT string_agg(a.full_name, ', ' ORDER BY tc.display_order, a.id)
                        FROM title_contributors tc
                        JOIN authors a ON a.id = tc.author_id
                        WHERE tc.title_id = t.id
                    ),
                    t.authors_raw
                ) AS authors,
                COALESCE(vta.total, 0)::INTEGER AS total,
                COALESCE(vta.lend_total, 0)::INTEGER AS lend_total,
                COALESCE(vta.lend_available, 0)::INTEGER AS lend_available,
                COALESCE(vta.out_of_service, 0)::INTEGER AS out_of_service,
                COALESCE(vta.shelves, ARRAY[]::TEXT[]) AS shelves,
                (
                    CASE WHEN lower(t.call_number) = lower(:q) THEN 4.0 ELSE 0.0 END
                    + CASE WHEN fn_normalize_vi_text(t.title) LIKE '%' || fn_normalize_vi_text(:q_like) || '%' ESCAPE '\' THEN 2.0 ELSE 0.0 END
                    + word_similarity(fn_normalize_vi_text(:q), fn_normalize_vi_text(t.title))
                    + CASE WHEN COALESCE(vta.lend_available, 0) > 0 THEN 0.25 ELSE 0.0 END
                ) AS rank_score
            FROM titles t
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN v_title_availability vta ON vta.title_id = t.id
            WHERE {where_sql}
            ORDER BY rank_score DESC, t.pub_year DESC NULLS LAST, t.id ASC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in rows]


def search_public_catalog_for_chat(
    db: Session,
    *,
    query: str,
    doc_type: str | None = None,
    limit: int = 5,
) -> list[dict]:
    """Read-only public catalog retrieval for M12 chatbot; NEVER queries personal reader/loan/fine data."""
    clean = query.strip()
    if not clean:
        return []

    rows = _run_catalog_search_query(db, query=clean, doc_type=doc_type, limit=limit)
    if rows:
        return rows

    # If a doc_type filter yielded nothing, retry across all doc types for the same topic.
    if doc_type is not None:
        rows = _run_catalog_search_query(db, query=clean, doc_type=None, limit=limit)
        if rows:
            return rows

    # Multi-word fallback: require every significant token (>= 2 chars) to appear in title/author/category.
    tokens = [tok for tok in clean.split() if len(tok) >= 2]
    if len(tokens) < 2 or len(tokens) > 6:
        return []

    token_clauses: list[str] = []
    params: dict[str, object] = {"limit": limit}
    for idx, tok in enumerate(tokens):
        key = f"tok_{idx}"
        params[key] = _escape_like(tok)
        token_clauses.append(
            rf"""(
                fn_normalize_vi_text(t.title) LIKE '%' || fn_normalize_vi_text(:{key}) || '%' ESCAPE '\'
                OR COALESCE(fn_normalize_vi_text(c.name), '') LIKE '%' || fn_normalize_vi_text(:{key}) || '%' ESCAPE '\'
                OR COALESCE(fn_normalize_vi_text(t.authors_raw), '') LIKE '%' || fn_normalize_vi_text(:{key}) || '%' ESCAPE '\'
                OR EXISTS (
                    SELECT 1
                    FROM title_contributors tc
                    JOIN authors a ON a.id = tc.author_id
                    WHERE tc.title_id = t.id
                      AND a.normalized_name LIKE '%' || fn_normalize_vi_text(:{key}) || '%' ESCAPE '\'
                )
            )"""
        )

    where_sql = " AND ".join(token_clauses)
    fallback_rows = db.execute(
        text(
            f"""
            SELECT
                t.id,
                t.call_number,
                t.title,
                t.doc_type,
                t.pub_year,
                c.name AS category_name,
                COALESCE(
                    (
                        SELECT string_agg(a.full_name, ', ' ORDER BY tc.display_order, a.id)
                        FROM title_contributors tc
                        JOIN authors a ON a.id = tc.author_id
                        WHERE tc.title_id = t.id
                    ),
                    t.authors_raw
                ) AS authors,
                COALESCE(vta.total, 0)::INTEGER AS total,
                COALESCE(vta.lend_total, 0)::INTEGER AS lend_total,
                COALESCE(vta.lend_available, 0)::INTEGER AS lend_available,
                COALESCE(vta.out_of_service, 0)::INTEGER AS out_of_service,
                COALESCE(vta.shelves, ARRAY[]::TEXT[]) AS shelves
            FROM titles t
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN v_title_availability vta ON vta.title_id = t.id
            WHERE {where_sql}
            ORDER BY COALESCE(vta.lend_available, 0) DESC, t.pub_year DESC NULLS LAST, t.id ASC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()
    return [dict(r) for r in fallback_rows]
