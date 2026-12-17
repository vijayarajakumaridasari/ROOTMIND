"""Application settings loaded from environment variables."""

from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_SQLITE_URL = "sqlite:///./rootmind.db"
HINDSIGHT_CLOUD_URL = "https://api.hindsight.vectorize.io"


class Settings(BaseSettings):
    """Runtime configuration for the ROOTMIND FastAPI backend."""

    app_name: str = "ROOTMIND API"
    app_env: str = "development"
    app_version: str = "0.1.0"
    host: str = "127.0.0.1"
    port: int = 8000
    cors_origins: str = (
        "http://localhost:5173,"
        "http://127.0.0.1:5173,"
        "http://localhost:3000,"
        "http://127.0.0.1:3000"
    )
    database_url: str = DEFAULT_SQLITE_URL

    groq_api_key: str | None = None
    groq_model: str = "openai/gpt-oss-120b"
    groq_timeout_seconds: float = 30.0
    groq_temperature: float = 0.2

    hindsight_base_url: str = HINDSIGHT_CLOUD_URL
    hindsight_api_key: str | None = None
    hindsight_bank_id: str = "rootmind-incidents"
    hindsight_timeout_seconds: float = 30.0

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("database_url", mode="before")
    @classmethod
    def default_empty_database_url(cls, value: object) -> str:
        """Fall back to local SQLite if DATABASE_URL is unset or blank."""
        if value is None or (isinstance(value, str) and not value.strip()):
            return DEFAULT_SQLITE_URL
        return str(value).strip()

    @field_validator("groq_api_key", "hindsight_api_key", mode="before")
    @classmethod
    def normalize_optional_secret(cls, value: object) -> str | None:
        """Normalize blank API key strings to None."""
        if value is None:
            return None
        text = str(value).strip()
        return text if text else None

    @field_validator("hindsight_base_url", mode="before")
    @classmethod
    def default_empty_hindsight_url(cls, value: object) -> str:
        """Fall back to Hindsight Cloud URL if blank."""
        if value is None or (isinstance(value, str) and not value.strip()):
            return HINDSIGHT_CLOUD_URL
        return str(value).strip().rstrip("/")

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]

    @property
    def database_backend(self) -> str:
        """Return the configured database engine family."""
        lower = self.database_url.lower()
        if lower.startswith("sqlite"):
            return "sqlite"
        if lower.startswith("postgres"):
            return "postgresql"
        return "other"

    @property
    def groq_configured(self) -> bool:
        """Return True when a non-empty Groq API key is present."""
        return bool(self.groq_api_key)

    @property
    def effective_hindsight_base_url(self) -> str:
        """Use Hindsight Cloud URL automatically when a Cloud API key is set alongside the local default placeholder."""
        if (
            self.hindsight_api_key
            and (self.hindsight_api_key.startswith("hsk_") or self.hindsight_api_key.startswith("hs_"))
            and self.hindsight_base_url in ("http://localhost:8888", "http://127.0.0.1:8888")
        ):
            return HINDSIGHT_CLOUD_URL
        return self.hindsight_base_url

    @property
    def hindsight_configured(self) -> bool:
        """Return True when Hindsight Cloud key or self-hosted URL is configured."""
        url = self.effective_hindsight_base_url.lower()
        if "hindsight.vectorize.io" in url or "api.hindsight.ai" in url:
            return bool(self.hindsight_api_key)
        return bool(url)


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
