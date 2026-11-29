import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from apps.api.main import app

class H3DisplayHTTPTests(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app)
    def test_real_geometry(self):
        for bbox,zoom in (("38,20,40,22",4),("170,-5,-170,5",6),("-180,-90,180,90",1)):
            r=self.client.get("/api/v1/h3/viewport",params={"bbox":bbox,"zoom":zoom})
            self.assertEqual(r.status_code,200,r.text)
            d=r.json()
            self.assertFalse(d["complete_viewport_coverage"])
            self.assertGreater(d["drawn_count"],0)
            self.assertLessEqual(d["drawn_count"],d["candidate_count"])
            self.assertLessEqual(d["candidate_count"],1024)
            self.assertEqual(d["drawn_count"],len(d["data"]["features"]))
            self.assertEqual(r.headers["cache-control"],"no-store")
            for f in d["data"]["features"]:
                self.assertEqual(f["geometry"]["type"],"MultiLineString")
                for a,b in f["geometry"]["coordinates"]:
                    self.assertLessEqual(abs(a[0]-b[0]),180)
                    self.assertTrue(all(-180<=x<=180 and abs(y)<=85.05112878 for x,y in (a,b)))
    def test_bad_request_and_unavailable(self):
        for bbox in ("bad","0,0,0,1","0,90,10,91","nan,0,10,10"):
            self.assertEqual(self.client.get("/api/v1/h3/viewport",params={"bbox":bbox,"zoom":4}).status_code,422)
        with patch("pipelines.h3_display.display_candidates",return_value=None):
            self.assertEqual(self.client.get("/api/v1/h3/viewport",params={"bbox":"38,20,40,22","zoom":4}).status_code,503)
