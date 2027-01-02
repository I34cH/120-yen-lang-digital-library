from collections import OrderedDict
from threading import Lock
from typing import Literal

from fastapi import HTTPException
import requests
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core.config import Settings, settings

TargetLang = Literal["en", "vi"]
_CACHE_MAX_ENTRIES = 512
_cache_lock = Lock()
_translation_cache: OrderedDict[tuple[int, str, str, str], dict] = OrderedDict()


def clear_translation_cache() -> None:
    with _cache_lock:
        _translation_cache.clear()


def _normalize_source_lang(raw: str | None) -> str:
    code = (raw or "").strip().lower()
    if code.startswith("en"):
        return "en"
    if code.startswith("vi"):
        return "vi"
    return "vi"


def _translate_via_libretranslate(
    text_value: str,
    *,
    source: str,
    target: str,
    api_url: str,
    api_key: str,
    timeout: float,
) -> str:
    endpoint = f"{api_url.rstrip('/')}/translate"
    payload = {
        "q": text_value,
        "source": source,
        "target": target,
        "format": "text",
    }
    if api_key:
        payload["api_key"] = api_key
    resp = requests.post(endpoint, json=payload, timeout=timeout)
    if resp.status_code >= 400:
        raise HTTPException(503, "Dịch vụ dịch tự động tạm gián đoạn. Vui lòng thử lại sau.")
    data = resp.json()
    translated = data.get("translatedText") if isinstance(data, dict) else None
    if not isinstance(translated, str) or not translated.strip():
        raise HTTPException(503, "Dịch vụ dịch tự động không trả về nội dung hợp lệ.")
    return translated.strip()


def _translate_via_google_gtx(
    text_value: str,
    *,
    source: str,
    target: str,
    timeout: float,
) -> str:
    resp = requests.get(
        "https://translate.googleapis.com/translate_a/single",
        params={
            "client": "gtx",
            "sl": source,
            "tl": target,
            "dt": "t",
            "q": text_value,
        },
        timeout=timeout,
    )
    if resp.status_code >= 400:
        raise HTTPException(503, "Dịch vụ dịch tự động tạm gián đoạn. Vui lòng thử lại sau.")
    data = resp.json()
    if not isinstance(data, list) or not data or not isinstance(data[0], list):
        raise HTTPException(503, "Dịch vụ dịch tự động không trả về nội dung hợp lệ.")
    chunks = [seg[0] for seg in data[0] if isinstance(seg, list) and seg and isinstance(seg[0], str)]
    translated = "".join(chunks).strip()
    if not translated:
        raise HTTPException(503, "Dịch vụ dịch tự động không trả về nội dung hợp lệ.")
    return translated


def _translate_text(text_value: str, *, source: str, target: str, cfg: Settings) -> tuple[str, str]:
    clean = text_value.strip()
    if not clean:
        return "", "passthrough"

    timeout = max(1.0, float(cfg.translate_timeout_seconds or 6.0))
    try:
        if cfg.translate_api_url:
            translated = _translate_via_libretranslate(
                clean,
                source=source,
                target=target,
                api_url=cfg.translate_api_url,
                api_key=cfg.translate_api_key,
                timeout=timeout,
            )
            return translated, "libretranslate"

        translated = _translate_via_google_gtx(
            clean,
            source=source,
            target=target,
            timeout=timeout,
        )
        return translated, "google_gtx"
    except HTTPException:
        raise
    except (requests.RequestException, ValueError):
        raise HTTPException(503, "Không thể kết nối tới dịch vụ dịch tự động lúc này.")


def translate_document_record(
    db: Session,
    *,
    title_id: int,
    target_lang: TargetLang,
    cfg: Settings = settings,
) -> dict:
    row = (
        db.execute(
            text("SELECT id, title, summary, language FROM titles WHERE id = :title_id"),
            {"title_id": title_id},
        )
        .mappings()
        .first()
    )
    if not row:
        raise HTTPException(404, "Không tìm thấy tài liệu.")

    orig_title = (row["title"] or "").strip()
    orig_summary = (row["summary"] or "").strip()
    source_lang = _normalize_source_lang(row["language"])

    if source_lang == target_lang:
        return {
            "title_id": row["id"],
            "source_lang": source_lang,
            "target_lang": target_lang,
            "translated_title": orig_title,
            "translated_summary": orig_summary or None,
            "provider": "passthrough",
        }

    cache_key = (int(row["id"]), target_lang, orig_title, orig_summary)
    with _cache_lock:
        cached = _translation_cache.get(cache_key)
        if cached is not None:
            _translation_cache.move_to_end(cache_key)
            return dict(cached)

    translated_title, provider = _translate_text(
        orig_title, source=source_lang, target=target_lang, cfg=cfg
    )
    translated_summary: str | None = None
    if orig_summary:
        translated_summary, _ = _translate_text(
            orig_summary, source=source_lang, target=target_lang, cfg=cfg
        )

    result = {
        "title_id": int(row["id"]),
        "source_lang": source_lang,
        "target_lang": target_lang,
        "translated_title": translated_title,
        "translated_summary": translated_summary,
        "provider": provider,
    }
    with _cache_lock:
        _translation_cache[cache_key] = result
        _translation_cache.move_to_end(cache_key)
        while len(_translation_cache) > _CACHE_MAX_ENTRIES:
            _translation_cache.popitem(last=False)

    return dict(result)
