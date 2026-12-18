"""Gateway ayarları. Sahip: Berat."""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../../.env", extra="ignore")

    # USE_MOCK=true iken core yerine mock_core hedeflenir (YOL_HARITASI.md §6)
    use_mock: bool = True
    core_url: str = "http://localhost:8001"
    core_mock_url: str = "http://localhost:8101"
    redis_url: str = "redis://localhost:6379/0"
    gateway_port: int = 8000

    # ANPR simülatörü başlangıç ayarları (Issue #21)
    anpr_sim: bool = False
    anpr_sim_aralik_sn: float = 5.0
    anpr_sim_lot_id: int = 1

    # CORS: file:// ile açılan index.html "Origin: null" gönderir (Issue #22)
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,null"

    @property
    def effective_core_url(self) -> str:
        return self.core_mock_url if self.use_mock else self.core_url

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
