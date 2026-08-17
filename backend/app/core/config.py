"""Central configuration for the Decision Intelligence platform.

All values can be overridden via environment variables or a `.env` file,
following the 12-factor / production-ready principle.
"""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent.parent  # backend/


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Application -------------------------------------------------------
    APP_NAME: str = "Decision Intelligence Platform"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")  # development|production
    DEBUG: bool = ENVIRONMENT == "development"

    # --- Security ----------------------------------------------------------
    # In production ALWAYS override via env. Auto-generated for dev convenience.
    JWT_SECRET: str = os.getenv(
        "JWT_SECRET", "dev-secret-change-me-9f1c2e3d4b5a6c7d8e9f0a1b2c3d4e5f"
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 12  # 12h session
    ENCRYPTION_KEY: str = os.getenv(
        "ENCRYPTION_KEY", "Q0B6eFhK9zJ5cW1vT3nY7mR4pL8sD2gU="
    )  # Fernet key (32 url-safe base64 bytes)

    # --- Database ------------------------------------------------------------
    # Default: local SQLite for zero-config dev. Use Postgres in production.
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL", f"sqlite:///{BASE_DIR / 'data' / 'app.db'}"
    )

    # --- Storage --------------------------------------------------------------
    UPLOAD_DIR: Path = BASE_DIR / "uploads"
    MODEL_DIR: Path = BASE_DIR / "models"
    DATA_DIR: Path = BASE_DIR / "data"
    MAX_UPLOAD_MB: int = 200

    # --- CORS ------------------------------------------------------------------
    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        os.getenv("FRONTEND_ORIGIN", ""),
    ]

    # --- AI providers -----------------------------------------------------------
    AI_DEFAULT_TIMEOUT_SECONDS: float = 60.0
    AI_DEFAULT_MAX_TOKENS: int = 1024

    # --- Rate limiting (requests / minute / IP) -----------------------------------
    RATE_LIMIT_PER_MINUTE: int = 300

    # --- Feature flags -------------------------------------------------------------
    FEATURE_FLAGS_DEFAULT: dict[str, bool] = {
        "trainer_mode": True,
        "decision_lab": True,
        "ai_assistant": True,
        "scenario_simulator": True,
        "reports": True,
    }

    def ensure_dirs(self) -> None:
        for d in (self.UPLOAD_DIR, self.MODEL_DIR, self.DATA_DIR):
            d.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    s.ensure_dirs()
    return s


settings = get_settings()
