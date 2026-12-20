import re
import unicodedata

from fastapi import HTTPException
from sqlalchemy.orm import Session

from backend.app.core import config
from backend.app.modules.chat import providers, repository
from backend.app.modules.chat.schemas import ChatAskRequest, ChatAskResponse, ChatHistoryItem, ChatLang, ChatSourceOut

MAX_HISTORY_TURNS = 6

# Personal-data / borrower-identity queries MUST be refused even when a Bearer token is present (Spec M12).
PERSONAL_DATA_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\b(toi|minh|em)\s+(co\s+)?(dang\s+muon|da\s+muon|muon\s+nhung|dang\s+no|con\s+no|no\s+bao\s+nhieu|bi\s+phat|co\s+phat|qua\s+han|dang\s+giu\s+cho)\b"
    ),
    re.compile(
        r"\b(sach|tai lieu|phieu muon|lich su muon|tien phat|no phat|giu cho|the ban doc|han the|thong bao|danh sach doc)\s+(cua\s+)?(toi|minh|em)\b"
    ),
    re.compile(
        r"\b(xem|kiem tra|tra cuu)\s+(no phat|no|phat|lich su|phieu muon|sach dang muon|the)\s+(cua\s+)?(toi|minh|em)\b"
    ),
    re.compile(r"\b(ai\s+dang\s+muon|nguoi\s+dang\s+muon|ban\s+doc\s+nao\s+dang\s+muon)\b"),
    re.compile(
        r"\bmy\s+(loans?|borrowed|books?|fines?|debt|holds?|reservations?|card|account|history|notifications?)\b"
    ),
    re.compile(r"\bdo\s+i\s+owe\b"),
    re.compile(r"\bam\s+i\s+(borrowing|overdue|fined|locked)\b"),
    re.compile(r"\b(what\s+have\s+i\s+borrowed|have\s+i\s+borrowed|who\s+is\s+borrowing|who\s+borrowed)\b"),
    re.compile(
        r"\b(do\s+i\s+have|have\s+i\s+got)\s+(any\s+)?(loans?|borrowed|overdue|fines?|debt|holds?|books?\s+out)\b"
    ),
)

FOLLOWUP_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(con\s+(cuon|quyen|tai\s+lieu|sach|luan\s+van)\s+nao\s+khac|them\s+tai\s+lieu|goi\s+y\s+them|con\s+nua\s+khong)\b"),
    re.compile(r"\b(any\s+other|more\s+books?|more\s+like\s+this|anything\s+else|other\s+titles?)\b"),
)

GREETING_WORDS = frozenset(
    {
        "xin", "chao", "hello", "hi", "hey", "alo", "help", "tro", "giup",
        "ban", "la", "ai", "lam", "duoc", "gi", "what", "can", "you", "do",
    }
)

HOURS_KEYWORDS = (
    "gio mo cua", "thoi gian mo cua", "thoi gian phuc vu", "may gio", "mo cua", "dong cua",
    "dia chi", "lien he", "so dien thoai", "opening hours", "library hours", "open hours",
    "contact", "address", "location",
)
RENEW_KEYWORDS = ("gia han", "renew", "renewal", "extend loan", "extend due")
RESERVE_KEYWORDS = ("giu cho", "dat truoc", "dat cho", "hang cho", "reserve", "reservation", "hold queue", "place a hold")
RULES_KEYWORDS = (
    "quy dinh", "muon tra", "thoi han muon", "han muc", "duoc muon bao nhieu", "muon toi da",
    "tien phat", "muc phat", "tre han", "mat sach", "dang ky the", "lam the", "chinh sach",
    "borrowing rule", "borrowing period", "borrowing limit", "loan policy", "loan quota",
    "loan period", "loan limit", "quota", "policy", "policies", "how many books",
    "fine", "fines", "overdue fee", "late fee", "lost book", "library card",
)
SEARCH_HELP_KEYWORDS = (
    "cach tra cuu", "huong dan tra cuu", "cach tim sach", "cach tim tai lieu",
    "how to search", "how do i search", "search guide",
)
CATALOG_INTENT_KEYWORDS = (
    "goi y", "tim sach", "tim tai lieu", "co sach", "co tai lieu", "co luan van", "co luan an",
    "tai lieu ve", "sach ve", "luan van ve", "luan an ve", "khoa luan ve", "bao cao ve",
    "ky yeu", "giao trinh", "tac gia", "recommend", "suggest", "books about", "books on",
    "theses on", "theses about", "dissertations on", "documents about", "thesis about",
    "papers on", "find books", "find documents", "looking for",
)

STOPWORDS = frozenset(
    {
        # Vietnamese conversational/filler words
        "toi", "minh", "em", "ban", "cho", "xin", "hay", "giup", "voi", "nhe", "a", "oi",
        "goi", "y", "tim", "kiem", "tra", "cuu", "xem", "co", "khong", "nao", "nhung", "cac",
        "mot", "vai", "them", "khac", "ve", "cua", "trong", "tai", "lieu", "sach", "cuon",
        "quyen", "giao", "trinh", "hoac", "va", "la", "gi", "the", "thu", "vien", "muc", "danh",
        "luan", "van", "an", "khoa", "bao", "cao", "hoc", "ky", "yeu", "de", "tai", "duoc",
        "muon", "doc", "tham", "khao", "hay", "nhat", "tot", "moi", "con", "nua", "nay", "do",
        # English conversational/filler words
        "can", "you", "please", "recommend", "suggest", "find", "search", "show", "me", "some",
        "any", "other", "more", "about", "on", "for", "of", "the", "a", "an", "in", "to", "or",
        "and", "is", "are", "books", "book", "documents", "document", "titles", "title",
        "materials", "thesis", "theses", "dissertation", "dissertations", "papers", "paper",
        "library", "catalog", "catalogue", "looking", "need", "want", "do", "have", "there",
        "like", "this", "what", "how",
    }
)

EN_TO_VI_SYNONYMS: tuple[tuple[str, str], ...] = (
    ("database systems", "co so du lieu"),
    ("database", "co so du lieu"),
    ("databases", "co so du lieu"),
    ("information systems", "he thong thong tin"),
    ("computer network", "mang may tinh"),
    ("network", "mang may tinh"),
    ("operating system", "he dieu hanh"),
    ("machine learning", "hoc may"),
    ("archival", "luu tru"),
    ("archives", "luu tru"),
    ("archive", "luu tru"),
    ("office", "van phong"),
    ("management", "quan tri"),
)


def _normalize_text(raw: str) -> str:
    text_val = raw.replace("đ", "d").replace("Đ", "D")
    nfkd = unicodedata.normalize("NFKD", text_val)
    no_accents = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    lowered = no_accents.lower()
    cleaned = re.sub(r"[^\w\s.\-]", " ", lowered)
    return re.sub(r"\s+", " ", cleaned).strip()


def _is_personal_data_query(norm_q: str) -> bool:
    return any(pattern.search(norm_q) for pattern in PERSONAL_DATA_PATTERNS)


def _is_followup_query(norm_q: str) -> bool:
    return any(pattern.search(norm_q) for pattern in FOLLOWUP_PATTERNS)


def _is_pure_greeting(norm_q: str) -> bool:
    tokens = [tok for tok in re.split(r"[\s,;:/?]+", norm_q) if tok]
    return bool(tokens) and all(tok in GREETING_WORDS for tok in tokens)


def _detect_exclusive_doc_type(norm_q: str) -> str | None:
    """Detect doc_type filter only when the user specifically asks for a single document type."""
    if " hoac " in f" {norm_q} " or " or " in f" {norm_q} " or "tai lieu" in norm_q:
        return None
    if "luan an" in norm_q or "dissertation" in norm_q:
        return "dissertation"
    if "luan van" in norm_q or "master thesis" in norm_q:
        return "thesis"
    if "khoa luan" in norm_q or "graduation thesis" in norm_q:
        return "graduation_thesis"
    if "bao cao khoa hoc" in norm_q or "research report" in norm_q:
        return "research_report"
    if "ky yeu" in norm_q or "proceedings" in norm_q:
        return "proceedings"
    return None


def _extract_topic_query(raw_question: str) -> str:
    norm = _normalize_text(raw_question)
    call_match = re.search(r"\b[a-z]{1,4}(?:-[a-z]{1,4})?\.\d{1,5}\b", norm)
    if call_match:
        return call_match.group(0)

    tokens = [tok for tok in re.split(r"[\s,;:/?]+", norm) if tok]
    kept = [tok for tok in tokens if tok not in STOPWORDS and len(tok) >= 2]
    return " ".join(kept[:6]).strip()


def _format_vnd(amount: object) -> str:
    return f"{int(round(float(amount))):,} đ".replace(",", ".")


def _format_availability(row: dict, lang: ChatLang) -> str:
    total = int(row.get("total") or 0)
    lend_total = int(row.get("lend_total") or 0)
    lend_avail = int(row.get("lend_available") or 0)
    out_of_service = int(row.get("out_of_service") or 0)
    shelves = [s for s in (row.get("shelves") or []) if s]
    shelf_note = (
        f" (kệ {', '.join(shelves[:2])})"
        if (shelves and lang == "vi")
        else (f" (shelf {', '.join(shelves[:2])})" if shelves else "")
    )

    if total == 0:
        return "Chưa có bản sao" if lang == "vi" else "No physical copies"
    if total > 0 and out_of_service >= total:
        return "Tạm không phục vụ" if lang == "vi" else "Temporarily unavailable"
    if lend_total == 0:
        return "Chỉ đọc tại chỗ" if lang == "vi" else "In-library reading only"
    if lend_avail > 0:
        return (
            f"Còn {lend_avail}/{lend_total} bản cho mượn{shelf_note}"
            if lang == "vi"
            else f"{lend_avail}/{lend_total} lendable copies available{shelf_note}"
        )
    return (
        "Hiện đang hết bản cho mượn (có thể đặt giữ chỗ)"
        if lang == "vi"
        else "All lendable copies checked out (hold available)"
    )


def _format_policies_summary(policies: list[dict], lang: ChatLang) -> str:
    if not policies:
        return (
            "Chính sách mượn trả đang được cập nhật từ hệ thống."
            if lang == "vi"
            else "Circulation policies are currently being updated."
        )
    lines: list[str] = []
    for p in policies:
        if lang == "vi":
            lines.append(
                f"- {p['name']}: mượn tối đa {p['max_items']} bản trong {p['loan_days']} ngày, "
                f"gia hạn tối đa {p['max_renewals']} lần (mỗi lần +{p['renew_days']} ngày), "
                f"giữ chỗ tối đa {p['max_reservations']} tài liệu (hạn lấy {p['hold_days']} ngày), "
                f"phạt trễ {_format_vnd(p['fine_per_day'])}/ngày, trần nợ {_format_vnd(p['max_debt'])}."
            )
        else:
            lines.append(
                f"- {p['name']}: up to {p['max_items']} items for {p['loan_days']} days, "
                f"up to {p['max_renewals']} renewals (+{p['renew_days']} days each), "
                f"up to {p['max_reservations']} active holds (pickup within {p['hold_days']} days), "
                f"overdue fine {int(round(float(p['fine_per_day']))):,} VND/day, max debt {int(round(float(p['max_debt']))):,} VND."
            )
    return "\n".join(lines)


def _privacy_refusal(lang: ChatLang) -> ChatAskResponse:
    if lang == "en":
        answer = (
            "I can only answer questions using public library catalog data and general policies. "
            "I do not have access to personal reader records (active loans, fines, holds, or card history). "
            "Please sign in and open My Account (/tai-khoan) to view your personal information."
        )
    else:
        answer = (
            "Trợ lý thư viện chỉ tra cứu danh mục công khai và quy định chung, "
            "không truy cập dữ liệu cá nhân của bạn đọc (sách đang mượn, nợ phí, giữ chỗ hay lịch sử thẻ). "
            "Bạn vui lòng đăng nhập và mở mục Trang của tôi (/tai-khoan) để kiểm tra thông tin cá nhân."
        )
    return ChatAskResponse(answer=answer, sources=[])


def _build_local_answer(
    *,
    norm_q: str,
    lang: ChatLang,
    policies: list[dict],
    catalog_rows: list[dict],
    is_catalog_intent: bool,
    opening_hours: str,
) -> tuple[str, list[dict]]:
    has_hours = any(k in norm_q for k in HOURS_KEYWORDS)
    has_renew = any(k in norm_q for k in RENEW_KEYWORDS)
    has_reserve = any(k in norm_q for k in RESERVE_KEYWORDS)
    has_rules = any(k in norm_q for k in RULES_KEYWORDS)
    has_search_help = any(k in norm_q for k in SEARCH_HELP_KEYWORDS)

    sections: list[str] = []
    used_sources: list[dict] = []

    if has_hours:
        if opening_hours.strip():
            sections.append(
                f"Giờ phục vụ thư viện: {opening_hours.strip()}."
                if lang == "vi"
                else f"Library opening hours: {opening_hours.strip()}."
            )
        else:
            sections.append(
                "Thông tin giờ mở cửa và địa chỉ liên hệ chính thức đang được cập nhật tại trang Liên hệ (/lien-he)."
                if lang == "vi"
                else "Official opening hours and contact details are kept up to date on the Contact (/lien-he) page."
            )

    if has_renew:
        policy_snippet = _format_policies_summary(policies, lang)
        if lang == "vi":
            sections.append(
                "Để tự gia hạn sách đang mượn:\n"
                "1. Đăng nhập và mở Trang của tôi (/tai-khoan) → tab Đang mượn, bấm Gia hạn (hoặc nhờ thủ thư gia hạn tại quầy).\n"
                "2. Điều kiện gia hạn (M5e): sách mượn về (không áp dụng cho đọc tại chỗ), chưa quá hạn, chưa hết lượt gia hạn, không có bạn đọc khác đang chờ giữ chỗ, và thẻ còn hiệu lực.\n"
                f"Hạn mức hiện hành theo loại bạn đọc:\n{policy_snippet}"
            )
        else:
            sections.append(
                "To renew a borrowed book:\n"
                "1. Sign in and open My Account (/tai-khoan) → Active Loans, then click Renew (or ask at the circulation desk).\n"
                "2. Eligibility rules: home loans only (not in-library reading), not overdue, below max renewals, no waiting hold queue, and an active unexpired card.\n"
                f"Current limits by reader type:\n{policy_snippet}"
            )
    elif has_reserve:
        policy_snippet = _format_policies_summary(policies, lang)
        if lang == "vi":
            sections.append(
                "Quy định đặt giữ chỗ (M6):\n"
                "- Chỉ đặt giữ chỗ khi đầu tài liệu đã hết bản cho mượn trên kệ (nếu còn bản, bạn có thể đến mượn trực tiếp).\n"
                "- Mở trang chi tiết tài liệu tại /tra-cuu và bấm Đặt giữ chỗ (yêu cầu thẻ đang hoạt động, còn hạn và chưa đang mượn tài liệu đó).\n"
                "- Khi có bản trả về, hệ thống gửi thông báo trong mục Thông báo và giữ bản trên kệ theo số ngày quy định.\n"
                f"Giới hạn hiện hành:\n{policy_snippet}"
            )
        else:
            sections.append(
                "Reservation rules (M6):\n"
                "- Holds are available only when no lendable copy is available on the shelf.\n"
                "- Open the title detail page via /tra-cuu and click Place Hold (requires an active, unexpired card).\n"
                "- When a copy is returned, you will receive an in-app notification to pick it up within the hold window.\n"
                f"Current limits:\n{policy_snippet}"
            )
    elif has_rules:
        policy_snippet = _format_policies_summary(policies, lang)
        if lang == "vi":
            sections.append(
                "Quy định mượn trả hiện hành của thư viện:\n"
                f"{policy_snippet}\n"
                "- Luận án, luận văn và kỷ yếu mặc định phục vụ đọc tại chỗ (trả trong ngày).\n"
                "- Hạn trả rơi vào Chủ nhật sẽ tự động lùi sang thứ Hai và không vượt quá ngày hết hạn thẻ."
            )
        else:
            sections.append(
                "Current library borrowing policies:\n"
                f"{policy_snippet}\n"
                "- Dissertations, theses, and proceedings default to in-library reading (same-day return).\n"
                "- Due dates falling on Sunday automatically move to Monday and never exceed card expiry."
            )

    if has_search_help:
        if lang == "vi":
            sections.append(
                "Cách tra cứu tài liệu nhanh:\n"
                "- Mở trang Tra cứu (/tra-cuu) và nhập tên tài liệu, tác giả hoặc ký hiệu xếp giá (hỗ trợ gõ không dấu và gần đúng).\n"
                "- Có thể lọc theo loại tài liệu, chủ đề, năm xuất bản hoặc chọn Chỉ hiện sách còn trên kệ."
            )
        else:
            sections.append(
                "How to search the catalog:\n"
                "- Open Catalog Search (/tra-cuu) and enter a title, author, or call number (accent-insensitive fuzzy search is supported).\n"
                "- Filter by document type, subject category, publication year, or Available copies only."
            )

    if catalog_rows:
        used_sources = catalog_rows
        lines = []
        for idx, row in enumerate(catalog_rows, start=1):
            year_txt = f" ({row['pub_year']})" if row.get("pub_year") else ""
            author_txt = f" — {row['authors']}" if row.get("authors") else ""
            avail_txt = _format_availability(row, lang)
            lines.append(f"{idx}. {row['title']} [{row['call_number']}]{year_txt}{author_txt} · {avail_txt}.")
        header = (
            "Một số tài liệu phù hợp trong danh mục thư viện:"
            if lang == "vi"
            else "Matching titles found in the library catalog:"
        )
        sections.append(f"{header}\n" + "\n".join(lines))
    elif is_catalog_intent and not sections:
        if lang == "vi":
            sections.append(
                "Hiện chưa tìm thấy tài liệu phù hợp trong danh mục công khai cho yêu cầu của bạn. "
                "Bạn có thể thử từ khoá ngắn gọn hơn tại trang Tra cứu (/tra-cuu) hoặc gửi đề xuất bổ sung sách trong Trang của tôi (/tai-khoan)."
            )
        else:
            sections.append(
                "No matching titles were found in the public catalog for your query. "
                "Try shorter keywords on Catalog Search (/tra-cuu) or submit a purchase suggestion in My Account (/tai-khoan)."
            )
    elif not sections:
        if lang == "vi":
            sections.append(
                "Xin chào! Mình có thể hỗ trợ bạn gợi ý tài liệu trong danh mục công khai, giải đáp quy định mượn trả, cách gia hạn/giữ chỗ và hướng dẫn tra cứu. "
                "Bạn hãy nêu rõ chủ đề sách hoặc quy định bạn quan tâm nhé."
            )
        else:
            sections.append(
                "Hello! I can recommend titles from our public catalog, explain borrowing/renewal/hold policies, and guide you through catalog search. "
                "Please share the topic or library policy you would like to ask about."
            )

    return "\n\n".join(sections), used_sources


def _build_external_context(policies: list[dict], catalog_rows: list[dict], opening_hours: str, lang: ChatLang) -> str:
    parts = [
        "Library Opening Hours: " + (opening_hours.strip() or "Not published yet — direct user to /lien-he."),
        "Live Reader Type Policies:\n" + _format_policies_summary(policies, lang),
    ]
    if catalog_rows:
        cat_lines = [
            f"- ID={r['id']} | call_number={r['call_number']} | title={r['title']} | year={r.get('pub_year')} "
            f"| authors={r.get('authors') or 'N/A'} | availability={_format_availability(r, lang)}"
            for r in catalog_rows
        ]
        parts.append("Retrieved Public Catalog Titles:\n" + "\n".join(cat_lines))
    else:
        parts.append("Retrieved Public Catalog Titles: NONE")
    return "\n\n".join(parts)


def ask_library_assistant(db: Session, payload: ChatAskRequest) -> ChatAskResponse:
    """Spec M12: stateless public library QA grounded in PostgreSQL without storing chat logs."""
    cfg = config.settings
    lang: ChatLang = payload.lang
    question = payload.question
    recent_history: list[ChatHistoryItem] = payload.history[-MAX_HISTORY_TURNS:]
    norm_q = _normalize_text(question)

    # 1. Strict privacy boundary: refuse personal reader data queries regardless of auth token.
    if _is_personal_data_query(norm_q):
        return _privacy_refusal(lang)

    # 2. Detect intents and extract catalog search topic (carrying topic from recent history on follow-ups).
    has_policy_signal = any(
        k in norm_q for k in (*HOURS_KEYWORDS, *RENEW_KEYWORDS, *RESERVE_KEYWORDS, *RULES_KEYWORDS, *SEARCH_HELP_KEYWORDS)
    )
    has_catalog_signal = any(k in norm_q for k in CATALOG_INTENT_KEYWORDS) or _is_followup_query(norm_q)
    is_greeting = _is_pure_greeting(norm_q) and not has_policy_signal and not has_catalog_signal
    is_catalog_intent = has_catalog_signal or (not has_policy_signal and not is_greeting)

    policies = repository.fetch_reader_policies(db)
    catalog_rows: list[dict] = []

    if is_catalog_intent:
        doc_type = _detect_exclusive_doc_type(norm_q)
        topic = _extract_topic_query(question)

        # Follow-up question ("còn cuốn nào khác không?") reuses the latest user turn's topic.
        if (not topic or _is_followup_query(norm_q)) and recent_history:
            for turn in reversed(recent_history):
                if turn.role == "user":
                    prev_topic = _extract_topic_query(turn.content)
                    if prev_topic:
                        topic = prev_topic
                        if doc_type is None:
                            doc_type = _detect_exclusive_doc_type(_normalize_text(turn.content))
                        break

        if topic:
            catalog_rows = repository.search_public_catalog_for_chat(db, query=topic, doc_type=doc_type, limit=5)
            # Bilingual fallback: map common English subject keywords to Vietnamese terms if 0 hits.
            if not catalog_rows:
                for en_term, vi_term in EN_TO_VI_SYNONYMS:
                    if en_term in topic:
                        catalog_rows = repository.search_public_catalog_for_chat(
                            db,
                            query=vi_term,
                            doc_type=doc_type,
                            limit=5,
                        )
                        if catalog_rows:
                            break

    provider = (cfg.chat_provider or "local").strip().lower()
    if provider == "local":
        answer, used_rows = _build_local_answer(
            norm_q=norm_q,
            lang=lang,
            policies=policies,
            catalog_rows=catalog_rows,
            is_catalog_intent=is_catalog_intent,
            opening_hours=cfg.library_opening_hours,
        )
        sources = [
            ChatSourceOut(id=int(r["id"]), title=r["title"], call_number=r["call_number"])
            for r in used_rows
        ]
        return ChatAskResponse(answer=answer, sources=sources)

    if provider in ("gemini", "openai"):
        context_block = _build_external_context(policies, catalog_rows, cfg.library_opening_hours, lang)
        answer = providers.generate_external_reply(
            cfg=cfg,
            question=question,
            history=recent_history,
            lang=lang,
            context_block=context_block,
        )
        # Always ground sources strictly in real verified PostgreSQL rows retrieved above (zero hallucination).
        sources = [
            ChatSourceOut(id=int(r["id"]), title=r["title"], call_number=r["call_number"])
            for r in catalog_rows
        ]
        return ChatAskResponse(answer=answer, sources=sources)

    raise HTTPException(503, "Cấu hình dịch vụ trợ lý AI không hợp lệ.")
