from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from backend.app.core import config
from backend.app.core.database import get_db
from backend.app.core.security import Principal, optional_user
from backend.app.modules.chat import service
from backend.app.modules.chat.rate_limit import chat_rate_limiter
from backend.app.modules.chat.schemas import ChatAskRequest, ChatAskResponse

router = APIRouter(prefix="/chat", tags=["chat"])


def _rate_limit_key(request: Request, user: Principal | None) -> str:
    if user is not None:
        return f"user:{user.id}"
    client_host = request.client.host if request.client else "unknown"
    if client_host in ("127.0.0.1", "::1") or client_host.startswith(("10.", "172.", "192.168.")):
        xff = request.headers.get("x-forwarded-for", "").strip()
        if xff:
            rightmost = xff.split(",")[-1].strip()
            if rightmost:
                return f"ip:{rightmost}"
    return f"ip:{client_host}"


@router.post("/ask", response_model=ChatAskResponse)
def ask_chat(
    payload: ChatAskRequest,
    request: Request,
    user: Principal | None = Depends(optional_user),
    db: Session = Depends(get_db),
) -> ChatAskResponse:
    cfg = config.settings
    retry_after = chat_rate_limiter.check_and_record(
        _rate_limit_key(request, user),
        max_requests=cfg.chat_rate_limit_max_requests,
        window_seconds=cfg.chat_rate_limit_window_seconds,
    )
    if retry_after is not None:
        raise HTTPException(
            status_code=429,
            detail="Bạn vừa gửi quá nhiều câu hỏi liên tiếp. Vui lòng chờ vài giây rồi thử lại.",
            headers={"Retry-After": str(retry_after)},
        )
    return service.ask_library_assistant(db, payload)
