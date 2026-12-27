import re
from pathlib import Path

import pytest
from sqlalchemy import text

from app import __version__
from app.workers.celery_app import celery_app
from app.workers.tasks import VALID_JOB_TYPES
from tests.conftest import MANAGER_HEADERS, SDR_HEADERS, app_client

_PROM_LINE_RE = re.compile(r"^[a-zA-Z_:][a-zA-Z0-9_:]*\s+-?\d+(?:\.\d+)?$")


def _assert_valid_prometheus_exposition(body: str) -> dict[str, str]:
    """Validate basic Prometheus text exposition format (v0.0.4) and return metric types."""
    lines = [line for line in body.splitlines() if line.strip()]
    assert lines, "Prometheus exposition payload must not be empty"

    metric_types: dict[str, str] = {}
    sample_names: set[str] = set()
    for line in lines:
        if line.startswith("# HELP "):
            parts = line.split(" ", 3)
            assert len(parts) == 4 and parts[2].startswith("ai_sdr_")
        elif line.startswith("# TYPE "):
            parts = line.split(" ")
            assert len(parts) == 4
            assert parts[3] in {"counter", "gauge", "histogram", "summary", "untyped"}
            metric_types[parts[2]] = parts[3]
        else:
            assert _PROM_LINE_RE.match(line), f"Invalid Prometheus metric sample line: {line!r}"
            sample_names.add(line.split(" ", 1)[0])

    assert sample_names == set(metric_types.keys())
    return metric_types


@pytest.mark.asyncio
async def test_root_metrics_prometheus_format_and_rate_limit_exemption(tmp_path: Path) -> None:
    async with app_client(
        tmp_path,
        rate_limit_enabled=True,
        rate_limit_requests_per_minute=2,
    ) as (test_app, client):
        assert test_app.version == "1.1.0"
        assert __version__ == "1.1.0"

        for path in ("/api/v1/health", "/api/v1/health/live", "/api/v1/health/ready"):
            health = await client.get(path)
            assert health.status_code == 200
            assert health.json()["version"] == "1.1.0"

        # Exhaust rate limit window on normal API routes
        for _ in range(2):
            ok_res = await client.get("/api/v1/overview", headers=SDR_HEADERS)
            assert ok_res.status_code == 200
        blocked = await client.get("/api/v1/overview", headers=SDR_HEADERS)
        assert blocked.status_code == 429

        # Root /metrics remains exempt from rate limiting and returns valid Prometheus format
        root_metrics = await client.get("/metrics")
        assert root_metrics.status_code == 200
        assert "text/plain" in root_metrics.headers["content-type"]
        assert "version=0.0.4" in root_metrics.headers["content-type"]

        metric_types = _assert_valid_prometheus_exposition(root_metrics.text)
        assert metric_types["ai_sdr_http_requests_total"] == "counter"
        assert metric_types["ai_sdr_rate_limit_blocked_total"] == "counter"
        assert metric_types["ai_sdr_background_jobs_total"] == "counter"
        assert metric_types["ai_sdr_audit_chain_valid"] == "gauge"
        assert "ai_sdr_rate_limit_blocked_total 1" in root_metrics.text
        assert "ai_sdr_audit_chain_valid 1" in root_metrics.text

        # Versioned alias stays consistent with root /metrics
        v1_metrics = await client.get("/api/v1/metrics/prometheus")
        assert v1_metrics.status_code == 200
        _assert_valid_prometheus_exposition(v1_metrics.text)
        assert "ai_sdr_audit_chain_valid 1" in v1_metrics.text


@pytest.mark.asyncio
async def test_audit_chain_health_gauge_detects_tampering(tmp_path: Path) -> None:
    async with app_client(tmp_path) as (test_app, client):
        seed_res = await client.post("/api/v1/seed/demo", headers=MANAGER_HEADERS)
        assert seed_res.status_code == 200

        healthy_metrics = await client.get("/metrics")
        assert healthy_metrics.status_code == 200
        assert "ai_sdr_audit_chain_valid 1" in healthy_metrics.text

        # Tamper with an immutable audit event directly in the database
        async with test_app.state.session_factory() as session:
            await session.execute(
                text("UPDATE audit_events SET action = 'tampered' WHERE sequence_no = 1")
            )
            await session.commit()

        tampered_metrics = await client.get("/metrics")
        assert tampered_metrics.status_code == 200
        assert "ai_sdr_audit_chain_valid 0" in tampered_metrics.text


@pytest.mark.asyncio
async def test_celery_beat_schedule_and_worker_sweeps_health(tmp_path: Path) -> None:
    schedule = celery_app.conf.beat_schedule
    assert celery_app.conf.timezone == "UTC"
    assert celery_app.conf.enable_utc is True
    assert "ai_sdr.run_job" in celery_app.tasks

    expected_schedules = {
        "crm-hygiene-hourly": ("crm_hygiene_sweep", 3600.0),
        "sequence-followup-15m": ("sequence_followup_sweep", 900.0),
    }
    for name, (expected_job_type, expected_interval) in expected_schedules.items():
        assert name in schedule
        entry = schedule[name]
        assert entry["task"] == "ai_sdr.run_job"
        assert float(entry["schedule"]) == expected_interval
        assert list(entry["args"]) == [expected_job_type]
        assert expected_job_type in VALID_JOB_TYPES

    async with app_client(tmp_path) as (_, client):
        seed_res = await client.post("/api/v1/seed/demo", headers=MANAGER_HEADERS)
        assert seed_res.status_code == 200

        for _, (job_type, _) in expected_schedules.items():
            run_res = await client.post(
                f"/api/v1/workers/jobs/{job_type}/run",
                headers=MANAGER_HEADERS,
            )
            assert run_res.status_code == 201
            payload = run_res.json()
            assert payload["job_type"] == job_type
            assert payload["status"] == "completed"

        metrics_res = await client.get("/metrics")
        assert metrics_res.status_code == 200
        assert "ai_sdr_background_jobs_total 2" in metrics_res.text
