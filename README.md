# Smart Parking Management System

Otopark kat/slot doluluğunun anlık takibi, plaka tanıma simülasyonu ile giriş-çıkış ve
kademeli dakikalık tarifeye göre ücret hesaplama sistemi.

**Ekip:** Esra (Frontend) · Berat (İletişim) · Damla (Hesap & Veri)
**Yol haritası ve görev dağılımı:** [YOL_HARITASI.md](YOL_HARITASI.md)
**Havuz görevleri:** [BACKLOG.md](BACKLOG.md)

---

## Final demo — tek komut

Docker yeterli; Python veya Node kurulu olması gerekmez.

```bash
make demo          # postgres, redis, core, gateway ve web konteynerleri derlenip başlar
make demo-seed     # demo verisi: 1 otopark, 3 kat, 120 slot, ~900 geçmiş oturum (doluysa dokunmaz)
```

`make` yoksa (Windows):

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec core python /app/infra/seed/seed_data.py
```

Tarayıcıda **http://localhost:5173** açılır. Daha önce açılmış bir sekmede eski sürüm
önbellekten gelebilir: **Ctrl+Shift+R** ile tam yenileyin.

- ANPR simülatörünün kendiliğinden giriş-çıkış üretmesi için: `ANPR_SIM=true make demo`
  ya da çalışırken `curl -X POST localhost:8000/simulator/start`.
- Rapor sekmesinde **Demo Verisi (3–10 Kas)** düğmesi demo dönemini açar.
- Durdurmak için `make demo-down` (veri silinmez). Bilgisayar yeniden başladıktan sonra
  yine `make demo` yeterli.
- Core dışa kapalıdır; bütün istekler gateway'e (:8000) gider (YOL_HARITASI.md §2).

---

## Hızlı başlangıç (geliştirme)

```bash
cp .env.example .env
docker compose up -d          # postgres + redis
make install                  # core ve gateway'in Python bağımlılıkları
make mocks                    # mock_core:8101 + mock_gateway:8100
```

`USE_MOCK=true` iken herkes sahte servislere karşı çalışır, kimse kimseyi beklemez.
Detay: YOL_HARITASI.md §6.

---

## Esra — Frontend

```bash
cd web && npm install && npm run dev        # http://localhost:5173
```

`.env` içinde `VITE_USE_MOCK=true` iken `mock_gateway` (:8100), `false` iken gerçek
gateway (:8000) kullanılır. Sadece `contracts/openapi.yaml` ve `contracts/events.md`
dosyalarına bakılır.

<!-- Esra: kendi notlarını buraya ekle -->

---

## Berat — İletişim

```bash
cd services/gateway && pip install -e . && uvicorn gateway.main:app --reload --port 8000
```

`core`'a doğrudan DB erişimi yoktur, `clients/core_client.py` üzerinden HTTP ile sorar.
`USE_MOCK=true` iken `mock_core` (:8101) hedeflenir.

<!-- Berat: kendi notlarını buraya ekle -->

---

## Damla — Hesap & Veri

Core servisi veritabanının tek sahibidir: oturum açar/kapatır, slot atar, ücreti hesaplar,
her değişikliği Redis'e yayınlar ve rapor üretir. Dışarıya kapalıdır; yalnız gateway konuşur.

```bash
make up                                     # postgres + redis
cd services/core && pip install -e .[dev]
alembic upgrade head                        # şema (2 migration)
cd ../.. && make seed                       # demo verisi
make core                                   # http://localhost:8001
```

### Uçlar

| Uç | Ne yapar |
|---|---|
| `GET /lots` · `GET /lots/{id}/floors` | Otoparklar, katlar ve slotlar |
| `GET /lots/{id}/occupancy` | Kat kırılımlı doluluk (tek sorgu) |
| `POST /sessions?plate=&lot_id=` | Giriş: ilk boş slotu kilitleyerek atar (`FOR UPDATE SKIP LOCKED`) |
| `GET /sessions?plate=&lot_id=&from=&to=` | Giriş-çıkış kayıtları, en yeni başta |
| `GET /tariffs?lot_id=` | Tarife kademeleri |
| `POST /tariffs/quote?session_id=` | Çıkış: ücreti hesaplar, oturumu kapatır, ödemeyi yazar |
| `GET /reports/summary?lot_id=&from=&to=&utc_offset_min=` | Günlük gelir, ortalama süre, saatlik doluluk (en fazla 31 gün) |

Hata kodları: `404` kayıt yok · `409` mevcut durumla çelişki (mükerrer giriş, dolu otopark,
kapalı oturum, tarife yok ya da bozuk) · `422` geçersiz parametre.

### Önemli kurallar (ayrıntı: `contracts/DECISIONS.md`)

- Para **kuruş** cinsinden tamsayı, zamanlar **UTC**.
- Açık oturumu olan plaka tekrar giremez → `409`. DB'deki kısmi unique index
  (`uq_session_open_plate`) bunu eşzamanlı isteklerde de garanti eder.
- Tarife kademeleri 0. dakikadan başlayan kesintisiz bir zincir olmalı; boşluk ya da
  çakışma varsa çıkış `409` ile reddedilir. Günlük tavan ücret yok.
- Olaylar yalnız commit'ten sonra yayınlanır: `session.started/closed`,
  `slot.occupied/freed`, `lot.occupancy`. Redis kapalıysa veri kaybolmaz, yalnız anlık
  bildirim kaybolur.

### Tarife motoru

`services/core/core/domain/pricing.py` — saf fonksiyon (DB yok, saat yok). Varsayılan
tarife: 0–30 dk ücretsiz · 30–120 dk 50 kr/dk · 120–480 dk 35 kr/dk · 480+ dk 20 kr/dk.
Beklenen sonuçlar `contracts/fixtures/tariff_golden.json`'da; web'deki kopya
(`web/js/tariff.js`) da aynı dosyayla sınanır.

### Testler

```bash
cd services/core && pytest -q        # 103 test, SQLite bellek içi, ~3 sn
make e2e                             # uçtan uca: gateway ayaktaysa koşar, değilse atlanır
```

### Docker

`services/core/Dockerfile` açılışta `alembic upgrade head` çalıştırır, `/health` ile
sağlık kontrolü yapar ve seed betiğini içerir. `make demo` bu imajı kullanır.
