# Devam Notu

Bu dosya, bir sonraki oturuma (insan ya da Claude Code) projenin **şu anki** durumunu
devreder. Önce bunu, sonra `README.md`'yi oku; ilk plan ve gerekçeler `YOL_HARITASI.md`'de.

Tarih: 2026-12-18 · Durum: kod tamam, final sunum ve demo provası kaldı

---

## Bir cümlede

TEKNOFEST şartnamesi md. 35 "Smart Parking Management System" için üç servis (web ·
gateway · core) uçtan uca çalışıyor, `make demo` ile tek komutla konteynerde kalkıyor;
geriye yalnız ekipçe yapılacak sunum işi kaldı (Issue #36).

---

## Yapılanlar

| Alan | Sahip | Durum |
|---|---|---|
| `services/core/` — şema, migration'lar, doluluk, tarife motoru, ücret/ödeme, raporlar, Dockerfile | Damla | bitti |
| `services/gateway/` — REST proxy, `/ws/occupancy`, Redis köprüsü, ANPR simülatörü, giriş/çıkış akışı, CORS (`file://` dahil), Dockerfile | Berat | bitti |
| `web/` — vanilla HTML/CSS/JS: kat planı, canlı doluluk, kamera/ANPR, oturum logları, tarife konsolu, raporlar, responsive | Esra | bitti |
| Havuz — seed, e2e, rapor sorguları, rapor ekranı, `docker-compose.prod.yml`, README | ekip | bitti (bkz. `BACKLOG.md`) |
| CI — path-filtreli core · gateway · web job'ları | Berat | `main`'de yeşil |

## Doğrulananlar (2026-12-18, gerçekten koşturuldu)

| Kontrol | Sonuç |
|---|---|
| `services/core` pytest | 103 geçti |
| `services/gateway` pytest | 42 geçti |
| `ruff check services/ infra/ contracts/ tests/` | temiz |
| Web tarife altın testi (`web/scripts/test_tariff_golden.mjs`) | CI'da yeşil |
| `infra/mocks/` — `mock_core` ve `mock_gateway` | `/lots` → 200 |
| `make demo` (5 konteyner) + `make e2e` | hepsi healthy · e2e 4/4 koşumda geçti |

Postgres üzerinde elle doğrulanan kararlar (mükerrer giriş 409, kademe boşluğu 409,
tavan ücret yok) `contracts/DECISIONS.md`'de tarihleriyle kayıtlı.

## Karara bağlananlar

Tamamı `contracts/DECISIONS.md`'de, hepsi **onaylandı**: kuruş cinsinden tamsayı ücret ·
UTC zaman · açık uçlu son kademe · vanilla frontend · `tariff.js` kopyası altın testle
kilitli · mükerrer giriş reddedilir · boşluklu/çakışan tarife reddedilir · tavan ücret yok.

---

## Sıradaki adım: Issue #36 — final sunum ve demo provası

1. Sunum bilgisayarında temiz kurulum: `make demo` → `make demo-seed` →
   http://localhost:5173 (tarayıcıda **Ctrl+Shift+R**, eski sürüm önbellekten gelebiliyor)
2. Demo senaryosu: canlı doluluk → giriş → mükerrer giriş 409 → çıkış ve ücret fişi →
   Raporlar sekmesi. ANPR simülatörü için `ANPR_SIM=true make demo`
3. Final raporunu birleştir; bölüm/tablo/şekil numaralarını ve listeleri kontrol et
4. Slaytlar (test sayıları: core 103, gateway 42, e2e) ve süre tutarak ortak prova

## Açık uçlar

- `make e2e` gateway ayaktayken koşar, değilse atlanır. Her koşum rastgele plakalı,
  kapanmış kısa bir oturum bırakır (oturum sayısını ve ortalama süreyi etkiler); demo öncesi raporların temiz
  görünmesi için `make demo-seed ARGS=--sifirla` ile veri baştan yüklenebilir
- `rapor/` klasörü (rapor docx/pdf'leri, şekiller, `rapor_uret.py`) git'te takip
  edilmiyor: depoya mı girecek, `.gitignore`'a mı, karar verilmedi. `ruff check .`
  kökten koşturulursa uyarıların tamamı `rapor/kaynak/rapor_uret.py`'den geliyor
- Bilinen ve kabul edilen sınır: `web/js/tariff.js` kademe boşluğu doğrulaması yapmıyor;
  bozuk tarifede ekran hata yerine tahmini bir tutar gösterir (asıl ücret core'dan gelir)
