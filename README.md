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

Arayüz bağımlılıksız saf HTML5, CSS3 ve JavaScript ile yazılmıştır (`DECISIONS.md` ·
Vanilla kararı). Derleme veya `npm install` gerekmez.

```bash
make web                                        # http://localhost:5173
# ya da make yoksa:
python3 -m http.server 5173 --directory web
```

Alternatif olarak `web/index.html` dosyası doğrudan çift tıklanarak (`file://`) da
açılabilir. Eski sürüm tarayıcı önbelleğinden gelirse **Ctrl+Shift+R** ile tam yenileyin.

### Bağlantı modu ve rozet

`web/js/store.js` açılışta önce gerçek gateway'i (`:8000`), kapalıysa mock gateway'i
(`:8100`) dener; ikisi de kapalıysa yerel simülasyona geçer. Tek bir hedefe sabitlemek
için adres çubuğuna `?gateway=true` veya `?mock=true` eklenebilir.

Üst bardaki rozet dört durumu gösterir:
- **Canlı Gateway (8000):** Gerçek gateway'e bağlı ve canlı olay akışı aktif.
- **Mock Gateway (8100):** Sahte gateway'e bağlı.
- **Bağlı, Veri Bekleniyor:** WebSocket açık, ilk yayın mesajı bekleniyor.
- **Yerel Simülasyon:** Sunucu kapalı; yerel simülatör devrede.

Sunucuya bağlıyken dönen `404` / `409` / `422` / `500` yanıtları sahte başarı üretmeden
doğrudan hata mesajı olarak gösterilir.

### Sekmeler

- **Genel Bakış:** Toplam/dolu/boş slot sayıları, kat kırılımı, hızlı giriş/çıkış ve son kamera okumaları.
- **Kat ve Slot Planı:** 3 katın slot ızgarası, tip/durum filtreleri, tıklayınca slot detay modalı ve canlı değişim vurgusu.
- **Plaka Tanıma (ANPR):** Kamera vizörü, manuel plaka giriş/çıkış testi ve okuma hatası senaryosu.
- **Kademeli Tarife Motoru:** `GET /tariffs?lot_id=1` ile gelen kademe cetveli (çevrimdışıysa varsayılan kurallar) ve canlı süre/ücret hesaplama konsolu.
- **Giriş-Çıkış Kayıtları:** Plaka/slot arama, açık/kapalı filtresi ve CSV dışa aktarma.
- **Raporlar:** `GET /reports/summary` ile günlük gelir, ortalama süre ve 24 saatlik doluluk grafiği. Demo verisini görmek için **Demo Verisi (3–10 Kas)** düğmesi kullanılabilir.

### Test

İstemci tarife motoru (`web/js/tariff.js`), core ile aynı altın test dosyasıyla sınanır:

```bash
node web/scripts/test_tariff_golden.mjs         # 10/10 senaryo (CI web job'ında da koşar)
```

---

## Berat — İletişim

Gateway dışa bakan tek backend servisidir: REST isteklerini `core`'a aktarır, Redis pub/sub
olaylarını WebSocket üzerinden tarayıcıya yayınlar ve ANPR plaka tanıma simülasyonunu yürütür.
Veritabanına asla dokunmaz; tüm veri ve ücret işlemleri için `clients/core_client.py` üzerinden
`core`'a HTTP ile sorar (`USE_MOCK=true` iken `mock_core:8101` hedeflenir).

```bash
cd services/gateway && pip install -e ".[dev]"
USE_MOCK=false uvicorn gateway.main:app --reload --port 8000
# veya depo kökünden:
USE_MOCK=false make gateway
```

### Uçlar

| Uç | Ne yapar |
|---|---|
| `GET /health` | Servis sağlık kontrolü |
| `GET /lots` · `GET /lots/{id}/floors` · `GET /lots/{id}/occupancy` | Otopark, kat/slot ve anlık doluluk (core'a proxy) |
| `POST /entry` | Araç girişi (`{plate, lot_id}` → `201` Session, dolu/mükerrer → `409`, otopark yok → `404`) |
| `POST /exit` | Araç çıkışı (`{plate}` → `200` FeeBreakdown, açık oturum yok → `404`) |
| `GET /sessions?plate=&lot_id=&from=&to=&limit=` | Giriş-çıkış kayıtları (core'a proxy) |
| `GET /tariffs?lot_id=` | Kademeli tarife kuralları (core'a proxy) |
| `GET /reports/summary?lot_id=&from=&to=&utc_offset_min=` | Gelir, ortalama süre ve saatlik doluluk özeti (`422` hataları aynen iletilir) |
| `WS /ws/occupancy` | Canlı olay akışı (`lot.occupancy`, `slot.*`, `session.*`, `anpr.read_failed`) |
| `GET /simulator/status` · `POST /simulator/start` · `POST /simulator/stop` | ANPR simülatörünü çalışma zamanında izleme ve açma/kapama |

### Ayarlar (`.env`)

- `USE_MOCK` (`true`/`false`): `true` iken `CORE_MOCK_URL` (`:8101`), `false` iken `CORE_URL` (`:8001`).
- `ANPR_SIM` (`false`), `ANPR_SIM_ARALIK_SN` (`5.0`), `ANPR_SIM_LOT_ID` (`1`): `ANPR_SIM=true` ise gateway açılışında simülatör otomatik başlar, kapanışta temiz durur.
- `CORS_ORIGINS` (varsayılan: `http://localhost:5173,http://127.0.0.1:5173,null`): virgülle ayrılmış izinli origin listesi; `"null"` değeri `web/index.html` dosyasının doğrudan `file://` ile açılabilmesi içindir.

### ANPR simülatörü ve WebSocket köprüsü

- **Senaryo oranları (`gateway/anpr/scenarios.py`):** %90 temiz okuma · %5 düşük güven (`< 0.55`) · %3 kısmi okuma (`?`) · %2 mükerrer plaka. Düşük güven ve kısmi okumalar reddedilip `anpr.read_failed` olayı yayınlanır; simülatör döngüsünde mükerrer girişten dönen `409` yutularak akış kesintisiz sürer.
- **Redis → WS köprüsü (`gateway/ws/bridge.py`):** `ALL_CHANNELS` kanallarına abone olur ve mesajları zarfı bozmadan bağlı istemcilere dağıtır. Kopan istemciler yayını durdurmadan havuzdan düşürülür; Redis bağlantısı koparsa köprü ölmez, **3 sn** sonra otomatik yeniden bağlanır.

### Testler ve Docker

```bash
cd services/gateway && pytest -q     # 42 test (ANPR, WS/köprü, giriş/çıkış akışı, rapor, CORS, mock)
ruff check services/gateway
```

`services/gateway/Dockerfile` `/health` sağlık kontrolü içerir; tüm sistemi tek komutla ayağa kaldıran `docker-compose.prod.yml` (`postgres`, `redis`, dışa kapalı `core`, `gateway`, `nginx` statik `web`) gateway tarafında paketlenmiştir.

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
