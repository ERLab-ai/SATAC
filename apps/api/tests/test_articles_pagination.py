from contextlib import contextmanager
import unittest
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient

from apps.api import main as api_main
from apps.api.main import app


class _FakeResult:
    def __init__(self, rows):
        self._rows = rows

    def fetchall(self):
        return self._rows


class _FakeConn:
    def __init__(self, rows):
        self._rows = rows

    def execute(self, _sql, params):
        limit = params[-1]
        return _FakeResult(self._rows[:limit])


def _sample_rows(count):
    return [
        {
            "article": {
                "id": f"art_{i:04d}",
                "title": f"مقال {i}",
                "subtitle": "ملخص",
                "category": "التاريخ",
                "art": "rock",
                "eras": ["ancient"],
                "summary": "نص",
            }
        }
        for i in range(count)
    ]


class ArticlesPaginationContractTests(unittest.TestCase):
    def test_articles_endpoint_requires_release_for_cursor_pagination(self):
        client = TestClient(app)
        resp = client.get("/api/v1/articles", params={"after": "hegra"})
        self.assertEqual(resp.status_code, 422)
        self.assertEqual(resp.json(), {"error": {"code": "pagination_requires_release"}})

    def test_articles_endpoint_rejects_out_of_range_limit(self):
        client = TestClient(app)
        for bad in (0, -1, 501):
            resp = client.get("/api/v1/articles", params={"limit": bad})
            self.assertEqual(resp.status_code, 422)

    def test_unpaginated_non_truncated_response_preserves_legacy_keys(self):
        rid = UUID("11110000-0000-4000-8000-000000000001")
        rows = _sample_rows(3)

        @contextmanager
        def fake_reader():
            yield _FakeConn(rows)

        client = TestClient(app)
        with patch.object(api_main, "reader", fake_reader), patch.object(api_main, "resolve_release", return_value=rid):
            resp = client.get("/api/v1/articles", params={"release": str(rid)})
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(set(body.keys()), {"release_id", "articles"})
        self.assertEqual(len(body["articles"]), 3)

    def test_explicit_limit_and_over_500_truncation_return_cursor_fields(self):
        rid = UUID("11110000-0000-4000-8000-000000000001")
        rows = _sample_rows(501)

        @contextmanager
        def fake_reader():
            yield _FakeConn(rows)

        client = TestClient(app)
        with patch.object(api_main, "reader", fake_reader), patch.object(api_main, "resolve_release", return_value=rid):
            paged = client.get("/api/v1/articles", params={"release": str(rid), "limit": 2})
            overflow = client.get("/api/v1/articles", params={"release": str(rid)})
        self.assertEqual(paged.status_code, 200)
        paged_body = paged.json()
        self.assertEqual(len(paged_body["articles"]), 2)
        self.assertEqual(paged_body["next_after"], "art_0001")
        self.assertTrue(paged_body["truncated"])

        self.assertEqual(overflow.status_code, 200)
        overflow_body = overflow.json()
        self.assertEqual(len(overflow_body["articles"]), 500)
        self.assertEqual(overflow_body["next_after"], "art_0499")
        self.assertTrue(overflow_body["truncated"])


if __name__ == "__main__":
    unittest.main()
