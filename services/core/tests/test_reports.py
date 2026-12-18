"""Rapor sorguları testleri. Sahip: Damla.

Saatler elle hesaplanabilsin diye her oturum belirli bir saat aralığında içeride.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from conftest import otopark_ekle, slot_bul
from sqlalchemy.orm import Session

from core.models import LotRow, SessionRow
from core.reports import ozet_rapor

GUN = datetime(2026, 12, 1, tzinfo=timezone.utc)  # 1 Aralık 00:00 UTC


def _oturum(
    db: Session,
    lot: LotRow,
    kod: str,
    giris: datetime,
    cikis: datetime | None,
    ucret: int = 0,
) -> None:
    db.add(
        SessionRow(
            plate=f"34T{kod[-3:]}{giris.day:02d}{giris.hour:02d}",
            lot_id=lot.id,
            slot_id=slot_bul(db, lot, kod).id,
            entry_at=giris,
            exit_at=cikis,
            duration_min=None if cikis is None else int((cikis - giris).total_seconds() // 60),
            fee_cents=None if cikis is None else ucret,
            status="open" if cikis is None else "closed",
        )
    )
    db.flush()


def _rapor(db: Session, **kw):
    varsayilan = {
        "baslangic": GUN,
        "bitis": GUN + timedelta(days=2),
        "simdi": GUN + timedelta(days=10),
    }
    return ozet_rapor(db, **(varsayilan | kw))


def test_gelir_gunlere_cikis_saatine_gore_dagilir(db: Session) -> None:
    lot = otopark_ekle(db, "Merkez", kat_sayisi=1, kat_basi_slot=4)
    _oturum(db, lot, "K1-001", GUN + timedelta(hours=9), GUN + timedelta(hours=11), 4500)
    _oturum(db, lot, "K1-002", GUN + timedelta(hours=10), GUN + timedelta(hours=11), 1500)
    # Gece yarısını aşan: gelir çıkış gününe (2 Aralık) yazılır
    _oturum(db, lot, "K1-003", GUN + timedelta(hours=23), GUN + timedelta(hours=25), 3000)

    rapor = _rapor(db)

    assert rapor.closed_sessions == 3
    assert rapor.revenue_cents == 9000
    assert [(g.date, g.sessions, g.revenue_cents) for g in rapor.daily] == [
        (date(2026, 12, 1), 2, 6000),
        (date(2026, 12, 2), 1, 3000),
    ]
    assert rapor.avg_duration_min == round((120 + 60 + 120) / 3, 1)


def test_araliktan_once_cikan_ve_acik_oturum_gelire_girmez(db: Session) -> None:
    lot = otopark_ekle(db, "Merkez", kat_sayisi=1, kat_basi_slot=4)
    _oturum(db, lot, "K1-001", GUN - timedelta(hours=3), GUN - timedelta(hours=1), 9999)
    _oturum(db, lot, "K1-002", GUN + timedelta(hours=1), None)

    rapor = _rapor(db)

    assert rapor.closed_sessions == 0
    assert rapor.revenue_cents == 0
    assert rapor.daily == []
    assert rapor.avg_duration_min is None


def test_aralik_bittikten_sonra_cikan_gelire_girmez(db: Session) -> None:
    """Aralıkta içeride ama çıkışı aralık sonrasında: geliri bir sonraki rapora ait."""
    lot = otopark_ekle(db, "Merkez", kat_sayisi=1, kat_basi_slot=2)
    bitis = GUN + timedelta(days=2)
    _oturum(db, lot, "K1-001", bitis - timedelta(hours=1), bitis + timedelta(hours=1), 777)

    rapor = _rapor(db)

    assert rapor.revenue_cents == 0
    assert {s.hour: s.avg_occupied for s in rapor.hourly}[23] == 0.5  # ama doluluğa girer


def test_saatlik_doluluk_ortalamasi(db: Session) -> None:
    """2 gün × 4 slot. 1. gün 10:00-12:00 iki araç, 2. gün 10:00-11:00 bir araç."""
    lot = otopark_ekle(db, "Merkez", kat_sayisi=1, kat_basi_slot=4)
    gun2 = GUN + timedelta(days=1)
    _oturum(db, lot, "K1-001", GUN + timedelta(hours=10), GUN + timedelta(hours=12))
    _oturum(db, lot, "K1-002", GUN + timedelta(hours=10), GUN + timedelta(hours=12))
    _oturum(db, lot, "K1-003", gun2 + timedelta(hours=10), gun2 + timedelta(hours=11))

    saatlik = {s.hour: s for s in _rapor(db).hourly}

    assert len(saatlik) == 24  # iki tam gün → her saat örneklendi
    assert saatlik[10].avg_occupied == 1.5  # (2 + 1) / 2
    assert saatlik[10].occupancy_rate == 0.375  # 1.5 / 4
    assert saatlik[11].avg_occupied == 1.0  # (2 + 0) / 2
    assert saatlik[12].avg_occupied == 0.0  # 12:30'da herkes çıkmış
    assert saatlik[9].avg_occupied == 0.0


def test_acik_oturum_simdiye_kadar_sayilir_gelecek_orneklenmez(db: Session) -> None:
    lot = otopark_ekle(db, "Merkez", kat_sayisi=1, kat_basi_slot=2)
    _oturum(db, lot, "K1-001", GUN + timedelta(hours=8), None)

    rapor = _rapor(db, simdi=GUN + timedelta(hours=10, minutes=45))
    saatlik = {s.hour: s.avg_occupied for s in rapor.hourly}

    assert saatlik == {s: (1.0 if s >= 8 else 0.0) for s in range(11)}  # 00:30 … 10:30


def test_utc_kaymasi_yerel_saate_gore_gruplar(db: Session) -> None:
    """UTC 22:00 çıkış Türkiye'de (UTC+3) ertesi gün 01:00'dir."""
    lot = otopark_ekle(db, "Merkez", kat_sayisi=1, kat_basi_slot=1)
    _oturum(db, lot, "K1-001", GUN + timedelta(hours=21), GUN + timedelta(hours=22), 500)

    rapor = _rapor(db, utc_offset_min=180)

    assert [g.date for g in rapor.daily] == [date(2026, 12, 2)]
    saatlik = {s.hour: s.avg_occupied for s in rapor.hourly}
    assert saatlik[0] == 0.5  # yerel 00:30 = UTC 21:30, iki günün birinde dolu
    assert saatlik[21] == 0.0  # yerel 21:30 = UTC 18:30


def test_lot_filtresi_ve_slot_sayisi(db: Session) -> None:
    merkez = otopark_ekle(db, "Merkez", kat_sayisi=2, kat_basi_slot=3)
    sahil = otopark_ekle(db, "Sahil", kat_sayisi=1, kat_basi_slot=4)
    _oturum(db, merkez, "K1-001", GUN + timedelta(hours=1), GUN + timedelta(hours=2), 100)
    _oturum(db, sahil, "K1-001", GUN + timedelta(hours=1), GUN + timedelta(hours=2), 700)

    assert _rapor(db, lot_id=merkez.id).revenue_cents == 100
    assert _rapor(db, lot_id=merkez.id).total_slots == 6
    assert _rapor(db).revenue_cents == 800
    assert _rapor(db).total_slots == 10


def test_bos_otopark(db: Session) -> None:
    rapor = _rapor(db)
    assert rapor.total_slots == 0
    assert all(s.occupancy_rate == 0.0 for s in rapor.hourly)


# --- uç ---


def test_uc_ozet_dondurur(ortam) -> None:
    istemci, db, _ = ortam
    lot = otopark_ekle(db, "Merkez", kat_sayisi=1, kat_basi_slot=2)
    simdi = datetime.now(timezone.utc).replace(microsecond=0)
    _oturum(db, lot, "K1-001", simdi - timedelta(hours=3), simdi - timedelta(hours=1), 4500)
    db.commit()

    yanit = istemci.get("/reports/summary", params={"lot_id": lot.id, "utc_offset_min": 180})

    assert yanit.status_code == 200
    govde = yanit.json()
    assert govde["revenue_cents"] == 4500
    assert govde["total_slots"] == 2
    assert govde["utc_offset_min"] == 180


def test_uc_saat_dilimsiz_zaman_kabul_eder(ortam) -> None:
    istemci, _, _ = ortam
    yanit = istemci.get(
        "/reports/summary", params={"from": "2026-12-01T00:00:00", "to": "2026-12-02T00:00:00"}
    )
    assert yanit.status_code == 200
    assert yanit.json()["period_start"].startswith("2026-12-01T00:00:00")


def test_uc_ters_ve_uzun_araligi_reddeder(ortam) -> None:
    istemci, _, _ = ortam
    ters = {"from": "2026-12-02T00:00:00Z", "to": "2026-12-01T00:00:00Z"}
    uzun = {"from": "2026-10-01T00:00:00Z", "to": "2026-12-01T00:00:00Z"}

    assert istemci.get("/reports/summary", params=ters).status_code == 422
    assert istemci.get("/reports/summary", params=uzun).status_code == 422
