"""Rapor proxy (#20), ANPR simülatör yaşam döngüsü (#21) ve CORS (#22) testleri. Sahip: Berat."""

from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient

from gateway.anpr import simulator
from gateway.config import Settings, settings
from gateway.main import app


def _ornek_rapor() -> dict[str, Any]:
    return {
        "lot_id": 1,
        "period_start": "2026-12-11T00:00:00Z",
        "period_end": "2026-12-18T00:00:00Z",
        "utc_offset_min": 180,
        "total_slots": 120,
        "closed_sessions": 42,
        "revenue_cents": 184500,
        "avg_duration_min": 112.5,
        "daily": [
            {"date": "2026-12-17", "sessions": 15, "revenue_cents": 65000},
        ],
        "hourly": [
            {"hour": 9, "avg_occupied": 72.0, "occupancy_rate": 0.6},
        ],
    }


def _http_hatasi(status_code: int, detail: str) -> httpx.HTTPStatusError:
    istek = httpx.Request("GET", "http://localhost:8001/reports/summary")
    yanit = httpx.Response(status_code, json={"detail": detail}, request=istek)
    return httpx.HTTPStatusError(detail, request=istek, response=yanit)


def test_reports_summary_core_a_iletir() -> None:
    """GET /reports/summary tüm sorgu parametrelerini core'a aktarıp ReportSummary döndürmeli."""
    with (
        patch("gateway.ws.bridge.start", new=AsyncMock()),
        patch("gateway.ws.bridge.stop", new=AsyncMock()),
        patch(
            "gateway.api.reports.core.reports_summary",
            new=AsyncMock(return_value=_ornek_rapor()),
        ) as mock_reports,
        TestClient(app) as client,
    ):
        yanit = client.get(
            "/reports/summary",
            params={
                "lot_id": 1,
                "from": "2026-12-11T00:00:00Z",
                "to": "2026-12-18T00:00:00Z",
                "utc_offset_min": 180,
            },
        )
        assert yanit.status_code == 200
        veri = yanit.json()
        assert veri["lot_id"] == 1
        assert veri["utc_offset_min"] == 180
        assert veri["revenue_cents"] == 184500
        assert len(veri["daily"]) == 1
        assert len(veri["hourly"]) == 1
        mock_reports.assert_awaited_once_with(
            lot_id=1,
            from_="2026-12-11T00:00:00+00:00",
            to="2026-12-18T00:00:00+00:00",
            utc_offset_min=180,
        )


def test_reports_summary_core_422_hatasini_iletir() -> None:
    """Core 422 döndürdüğünde gateway aynı 422 kodunu ve detail metnini istemciye iletmeli."""
    detay = "Aralık en fazla 31 gün olabilir"
    with (
        patch("gateway.ws.bridge.start", new=AsyncMock()),
        patch("gateway.ws.bridge.stop", new=AsyncMock()),
        patch(
            "gateway.api.reports.core.reports_summary",
            new=AsyncMock(side_effect=_http_hatasi(422, detay)),
        ),
        TestClient(app) as client,
    ):
        yanit = client.get("/reports/summary", params={"lot_id": 1})
        assert yanit.status_code == 422
        assert yanit.json()["detail"] == detay


def test_anpr_simulator_bayrak_kapaliyken_otomatik_baslamaz() -> None:
    with (
        patch("gateway.ws.bridge.start", new=AsyncMock()),
        patch("gateway.ws.bridge.stop", new=AsyncMock()),
        patch.object(settings, "anpr_sim", False),
        TestClient(app) as client,
    ):
        durum = client.get("/simulator/status").json()
        assert durum["running"] is False


def test_anpr_simulator_bayrak_acikken_baslar_ve_kapanista_durur() -> None:
    with (
        patch("gateway.ws.bridge.start", new=AsyncMock()),
        patch("gateway.ws.bridge.stop", new=AsyncMock()),
        patch("gateway.anpr.simulator.adim_calistir", new=AsyncMock()),
        patch.object(settings, "anpr_sim", True),
        patch.object(settings, "anpr_sim_aralik_sn", 0.05),
    ):
        with TestClient(app) as client:
            durum = client.get("/simulator/status").json()
            assert durum["running"] is True
        assert simulator.calisiyor_mu() is False


def test_anpr_simulator_uc_noktalariyla_acilip_kapanir() -> None:
    with (
        patch("gateway.ws.bridge.start", new=AsyncMock()),
        patch("gateway.ws.bridge.stop", new=AsyncMock()),
        patch("gateway.anpr.simulator.adim_calistir", new=AsyncMock()),
        patch.object(settings, "anpr_sim", False),
        TestClient(app) as client,
    ):
        assert client.get("/simulator/status").json()["running"] is False

        baslat = client.post("/simulator/start", json={"lot_id": 1, "interval_sec": 0.05})
        assert baslat.status_code == 200
        assert baslat.json()["running"] is True
        assert baslat.json()["interval_sec"] == 0.05

        durdur = client.post("/simulator/stop")
        assert durdur.status_code == 200
        assert durdur.json()["running"] is False


def test_cors_file_protocol_null_origin_ve_localhost_izinli() -> None:
    """file:// ile açılan index.html Origin: null gönderir; CORS buna izin vermeli."""
    with (
        patch("gateway.ws.bridge.start", new=AsyncMock()),
        patch("gateway.ws.bridge.stop", new=AsyncMock()),
        patch(
            "gateway.api.lots.core.lots",
            new=AsyncMock(return_value=[{"id": 1, "name": "Merkez", "total_slots": 120}]),
        ),
        TestClient(app) as client,
    ):
        r_null = client.get("/lots", headers={"Origin": "null"})
        assert r_null.status_code == 200
        assert r_null.headers.get("access-control-allow-origin") == "null"

        r_preflight = client.options(
            "/lots",
            headers={
                "Origin": "null",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert r_preflight.status_code == 200
        assert r_preflight.headers.get("access-control-allow-origin") == "null"

        r_local = client.get("/lots", headers={"Origin": "http://localhost:5173"})
        assert r_local.status_code == 200
        assert r_local.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_cors_origins_ayardan_ayristirilir() -> None:
    ayar = Settings(cors_origins="http://localhost:5173, null , http://127.0.0.1:8080")
    assert ayar.cors_origin_list == [
        "http://localhost:5173",
        "null",
        "http://127.0.0.1:8080",
    ]


def test_mock_gateway_reports_summary_semaya_uygun() -> None:
    """mock_gateway GET /reports/summary yanıtı ReportSummary şemasıyla doğrulanabilmeli (#35)."""
    from contracts.schemas.report import ReportSummary
    from infra.mocks.mock_gateway import app as mock_app

    with TestClient(mock_app) as client:
        yanit = client.get("/reports/summary", params={"lot_id": 1, "utc_offset_min": 180})
        assert yanit.status_code == 200
        model = ReportSummary.model_validate(yanit.json())
        assert model.lot_id == 1
        assert model.utc_offset_min == 180
        assert len(model.daily) == 7
        assert len(model.hourly) == 24
