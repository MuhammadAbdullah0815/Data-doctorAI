from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(ROOT_DIR / ".env", ROOT_DIR / "services" / "api" / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Data Doctor AI"
    environment: str = "development"
    dev_mode: bool = True
    api_v1_prefix: str = "/api/v1"
    secret_key: str = "dev-only-change-me-please-32-characters-minimum"
    database_url: str = (
        f"sqlite:///{(ROOT_DIR / 'services' / 'api' / 'data' / 'app.db').as_posix()}"
    )
    storage_dir: Path = ROOT_DIR / "storage"
    frontend_origin: str = "http://localhost:3000"
    session_cookie: str = "dd_session"
    session_days: int = 7
    reset_token_minutes: int = 30
    max_upload_mb: int = 100
    max_rows: int = 200_000
    max_columns: int = 300
    max_preview_rows: int = 500
    job_workers: int = 2
    job_mode: str = "inline"
    job_poll_seconds: float = 1.0
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    smtp_starttls: bool = True
    smtp_ssl: bool = False
    smtp_timeout: int = 10

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    def normalized_database_url(self) -> str:
        url = self.database_url
        if url.startswith("sqlite:///") and not url.startswith("sqlite:////"):
            raw_path = url.removeprefix("sqlite:///")
            path = Path(raw_path)
            if not path.is_absolute():
                path = ROOT_DIR / path
            return "sqlite:///" + path.as_posix()
        return url


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if not settings.storage_dir.is_absolute():
        settings.storage_dir = ROOT_DIR / settings.storage_dir
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    return settings
