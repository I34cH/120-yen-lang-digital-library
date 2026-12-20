from backend.app.main import app

# Cập nhật danh sách endpoint bắt buộc khi nhóm triển khai thêm các luồng nghiệp vụ.
REQUIRED_PATHS = {
    "/health",
    "/api/v1/auth/register",
    "/api/v1/auth/login",
    "/api/v1/auth/me",
    "/api/v1/auth/change-password",
    "/api/v1/documents",
    "/api/v1/documents/{title_id}",
    "/api/v1/catalog/imports",
    "/api/v1/catalog/titles/{title_id}/files",
    "/api/v1/documents/{title_id}/files/{file_id}/download",
    "/api/v1/documents/{title_id}/files",
    "/api/v1/files/{file_id}/download",
    "/api/v1/borrowing/readers/{card_no}",
    "/api/v1/borrowing/checkout",
    "/api/v1/borrowing/return",
    "/api/v1/borrowing/loan-items/{item_id}/renew",
    "/api/v1/borrowing/loan-items/{item_id}/report-lost",
    "/api/v1/reservations",
    "/api/v1/reservations/{reservation_id}/fulfill",
    "/api/v1/reservations/{reservation_id}/expire",
    "/api/v1/reservations/{reservation_id}/cancel",
    "/api/v1/fines",
    "/api/v1/fines/{fine_id}/payments",
    "/api/v1/fines/{fine_id}/waive",
    "/api/v1/fines/{fine_id}/refund",
    "/api/v1/readers",
    "/api/v1/readers/{reader_id}",
    "/api/v1/readers/{reader_id}/approve",
    "/api/v1/readers/{reader_id}/renew-card",
    "/api/v1/readers/{reader_id}/lock",
    "/api/v1/readers/{reader_id}/unlock",
    "/api/v1/readers/{reader_id}/reissue-card",
    "/api/v1/readers/{reader_id}/close",
    "/api/v1/readers/{reader_id}/reset-password",
    "/api/v1/purchase-requests",
    "/api/v1/purchase-requests/merge",
    "/api/v1/purchase-requests/{request_id}/status",
    "/api/v1/admin/staff",
    "/api/v1/admin/staff/{staff_id}/status",
    "/api/v1/admin/reader-types",
    "/api/v1/admin/reader-types/{type_id}",
    "/api/v1/admin/audit-logs",
    "/api/v1/reports/dashboard",
    "/api/v1/reports/loans-summary",
    "/api/v1/reports/overdue-debt",
    "/api/v1/reports/top-titles",
    "/api/v1/reports/inventory-status",
    "/api/v1/reports/dormant-titles",
    "/api/v1/reports/high-demand",
    "/api/v1/reports/top-keywords",
    "/api/v1/reports/zero-result-keywords",
    "/api/v1/reports/category-interest",
    "/api/v1/reports/peak-hours",
    "/api/v1/reports/reader-behavior",
    "/api/v1/reports/reader-segments",
    "/api/v1/reports/data-quality",
    "/api/v1/reader/loans",
    "/api/v1/reader/loan-history",
    "/api/v1/reader/loan-items/{item_id}/renew",
    "/api/v1/reader/reservations",
    "/api/v1/reader/reservations/{reservation_id}",
    "/api/v1/reader/fines",
    "/api/v1/reader/bookmarks",
    "/api/v1/reader/bookmarks/{title_id}",
    "/api/v1/reader/purchase-requests",
    "/api/v1/reader/notifications",
    "/api/v1/reader/notifications/{notification_id}/read",
    "/api/v1/reader/notifications/read-all",
}


def test_required_paths_are_registered() -> None:
    paths = set(app.openapi()["paths"])
    missing = REQUIRED_PATHS - paths
    assert not missing, f"Missing API paths: {sorted(missing)}"


def test_health_method_is_registered() -> None:
    paths = app.openapi()["paths"]
    assert "get" in paths["/health"]
