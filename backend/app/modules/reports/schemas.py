from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

DocTypeFilter = Literal["book", "dissertation", "thesis", "graduation_thesis", "proceedings", "research_report"]
PeakMetric = Literal["all", "loans", "searches"]
KeywordPeriod = Literal["week", "month"]


class NamedOptionOut(BaseModel):
    id: int
    name: str


# S1
class DashboardResponse(BaseModel):
    active_loans: int
    loans_today: int
    returns_today: int
    overdue_items: int
    unpaid_fines_total: float
    ready_holds: int
    waiting_holds: int
    pending_readers: int
    new_purchase_requests: int
    avg_quality_score: float
    incomplete_titles: int


# S2
class LoanSummaryItemOut(BaseModel):
    month: str
    doc_type: str | None
    faculty_name: str | None
    loan_count: int


class LoansSummaryResponse(BaseModel):
    items: list[LoanSummaryItemOut]
    total_loans: int
    faculties: list[NamedOptionOut]


# S3
class OverdueDebtItemOut(BaseModel):
    loan_item_id: int
    card_no: str | None
    reader_name: str
    faculty_name: str | None
    title: str
    barcode: str
    due_at: datetime
    days_overdue: int
    reader_debt: float


class OverdueDebtResponse(BaseModel):
    items: list[OverdueDebtItemOut]
    total: int
    page: int
    page_size: int
    faculties: list[NamedOptionOut]


# S4
class TopTitleItemOut(BaseModel):
    category_id: int
    category_name: str
    rank_in_category: int
    title_id: int
    call_number: str
    title: str
    doc_type: str | None
    loan_count: int


class TopTitlesResponse(BaseModel):
    items: list[TopTitleItemOut]
    categories: list[NamedOptionOut]


# S5
class InventoryRowOut(BaseModel):
    shelf_id: int
    shelf_code: str
    location: str
    available: int
    on_loan: int
    on_hold: int
    in_repair: int
    lost: int
    withdrawn: int
    total: int


class InventorySummaryOut(BaseModel):
    available: int
    on_loan: int
    on_hold: int
    in_repair: int
    lost: int
    withdrawn: int
    total: int


class InventoryStatusResponse(BaseModel):
    items: list[InventoryRowOut]
    summary: InventorySummaryOut


# S6
class DormantTitleItemOut(BaseModel):
    title_id: int
    call_number: str
    title: str
    doc_type: str | None
    category_name: str | None
    pub_year: int | None
    copy_count: int
    last_borrowed_at: datetime | None
    shelves: list[str]


class DormantTitlesResponse(BaseModel):
    items: list[DormantTitleItemOut]
    total: int
    page: int
    page_size: int
    categories: list[NamedOptionOut]


# S7
class HighDemandItemOut(BaseModel):
    title_id: int
    call_number: str
    title: str
    doc_type: str | None
    category_name: str | None
    loan_count: int
    waiting_count: int
    view_count: int
    copy_count: int
    demand_ratio: float


class HighDemandResponse(BaseModel):
    items: list[HighDemandItemOut]
    categories: list[NamedOptionOut]


# B1
class TopKeywordItemOut(BaseModel):
    query_text: str
    search_count: int
    prev_count: int
    delta_pct: float | None
    avg_results: float


class TopKeywordsResponse(BaseModel):
    period: KeywordPeriod
    items: list[TopKeywordItemOut]


# B2
class ZeroResultKeywordItemOut(BaseModel):
    query_text: str
    search_count: int
    last_searched_at: datetime
    has_purchase_request: bool


class ZeroResultKeywordsResponse(BaseModel):
    items: list[ZeroResultKeywordItemOut]


# B3
class CategoryInterestItemOut(BaseModel):
    category_id: int
    category_name: str
    faculty_name: str | None
    reader_type_name: str | None
    search_count: int
    view_count: int
    loan_count: int
    total_interactions: int


class CategoryInterestResponse(BaseModel):
    items: list[CategoryInterestItemOut]
    faculties: list[NamedOptionOut]
    reader_types: list[NamedOptionOut]


# B4
class PeakHourItemOut(BaseModel):
    dow: int
    hour: int
    loan_count: int
    search_count: int
    total_count: int


class PeakHoursResponse(BaseModel):
    items: list[PeakHourItemOut]


# B5
class BehaviorReaderOut(BaseModel):
    id: int
    card_no: str | None
    student_code: str
    full_name: str
    faculty_name: str | None
    reader_type_name: str | None
    status: str
    card_expiry: date | None


class BehaviorMetricsOut(BaseModel):
    total_loans: int
    late_count: int
    avg_days_late: float
    total_fines: float
    debt_total: float


class BehaviorTopCategoryOut(BaseModel):
    rank: int
    category_name: str
    loan_count: int


class ReaderBehaviorResponse(BaseModel):
    reader: BehaviorReaderOut
    metrics: BehaviorMetricsOut
    top_categories: list[BehaviorTopCategoryOut]


# B6
class ReaderSegmentItemOut(BaseModel):
    segment: Literal["active", "low_activity", "dormant_12m", "frequent_late"]
    reader_count: int
    share_pct: float
    avg_loans: float
    avg_late_count: float
    total_debt: float


class ReaderSegmentsResponse(BaseModel):
    total_readers: int
    items: list[ReaderSegmentItemOut]
    faculties: list[NamedOptionOut]
    reader_types: list[NamedOptionOut]


# Q1
class DataQualitySummaryOut(BaseModel):
    total_titles: int
    complete_titles: int
    incomplete_titles: int
    avg_completeness_score: float


class DataQualityGroupOut(BaseModel):
    doc_type: str | None
    source_sheet: str | None
    title_count: int
    avg_completeness_score: float
    fields: dict[str, float | None]


class WeeklyQualityProgressOut(BaseModel):
    week_start: str
    edits_count: int
    titles_improved: int


class DataQualityResponse(BaseModel):
    summary: DataQualitySummaryOut
    by_group: list[DataQualityGroupOut]
    weekly_progress: list[WeeklyQualityProgressOut]
    source_sheets: list[str]
