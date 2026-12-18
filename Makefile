# Sahip: Damla
.PHONY: up down reset install mocks core gateway web test e2e lint seed demo demo-seed demo-down

up:                ## postgres + redis ayağa kaldır
	docker compose up -d

down:              ## konteynerleri durdur
	docker compose down

reset:             ## veritabanını sıfırla (volume dahil)
	docker compose down -v && docker compose up -d

install:           ## Python bağımlılıkları (web derleme gerektirmez: vanilla HTML/JS)
	pip install -e ./services/core[dev] -e ./services/gateway[dev]

mocks:             ## gün 0 sahteleri: mock_core:8101 + mock_gateway:8100
	python infra/mocks/mock_core.py & \
	python infra/mocks/mock_gateway.py

# contracts/ kurulabilir bir paket değil, depo kökünden import ediliyor. pytest bunu
# pyproject'teki pythonpath ile, alembic ise alembic.ini'deki prepend_sys_path ile
# çözüyor; uvicorn'un karşılığı yok, o yüzden PYTHONPATH burada veriliyor. Olmazsa
# servis "No module named 'contracts'" ile açılmıyor.
core:              ## Damla
	cd services/core && PYTHONPATH=../.. uvicorn core.main:app --reload --port 8001

gateway:           ## Berat
	cd services/gateway && PYTHONPATH=../.. uvicorn gateway.main:app --reload --port 8000

web:               ## Esra — derleme yok, statik sunucu: http://localhost:5173
	python3 -m http.server 5173 --directory web

test:              ## birim testler + web tarife altın testi (node gerekir)
	cd services/core && pytest -q
	cd services/gateway && pytest -q
	cd web && node scripts/test_tariff_golden.mjs

e2e:               ## uçtan uca test; gateway ayakta değilse atlanır
	python -m pytest tests/e2e -v

lint:
	ruff check services/ infra/ contracts/

seed:              ## demo verisi; dolu DB'yi silmek için: make seed ARGS=--sifirla
	PYTHONPATH=.:services/core python infra/seed/seed_data.py $(ARGS)

# --- Final demo: tüm sistem konteynerde (docker-compose.prod.yml, sahibi Berat) ---
demo:              ## postgres + redis + core + gateway + web → http://localhost:5173
	docker compose -f docker-compose.prod.yml up -d --build

# Seed betiği dolu veritabanında 1 ile çıkar (veriyi korumak için); demoda bu bir hata
# değil, verinin zaten yüklü olduğu anlamına gelir. Baştan yüklemek: make demo-seed ARGS=--sifirla
demo-seed:         ## demo verisi; veritabanı doluysa dokunmaz
	@docker compose -f docker-compose.prod.yml exec core python /app/infra/seed/seed_data.py $(ARGS) \
		|| echo "Veritabanı zaten dolu, demo verisi yerinde. Baştan yüklemek için: make demo-seed ARGS=--sifirla"

demo-down:         ## demoyu durdur (veri volume'de kalır)
	docker compose -f docker-compose.prod.yml down
