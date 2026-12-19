from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import Principal, staff_user
from backend.app.modules.reports import service
from backend.app.modules.reports.schemas import (
    CategoryInterestResponse,
    DashboardResponse,
    DataQualityResponse,
    DocTypeFilter,
    DormantTitlesResponse,
    HighDemandResponse,
    InventoryStatusResponse,
    KeywordPeriod,
    LoansSummaryResponse,
    OverdueDebtResponse,
    PeakHoursResponse,
    PeakMetric,
    ReaderBehaviorResponse,
    ReaderSegmentsResponse,
    TopKeywordsResponse,
    TopTitlesResponse,
    ZeroResultKeywordsResponse,
)

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/dashboard", response_model=DashboardResponse)
def report_dashboard(
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    return service.get_dashboard(db)


@router.get("/loans-summary", response_model=LoansSummaryResponse)
def report_loans_summary(
    year: Annotated[int | None, Query(ge=1900, le=2100)] = None,
    doc_type: DocTypeFilter | None = None,
    faculty_id: Annotated[int | None, Query(ge=1)] = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> LoansSummaryResponse:
    return service.get_loans_summary(db, year=year, doc_type=doc_type, faculty_id=faculty_id)


@router.get("/overdue-debt", response_model=OverdueDebtResponse)
def report_overdue_debt(
    faculty_id: Annotated[int | None, Query(ge=1)] = None,
    min_days_late: Annotated[int | None, Query(ge=1)] = None,
    page: Annotated[int, Query(ge=1, le=10000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 10,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> OverdueDebtResponse:
    return service.get_overdue_debt(
        db,
        faculty_id=faculty_id,
        min_days_late=min_days_late,
        page=page,
        page_size=page_size,
    )


@router.get("/top-titles", response_model=TopTitlesResponse)
def report_top_titles(
    category_id: Annotated[int | None, Query(ge=1)] = None,
    doc_type: DocTypeFilter | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    top_n: Annotated[int, Query(ge=1, le=50)] = 5,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> TopTitlesResponse:
    return service.get_top_titles(
        db,
        category_id=category_id,
        doc_type=doc_type,
        date_from=date_from,
        date_to=date_to,
        top_n=top_n,
    )


@router.get("/inventory-status", response_model=InventoryStatusResponse)
def report_inventory_status(
    shelf_code: Annotated[str | None, Query(max_length=64)] = None,
    circulation_type: Literal["lend", "reference"] | None = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> InventoryStatusResponse:
    return service.get_inventory_status(db, shelf_code=shelf_code, circulation_type=circulation_type)


@router.get("/dormant-titles", response_model=DormantTitlesResponse)
def report_dormant_titles(
    years: Annotated[int, Query(ge=1, le=50)] = 2,
    doc_type: DocTypeFilter | None = None,
    category_id: Annotated[int | None, Query(ge=1)] = None,
    page: Annotated[int, Query(ge=1, le=10000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 10,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> DormantTitlesResponse:
    return service.get_dormant_titles(
        db,
        years=years,
        doc_type=doc_type,
        category_id=category_id,
        page=page,
        page_size=page_size,
    )


@router.get("/high-demand", response_model=HighDemandResponse)
def report_high_demand(
    doc_type: DocTypeFilter | None = None,
    category_id: Annotated[int | None, Query(ge=1)] = None,
    min_ratio: Annotated[float | None, Query(gt=0)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> HighDemandResponse:
    return service.get_high_demand(
        db,
        doc_type=doc_type,
        category_id=category_id,
        min_ratio=min_ratio,
        limit=limit,
    )


@router.get("/top-keywords", response_model=TopKeywordsResponse)
def report_top_keywords(
    period: KeywordPeriod = "month",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> TopKeywordsResponse:
    return service.get_top_keywords(db, period=period, limit=limit)


@router.get("/zero-result-keywords", response_model=ZeroResultKeywordsResponse)
def report_zero_result_keywords(
    date_from: date | None = None,
    date_to: date | None = None,
    min_count: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ZeroResultKeywordsResponse:
    return service.get_zero_result_keywords(
        db,
        date_from=date_from,
        date_to=date_to,
        min_count=min_count,
        limit=limit,
    )


@router.get("/category-interest", response_model=CategoryInterestResponse)
def report_category_interest(
    faculty_id: Annotated[int | None, Query(ge=1)] = None,
    reader_type_id: Annotated[int | None, Query(ge=1)] = None,
    date_from: date | None = None,
    date_to: date | None = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> CategoryInterestResponse:
    return service.get_category_interest(
        db,
        faculty_id=faculty_id,
        reader_type_id=reader_type_id,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/peak-hours", response_model=PeakHoursResponse)
def report_peak_hours(
    metric: PeakMetric = "all",
    date_from: date | None = None,
    date_to: date | None = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> PeakHoursResponse:
    return service.get_peak_hours(db, metric=metric, date_from=date_from, date_to=date_to)


@router.get("/reader-behavior", response_model=ReaderBehaviorResponse)
def report_reader_behavior(
    q: Annotated[str, Query(min_length=1, max_length=120)],
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReaderBehaviorResponse:
    return service.get_reader_behavior(db, q=q)


@router.get("/reader-segments", response_model=ReaderSegmentsResponse)
def report_reader_segments(
    faculty_id: Annotated[int | None, Query(ge=1)] = None,
    reader_type_id: Annotated[int | None, Query(ge=1)] = None,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> ReaderSegmentsResponse:
    return service.get_reader_segments(db, faculty_id=faculty_id, reader_type_id=reader_type_id)


@router.get("/data-quality", response_model=DataQualityResponse)
def report_data_quality(
    doc_type: DocTypeFilter | None = None,
    source_sheet: Annotated[str | None, Query(max_length=120)] = None,
    weeks: Annotated[int, Query(ge=1, le=52)] = 8,
    _user: Principal = Depends(staff_user),
    db: Session = Depends(get_db),
) -> DataQualityResponse:
    return service.get_data_quality(db, doc_type=doc_type, source_sheet=source_sheet, weeks=weeks)
