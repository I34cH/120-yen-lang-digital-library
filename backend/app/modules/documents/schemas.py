from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

FileKind = Literal["cover", "full_text", "toc", "abstract"]
AccessLevel = Literal["public", "member"]


class TitleFileResponse(BaseModel):
    id: UUID
    title_id: int
    kind: FileKind
    access_level: AccessLevel
    original_name: str
    mime: str
    size: int
    sha256: str
    uploaded_by: int
    uploaded_at: datetime
