from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
import pytest
import requests

from backend.app.core.config import Settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.modules.catalog import translation_service


class _FakeResult:
    def __init__(self, row):
        self._row = row

    def mappings(self):
        return self

    def first(self):
        return self._row


class _FakeSession:
    def __init__(self, row):
        self._row = row

    def execute(self, *_args, **_kwargs):
        return _FakeResult(self._row)


@pytest.fixture(autouse=True)
def _reset_cache():
    translation_service.clear_translation_cache()
    yield
    translation_service.clear_translation_cache()


def _client_with_row(row):
    def _override_db():
        yield _FakeSession(row)

    app.dependency_overrides[get_db] = _override_db
    return TestClient(app)


def test_translation_success_and_cache_hit():
    row = {
        "id": 8,
        "title": "Báo cáo nghiên cứu khoa học: Đánh giá hiệu năng truy vấn",
        "summary": "Báo cáo thực nghiệm EXPLAIN ANALYZE trên PostgreSQL.",
        "language": "vi",
    }
    client = _client_with_row(row)
    try:
        fake_resp_title = MagicMock(status_code=200)
        fake_resp_title.json.return_value = [[["Scientific Research Report: Query Performance Evaluation", row["title"]]]]
        fake_resp_summary = MagicMock(status_code=200)
        fake_resp_summary.json.return_value = [[["Experimental EXPLAIN ANALYZE report on PostgreSQL.", row["summary"]]]]

        with patch("backend.app.modules.catalog.translation_service.requests.get", side_effect=[fake_resp_title, fake_resp_summary]) as mock_get:
            res1 = client.get("/api/v1/documents/8/translation?target_lang=en")
            assert res1.status_code == 200
            body = res1.json()
            assert body["title_id"] == 8
            assert body["source_lang"] == "vi"
            assert body["target_lang"] == "en"
            assert body["translated_title"] == "Scientific Research Report: Query Performance Evaluation"
            assert body["translated_summary"] == "Experimental EXPLAIN ANALYZE report on PostgreSQL."
            assert body["provider"] == "google_gtx"
            assert mock_get.call_count == 2

            # Second identical request must be served from LRU cache without external calls
            res2 = client.get("/api/v1/documents/8/translation?target_lang=en")
            assert res2.status_code == 200
            assert res2.json() == body
            assert mock_get.call_count == 2
    finally:
        app.dependency_overrides.clear()


def test_translation_same_language_passthrough():
    row = {
        "id": 8,
        "title": "Báo cáo nghiên cứu khoa học",
        "summary": "Tóm tắt tiếng Việt",
        "language": "vi",
    }
    client = _client_with_row(row)
    try:
        with patch("backend.app.modules.catalog.translation_service.requests.get") as mock_get:
            res = client.get("/api/v1/documents/8/translation?target_lang=vi")
            assert res.status_code == 200
            body = res.json()
            assert body["provider"] == "passthrough"
            assert body["translated_title"] == row["title"]
            assert mock_get.call_count == 0
    finally:
        app.dependency_overrides.clear()


def test_translation_libretranslate_provider():
    row = {
        "id": 1,
        "title": "Cơ sở dữ liệu Web",
        "summary": None,
        "language": "vi",
    }
    cfg = Settings(translate_api_url="http://libretranslate:5000", translate_api_key="demo-key")
    fake_resp = MagicMock(status_code=200)
    fake_resp.json.return_value = {"translatedText": "Web Databases"}

    with patch("backend.app.modules.catalog.translation_service.requests.post", return_value=fake_resp) as mock_post:
        result = translation_service.translate_document_record(
            _FakeSession(row),
            title_id=1,
            target_lang="en",
            cfg=cfg,
        )
        assert result["provider"] == "libretranslate"
        assert result["translated_title"] == "Web Databases"
        assert result["translated_summary"] is None
        assert mock_post.call_count == 1


def test_translation_not_found_invalid_lang_and_upstream_503():
    client_missing = _client_with_row(None)
    try:
        assert client_missing.get("/api/v1/documents/999999/translation?target_lang=en").status_code == 404
        assert client_missing.get("/api/v1/documents/1/translation?target_lang=fr").status_code == 422
    finally:
        app.dependency_overrides.clear()

    row = {"id": 8, "title": "Tiêu đề", "summary": "Tóm tắt", "language": "vi"}
    client_err = _client_with_row(row)
    try:
        with patch(
            "backend.app.modules.catalog.translation_service.requests.get",
            side_effect=requests.Timeout("upstream timeout"),
        ):
            res = client_err.get("/api/v1/documents/8/translation?target_lang=en")
            assert res.status_code == 503
    finally:
        app.dependency_overrides.clear()
