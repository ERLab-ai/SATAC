import hashlib
from pathlib import Path
import tempfile
import unittest
import zipfile

from pipelines.stage_geonames_bulk import prepare, iter_plans
from test_geonames_bulk_map import line


class BulkStagePlanTests(unittest.TestCase):
    def test_pinned_pagination_and_source_names(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"SA.zip"
            with zipfile.ZipFile(path,"w") as z:
                z.writestr("SA.txt",line(1)+line(2,aliases="first,second")+line(3,aliases="وادي أول,وادي آخر"))
            checksum=hashlib.sha256(path.read_bytes()).hexdigest()
            plan=prepare(path,"SA",checksum,limit=2)
            self.assertEqual(plan["entities"],2)
            self.assertEqual(plan["name_versions"],3)
            self.assertEqual(plan["next_after"],2)
            self.assertEqual(plan,prepare(path,"SA",checksum,limit=2))
            self.assertEqual(sum(n["geometry"] is not None for r in plan["records"] for n in r["names"]),2)
            last=prepare(path,"SA",checksum,after=plan["next_after"])
            self.assertEqual(last["entities"],1)
            self.assertEqual(last["records"][0]["names"][0]["lang"],"en")
            self.assertIsNone(last["next_after"])
            self.assertIsNone(last["publication_decision"])
            with self.assertRaises(ValueError):
                prepare(path,"SA","0"*64)
            with self.assertRaises(ValueError):
                prepare(path,"SA",checksum,limit=501)

    def test_stream_matches_individual_pages_and_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"SA.zip"
            with zipfile.ZipFile(path,"w") as z:
                z.writestr("SA.txt","".join(line(i) for i in range(1,8)))
            checksum=hashlib.sha256(path.read_bytes()).hexdigest()
            plans=list(iter_plans(path,"SA",checksum,limit=3))
            self.assertEqual(len(plans),3)
            self.assertEqual([p["remaining"] for p in plans],[4,1,0])
            self.assertEqual([p["next_after"] for p in plans],[3,6,None])
            for p in plans:
                self.assertEqual(p,prepare(path,"SA",checksum,after=p["after"],limit=3))
            self.assertEqual(list(iter_plans(path,"SA",checksum,after=3,limit=3)),plans[1:])
            self.assertEqual(list(iter_plans(path,"SA",checksum,after=7)),[])
            with self.assertRaises(ValueError):
                list(iter_plans(path,"SA","0"*64))

    def test_resume_excludes_initial_batch_source_ids(self):
        from pipelines.import_geonames_natural import load
        initial,_=load()
        old_id=initial["records"][0]["id"]
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"SA.zip"
            with zipfile.ZipFile(path,"w") as z:
                z.writestr("SA.txt",line(1)+line(old_id)+line(old_id+100000000))
            checksum=hashlib.sha256(path.read_bytes()).hexdigest()
            plans=list(iter_plans(path,"SA",checksum,limit=1))
            self.assertEqual([p["records"][0]["source_id"] for p in plans],[1,old_id+100000000])
            self.assertEqual(plans[0]["remaining"],1)
            self.assertEqual(list(iter_plans(path,"SA",checksum,after=old_id)),[prepare(path,"SA",checksum,after=old_id)])
