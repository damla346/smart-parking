# Sahip: Berat (YOL_HARITASI.md §3, §10)
# Derleme bağlamı (build context): depo kökü (contracts/ erişimi için)
#   docker build -f services/gateway/Dockerfile -t sp-gateway .
FROM python:3.10-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app:/app/services/gateway

WORKDIR /app

# Bağımlılıklar önce: kod değişince pip katmanı önbellekten gelsin
COPY services/gateway/pyproject.toml /app/services/gateway/pyproject.toml
RUN mkdir -p /app/services/gateway/gateway \
    && pip install --no-cache-dir /app/services/gateway \
    && pip uninstall -y sp-gateway

COPY contracts /app/contracts
COPY services/gateway /app/services/gateway

WORKDIR /app/services/gateway

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"

CMD ["uvicorn", "gateway.main:app", "--host", "0.0.0.0", "--port", "8000"]
