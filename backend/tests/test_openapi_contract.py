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
}


def test_required_paths_are_registered() -> None:
    paths = set(app.openapi()["paths"])
    missing = REQUIRED_PATHS - paths
    assert not missing, f"Missing API paths: {sorted(missing)}"


def test_health_method_is_registered() -> None:
    paths = app.openapi()["paths"]
    assert "get" in paths["/health"]
