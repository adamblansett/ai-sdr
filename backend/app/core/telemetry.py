from collections.abc import Iterator
from contextlib import contextmanager
from threading import Lock
from typing import Any

from opentelemetry import trace

_COUNTER_HELP: dict[str, str] = {
    "http_requests_total": "Total HTTP requests handled by the AI SDR API.",
    "http_4xx_total": "Total HTTP 4xx client error responses.",
    "http_5xx_total": "Total HTTP 5xx server error responses.",
    "rate_limit_blocked_total": "Total HTTP requests blocked by rate limiting.",
    "llm_calls_total": "Total LLM router invocations.",
    "touches_sent_total": "Total outbound sequence touches dispatched.",
    "replies_classified_total": "Total inbound prospect replies classified.",
    "crm_sync_jobs_total": "Total outbound CRM sync jobs executed.",
    "background_jobs_total": "Total background worker sweeps triggered.",
}

_GAUGE_HELP: dict[str, str] = {
    "audit_chain_valid": "Audit hash-chain integrity status (1 = intact, 0 = broken).",
}

_METRIC_NAMES: tuple[str, ...] = tuple(_COUNTER_HELP.keys())


class MetricsRegistry:
    """Thread-safe in-memory counters and gauges exported as JSON and Prometheus text."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._counters: dict[str, int] = {name: 0 for name in _METRIC_NAMES}
        self._gauges: dict[str, int] = {"audit_chain_valid": 1}

    def inc(self, name: str, value: int = 1) -> None:
        with self._lock:
            self._counters[name] = self._counters.get(name, 0) + value

    def set_gauge(self, name: str, value: int) -> None:
        with self._lock:
            self._gauges[name] = value

    def snapshot(self) -> dict[str, int]:
        with self._lock:
            return dict(self._counters)

    def gauges_snapshot(self) -> dict[str, int]:
        with self._lock:
            return dict(self._gauges)

    def render_prometheus(self) -> str:
        lines: list[str] = []
        for name, val in self.snapshot().items():
            metric = f"ai_sdr_{name}"
            help_text = _COUNTER_HELP.get(name, f"Counter for {name}.")
            lines.append(f"# HELP {metric} {help_text}")
            lines.append(f"# TYPE {metric} counter")
            lines.append(f"{metric} {val}")
        for name, val in self.gauges_snapshot().items():
            metric = f"ai_sdr_{name}"
            help_text = _GAUGE_HELP.get(name, f"Gauge for {name}.")
            lines.append(f"# HELP {metric} {help_text}")
            lines.append(f"# TYPE {metric} gauge")
            lines.append(f"{metric} {val}")
        return "\n".join(lines) + "\n"



@contextmanager
def start_span(
    name: str,
    enabled: bool = False,
    attributes: dict[str, Any] | None = None,
) -> Iterator[Any]:
    """Start an OpenTelemetry span when OTEL_ENABLED=true; no-op otherwise."""
    if not enabled:
        yield None
        return
    tracer = trace.get_tracer("ai-sdr")
    with tracer.start_as_current_span(name) as span:
        if attributes:
            for key, val in attributes.items():
                span.set_attribute(key, val)
        yield span
