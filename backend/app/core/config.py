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

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins_raw.split(",") if origin.strip()]


settings = Settings()
