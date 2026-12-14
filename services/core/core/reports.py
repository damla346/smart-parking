"""Rapor sorguları — HAVUZ GÖREVİ #3 (BACKLOG.md). Sahip: Damla.

Gelir, ortalama süre ve saatlik doluluk. Gruplama SQL'de değil Python'da yapılıyor:
testler SQLite'ta, üretim Postgres'te koşuyor ve tarih fonksiyonları (date_trunc,
strftime) ikisinde farklı. Aralık en fazla 31 gün olduğundan (api/reports.py)
çekilen satır sayısı demo ölçeğinde küçük kalır.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from contracts.schemas.report import DailyRevenue, HourlyOccupancy, ReportSummary
from core.models import FloorRow, SessionRow, SlotRow


def utc_yap(an: datetime) -> datetime:
    # SQLite saat dilimini saklamaz; DB'ye her zaman UTC yazılıyor
    return an if an.tzinfo is not None else an.replace(tzinfo=timezone.utc)


def _slot_sayisi(db: Session, lot_id: int | None) -> int:
    stmt = select(func.count(SlotRow.id)).join(FloorRow, SlotRow.floor_id == FloorRow.id)
    if lot_id is not None:
        stmt = stmt.where(FloorRow.lot_id == lot_id)
    return db.scalar(stmt) or 0


def ozet_rapor(
    db: Session,
    *,
    baslangic: datetime,
    bitis: datetime,
    simdi: datetime,
    lot_id: int | None = None,
    utc_offset_min: int = 0,
) -> ReportSummary:
    """[baslangic, bitis) aralığının özeti.

    - Gelir ve ortalama süre: çıkışı aralıkta olan **kapanmış** oturumlar.
    - Saatlik doluluk: aralıktaki her yerel günün her saatinin hh:30 anında içeride
      kaç araç olduğu sayılır, saat başına ortalaması alınır. `simdi`'den sonraki
      anlar örneklenmez (henüz olmadı); açık oturumlar `simdi`'ye kadar içeride sayılır.
    """
    baslangic, bitis, simdi = utc_yap(baslangic), utc_yap(bitis), utc_yap(simdi)
    kayma = timedelta(minutes=utc_offset_min)

    stmt = select(SessionRow).where(
        SessionRow.entry_at < bitis,
        or_(SessionRow.exit_at.is_(None), SessionRow.exit_at > baslangic),
    )
    if lot_id is not None:
        stmt = stmt.where(SessionRow.lot_id == lot_id)
    oturumlar = db.scalars(stmt).all()

    # --- gelir ve süre ---
    gunluk: dict[date, list[int]] = defaultdict(lambda: [0, 0])  # gün → [adet, kuruş]
    sureler: list[int] = []
    for o in oturumlar:
        if o.status != "closed" or o.exit_at is None:
            continue
        cikis = utc_yap(o.exit_at)
        if not baslangic <= cikis < bitis:
            continue
        gun = (cikis + kayma).date()
        gunluk[gun][0] += 1
        gunluk[gun][1] += o.fee_cents or 0
        if o.duration_min is not None:
            sureler.append(o.duration_min)

    # --- saatlik doluluk ---
    araliklar = [
        (utc_yap(o.entry_at), utc_yap(o.exit_at) if o.exit_at is not None else simdi)
        for o in oturumlar
    ]
    toplam_dolu: dict[int, int] = defaultdict(int)
    ornek_sayisi: dict[int, int] = defaultdict(int)
    # İlk örnek: başlangıçtan sonraki ilk yerel hh:30
    yerel = baslangic + kayma
    an = yerel.replace(minute=30, second=0, microsecond=0)
    if an < yerel:
        an += timedelta(hours=1)
    an -= kayma
    while an < bitis and an <= simdi:
        saat = (an + kayma).hour
        toplam_dolu[saat] += sum(1 for giris, cikis in araliklar if giris <= an < cikis)
        ornek_sayisi[saat] += 1
        an += timedelta(hours=1)

    slot = _slot_sayisi(db, lot_id)
    saatlik = []
    for saat in range(24):
        if not ornek_sayisi[saat]:
            continue
        ortalama = toplam_dolu[saat] / ornek_sayisi[saat]
        saatlik.append(
            HourlyOccupancy(
                hour=saat,
                avg_occupied=round(ortalama, 2),
                occupancy_rate=round(ortalama / slot, 4) if slot else 0.0,
            )
        )

    return ReportSummary(
        lot_id=lot_id,
        period_start=baslangic,
        period_end=bitis,
        utc_offset_min=utc_offset_min,
        total_slots=slot,
        closed_sessions=sum(adet for adet, _ in gunluk.values()),
        revenue_cents=sum(kurus for _, kurus in gunluk.values()),
        avg_duration_min=round(sum(sureler) / len(sureler), 1) if sureler else None,
        daily=[
            DailyRevenue(date=gun, sessions=adet, revenue_cents=kurus)
            for gun, (adet, kurus) in sorted(gunluk.items())
        ],
        hourly=saatlik,
    )
