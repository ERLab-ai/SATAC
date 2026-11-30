"""Integration for the new content batch; previous archive remains immutable."""
import os
import unittest
from uuid import UUID
import psycopg
from fastapi.testclient import TestClient
from apps.api.main import app
from pipelines.import_foundation_knowledge import load,stage

FIRST=UUID("a3600000-0000-4000-8000-000000000001")
R=UUID("a3700000-0000-4000-8000-000000000001")

class FoundationKnowledgeIntegration(unittest.TestCase):
    def test_articles_and_periods(self):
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
                result=get("/api/v1/articles",include_periods="true",include_timeline="true")
                self.assertEqual(len(result["articles"]),500)
                self.assertEqual(len(result["periods"]),64)
                self.assertEqual(len(result["timeline"]),70)
                self.assertEqual(result["periods"][0]["start"],900000000)
                self.assertEqual(len(get("/api/v1/articles",FIRST,include_periods="true")["periods"]),64)
                for item in load()["articles"]:
                    original=item["article"]
                    row=get("/api/v1/articles/"+original["id"],include_related_anchors="true")
                    self.assertEqual({k:row["article"][k] for k in original},original)
                    self.assertEqual({x["id"] for x in row["related_topics"]},set(original["related"]))
                    self.assertEqual(len(row["related_anchors"]),len(original["related"]))
                    self.assertTrue(row["article"]["bibliography"])
                self.assertIn("jazan_salt_diapir",[x["id"] for x in get("/api/v1/articles",q="قبة الملح",era="modern")["articles"]])
                self.assertNotIn("jazan_salt_diapir",{x["id"] for x in get("/api/v1/articles",FIRST)["articles"]})
                # XXXII-E3: stage an editorial successor on the same claim, without
                # changing either the current release or the original article.
                from pipelines.stage_h3_bukhara_enrichment import stage as stage_enrichment
                from pipelines.import_genesis_places import uid
                old = conn.execute("""SELECT m.version_id FROM knowledge.release_member m
                    JOIN knowledge.claim_version v ON v.id=m.version_id
                    WHERE m.release_id=%s AND v.claim_id=%s""",
                    (R,uid("article-claim:bukhara_city"))).fetchone()[0]
                before = get("/api/v1/articles/bukhara_city")["article"]
                self.assertEqual(len(before["sections"]),3)
                with self.assertRaises(ValueError):
                    stage_enrichment(conn,UUID("00000000-0000-4000-8000-000000000001"))
                successor = stage_enrichment(conn,old)
                self.assertEqual(successor,stage_enrichment(conn,old))
                self.assertNotEqual(successor,old)
                self.assertEqual(conn.execute("SELECT supersedes_id FROM knowledge.claim_version WHERE id=%s",(successor,)).fetchone()[0],old)
                self.assertGreaterEqual(conn.execute("SELECT count(*) FROM knowledge.evidence WHERE version_id=%s",(successor,)).fetchone()[0],3)
                conn.commit()
                self.assertEqual(get("/api/v1/articles/bukhara_city")["article"],before)
                self.assertIsNone(conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=%s",(successor,)).fetchone())
                # Publication exclusively in disposable CI, through existing release service.
                revision = UUID("a3700000-0000-4000-8000-000000000002")
                old_members = [r[0] for r in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s",(R,))]
                self.assertIn(old,old_members)
                conn.execute("SELECT knowledge.publish(%s,%s)",(revision,[successor if v==old else v for v in old_members]))
                conn.commit()
                enriched = get("/api/v1/articles/bukhara_city",revision)["article"]
                self.assertEqual(len(enriched["sections"]),5)
                self.assertEqual(enriched["sections"][:3],before["sections"])
                self.assertEqual(len(enriched["bibliography"]),len(before["bibliography"])+2)
                self.assertEqual(enriched["id"],before["id"])
                self.assertEqual(enriched["location"],before["location"])
                self.assertEqual(len(get("/api/v1/articles",revision)["articles"]),500)
                self.assertEqual(get("/api/v1/articles/bukhara_city",R)["article"],before)
                # XXXII-E4: preserve the original Hatra version and reuse its UNESCO bibliography.
                from pipelines.stage_h3_hatra_enrichment import stage as stage_hatra
                hatra_old = conn.execute("""SELECT m.version_id FROM knowledge.release_member m
                    JOIN knowledge.claim_version v ON v.id=m.version_id
                    WHERE m.release_id=%s AND v.claim_id=%s""",
                    (revision,uid("article-claim:hatra_kingdom"))).fetchone()[0]
                hatra_before = get("/api/v1/articles/hatra_kingdom",revision)["article"]
                hatra_new = stage_hatra(conn,hatra_old)
                self.assertEqual(hatra_new,stage_hatra(conn,hatra_old))
                conn.commit()
                self.assertEqual(get("/api/v1/articles/hatra_kingdom",revision)["article"],hatra_before)
                self.assertIsNone(conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=%s",(hatra_new,)).fetchone())
                next_release = UUID("a3700000-0000-4000-8000-000000000003")
                members = [r[0] for r in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s",(revision,))]
                self.assertIn(hatra_old,members)
                conn.execute("SELECT knowledge.publish(%s,%s)",(next_release,[hatra_new if v==hatra_old else v for v in members]))
                conn.commit()
                hatra = get("/api/v1/articles/hatra_kingdom",next_release)["article"]
                self.assertEqual(hatra["sections"][:3],hatra_before["sections"])
                self.assertEqual(len(hatra["sections"]),4)
                self.assertEqual(len(hatra["bibliography"]),len(hatra_before["bibliography"])+1)
                self.assertEqual(hatra["location"],hatra_before["location"])
                self.assertEqual(get("/api/v1/articles/hatra_kingdom",revision)["article"],hatra_before)
                self.assertEqual(get("/api/v1/articles/bukhara_city",next_release)["article"],enriched)
                self.assertEqual(len(get("/api/v1/articles",next_release)["articles"]),500)
                # XXXII-E9/E10/E12/E13/E14/E15/E16/E18/E19/E20: exercise all domestic successors only in disposable CI.
                from pipelines.stage_h3_domestic_enrichment import stage as stage_domestic
                replacements = {}
                originals = {}
                for seed, key in (("rabigh-coasts","rabigh_local"),
                                  ("tayma-palaeoclimate","tayma_holocene_lake"),
                                  ("ahsa-water","ahsa_reused_irrigation"),
                                  ("jeddah-architecture","jeddah_coral_masonry"),
                                  ("rabadhah-archaeology","rabadhah_station"),
                                  ("lunayyir-volcanism","harrat_lunayyir_2009"),
                                  ("tuwaiq-fossils","jurassic_tuwaiq_fossils"),
                                  ("farasan-habitats","farasan_biosphere"),
                                  ("saffaqah-archaeology","saffaqah_acheulean"),
                                  ("dadan-scripts","dadanitic_writing"),
                                  ("najran-archaeology","najran_ukhdud"),
                                  ("raydah-flora","raydah_reserve"),
                                  ("saq-groundwater","saq_aquifer"),
                                  ("mahd-minerals","mahd_gold_geology"),
                                  ("duma-archaeology","duma_neolithic_platform"),
                                  ("salwa-polities","salwa_palace"),
                                  ("rail-infrastructure","damman_riyadh_rail"),
                                  ("arar-urban-development","arar_local"),
                                  ("rijal-architecture","rijal_almaa_local"),
                                  ("kharj-water","al_kharj_local"),
                                  ("thaj-trade","thaj_city"),
                                  ("asir-juniper-change","juniper_dieback"),
                                  ("shamal-weather","shamal_dust_transport"),
                                  ("shield-earth-history","shield_assembly"),
                                  ("wajid-palaeolandscape","wajid_paleozoic_glaciation"),
                                  ("habawnah-watercourses","wadi_habawnah_water"),
                                  ("jazan-tectonics","jazan_salt_diapir"),
                                  ("qassim-rock-units","qasim_formation_ordinal"),
                                  ("falah-education","al_falah_schools"),
                                  ("hejaz-manuscripts","hejaz_manuscript_lending")):
                    old_id = conn.execute("""SELECT m.version_id FROM knowledge.release_member m
                        JOIN knowledge.claim_version v ON v.id=m.version_id
                        WHERE m.release_id=%s AND v.claim_id=%s""",
                        (next_release,uid("article-claim:"+key))).fetchone()[0]
                    originals[key] = get("/api/v1/articles/"+key,next_release)["article"]
                    new_id = stage_domestic(conn,seed,old_id)
                    self.assertEqual(new_id,stage_domestic(conn,seed,old_id))
                    self.assertEqual(conn.execute("SELECT supersedes_id FROM knowledge.claim_version WHERE id=%s",(new_id,)).fetchone()[0],old_id)
                    self.assertIsNone(conn.execute("SELECT 1 FROM knowledge.release_member WHERE version_id=%s",(new_id,)).fetchone())
                    replacements[old_id] = new_id
                conn.commit()
                self.assertEqual(conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()[0],next_release)
                for key, original in originals.items():
                    self.assertEqual(get("/api/v1/articles/"+key,next_release)["article"],original)
                # Test release only; historical fixtures remain disposable, not dispatchable.
                domestic_release = UUID("a3700000-0000-4000-8000-000000000004")
                members = [r[0] for r in conn.execute("SELECT version_id FROM knowledge.release_member WHERE release_id=%s",(next_release,))]
                self.assertTrue(set(replacements) <= set(members))
                conn.execute("SELECT knowledge.publish(%s,%s)",(domestic_release,[replacements.get(v,v) for v in members]))
                conn.commit()
                for key, expected_sections, added_bib in (("rabigh_local",5,2),("tayma_holocene_lake",4,0),
                    ("ahsa_reused_irrigation",5,2),("jeddah_coral_masonry",4,1),("rabadhah_station",4,1),
                    ("harrat_lunayyir_2009",4,1),("jurassic_tuwaiq_fossils",4,1),("farasan_biosphere",5,1),
                    ("saffaqah_acheulean",4,1),("dadanitic_writing",5,2),("najran_ukhdud",5,1),
                    ("raydah_reserve",5,1),("saq_aquifer",4,1),("mahd_gold_geology",5,1),
                    ("duma_neolithic_platform",4,1),("salwa_palace",4,1),("damman_riyadh_rail",5,1),
                    ("arar_local",4,1),("rijal_almaa_local",5,2),("al_kharj_local",4,1),("thaj_city",5,2),
                    ("juniper_dieback",4,0),("shamal_dust_transport",4,1),("shield_assembly",4,1),
                    ("wajid_paleozoic_glaciation",5,0),("wadi_habawnah_water",5,1),("jazan_salt_diapir",4,0),
                    ("qasim_formation_ordinal",4,1),("al_falah_schools",5,1),("hejaz_manuscript_lending",5,1)):
                    original = originals[key]
                    updated = get("/api/v1/articles/"+key,domestic_release)["article"]
                    self.assertEqual(updated["id"],original["id"])
                    self.assertEqual(updated["location"],original["location"])
                    self.assertEqual(updated["sections"][:3],original["sections"])
                    self.assertEqual(len(updated["sections"]),expected_sections)
                    self.assertEqual(len(updated["bibliography"]),len(original["bibliography"])+added_bib)
                    self.assertEqual(get("/api/v1/articles/"+key,next_release)["article"],original)
                self.assertEqual(len(get("/api/v1/articles",domestic_release)["articles"]),500)
            finally:
                conn.rollback()
                conn.execute("UPDATE knowledge.current_release SET release_id=%s",(prior,))
                conn.commit()
