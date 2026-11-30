"""Read the fourteenth original encyclopedia batch through the existing release API."""
import os
import unittest
from uuid import UUID

import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.import_heritage_connections import stage,load

FIRST=UUID("a2600000-0000-4000-8000-000000000001")
R=UUID("a2700000-0000-4000-8000-000000000001")

class HeritageConnectionsIntegration(unittest.TestCase):
    def test_articles_and_bidirectional_reading(self):
        client=TestClient(app)
        with psycopg.connect(os.environ["SATAC_ADMIN_TEST_DSN"]) as conn:
            prior=conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()[0]
            try:
                ids=stage(conn)
                self.assertEqual(ids,stage(conn))
                members=[r[0] for r in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s",(FIRST,))]
                conn.execute("SELECT knowledge.publish(%s,%s)",(R,members+ids))
                conn.commit()
                def get(path,release=R,**params):
                    response=client.get(path,params={"release":str(release),**params})
                    self.assertEqual(response.status_code,200,response.text)
                    return response.json()
                articles=get("/api/v1/articles")["articles"]
                self.assertEqual(len(articles),301)
                self.assertIn("jurash_archaeology",{a["id"] for a in articles})
                self.assertEqual(len([a for a in articles if a["category"]=="الآثار والاستيطان"]),13)
                self.assertEqual(len([a for a in articles if a["category"]=="مدن الحضارة الإسلامية"]),6)
                for item in load()["articles"]:
                    original=item["article"]
                    row=get("/api/v1/articles/"+original["id"],include_inbound="true")
                    self.assertEqual({k:row["article"][k] for k in original},original)
                    self.assertEqual(len(row["article"]["sections"]),3)
                    self.assertEqual({x["id"] for x in row["related_topics"]},set(original["related"]))
                    self.assertFalse({x["id"] for x in row["related_from"]}&set(original["related"]))
                legacy=get("/api/v1/articles/region_aseer",include_inbound="true")
                self.assertIn("jurash_archaeology",{x["id"] for x in legacy["related_from"]})
                self.assertNotIn("jurash_archaeology",{x["id"] for x in get("/api/v1/articles/region_aseer",FIRST,include_inbound="true")["related_from"]})
                self.assertIn("jurash_archaeology",[x["id"] for x in get("/api/v1/articles",q="جرش",era="ancient")["articles"]])
                # Opt-in anchors must use the same visible release, in editorial order.
                plain=get("/api/v1/articles/jurash_archaeology")
                self.assertNotIn("related_anchors",plain)
                expanded=get("/api/v1/articles/jurash_archaeology",include_related_anchors="true")
                self.assertEqual([x["id"] for x in expanded["related_anchors"]],plain["article"]["related"])
                by_id={a["id"]:a for a in articles}
                for anchor in expanded["related_anchors"]:
                    self.assertEqual(anchor["location"],by_id[anchor["id"]]["location"])
                old=get("/api/v1/articles/region_aseer",FIRST,include_related_anchors="true")
                self.assertNotIn("jurash_archaeology",{x["id"] for x in old["related_anchors"]})
                self.assertNotIn("timeline",get("/api/v1/articles"))
                events=get("/api/v1/articles",include_timeline="true")["timeline"]
                self.assertEqual(len(events),70)
                self.assertEqual([e["year"] for e in events],sorted(e["year"] for e in events))
                self.assertEqual(len({e["id"] for e in events}),len(events))
                self.assertTrue(all(e["article_id"] in by_id for e in events))
                self.assertTrue(any(e["year"]==610 and e["precision"]=="تقريبية" for e in events))
                old_events=get("/api/v1/articles",FIRST,include_timeline="true")["timeline"]
                self.assertFalse(any(e["article_id"]=="hejaz_railway" for e in old_events))
                filtered=get("/api/v1/articles",q="خزان الساق الرملي",include_timeline="true")
                self.assertTrue(all(e["article_id"] in {a["id"] for a in filtered["articles"]} for e in filtered["timeline"]))
                from apps.api.article_timeline import article_milestones
                self.assertEqual(article_milestones([{"id":"king_saud","title":"عنوان","summary":"نص مصحح","sections":[]}]),[])
                self.assertNotIn("periods",get("/api/v1/articles",include_timeline="true"))
                periods=get("/api/v1/articles",include_periods="true")["periods"]
                self.assertEqual(len(periods),37)
                self.assertEqual({s:sum(e["scale"]==s for e in periods) for s in ("deep","bce","ce")},{"deep":8,"bce":5,"ce":24})
                self.assertEqual(periods[0]["start"],30000000)
                self.assertTrue(all(e["article_id"] in by_id for e in periods))
                natah=[e for e in periods if e["article_id"]=="khaybar_natah"]
                self.assertEqual([e["kind"] for e in natah],["نافذة تأريخ التأسيس","حد مفتوح"])
                self.assertEqual(natah[0]["start"],-2400)
                older=get("/api/v1/articles",FIRST,include_periods="true")["periods"]
                self.assertFalse(any(e["article_id"]=="faw" and e["scale"]=="deep" for e in older))
                self.assertFalse(any(e["article_id"]=="samarkand_city" for e in older))
                self.assertTrue(any(e["article_id"]=="samarkand_city" for e in periods))
                filtered=get("/api/v1/articles",q="الجزيرة الخضراء",include_periods="true")
                self.assertTrue(all(e["article_id"] in {a["id"] for a in filtered["articles"]} for e in filtered["periods"]))
                from apps.api.article_periods import article_periods
                self.assertEqual(article_periods([{"id":"first_saudi_state","title":"عنوان","summary":"1139هـ/1727م","sections":[]}]),[])



            finally:
                conn.rollback()
                conn.execute("UPDATE knowledge.current_release SET release_id=%s",(prior,))
                conn.commit()
