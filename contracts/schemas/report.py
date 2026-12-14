"""Rapor ekranı modelleri (GET /reports/summary). Sahip: Damla.

Para KURUŞ cinsinden tamsayı, zamanlar UTC (DECISIONS.md). Günlük ve saatlik
kırılımlar `utc_offset_min` kadar kaydırılmış yerel güne/saate göre gruplanır.
"""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, Field


class DailyRevenue(BaseModel):
    """Bir günde kapanan oturumlar ve gelir (gün, çıkış saatine göre)."""

    date: date
    sessions: int
    revenue_cents: int


class HourlyOccupancy(BaseModel):
    """Günün bir saatinde ortalama kaç slot dolu (her günün hh:30 anı örneklenir)."""

    hour: int = Field(ge=0, le=23)
    avg_occupied: float
    occupancy_rate: float = Field(ge=0, description="avg_occupied / total_slots, 0-1")


class ReportSummary(BaseModel):
    lot_id: int | None = Field(description="None → tüm otoparklar")
    period_start: datetime
    period_end: datetime
    utc_offset_min: int
    total_slots: int
    closed_sessions: int
    revenue_cents: int
    avg_duration_min: float | None = Field(description="Kapanan oturum yoksa None")
    daily: list[DailyRevenue]
    hourly: list[HourlyOccupancy]
