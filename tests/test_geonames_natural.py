import json
from pathlib import Path
import tempfile
import unittest
from pipelines.import_geonames_natural import load, preview


class GeoNamesNaturalTests(unittest.TestCase):
    def test_source_inventory_and_geometry(self):
        data, checksum = load()
        self.assertEqual(len(data["records"]), 9)
        self.assertEqual(len(checksum), 64)
        self.assertEqual({r["feature_code"] for r in data["records"]},
                         {"H.WAD","T.DUNE","T.ISL","T.ISLS","T.HLL"})
        result = preview()
        self.assertEqual(result["records"], 9)
        self.assertGreater(result["distinct_cells"], 0)
        self.assertEqual(sum(map(len,result["cells"].values())), 9)
        self.assertFalse(result["local_presence_asserted"])
        self.assertIsNone(result["publication_decision"])

    def test_reject_duplicate_or_wrong_source(self):
        data,_ = load()
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"sample.json"
            data["records"].append(data["records"][0].copy())
            path.write_text(json.dumps(data),encoding="utf-8")
            with self.assertRaises(ValueError):
                load(path)
            data["records"].pop()
            data["records"][0]["source_url"]="https://example.com/"
            path.write_text(json.dumps(data),encoding="utf-8")
            with self.assertRaises(ValueError):
                load(path)
