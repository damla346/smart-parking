# Sahip: Damla (YOL_HARITASI.md §3, §10)
# Derleme bağlamı (build context): depo kökü (contracts/ erişimi için)
#   docker build -f services/core/Dockerfile -t sp-core .
FROM python:3.10-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app:/app/services/core

WORKDIR /app

# Bağımlılıklar önce: kod değişince pip katmanı önbellekten gelsin
COPY services/core/pyproject.toml /app/services/core/pyproject.toml
RUN mkdir -p /app/services/core/core \
    && pip install --no-cache-dir /app/services/core \
    && pip uninstall -y sp-core

COPY contracts /app/contracts
COPY services/core /app/services/core
# Demo verisi: docker compose exec core python /app/infra/seed/seed_data.py
COPY infra/seed /app/infra/seed

WORKDIR /app/services/core

# Dışa kapalı servis (YOL_HARITASI.md §2): port yalnız Docker ağı içinde kullanılır,
# compose.prod'da "ports:" ile host'a açılmamalı.
EXPOSE 8001

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8001/health')"

# Açılışta şema güncellenir; migration'lar idempotent, yeniden başlatmada zararsız.
# DATABASE_URL ve REDIS_URL ortamdan gelir (core/config.py).
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn core.main:app --host 0.0.0.0 --port 8001"]
