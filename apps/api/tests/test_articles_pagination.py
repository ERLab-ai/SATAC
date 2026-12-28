import unittest

from fastapi.testclient import TestClient

from apps.api.main import app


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


if __name__ == "__main__":
    unittest.main()
