"""Rapor uçları — core'a proxy. Sahip: Berat.

Sözleşme: contracts/openapi.yaml · contracts/schemas/report.py
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Query

from contracts.schemas.report import ReportSummary
from gateway.clients.core_client import core

router = APIRouter(prefix="/reports", tags=["reports"])


def _core_hata_detayi(exc: httpx.HTTPStatusError) -> str:
    try:
        veri = exc.response.json()
        if isinstance(veri, dict) and "detail" in veri:
            return str(veri["detail"])
    except ValueError:
        pass
    return exc.response.text or str(exc)


@router.get("/summary", response_model=ReportSummary)
async def ozet(
    lot_id: int | None = None,
    from_dt: datetime | None = Query(default=None, alias="from"),
    to_dt: datetime | None = Query(default=None, alias="to"),
    utc_offset_min: int = Query(default=0, ge=-720, le=840),
) -> Any:
    """Gelir, ortalama süre ve saatlik doluluk özetini core'dan iletir."""
    try:
        return await core.reports_summary(
            lot_id=lot_id,
            from_=from_dt.isoformat() if from_dt else None,
            to=to_dt.isoformat() if to_dt else None,
            utc_offset_min=utc_offset_min,
        )
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=exc.response.status_code,
            detail=_core_hata_detayi(exc),
        ) from exc
