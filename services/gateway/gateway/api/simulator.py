"""ANPR simülatörü çalışma zamanı kontrol uçları (Issue #21). Sahip: Berat."""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel, Field

from gateway.anpr import simulator
from gateway.config import settings

router = APIRouter(prefix="/simulator", tags=["simulator"])


class SimulatorStartRequest(BaseModel):
    lot_id: int | None = None
    interval_sec: float | None = Field(default=None, gt=0)


@router.get("/status")
async def simulator_durumu() -> dict[str, int | float | bool]:
    return simulator.durum()


@router.post("/start")
async def simulator_baslat(
    req: SimulatorStartRequest | None = None,
) -> dict[str, int | float | bool]:
    lot_id = req.lot_id if req and req.lot_id is not None else settings.anpr_sim_lot_id
    aralik = (
        req.interval_sec
        if req and req.interval_sec is not None
        else settings.anpr_sim_aralik_sn
    )
    await simulator.baslat(lot_id=lot_id, aralik_sn=aralik)
    return simulator.durum()


@router.post("/stop")
async def simulator_durdur() -> dict[str, int | float | bool]:
    await simulator.durdur()
    return simulator.durum()
