import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from pipelines.geonames_bulk_map import read_country, summarize
from pipelines.h3_foundation import point_cell


def line(ident, name="Wadi example", aliases="وادٍ تجريبي", feature="H", code="WAD", country="SA", lat="22.1",lon="44.2"):
    return "\t".join([str(ident),name,name,aliases,lat,lon,feature,code,country,"","01","","","","0","","","Asia/Riyadh","2026-11-30"])+"\n"


class BulkMapTests(unittest.TestCase):
    def archive(self, directory, content):
        path=Path(directory)/"SA.zip"
        with zipfile.ZipFile(path,"w",zipfile.ZIP_DEFLATED) as z:
            z.writestr("SA.txt",content)
        return path

    def test_country_filters_and_direct_indexing(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=self.archive(tmp,line(1)+line(2,feature="P",code="PPL")+line(3,country="OM")+line(4,feature="T",code="DUNE"))
            rows, source=read_country(path,"SA")
        self.assertEqual(source["input_rows"],4)
        self.assertEqual(source["excluded"],{"other_primary_country":1,"other_feature_class":1})
        self.assertEqual([r["source_id"] for r in rows],[1,4])
        self.assertEqual(rows[0]["arabic_name_candidates"],["وادٍ تجريبي"])
        self.assertEqual(rows[0]["feature_code"],"H.WAD")
        for res in (4,5,6,7):
            self.assertEqual(rows[0]["h3_cells"][str(res)],point_cell([44.2,22.1],res))
        report=summarize(rows,{"by_cell":{rows[0]["h3_cells"]["4"]:["article"]}},{1})
        self.assertEqual(report["already_in_initial_batch"],1)
        self.assertEqual(report["levels"]["4"]["cells_without_article_anchors"],0)
        self.assertEqual(report["levels"]["5"]["cells_without_article_anchors"],1)

    def test_reject_duplicate_bad_geometry_and_malformed_row(self):
        for text in (line(1)+line(1),line(1,lat="nan"),"1\tbroken\n"):
            with tempfile.TemporaryDirectory() as tmp:
                with self.assertRaises(ValueError):
                    read_country(self.archive(tmp,text),"SA")

    def test_no_invented_arabic_name(self):
        with tempfile.TemporaryDirectory() as tmp:
            rows,_=read_country(self.archive(tmp,line(1,aliases="other name")),"SA")
        self.assertEqual(rows[0]["arabic_name_candidates"],[])
