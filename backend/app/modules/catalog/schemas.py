from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

DocType = Literal[
    "book",
    "dissertation",
    "thesis",
    "graduation_thesis",
    "proceedings",
    "research_report",
]
SortOption = Literal["relevance", "year", "loans"]
ContributorRole = Literal["author", "supervisor", "editor"]


class ContributorOut(BaseModel):
    name: str
    role: ContributorRole


class CategoryOut(BaseModel):
    id: int
    name: str


class AvailabilityOut(BaseModel):
    total: int = 0
    lend_total: int = 0
    lend_available: int = 0
    out_of_service: int = 0
    earliest_due_at: datetime | None = None
    waiting_count: int = 0
    shelves: list[str] = []


class DocumentListItem(BaseModel):
    id: int
    doc_type: DocType | None = None
    call_number: str
    title: str
    pub_year: int | None = None
    cover_url: str | None = None
    contributors: list[ContributorOut] = []
    availability: AvailabilityOut


class DocumentListResponse(BaseModel):
    items: list[DocumentListItem]
    total: int
    page: int
    page_size: int


class CopyHoldingOut(BaseModel):
    id: int
    barcode: str
    shelf: str
    circulation_type: Literal["lend", "reference"]
    status: Literal["available", "on_loan", "on_hold", "in_repair", "lost", "withdrawn"]
    due_at: datetime | None = None
    borrower_name: str | None = None


class DocumentFileOut(BaseModel):
    id: UUID
    kind: Literal["cover", "full_text", "toc", "abstract"]
    original_name: str
    mime_type: str
    file_size: int
    access_level: Literal["public", "member"]
    download_url: str


class DocumentDetailResponse(BaseModel):
    id: int
    doc_type: DocType | None = None
    call_number: str
    title: str
    pub_year: int | None = None
    pub_year_raw: str | None = None
    publisher: str | None = None
    isbn: str | None = None
    language: str | None = None
    summary: str | None = None
    abstract: str | None = None
    degree_level: str | None = None
    education_system: str | None = None
    program_type: str | None = None
    cohort: str | None = None
    survey_org: str | None = None
    report_kind: str | None = None
    cover_url: str | None = None
    categories: list[CategoryOut] = []
    contributors: list[ContributorOut] = []
    availability: AvailabilityOut
    copies: list[CopyHoldingOut] = []
    files: list[DocumentFileOut] = []


TranslateTargetLang = Literal["en", "vi"]


class DocumentTranslationResponse(BaseModel):
    title_id: int
    source_lang: str
    target_lang: TranslateTargetLang
    translated_title: str
    translated_summary: str | None = None
    provider: str


ImportRowStatus = Literal["imported", "warning", "skipped", "rejected"]
ImportBatchStatus = Literal["processing", "completed", "failed"]


class ImportSummaryOut(BaseModel):
    imported: int = 0
    warning: int = 0
    skipped: int = 0
    rejected: int = 0
    copies_created: int = 0


class ImportRowOut(BaseModel):
    row_no: int
    sheet_name: str
    status: ImportRowStatus
    reason: str | None = None


class ImportBatchOut(BaseModel):
    id: int
    file_name: str
    sha256: str
    status: ImportBatchStatus
    uploaded_at: datetime
    summary: ImportSummaryOut


class ImportBatchCreateResponse(ImportBatchOut):
    rows: list[ImportRowOut] = []


class ImportBatchListResponse(BaseModel):
    items: list[ImportBatchOut] = []
