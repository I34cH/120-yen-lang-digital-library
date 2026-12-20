from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from backend.app.modules.catalog.schemas import ContributorOut, ContributorRole, DocType

MAX_BIGINT = 9_223_372_036_854_775_807
MAX_MONEY = Decimal("9999999999.99")
ACADEMIC_DOC_TYPES = frozenset({"dissertation", "thesis", "graduation_thesis", "research_report"})
REFERENCE_DEFAULT_DOC_TYPES = frozenset({"dissertation", "thesis", "proceedings"})

CopyStatus = Literal["available", "on_loan", "on_hold", "in_repair", "lost", "withdrawn"]
CopySourceInput = Literal["purchase", "donation", "gift", "compensation"]
CopySourceDB = Literal["purchase", "donation", "compensation"]
CirculationType = Literal["lend", "reference"]
ReferenceEntity = Literal["categories", "publishers", "authors", "faculties", "shelves"]
FieldFlagType = Literal["unknown", "needs_review"]

ALLOWED_FLAG_FIELDS = frozenset(
    {
        "authors",
        "supervisor",
        "publisher",
        "pub_year",
        "degree_level",
        "survey_org",
        "category",
        "title",
        "isbn",
        "language",
        "summary",
        "education_system",
        "cohort",
        "report_kind",
    }
)


def _current_year() -> int:
    return date.today().year


class ContributorInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    role: ContributorRole = "author"

    @field_validator("name")
    @classmethod
    def _strip_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Tên tác giả không được để trống.")
        return clean


class CreateTitleRequest(BaseModel):
    call_number: str = Field(min_length=1, max_length=80)
    doc_type: DocType
    title: str = Field(min_length=1, max_length=500)
    authors: list[str] | None = None
    contributors: list[ContributorInput] | None = None
    category_id: int | None = Field(default=None, gt=0, le=MAX_BIGINT)
    category: str | None = Field(default=None, max_length=200)
    publisher_id: int | None = Field(default=None, gt=0, le=MAX_BIGINT)
    publisher: str | None = Field(default=None, max_length=200)
    pub_year: int | None = Field(default=None, ge=1800, le=2100)
    isbn: str | None = Field(default=None, max_length=40)
    language: str | None = Field(default=None, max_length=60)
    summary: str | None = Field(default=None, max_length=5000)
    degree_level: str | None = Field(default=None, max_length=100)
    education_system: str | None = Field(default=None, max_length=100)
    cohort: str | None = Field(default=None, max_length=60)
    survey_org: str | None = Field(default=None, max_length=300)
    report_kind: str | None = Field(default=None, max_length=100)

    @field_validator("call_number", "title")
    @classmethod
    def _non_blank(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Trường bắt buộc không được để trống.")
        return clean

    @field_validator("pub_year")
    @classmethod
    def _validate_year(cls, v: int | None) -> int | None:
        if v is not None and v > _current_year():
            raise ValueError(f"Năm xuất bản không được vượt quá năm hiện tại ({_current_year()}).")
        return v


class UpdateTitleRequest(BaseModel):
    call_number: str | None = Field(default=None, min_length=1, max_length=80)
    doc_type: DocType | None = None
    title: str | None = Field(default=None, min_length=1, max_length=500)
    authors: list[str] | None = None
    contributors: list[ContributorInput] | None = None
    category_id: int | None = Field(default=None, gt=0, le=MAX_BIGINT)
    category: str | None = Field(default=None, max_length=200)
    publisher_id: int | None = Field(default=None, gt=0, le=MAX_BIGINT)
    publisher: str | None = Field(default=None, max_length=200)
    pub_year: int | None = Field(default=None, ge=1800, le=2100)
    isbn: str | None = Field(default=None, max_length=40)
    language: str | None = Field(default=None, max_length=60)
    summary: str | None = Field(default=None, max_length=5000)
    degree_level: str | None = Field(default=None, max_length=100)
    education_system: str | None = Field(default=None, max_length=100)
    cohort: str | None = Field(default=None, max_length=60)
    survey_org: str | None = Field(default=None, max_length=300)
    report_kind: str | None = Field(default=None, max_length=100)

    @field_validator("call_number", "title")
    @classmethod
    def _non_blank_opt(cls, v: str | None) -> str | None:
        if v is None:
            return None
        clean = v.strip()
        if not clean:
            raise ValueError("Giá trị không được chỉ gồm khoảng trắng.")
        return clean

    @field_validator("pub_year")
    @classmethod
    def _validate_year_opt(cls, v: int | None) -> int | None:
        if v is not None and v > _current_year():
            raise ValueError(f"Năm xuất bản không được vượt quá năm hiện tại ({_current_year()}).")
        return v


class DuplicateWarningOut(BaseModel):
    id: int
    call_number: str
    title: str
    pub_year: int | None
    similarity: float


class TitleAdminOut(BaseModel):
    id: int
    call_number: str
    doc_type: DocType | None = None
    title: str
    category_id: int | None = None
    category_name: str | None = None
    publisher_id: int | None = None
    publisher: str | None = None
    pub_year: int | None = None
    isbn: str | None = None
    language: str | None = None
    summary: str | None = None
    degree_level: str | None = None
    education_system: str | None = None
    cohort: str | None = None
    survey_org: str | None = None
    report_kind: str | None = None
    contributors: list[ContributorOut] = []
    duplicate_warnings: list[DuplicateWarningOut] = []


class CreateCopiesBatchRequest(BaseModel):
    count: int = Field(ge=1, le=100)
    shelf_id: int | None = Field(default=None, gt=0, le=MAX_BIGINT)
    shelf_code: str | None = Field(default=None, max_length=80)
    circulation_type: CirculationType | None = None
    source: CopySourceInput = "purchase"
    price: Decimal = Field(default=Decimal("0"), ge=0, le=MAX_MONEY, decimal_places=2, allow_inf_nan=False)

    @property
    def normalized_source(self) -> CopySourceDB:
        return "donation" if self.source == "gift" else self.source

    @model_validator(mode="after")
    def _require_shelf(self) -> "CreateCopiesBatchRequest":
        if self.shelf_id is None and (self.shelf_code is None or not self.shelf_code.strip()):
            raise ValueError("Vui lòng chọn kệ hoặc nhập mã kệ lưu trữ.")
        return self


class CopyAdminOut(BaseModel):
    id: int
    title_id: int
    barcode: str
    shelf_id: int
    shelf: str
    source: CopySourceDB
    price: float
    circulation_type: CirculationType
    status: CopyStatus
    created_at: datetime
    assigned_reservation_id: int | None = None


class CreateCopiesBatchResponse(BaseModel):
    items: list[CopyAdminOut]
    created_count: int


class UpdateCopyRequest(BaseModel):
    status: CopyStatus | None = None
    shelf_id: int | None = Field(default=None, gt=0, le=MAX_BIGINT)
    shelf_code: str | None = Field(default=None, max_length=80)
    reason: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _require_any_change(self) -> "UpdateCopyRequest":
        has_shelf = self.shelf_id is not None or (self.shelf_code is not None and bool(self.shelf_code.strip()))
        if self.status is None and not has_shelf:
            raise ValueError("Cần chỉ định trạng thái mới hoặc kệ lưu trữ mới.")
        return self


class CatalogEditOut(BaseModel):
    id: int
    batch_edit_id: UUID | None = None
    title_id: int | None = None
    entity_type: str
    entity_id: int
    field_name: str
    old_value: str | None = None
    new_value: str | None = None
    editor_name: str | None = None
    edited_at: datetime
    is_undone: bool
    undone_at: datetime | None = None


class TitleEditsListResponse(BaseModel):
    items: list[CatalogEditOut]


class UndoEditResponse(BaseModel):
    edit_id: int
    title_id: int | None = None
    field_name: str
    restored_value: str | None = None
    is_undone: bool = True


class ReferenceItemPayload(BaseModel):
    code: str | None = Field(default=None, max_length=80)
    name: str | None = Field(default=None, max_length=200)
    full_name: str | None = Field(default=None, max_length=200)
    location: str | None = Field(default=None, max_length=200)


class ReferenceItemOut(BaseModel):
    id: int
    code: str | None = None
    name: str | None = None
    full_name: str | None = None
    location: str | None = None
    usage_count: int = 0


class ReferenceListResponse(BaseModel):
    items: list[ReferenceItemOut]


class QualityQueueItemOut(BaseModel):
    id: int
    title_id: int
    call_number: str
    title: str
    doc_type: DocType | None = None
    source_sheet: str | None = None
    completeness_score: float
    missing_fields: list[str]
    warnings: list[str]
    usage_score: int


class QualityQueueResponse(BaseModel):
    items: list[QualityQueueItemOut]
    total: int


class FlagTitleFieldRequest(BaseModel):
    field: str | None = Field(default=None, max_length=60)
    field_name: str | None = Field(default=None, max_length=60)
    flag: FieldFlagType | None = None
    flag_type: FieldFlagType | None = None
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _validate_resolved(self) -> "FlagTitleFieldRequest":
        raw_field = (self.field_name or self.field or "").strip().lower()
        if raw_field == "author":
            raw_field = "authors"
        if raw_field not in ALLOWED_FLAG_FIELDS:
            raise ValueError(f"Trường đánh dấu không hợp lệ: '{raw_field}'.")
        if (self.flag_type or self.flag) is None:
            raise ValueError("Cần chỉ định loại cờ đánh dấu ('unknown' hoặc 'needs_review').")
        return self

    @property
    def resolved_field_name(self) -> str:
        raw = (self.field_name or self.field or "").strip().lower()
        return "authors" if raw == "author" else raw

    @property
    def resolved_flag_type(self) -> FieldFlagType:
        val = self.flag_type or self.flag
        assert val is not None
        return val


class TitleFieldFlagOut(BaseModel):
    title_id: int
    field_name: str
    flag_type: FieldFlagType
    note: str | None = None
    flagged_at: datetime


class BatchUpdateFields(BaseModel):
    publisher: str | None = Field(default=None, max_length=200)
    publisher_id: int | None = Field(default=None, gt=0, le=MAX_BIGINT)
    category: str | None = Field(default=None, max_length=200)
    category_id: int | None = Field(default=None, gt=0, le=MAX_BIGINT)
    pub_year: int | None = Field(default=None, ge=1800, le=2100)
    degree_level: str | None = Field(default=None, max_length=100)

    @field_validator("pub_year")
    @classmethod
    def _validate_year(cls, v: int | None) -> int | None:
        if v is not None and v > _current_year():
            raise ValueError(f"Năm xuất bản không được vượt quá năm hiện tại ({_current_year()}).")
        return v

    @model_validator(mode="after")
    def _require_non_empty(self) -> "BatchUpdateFields":
        has_any = any(
            [
                self.publisher is not None and bool(self.publisher.strip()),
                self.publisher_id is not None,
                self.category is not None and bool(self.category.strip()),
                self.category_id is not None,
                self.pub_year is not None,
                self.degree_level is not None and bool(self.degree_level.strip()),
            ]
        )
        if not has_any:
            raise ValueError("Cần chỉ định ít nhất một trường hợp lệ để cập nhật hàng loạt.")
        return self


class BatchUpdateRequest(BaseModel):
    title_ids: list[int] = Field(min_length=1, max_length=200)
    updates: BatchUpdateFields

    @field_validator("title_ids")
    @classmethod
    def _validate_ids(cls, ids: list[int]) -> list[int]:
        deduped: list[int] = []
        seen: set[int] = set()
        for tid in ids:
            if tid <= 0 or tid > MAX_BIGINT:
                raise ValueError("Mã đầu tài liệu không hợp lệ.")
            if tid not in seen:
                seen.add(tid)
                deduped.append(tid)
        return deduped


class BatchUpdateResponse(BaseModel):
    batch_edit_id: UUID | None = None
    updated_count: int


class UndoBatchEditResponse(BaseModel):
    batch_edit_id: UUID
    reverted_count: int
