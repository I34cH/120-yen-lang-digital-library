from datetime import date, datetime, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from backend.app.modules.reports import repository
from backend.app.modules.reports.schemas import (
    CategoryInterestResponse,
    DashboardResponse,
    DataQualityResponse,
    DormantTitlesResponse,
    HighDemandResponse,
    InventoryStatusResponse,
    LoansSummaryResponse,
    OverdueDebtResponse,
    PeakHoursResponse,
    ReaderBehaviorResponse,
    ReaderSegmentsResponse,
    TopKeywordsResponse,
    TopTitlesResponse,
    ZeroResultKeywordsResponse,
)


def _validate_date_range(date_from: date | None, date_to: date | None) -> None:
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(422, "Ngày bắt đầu không được lớn hơn ngày kết thúc.")


def get_dashboard(db: Session) -> DashboardResponse:
    return DashboardResponse(**repository.get_dashboard(db, datetime.now(timezone.utc)))


def get_loans_summary(
    db: Session,
    *,
    year: int | None = None,
    doc_type: str | None = None,
    faculty_id: int | None = None,
) -> LoansSummaryResponse:
    return LoansSummaryResponse(**repository.get_loans_summary(db, year=year, doc_type=doc_type, faculty_id=faculty_id))


def get_overdue_debt(
    db: Session,
    *,
    faculty_id: int | None = None,
    min_days_late: int | None = None,
    page: int = 1,
    page_size: int = 10,
) -> OverdueDebtResponse:
    return OverdueDebtResponse(
        **repository.get_overdue_debt(
            db,
            faculty_id=faculty_id,
            min_days_late=min_days_late,
            page=page,
            page_size=page_size,
            now_utc=datetime.now(timezone.utc),
        )
    )


def get_top_titles(
    db: Session,
    *,
    category_id: int | None = None,
    doc_type: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    top_n: int = 5,
) -> TopTitlesResponse:
    _validate_date_range(date_from, date_to)
    return TopTitlesResponse(
        **repository.get_top_titles(
            db,
            category_id=category_id,
            doc_type=doc_type,
            date_from=date_from,
            date_to=date_to,
            top_n=top_n,
        )
    )


def get_inventory_status(
    db: Session,
    *,
    shelf_code: str | None = None,
    circulation_type: str | None = None,
) -> InventoryStatusResponse:
    return InventoryStatusResponse(
        **repository.get_inventory_status(db, shelf_code=shelf_code, circulation_type=circulation_type)
    )


def get_dormant_titles(
    db: Session,
    *,
    years: int = 2,
    doc_type: str | None = None,
    category_id: int | None = None,
    page: int = 1,
    page_size: int = 10,
) -> DormantTitlesResponse:
    return DormantTitlesResponse(
        **repository.get_dormant_titles(
            db,
            years=years,
            doc_type=doc_type,
            category_id=category_id,
            page=page,
            page_size=page_size,
            now_utc=datetime.now(timezone.utc),
        )
    )


def get_high_demand(
    db: Session,
    *,
    doc_type: str | None = None,
    category_id: int | None = None,
    min_ratio: float | None = None,
    limit: int = 20,
) -> HighDemandResponse:
    return HighDemandResponse(
        **repository.get_high_demand(
            db,
            doc_type=doc_type,
            category_id=category_id,
            min_ratio=min_ratio,
            limit=limit,
        )
    )


def get_top_keywords(db: Session, *, period: str = "month", limit: int = 20) -> TopKeywordsResponse:
    return TopKeywordsResponse(
        **repository.get_top_keywords(db, period=period, limit=limit, now_utc=datetime.now(timezone.utc))
    )


def get_zero_result_keywords(
    db: Session,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    min_count: int = 1,
    limit: int = 20,
) -> ZeroResultKeywordsResponse:
    _validate_date_range(date_from, date_to)
    return ZeroResultKeywordsResponse(
        **repository.get_zero_result_keywords(
            db,
            date_from=date_from,
            date_to=date_to,
            min_count=min_count,
            limit=limit,
        )
    )


def get_category_interest(
    db: Session,
    *,
    faculty_id: int | None = None,
    reader_type_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> CategoryInterestResponse:
    _validate_date_range(date_from, date_to)
    return CategoryInterestResponse(
        **repository.get_category_interest(
            db,
            faculty_id=faculty_id,
            reader_type_id=reader_type_id,
            date_from=date_from,
            date_to=date_to,
        )
    )


def get_peak_hours(
    db: Session,
    *,
    metric: str = "all",
    date_from: date | None = None,
    date_to: date | None = None,
) -> PeakHoursResponse:
    _validate_date_range(date_from, date_to)
    return PeakHoursResponse(
        **repository.get_peak_hours(db, metric=metric, date_from=date_from, date_to=date_to)
    )


def get_reader_behavior(db: Session, *, q: str) -> ReaderBehaviorResponse:
    if not q or not q.strip():
        raise HTTPException(422, "Vui lòng nhập mã thẻ, mã sinh viên hoặc ID bạn đọc.")
    data = repository.get_reader_behavior(db, q=q, now_utc=datetime.now(timezone.utc))
    if data is None:
        raise HTTPException(404, "Không tìm thấy bạn đọc phù hợp.")
    return ReaderBehaviorResponse(**data)


def get_reader_segments(
    db: Session,
    *,
    faculty_id: int | None = None,
    reader_type_id: int | None = None,
) -> ReaderSegmentsResponse:
    return ReaderSegmentsResponse(
        **repository.get_reader_segments(
            db,
            faculty_id=faculty_id,
            reader_type_id=reader_type_id,
            now_utc=datetime.now(timezone.utc),
        )
    )


def get_data_quality(
    db: Session,
    *,
    doc_type: str | None = None,
    source_sheet: str | None = None,
    weeks: int = 8,
) -> DataQualityResponse:
    return DataQualityResponse(
        **repository.get_data_quality(
            db,
            doc_type=doc_type,
            source_sheet=source_sheet,
            weeks=weeks,
            now_utc=datetime.now(timezone.utc),
        )
    )
