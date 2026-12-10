from functools import lru_cache
from pathlib import Path
from uuid import UUID

import boto3
from botocore.config import Config

from backend.app.core.config import settings


class ObjectStorage:
    def __init__(self, client, bucket: str):
        self.client = client
        self.bucket = bucket

    def put(self, key: str, data: bytes, mime: str) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=mime)

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def get(self, key: str) -> bytes:
        response = self.client.get_object(Bucket=self.bucket, Key=key)
        body = response["Body"]
        try:
            return body.read()
        finally:
            body.close()


class LocalStorage:
    """Private development storage; the API remains the only download entry point."""
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def path(self, key):
        # Reject paths and noncanonical keys even if a caller bypasses the service.
        if str(UUID(key)) != key:
            raise ValueError("Storage keys must be canonical UUIDs")
        path = self.root / key
        if path.is_symlink():
            raise ValueError("Symlink objects are not supported")
        return path

    def put(self, key: str, data: bytes, mime: str) -> None:
        path = self.path(key)
        # Exclusive creation never overwrites an existing object. Service compensation
        # removes partial writes if this operation fails.
        with path.open("xb") as stream:
            stream.write(data)

    def delete(self, key: str) -> None:
        self.path(key).unlink(missing_ok=True)

    def get(self, key: str) -> bytes:
        return self.path(key).read_bytes()


@lru_cache
def get_storage() -> ObjectStorage | LocalStorage:
    if settings.storage_backend == "local":
        if settings.app_env == "production":
            raise ValueError("Local storage is for development/demo only")
        return LocalStorage(settings.storage_local_root)
    if settings.storage_backend != "s3":
        raise ValueError("Unknown STORAGE_BACKEND")
    client = boto3.client(
        "s3",
        endpoint_url=settings.storage_endpoint,
        aws_access_key_id=settings.storage_access_key,
        aws_secret_access_key=settings.storage_secret_key,
        region_name=settings.storage_region,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                      connect_timeout=5, read_timeout=15, retries={"max_attempts": 2}),
    )
    return ObjectStorage(client, settings.storage_bucket)
