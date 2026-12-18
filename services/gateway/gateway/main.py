"""Gateway — dışa bakan TEK servis. Sahip: Berat.

DB'ye asla dokunmaz; veriye ihtiyaç duyduğunda core'a HTTP ile sorar
(clients/core_client.py). Kural gerekçesi: YOL_HARITASI.md §2.
"""

import contextlib
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from gateway.anpr import simulator
from gateway.api import lots, reports, sessions, tariffs
from gateway.api import simulator as simulator_api
from gateway.config import settings
from gateway.ws import bridge, server


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Redis köprüsünü ve (bayrak açıksa) ANPR simülatörünü başlat/durdur."""
    task = await bridge.start()
    if settings.anpr_sim:
        await simulator.baslat(
            lot_id=settings.anpr_sim_lot_id,
            aralik_sn=settings.anpr_sim_aralik_sn,
        )
    try:
        yield
    finally:
        await simulator.durdur()
        await bridge.stop(task)


app = FastAPI(title="Smart Parking Gateway", version="0.1.0", lifespan=lifespan)

# CORS: dev sunucusu ve file:// (Origin: null) için ayardan okunur (Issue #22)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(lots.router)
app.include_router(reports.router)
app.include_router(sessions.router)
app.include_router(tariffs.router)
app.include_router(simulator_api.router)
app.include_router(server.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "gateway"}
