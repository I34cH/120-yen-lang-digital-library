from fastapi import HTTPException
import requests

from backend.app.core.config import Settings
from backend.app.modules.chat.schemas import ChatHistoryItem, ChatLang


def _build_system_prompt(lang: ChatLang, context_block: str) -> str:
    lang_label = "Vietnamese" if lang == "vi" else "English"
    return (
        "You are the public assistant for the University Digital Library (120 Yen Lang). "
        f"Respond concisely and accurately in {lang_label}. "
        "STRICT RULES:\n"
        "1. Rely ONLY on the verified library policies and public catalog records provided below.\n"
        "2. NEVER invent book titles, authors, call numbers, IDs, or opening hours not present in the context.\n"
        "3. NEVER provide personal reader data (borrowed items, fines, holds, card history).\n"
        "4. If no catalog records match the user's topic, explicitly state that no matching titles were found and suggest using the Catalog Search page (/tra-cuu).\n\n"
        f"VERIFIED PUBLIC CONTEXT:\n{context_block}"
    )


def generate_external_reply(
    *,
    cfg: Settings,
    question: str,
    history: list[ChatHistoryItem],
    lang: ChatLang,
    context_block: str,
) -> str:
    """Call configured external AI provider (gemini | openai); raise 503 on missing key, timeout, or upstream error."""
    provider = (cfg.chat_provider or "").strip().lower()
    api_key = (cfg.chat_api_key or "").strip()
    timeout = max(1.0, float(cfg.chat_timeout_seconds or 15.0))

    if not api_key:
        raise HTTPException(
            503,
            "Dịch vụ trợ lý AI tạm gián đoạn do chưa cấu hình khoá truy cập. Vui lòng dùng trang Tra cứu.",
        )

    system_prompt = _build_system_prompt(lang, context_block)

    try:
        if provider == "gemini":
            model = (cfg.chat_model or "gemini-2.5-flash").strip()
            base_url = (cfg.chat_api_base_url or "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
            url = f"{base_url}/models/{model}:generateContent"
            contents = [
                {
                    "role": "model" if item.role == "assistant" else "user",
                    "parts": [{"text": item.content}],
                }
                for item in history
            ]
            contents.append({"role": "user", "parts": [{"text": question}]})
            resp = requests.post(
                url,
                params={"key": api_key},
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": contents,
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 600},
                },
                timeout=timeout,
            )
            if resp.status_code >= 400:
                raise HTTPException(503, "Dịch vụ trợ lý AI tạm gián đoạn. Vui lòng thử lại sau hoặc dùng trang Tra cứu.")
            data = resp.json()
            candidates = data.get("candidates") or []
            parts = (candidates[0].get("content") or {}).get("parts") or [] if candidates else []
            answer = "".join(str(p.get("text") or "") for p in parts).strip()
            if not answer:
                raise HTTPException(503, "Dịch vụ trợ lý AI không trả về nội dung hợp lệ.")
            return answer

        if provider == "openai":
            model = (cfg.chat_model or "gpt-4o-mini").strip()
            base_url = (cfg.chat_api_base_url or "https://api.openai.com/v1").rstrip("/")
            url = f"{base_url}/chat/completions"
            messages = [{"role": "system", "content": system_prompt}]
            for item in history:
                messages.append({"role": item.role, "content": item.content})
            messages.append({"role": "user", "content": question})
            resp = requests.post(
                url,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={"model": model, "messages": messages, "temperature": 0.2, "max_tokens": 600},
                timeout=timeout,
            )
            if resp.status_code >= 400:
                raise HTTPException(503, "Dịch vụ trợ lý AI tạm gián đoạn. Vui lòng thử lại sau hoặc dùng trang Tra cứu.")
            data = resp.json()
            choices = data.get("choices") or []
            answer = str(((choices[0].get("message") or {}).get("content")) or "").strip() if choices else ""
            if not answer:
                raise HTTPException(503, "Dịch vụ trợ lý AI không trả về nội dung hợp lệ.")
            return answer

        raise HTTPException(503, "Nhà cung cấp dịch vụ trợ lý AI chưa được hỗ trợ.")
    except HTTPException:
        raise
    except (requests.RequestException, ValueError, KeyError, IndexError) as exc:
        raise HTTPException(
            503,
            "Dịch vụ trợ lý AI tạm gián đoạn. Vui lòng thử lại sau hoặc dùng trang Tra cứu.",
        ) from exc
