# Karar Günlüğü

**Kural (YOL_HARITASI.md §7): bekleme — varsay ve not düş.**

Tasarım kararı gerektiren bir soruyla karşılaştığında kimseyi bekleme. Buraya varsayımını
yaz, kendi tarafını o varsayımla yaz, Cuma seansında 2 dakikada karara bağlanır.
Yanlış çıkarsa düzeltmesi 20 dakika; beklemek ise 2 gün.

Format:

```markdown
## YYYY-AA-GG · Kısa başlık
Varsayım: <ne varsaydın>
Yazan: <isim> · Durum: doğrulanacak | onaylandı | değişti
```

---

## 2026-10-19 · Ücret birimi
Varsayım: tüm para değerleri **kuruş cinsinden tamsayı** (`fee_cents`). Float kullanılmaz.
Yazan: Damla · Durum: onaylandı

## 2026-10-19 · Zaman dilimi
Varsayım: DB ve API'de tüm zamanlar **UTC**, ISO-8601. Yerel saate çevirme frontend'in işi.
Yazan: Damla · Durum: onaylandı

## 2026-10-19 · Açık uçlu son tarife kademesi
Varsayım: `tariff_rules.to_min = NULL` son kademeyi işaretler, sonsuza kadar geçerlidir.
Yazan: Damla · Durum: onaylandı

<!-- Yeni kararları buraya ekleyin -->

## 2026-11-01 · Frontend teknoloji yığını: vanilla
Varsayım: `web/` **saf HTML + CSS + JavaScript** ile yazılır; React/Vite/Tailwind/TS
kullanılmaz. Gerekçe: sunumda `node_modules` ve derleme zincirine bağımlı kalmamak —
`index.html` doğrudan `file://` ile açılabiliyor, çökme riski sıfırlanıyor. Sözleşme
sınırı değişmiyor: haberleşme yine `contracts/openapi.yaml` + `contracts/events.md`
üzerinden JSON ve WebSocket ile. Karar `/web/` sahibine ait (CODEOWNERS).
Takip: `src/` React iskeleti ve build yapılandırması kaldırılacak (PR #6).
Not: `file://` üzerinden `fetch()` CORS'a çarpar — REST uçları kullanılacaksa bu
avantaj kaybolur, bilinçli takas.
Yazan: Esra (kayda geçiren: Damla) · Durum: onaylandı

## 2026-11-01 · Tarife motorunun frontend kopyası
Varsayım: ücret hesabının **tek kaynağı `services/core/core/domain/pricing.py`**.
`web/js/tariff.js` onun portu olarak kalabilir, ancak aynı girdiye aynı kuruşu
döndürdüğünü kilitleyen bir test olmadan kopya tutulmaz — alternatifi
`POST /tariffs/quote` ucunu tüketmek. Gerekçe: `pricing.py`'de tavan ücret ve kademe
boşluğu halen açık; iki motor ayrışırsa ekranla veritabanı farklı toplam gösterir.
Doğrulama (2026-12-18): kopya tutuldu ve altın dosyayla kilitli — `test_tariff_golden.mjs`
CI'ın web job'ında koşuyor (#29), tarayıcıda 10/10 geçti. Canlı modda çıkış ücreti
`/exit` yanıtından, yani core'dan geliyor; `tariff.js` yalnız simülasyon, tarife konsolu ve
"şu ana kadarki ücret" tahmininde kullanılıyor. Web kuralları açılışta ve WS bağlantısı
kurulunca `GET /tariffs?lot_id=1`'den çekiyor (#31, PR #37); gateway'e ulaşılamazsa
`DEFAULT_TARIFF_RULES`'a düşüyor. Böylece DB'deki tarife değişince tahminler de güncelleniyor.
Yazan: Damla · Durum: onaylandı

## 2026-11-09 · Mükerrer giriş: reddedilir
Varsayım: açık oturumu olan bir plaka — hangi otoparkta olursa olsun — tekrar giriş
yaparsa **giriş reddedilir**: `POST /sessions` → **409** `"Plaka zaten içeride: <plaka>"`.
Mevcut oturuma dokunulmaz, slot tüketilmez, olay yayınlanmaz.
Gerekçe: ikinci okuma çoğunlukla ANPR'ın aynı aracı iki kez görmesidir (kapıda
bekleme, tekrar okuma). Eski oturumu otomatik kapatmak araç hâlâ içerideyken ücret
keser ve slotu boş gösterir; reddetmek ise hiçbir veriyi bozmaz, kapıdaki görevli
gerçek bir hatayı elle çözer.
Uygulama:
- Plaka karşılaştırmadan önce boşluksuz büyük harfe çevrilir (`01 abc 123` = `01ABC123`).
- DB'de kısmi unique index `uq_session_open_plate` (plate WHERE status='open'):
  aynı anda gelen iki istekten yalnız biri geçer (migration `a3c1f0e2b7d4`).
- Gateway 409'u istemciye olduğu gibi iletir; kendi başına oturum kapatmaz.
Bu karar önceki "eskisi otomatik kapanır" şablonunun yerine geçer; core'da uygulandı (PR #10).
Doğrulama (2026-12-18, Postgres): başka otoparka aynı plaka → 409, slot ve oturum yazılmadı;
aynı plaka aynı anda 10 istek → 1 × 201, 9 × 409, DB'de tek açık oturum. Gateway 409'u aynen
iletiyor (e2e testi), ANPR simülatörü mükerrer okumada 409'u yutup oturuma dokunmuyor.
Yazan: Damla · Durum: onaylandı

## 2026-12-14 · Kademe boşluğu: tarife reddedilir
Varsayım: bir otoparkın tarife kademeleri **0. dakikadan başlayan kesintisiz bir zincir**
olmalı: her kademe bir öncekinin bittiği dakikada başlar, yalnız sonuncusu açık uçlu
(`to_min = NULL`) olabilir. Boşluk (0-30, 60-…), çakışma (0-60, 30-…) ya da ortada açık
uçlu kademe varsa motor `GecersizTarife` fırlatır; `POST /tariffs/quote` → **409**,
oturum açık kalır, ödeme yazılmaz, slot dolu kalır.
Gerekçe: boşluktaki dakikaları sessizce ücretsiz saymak, yanlış girilmiş bir tarifeyi
aylarca fark ettirmeden gelir kaybettirir; çıkışı reddetmek hatayı ilk araçta gösterir.
Son kademe kapalı uçluysa (ör. yalnız 0-30) zincir geçerlidir, sonrası ücretsizdir.
Not: `web/js/tariff.js` bu doğrulamayı yapmıyor; geçerli tarifelerde iki motor aynı
kuruşu verir (altın dosya), yalnız bozuk tarifede ekran hata yerine bir tutar gösterir.
Doğrulama (2026-12-18, Postgres): 0-30 ve 60-… kademeli otoparkta çıkış → 409 "Tarife
kademelerinde boşluk…"; oturum açık, ödeme yok, slot dolu kaldı. Geçerli tarifede çıkış 200.
Yazan: Damla · Durum: onaylandı

## 2026-12-14 · Günlük tavan ücret: yok
Varsayım: oturum ücretine **günlük ya da toplam tavan uygulanmaz**; gece tarifesi ve hafta
sonu çarpanı da yok. Şartname yalnız "dakikalık kademeli ücret tarifesi" istiyor; uzun
kalışlar zaten en ucuz açık uçlu kademeden (20 kr/dk) ücretlenir.
Doğrulama (2026-12-18): varsayılan tarifede 1 gün 363,00 TL, 3 gün 939,00 TL — fark tam
2 × 1440 dk × 20 kr, tavan uygulanmıyor.
Yazan: Damla · Durum: onaylandı
