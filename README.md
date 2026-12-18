# Smart Parking Management System

Otopark kat/slot doluluğunun anlık takibi, plaka tanıma simülasyonu ile giriş-çıkış ve
kademeli dakikalık tarifeye göre ücret hesaplama sistemi.

**Ekip:** Esra (Frontend) · Berat (İletişim) · Damla (Hesap & Veri)
**Yol haritası ve görev dağılımı:** [YOL_HARITASI.md](YOL_HARITASI.md)
**Havuz görevleri:** [BACKLOG.md](BACKLOG.md)

---

## Hızlı başlangıç

```bash
cp .env.example .env
docker compose up -d          # postgres + redis
make install                  # üç paketin bağımlılıkları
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

```bash
cd services/gateway && pip install -e . && uvicorn gateway.main:app --reload --port 8000
```

`core`'a doğrudan DB erişimi yoktur, `clients/core_client.py` üzerinden HTTP ile sorar.
`USE_MOCK=true` iken `mock_core` (:8101) hedeflenir.

<!-- Berat: kendi notlarını buraya ekle -->

---

## Damla — Hesap & Veri

```bash
docker compose up -d
cd services/core && pip install -e .
alembic upgrade head
uvicorn core.main:app --reload --port 8001
```

Tarife motoru: `services/core/core/domain/pricing.py` — saf fonksiyon, DB'siz test edilir.

```bash
cd services/core && pytest tests/test_pricing.py -v
```

<!-- Damla: kendi notlarını buraya ekle -->
