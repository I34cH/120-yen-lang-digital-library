import os
from dataclasses import dataclass
from dotenv import load_dotenv

load_dotenv("backend/.env")
load_dotenv()


@dataclass(frozen=True)
class Settings:
    app_env: str = os.getenv("APP_ENV", "development")
    app_name: str = os.getenv("APP_NAME", "University Digital Library API")
    database_url: str = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/digital_library",
    )
    cors_origins_raw: str = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    )
    jwt_secret: str = os.getenv("JWT_SECRET", "")
    jwt_issuer: str = os.getenv("JWT_ISSUER", "digital-library")
    jwt_audience: str = os.getenv("JWT_AUDIENCE", "digital-library-api")
    jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "60"))
    storage_endpoint: str = os.getenv("STORAGE_ENDPOINT", "http://127.0.0.1:9000")
    storage_access_key: str = os.getenv("STORAGE_ACCESS_KEY", "")
    storage_secret_key: str = os.getenv("STORAGE_SECRET_KEY", "")
    storage_bucket: str = os.getenv("STORAGE_BUCKET", "digital-library-files")
    storage_region: str = os.getenv("STORAGE_REGION", "us-east-1")
    storage_backend: str = os.getenv("STORAGE_BACKEND", "s3")
    storage_local_root: str = os.getenv("STORAGE_LOCAL_ROOT", "local/title-files")
    chat_provider: str = os.getenv("CHAT_PROVIDER", "local").strip().lower()
    chat_api_key: str = os.getenv("CHAT_API_KEY", "")
    chat_model: str = os.getenv("CHAT_MODEL", "")
    chat_api_base_url: str = os.getenv("CHAT_API_BASE_URL", "")
    chat_timeout_seconds: float = float(os.getenv("CHAT_TIMEOUT_SECONDS", "15"))
    chat_rate_limit_max_requests: int = int(os.getenv("CHAT_RATE_LIMIT_MAX_REQUESTS", "12"))
    chat_rate_limit_window_seconds: int = int(os.getenv("CHAT_RATE_LIMIT_WINDOW_SECONDS", "60"))
    trusted_proxy_ips_raw: str = os.getenv("TRUSTED_PROXY_IPS", "127.0.0.1,::1")
    library_opening_hours: str = os.getenv("LIBRARY_OPENING_HOURS", "")
    translate_api_url: str = os.getenv("TRANSLATE_API_URL", "").strip()
    translate_api_key: str = os.getenv("TRANSLATE_API_KEY", "").strip()
    translate_timeout_seconds: float = float(os.getenv("TRANSLATE_TIMEOUT_SECONDS", "6"))

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins_raw.split(",") if origin.strip()]


settings = Settings()
