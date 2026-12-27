from fastapi import APIRouter, Depends, Request
from fastapi.responses import PlainTextResponse

from app.audit.service import verify_audit_chain
from app.core.auth import Actor, get_current_actor
from app.core.telemetry import MetricsRegistry
from app.db.session import ensure_db_initialized

router = APIRouter(prefix="/metrics", tags=["metrics"])

PROMETHEUS_MEDIA_TYPE = "text/plain; version=0.0.4; charset=utf-8"


def _get_registry(request: Request) -> MetricsRegistry:
    registry = getattr(request.app.state, "metrics", None)
    if isinstance(registry, MetricsRegistry):
        return registry
    return MetricsRegistry()


async def render_prometheus_response(request: Request) -> PlainTextResponse:
    """Refresh live audit-chain gauge and render Prometheus exposition text."""
    registry = _get_registry(request)
    session_factory = getattr(request.app.state, "session_factory", None)
    if session_factory is not None:
        try:
            await ensure_db_initialized(request.app)
            async with session_factory() as session:
                chain_status = await verify_audit_chain(session)
            registry.set_gauge("audit_chain_valid", 1 if chain_status.valid else 0)
        except Exception:
            registry.set_gauge("audit_chain_valid", 0)
    return PlainTextResponse(
        content=registry.render_prometheus(),
        media_type=PROMETHEUS_MEDIA_TYPE,
    )


@router.get("", response_model=dict[str, int])
async def get_metrics(
    request: Request,
    actor: Actor = Depends(get_current_actor),
) -> dict[str, int]:
    """Return operational request, LLM, delivery, and worker counters."""
    _ = actor
    return _get_registry(request).snapshot()


@router.get("/prometheus", response_class=PlainTextResponse)
async def get_prometheus_metrics(request: Request) -> PlainTextResponse:
    """Expose Prometheus text-format counters and gauges for scraping."""
    return await render_prometheus_response(request)

