"""Uçtan uca senaryo — HAVUZ GÖREVİ #2 (BACKLOG.md).

Cuma entegrasyon seansının otomatikleştirilmiş hali (YOL_HARITASI.md §13):
    araç girer → slot dolar → WS olayı gelir → araç çıkar → ücret hesaplanır → DB'ye yazılır

Gerçek servislere karşı koşar: postgres + redis + core + gateway ayakta olmalı,
gateway `USE_MOCK=false` ile başlatılmış olmalı. Gateway'e ulaşılamazsa testler
atlanır (skip) — CI'da ve günlük `pytest`'te kırmızı yakmaz.

Çalıştırma (depo kökünden, her biri ayrı terminalde):
    docker compose up -d
    make core
    USE_MOCK=false make gateway
    python -m pytest tests/e2e -v

Adres değiştirmek için: E2E_GATEWAY_URL=http://localhost:8000

Yalnız gateway'e konuşur (web'in gördüğü yüzey); DB'ye yazıldığı, gateway'in
core'dan okuduğu GET /sessions kaydıyla doğrulanır. Her koşum rastgele bir plaka
kullanır, demo verisindeki araçlara ve ANPR simülatörünün olaylarına karışmaz.
"""

from __future__ import annotations

import asyncio
import json
import os
import random
import string
from typing import Any

import httpx
import pytest
from websockets.asyncio.client import ClientConnection, connect

GATEWAY = os.environ.get("E2E_GATEWAY_URL", "http://localhost:8000").rstrip("/")
WS_URL = GATEWAY.replace("http", "ws", 1) + "/ws/occupancy"
OLAY_BEKLEME_SN = 5.0


def _gateway_ayakta() -> bool:
    try:
        return httpx.get(f"{GATEWAY}/health", timeout=1.0).status_code == 200
    except httpx.HTTPError:
        return False


pytestmark = pytest.mark.skipif(
    not _gateway_ayakta(), reason=f"Gateway ayakta değil ({GATEWAY}) — e2e atlandı"
)


def _rastgele_plaka() -> str:
    """Geçerli TR plakası (gateway/anpr/plate_gen.py kuralları): il + 3 harf + 4 rakam."""
    harfler = "".join(c for c in string.ascii_uppercase if c not in "QWX")
    r = random.SystemRandom()
    return (
        f"{r.randint(1, 81):02d}"
        + "".join(r.choice(harfler) for _ in range(3))
        + "".join(r.choice(string.digits) for _ in range(4))
    )


async def _olay_bekle(ws: ClientConnection, beklenen: dict[str, Any]) -> dict[str, dict]:
    """`beklenen`: olay adı → `data` içinde eşleşmesi gereken alanlar.

    Hepsi gelene kadar okur; başka araçların olaylarını atlar. Zaman aşımında
    hangi olayların gelmediğini söyleyerek düşer.
    """
    bulunan: dict[str, dict] = {}

    async def oku() -> None:
        while len(bulunan) < len(beklenen):
            zarf = json.loads(await ws.recv())
            kosul = beklenen.get(zarf.get("event"))
            veri = zarf.get("data", {})
            if kosul is not None and all(veri.get(k) == v for k, v in kosul.items()):
                bulunan[zarf["event"]] = veri

    try:
        await asyncio.wait_for(oku(), OLAY_BEKLEME_SN)
    except asyncio.TimeoutError:  # 3.10'da yerleşik TimeoutError değil
        eksik = sorted(set(beklenen) - set(bulunan))
        pytest.fail(f"{OLAY_BEKLEME_SN} sn içinde WS olayı gelmedi: {eksik}")
    return bulunan


async def _dolu(http: httpx.AsyncClient, lot_id: int) -> int:
    yanit = await http.get(f"/lots/{lot_id}/occupancy")
    yanit.raise_for_status()
    return yanit.json()["occupied"]


async def _tam_akis() -> None:
    plaka = _rastgele_plaka()
    async with (
        httpx.AsyncClient(base_url=GATEWAY, timeout=5.0) as http,
        connect(WS_URL) as ws,
    ):
        lots = (await http.get("/lots")).json()
        assert lots, "Hiç otopark yok — önce `make seed`"
        lot_id = lots[0]["id"]
        dolu_once = await _dolu(http, lot_id)

        # 1) Araç girer → slot dolar → WS olayları gelir
        giris = await http.post("/entry", json={"plate": plaka, "lot_id": lot_id})
        assert giris.status_code == 201, giris.text
        oturum = giris.json()
        assert oturum["plate"] == plaka
        assert oturum["status"] == "open"

        olaylar = await _olay_bekle(
            ws,
            {
                "session.started": {"session_id": oturum["id"]},
                "slot.occupied": {"slot_id": oturum["slot_id"]},
            },
        )
        assert olaylar["slot.occupied"]["lot_id"] == lot_id
        assert await _dolu(http, lot_id) == dolu_once + 1

        # 2) Aynı plaka tekrar okunur → reddedilir, ikinci slot tüketilmez (DECISIONS.md)
        mukerrer = await http.post("/entry", json={"plate": plaka, "lot_id": lot_id})
        assert mukerrer.status_code == 409, mukerrer.text
        assert await _dolu(http, lot_id) == dolu_once + 1

        # 3) Araç çıkar → ücret hesaplanır → WS olayları gelir
        cikis = await http.post("/exit", json={"plate": plaka})
        assert cikis.status_code == 200, cikis.text
        dokum = cikis.json()
        assert dokum["session_id"] == oturum["id"]
        assert dokum["duration_min"] >= 1
        assert sum(s["subtotal_cents"] for s in dokum["lines"]) == dokum["total_cents"]

        olaylar = await _olay_bekle(
            ws,
            {
                "session.closed": {"session_id": oturum["id"]},
                "slot.freed": {"slot_id": oturum["slot_id"]},
            },
        )
        assert olaylar["session.closed"]["fee_cents"] == dokum["total_cents"]
        assert await _dolu(http, lot_id) == dolu_once

        # 4) DB'ye yazıldı: kayıt kapalı, ücret ve süre çıkış yanıtıyla aynı
        kayitlar = (await http.get("/sessions", params={"plate": plaka})).json()
        assert [k["id"] for k in kayitlar] == [oturum["id"]]
        kayit = kayitlar[0]
        assert kayit["status"] == "closed"
        assert kayit["fee_cents"] == dokum["total_cents"]
        assert kayit["duration_min"] == dokum["duration_min"]
        assert kayit["exit_at"] is not None

        # 5) Aynı araç ikinci kez çıkamaz
        tekrar = await http.post("/exit", json={"plate": plaka})
        assert tekrar.status_code == 404, tekrar.text


def test_giris_cikis_ucret_zinciri() -> None:
    asyncio.run(_tam_akis())
