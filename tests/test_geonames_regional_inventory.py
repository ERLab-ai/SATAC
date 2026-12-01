import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from pipelines.geonames_bulk_map import COUNTRIES, run
from pipelines.geonames_regional_inventory import reconcile
from test_geonames_bulk_map import line


class RegionalInventoryTests(unittest.TestCase):
    def test_union_and_artifact_tampering(self):
        index={"by_cell":{},"catalog_fingerprint":"fixture"}
        with tempfile.TemporaryDirectory() as tmp, patch("pipelines.geonames_bulk_map.build",return_value=index), patch("pipelines.geonames_regional_inventory.build",return_value=index):
            root=Path(tmp)
            for i,country in enumerate(COUNTRIES,1):
                folder=root/("geonames-"+country+"-candidate-snapshot")
                archive=folder/"geonames"/(country+".zip")
                archive.parent.mkdir(parents=True)
                with zipfile.ZipFile(archive,"w") as z:
                    z.writestr(country+".txt",line(i,country=country))
                run(archive,country,folder/"map-preview")
            report=reconcile(root)
            self.assertEqual(report["records"],7)
            self.assertTrue(report["cross_country_source_ids_unique"])
            for res in ("4","5","6","7"):
                self.assertEqual(report["levels"][res]["distinct_candidate_cells"],1)
                self.assertEqual(report["levels"][res]["cells_without_article_anchors"],1)
            folder=root/"geonames-SA-candidate-snapshot"/"map-preview"
            target=folder/"SA.candidates.jsonl"
            target.write_text("{}\n",encoding="utf-8")
            metadata=folder/"SA.report.json"
            d=json.loads(metadata.read_text())
            d["candidate_sha256"]=hashlib.sha256(target.read_bytes()).hexdigest()
            metadata.write_text(json.dumps(d),encoding="utf-8")
            with self.assertRaisesRegex(ValueError,"artifact mismatch"):
                reconcile(root)
