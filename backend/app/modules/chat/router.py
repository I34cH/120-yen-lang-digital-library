import ipaddress
from typing import TypeAlias

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from backend.app.core import config
from backend.app.core.database import get_db
from backend.app.core.security import Principal, optional_user
from backend.app.modules.chat import service
from backend.app.modules.chat.rate_limit import chat_rate_limiter
from backend.app.modules.chat.schemas import ChatAskRequest, ChatAskResponse

router = APIRouter(prefix="/chat", tags=["chat"])

IPNetwork: TypeAlias = ipaddress.IPv4Network | ipaddress.IPv6Network


def _parse_trusted_proxy_networks(raw: str) -> tuple[IPNetwork, ...]:
    """Parse comma-separated single IPs or CIDRs from TRUSTED_PROXY_IPS."""
    networks: list[IPNetwork] = []
    for entry in (raw or "").split(","):
        cleaned = entry.strip()
        if not cleaned:
            continue
        try:
            networks.append(ipaddress.ip_network(cleaned, strict=False))
        except ValueError:
            continue
    return tuple(networks)


def _is_trusted_proxy_host(host: str, trusted_networks: tuple[IPNetwork, ...] | None = None) -> bool:
    """Return True only when host matches an explicitly configured IP/CIDR in TRUSTED_PROXY_IPS."""
    try:
        addr = ipaddress.ip_address(host.strip())
    except ValueError:
        return False
    nets = (
        trusted_networks
        if trusted_networks is not None
        else _parse_trusted_proxy_networks(config.settings.trusted_proxy_ips_raw)
    )
    return any(addr.version == net.version and addr in net for net in nets)


def _resolve_client_ip(request: Request, trusted_proxy_raw: str | None = None) -> str:
    """Resolve real client IP walking X-Forwarded-For right-to-left across explicit trusted proxies."""
    peer_host = request.client.host if request.client else "unknown"
    raw_cfg = config.settings.trusted_proxy_ips_raw if trusted_proxy_raw is None else trusted_proxy_raw
    trusted_networks = _parse_trusted_proxy_networks(raw_cfg)

    if not _is_trusted_proxy_host(peer_host, trusted_networks):
        return peer_host

    xff = request.headers.get("x-forwarded-for", "").strip()
    if not xff:
        return peer_host

    hops = [part.strip() for part in xff.split(",") if part.strip()]
    if not hops:
        return peer_host

    parsed_hops: list[ipaddress.IPv4Address | ipaddress.IPv6Address] = []
    # Walk from right to left (closest hop appended by our trusted proxy first).
    # Stop at the first hop that is NOT a trusted proxy; abort on any malformed hop to avoid spoofing.
    for hop in reversed(hops):
        try:
            addr = ipaddress.ip_address(hop)
        except ValueError:
            return peer_host
        parsed_hops.append(addr)
        if not any(addr.version == net.version and addr in net for net in trusted_networks):
            return str(addr)

    # Every hop in X-Forwarded-For belonged to trusted proxies; use the leftmost valid hop.
    return str(parsed_hops[-1])


def _rate_limit_key(request: Request, user: Principal | None) -> str:
    if user is not None:
        return f"user:{user.id}"
    return f"ip:{_resolve_client_ip(request)}"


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
