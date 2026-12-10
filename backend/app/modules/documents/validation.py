import hashlib
import warnings
from dataclasses import dataclass
from io import BytesIO
from pathlib import PurePosixPath

from fastapi import HTTPException
from PIL import Image
from pypdf import PdfReader

MAX_FILE_SIZE = 20 * 1024 * 1024


@dataclass(frozen=True)
class ValidatedFile:
    original_name: str
    mime: str
    size: int
    sha256: str
    pages: int | None


def validate_file(data: bytes, filename: str, kind: str, declared_mime: str) -> ValidatedFile:
    if not data:
        raise HTTPException(422, "Empty file")
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(413, "File exceeds 20 MiB")
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    if not name or len(name) > 255 or any(ord(c) < 32 or ord(c) == 127 for c in name):
        raise HTTPException(422, "Invalid filename")
    suffix = PurePosixPath(name).suffix.lower()
    formats = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}
    mime = formats.get(suffix)
    if mime is None or mime != declared_mime:
        raise HTTPException(415, "Extension and MIME must match an allowed format")
    if kind not in {"cover", "full_text", "toc", "abstract"}:
        raise HTTPException(422, "Unknown file kind")
    if (kind == "cover") != (mime.startswith("image/")):
        raise HTTPException(415, "Covers require PNG/JPEG; other kinds require PDF")
    pages = None
    try:
        if mime == "application/pdf":
            if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-1024:]:
                raise ValueError("Invalid PDF signature or trailer")
            pdf = PdfReader(BytesIO(data), strict=True)
            if pdf.is_encrypted:
                raise ValueError("Encrypted PDF is unsupported")
            pages = len(pdf.pages)
            if not pages:
                raise ValueError("PDF has no pages")
            # Parse content streams too; a valid header alone is insufficient.
            # Image-only scans remain valid, regardless of extractable text.
            for page in pdf.pages:
                content = page.get_contents()
                if content is not None:
                    content.get_data()
        else:
            signature = b"\x89PNG\r\n\x1a\n" if mime == "image/png" else b"\xff\xd8\xff"
            if not data.startswith(signature):
                raise ValueError("Image signature mismatch")
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                with Image.open(BytesIO(data)) as image:
                    if image.format != ("PNG" if mime == "image/png" else "JPEG"):
                        raise ValueError("Image format mismatch")
                    image.verify()
    except Exception as exc:
        raise HTTPException(415, "Malformed, encrypted or mismatched file") from exc
    return ValidatedFile(name, mime, len(data), hashlib.sha256(data).hexdigest(), pages)
