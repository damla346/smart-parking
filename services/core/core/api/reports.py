"""Rapor uçları. Sahip: Damla.

Gateway bu ucu web'in rapor ekranına aynen iletir (BACKLOG.md #4).
"""

from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from contracts.schemas.report import ReportSummary
from core.db import get_db
from core.reports import ozet_rapor, utc_yap

router = APIRouter(prefix="/reports", tags=["reports"])

EN_UZUN_ARALIK = timedelta(days=31)


@router.get("/summary", response_model=ReportSummary)
def ozet(
    lot_id: int | None = None,
    # "from" Python'da ayrılmış kelime; adreste yine ?from= olarak görünür
    baslangic: Annotated[datetime | None, Query(alias="from")] = None,
    bitis: Annotated[datetime | None, Query(alias="to")] = None,
    # Türkiye için 180; varsayılan 0 çünkü API'de zamanlar UTC (DECISIONS.md)
    utc_offset_min: Annotated[int, Query(ge=-720, le=840)] = 0,
    db: Session = Depends(get_db),  # noqa: B008
) -> ReportSummary:
    """Varsayılan aralık: son 7 gün. En fazla 31 gün."""
    simdi = datetime.now(timezone.utc)
    # Saat dilimsiz gelen zaman UTC sayılır (DECISIONS.md)
    bitis = utc_yap(bitis) if bitis else simdi
    baslangic = utc_yap(baslangic) if baslangic else bitis - timedelta(days=7)
    if bitis <= baslangic:
        raise HTTPException(422, "Aralık boş: 'to', 'from'dan sonra olmalı")
    if bitis - baslangic > EN_UZUN_ARALIK:
        raise HTTPException(422, "Aralık en fazla 31 gün olabilir")
    return ozet_rapor(
        db,
        baslangic=baslangic,
        bitis=bitis,
        simdi=simdi,
        lot_id=lot_id,
        utc_offset_min=utc_offset_min,
    )
