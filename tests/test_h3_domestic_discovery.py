import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from pipelines.scope_revisions import policy_for_blob

from pipelines.h3_domestic_discovery import MANIFEST, MANIFESTS, replay, next_cycle, history
from pipelines.h3_growth_cycle import report as active_report


class DomesticDiscoveryTests(unittest.TestCase):
    def test_replay_preserves_article_identity_and_reuses_source(self):
        r=replay()
        self.assertEqual(r,replay())
        self.assertEqual(r["recorded_runs"],2)
        self.assertEqual(r["distinct_query_texts"],6)
        self.assertEqual(r["catalog_articles_compared"],500)
        rabigh,tayma=r["results"]
        self.assertEqual((rabigh["target_article"],rabigh["sections_before"],rabigh["sections_after"]),("rabigh_local",3,5))
        self.assertEqual((tayma["target_article"],tayma["sections_before"],tayma["sections_after"]),("tayma_holocene_lake",3,4))
        self.assertEqual(tayma["new_source_count"],0)
        self.assertEqual(tayma["source_bibliography_keys"],{"short":"short"})
        self.assertIn("tayma_holocene_lake",tayma["source_url_or_doi_matches"]["short"])
        for row in r["results"]:
            self.assertEqual(row["article_preview"]["id"],row["target_article"])
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertEqual(row["semantic_novelty"],"not_assessed")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(r["local_tasks_completed"],0)
        self.assertEqual(r["canonical_writes"],0)

    def test_active_cycle_does_not_repeat_recorded_seed_queries(self):
        r=next_cycle()
        self.assertEqual(r,active_report())
        self.assertEqual([p["seed_id"] for p in r["selected"]],["saudi-freshwater-fish-distribution"])
        self.assertEqual(r["recorded_external_runs"],2)
        self.assertEqual(r["recorded_external_query_texts"],2)
        self.assertEqual({p["seed_id"] for p in r["recorded_topic_queries"]},{"rabigh-coasts","tayma-palaeoclimate","ahsa-water","jeddah-architecture","rabadhah-archaeology","lunayyir-volcanism","tuwaiq-fossils","farasan-habitats","saffaqah-archaeology","dadan-scripts","najran-archaeology","raydah-flora","saq-groundwater","mahd-minerals","duma-archaeology","salwa-polities","rail-infrastructure","arar-urban-development","rijal-architecture","kharj-water","thaj-trade","asir-juniper-change","shamal-weather","shield-earth-history","wajid-palaeolandscape","habawnah-watercourses","jazan-tectonics","qassim-rock-units","falah-education","hejaz-manuscripts","wolf-fauna","falconry-living-heritage","sadu-crafts","baljurashi-settlement","census-population","hejaz-migration","khawlani-agriculture","tabuk-landforms","wajh-maritime","kufa-pilgrimage","san-francisco-diplomacy","yamama-asha-work","najran-abraha-attestations","north-arabia-jazm-writing","dadan-palm-archaeobotany"})
        self.assertTrue(all(p["local_coverage"]["status"]=="not_explored" for p in r["recorded_topic_queries"]))
        self.assertEqual(r["recorded_domestic_runs"],43)
        self.assertEqual(len(r["budget_deferred"]),0)
        self.assertEqual([p["seed_id"] for p in r["recorded_topic_queries"][-2:]],["kufa-pilgrimage","san-francisco-diplomacy"])
        self.assertEqual(len(r["selected"])+len(r["budget_deferred"])+len(r["recorded_topic_queries"]),46)
        self.assertEqual(r["new_searches_executed"],0)
        self.assertEqual(next_cycle(limit=2)["selected"],r["selected"][:2])
        self.assertEqual([p["seed_id"] for p in next_cycle(resolution=15)["selected"]],
                         [p["seed_id"] for p in r["selected"]])

    def test_scope_and_baseline_guards(self):
        for key,value in (("query","unrelated foreign topic"),("article_id","un"),
                          ("local_presence_asserted",True),("collection_blob","0"*40)):
            m=json.loads(MANIFEST.read_bytes())
            m["runs"][0][key]=value
            with tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/"record.json"
                p.write_text(json.dumps(m),encoding="utf-8")
                with self.assertRaises(ValueError):
                    replay(path=p)

    def test_second_batch_and_cumulative_history(self):
        r=history(paths=MANIFESTS[:2])
        self.assertEqual(r["recorded_runs"],5)
        self.assertEqual(r["distinct_query_texts"],9)
        self.assertEqual(len(r["batches"]),2)
        self.assertEqual(r["results"][:2],replay()["results"])
        ahsa,jeddah,rabadhah=r["results"][2:]
        for row,key,sections,refs in ((ahsa,"ahsa_reused_irrigation",5,2),
                                      (jeddah,"jeddah_coral_masonry",4,1),
                                      (rabadhah,"rabadhah_station",4,1)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
        self.assertEqual(rabadhah["source_bibliography_keys"]["zub"],"zub")
        self.assertIn("ahsa",ahsa["source_url_or_doi_matches"]["oasis"])
        self.assertEqual(r["canonical_writes"],0)
        with self.assertRaises(ValueError):
            history(paths=(MANIFESTS[0],MANIFESTS[0]))

    def test_third_batch_under_registered_v2(self):
        r=history(paths=MANIFESTS[:3])
        self.assertEqual(r["recorded_runs"],8)
        self.assertEqual(r["distinct_query_texts"],12)
        self.assertEqual(len(r["batches"]),3)
        self.assertEqual(len(r["policy_blobs"]),2)
        self.assertEqual(r["results"][:5],history(paths=MANIFESTS[:2])["results"])
        third=replay(path=MANIFESTS[2])
        self.assertEqual(third["results"],r["results"][5:])
        for row,key,sections,refs in zip(third["results"],
            ("harrat_lunayyir_2009","jurassic_tuwaiq_fossils","farasan_biosphere"),
            (4,4,5),(1,1,1)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(third["results"][2]["source_bibliography_keys"]["farasan"],"farasan")
        self.assertEqual(r["canonical_writes"],0)

    def test_fourth_batch_archaeology_and_epigraphy(self):
        r=history(paths=MANIFESTS[:4])
        self.assertEqual(r["recorded_runs"],11)
        self.assertEqual(r["distinct_query_texts"],18)
        self.assertEqual(len(r["batches"]),4)
        self.assertEqual(len(r["policy_blobs"]),2)
        self.assertEqual(r["results"][:8],history(paths=MANIFESTS[:3])["results"])
        fourth=replay(path=MANIFESTS[3])
        self.assertEqual(fourth["results"],r["results"][8:])
        for row,key,sections,refs in zip(fourth["results"],
            ("saffaqah_acheulean","dadanitic_writing","najran_ukhdud"),
            (4,5,5),(1,2,1)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(fourth["results"][0]["source_bibliography_keys"]["dawadmi"],"dawadmi")
        self.assertEqual(fourth["results"][2]["source_bibliography_keys"]["najran"],"najran")
        self.assertEqual(r["canonical_writes"],0)

    def test_fifth_batch_natural_resources(self):
        r=history(paths=MANIFESTS[:5])
        self.assertEqual(r["recorded_runs"],14)
        self.assertEqual(r["distinct_query_texts"],26)
        self.assertEqual(len(r["batches"]),5)
        self.assertEqual(len(r["policy_blobs"]),2)
        self.assertEqual(r["results"][:11],history(paths=MANIFESTS[:4])["results"])
        fifth=replay(path=MANIFESTS[4])
        self.assertEqual(fifth["results"],r["results"][11:])
        for row,key,sections in zip(fifth["results"],
            ("raydah_reserve","saq_aquifer","mahd_gold_geology"),(5,4,5)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],1)
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(fifth["results"][0]["source_bibliography_keys"]["ncw"],"ncw")
        self.assertEqual(fifth["results"][2]["source_bibliography_keys"]["alter"],"alter")
        self.assertEqual(r["canonical_writes"],0)

    def test_sixth_batch_settlement_state_infrastructure(self):
        r=history(paths=MANIFESTS[:6])
        self.assertEqual(r["recorded_runs"],17)
        self.assertEqual(r["distinct_query_texts"],29)
        self.assertEqual(len(r["batches"]),6)
        self.assertEqual(len(r["policy_blobs"]),2)
        self.assertEqual(r["results"][:14],history(paths=MANIFESTS[:5])["results"])
        sixth=replay(path=MANIFESTS[5])
        self.assertEqual(sixth["results"],r["results"][14:])
        for row,key,sections in zip(sixth["results"],
            ("duma_neolithic_platform","salwa_palace","damman_riyadh_rail"),(4,4,5)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],1)
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertIsNone(row["publication_decision"])
        for row,source in zip(sixth["results"],("duma","turaif","rail")):
            self.assertEqual(row["source_bibliography_keys"][source],source)
        self.assertEqual(r["canonical_writes"],0)

    def test_seventh_batch_completes_domestic_seed_sample(self):
        r=history(paths=MANIFESTS[:7])
        self.assertEqual(r["recorded_runs"],21)
        self.assertEqual(r["distinct_query_texts"],33)
        self.assertEqual(len(r["batches"]),7)
        self.assertEqual(len(r["policy_blobs"]),2)
        self.assertEqual(r["catalog_articles_compared"],500)
        self.assertEqual(r["results"][:17],history(paths=MANIFESTS[:6])["results"])
        seventh=replay(path=MANIFESTS[6])
        self.assertEqual(seventh["results"],r["results"][17:])
        for row,key,sections,refs in zip(seventh["results"],
            ("arar_local","rijal_almaa_local","al_kharj_local","thaj_city"),
            (4,5,4,5),(1,2,1,2)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(sum(x["sections_after"]-x["sections_before"] for x in r["results"]),31)
        self.assertEqual(sum(x["new_source_count"] for x in r["results"]),25)
        self.assertEqual(r["local_tasks_completed"],0)
        self.assertEqual(r["canonical_writes"],0)
        # Replay the completed v2 queue, not the expanded active v3 queue.
        path=policy_for_blob("5b28dedaa8d6636fb75fe839556f92bb599e3a00")
        with patch("pipelines.h3_domestic_discovery.active_policy_path",return_value=path):
            queue=next_cycle()
            self.assertEqual(queue["selected"],[])
            self.assertEqual(queue["budget_deferred"],[])
            self.assertEqual(next_cycle(limit=1)["budget_deferred"],queue["selected"][1:])

    def test_eighth_batch_first_scope_v3_research(self):
        r=history(paths=MANIFESTS[:8])
        self.assertEqual(r["recorded_runs"],24)
        self.assertEqual(r["distinct_query_texts"],39)
        self.assertEqual(len(r["batches"]),8)
        self.assertEqual(len(r["policy_blobs"]),3)
        self.assertEqual(r["results"][:21],history(paths=MANIFESTS[:7])["results"])
        eighth=replay(path=MANIFESTS[7])
        self.assertEqual(eighth["policy_blob"],"10be57d593e6011829ee2e0347dc65590346cc39")
        self.assertEqual(eighth["results"],r["results"][21:])
        for row,key,refs in zip(eighth["results"],
            ("juniper_dieback","shamal_dust_transport","shield_assembly"),(0,1,1)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],4)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(eighth["results"][0]["source_bibliography_keys"]["juniper"],"juniper")
        self.assertEqual(sum(x["sections_after"]-x["sections_before"] for x in r["results"]),34)
        self.assertEqual(sum(x["new_source_count"] for x in r["results"]),27)
        self.assertEqual(r["canonical_writes"],0)
        self.assertEqual(r["local_tasks_completed"],0)

    def test_ninth_batch_earth_water_history(self):
        r=history(paths=MANIFESTS[:9])
        self.assertEqual(r["recorded_runs"],27)
        self.assertEqual(r["distinct_query_texts"],44)
        self.assertEqual(len(r["batches"]),9)
        self.assertEqual(len(r["policy_blobs"]),3)
        self.assertEqual(r["results"][:24],history(paths=MANIFESTS[:8])["results"])
        ninth=replay(path=MANIFESTS[8])
        self.assertEqual(ninth["results"],r["results"][24:])
        self.assertEqual(ninth["policy_blob"],"10be57d593e6011829ee2e0347dc65590346cc39")
        for row,key,sections,refs in zip(ninth["results"],
            ("wajid_paleozoic_glaciation","wadi_habawnah_water","jazan_salt_diapir"),
            (5,5,4),(0,1,0)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertIsNone(row["publication_decision"])
        for row,keys in zip(ninth["results"],(("wajid","wajid_old"),("south",),("salt",))):
            for key in keys:
                self.assertEqual(row["source_bibliography_keys"][key],key)
        self.assertEqual(sum(x["sections_after"]-x["sections_before"] for x in r["results"]),39)
        self.assertEqual(sum(x["new_source_count"] for x in r["results"]),28)
        self.assertEqual(r["canonical_writes"],0)
        self.assertEqual(r["local_tasks_completed"],0)

    def test_tenth_batch_geology_education_manuscripts(self):
        r=history(paths=MANIFESTS[:10])
        self.assertEqual(r["recorded_runs"],30)
        self.assertEqual(r["distinct_query_texts"],48)
        self.assertEqual(len(r["batches"]),10)
        self.assertEqual(len(r["policy_blobs"]),3)
        self.assertEqual(r["results"][:27],history(paths=MANIFESTS[:9])["results"])
        tenth=replay(path=MANIFESTS[9])
        self.assertEqual(tenth["results"],r["results"][27:])
        self.assertEqual(tenth["policy_blob"],"10be57d593e6011829ee2e0347dc65590346cc39")
        for row,key,sections,refs in zip(tenth["results"],
            ("qasim_formation_ordinal","al_falah_schools","hejaz_manuscript_lending"),
            (4,5,5),(1,1,1)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(tenth["results"][1]["source_bibliography_keys"]["fal"],"fal")
        self.assertEqual(tenth["results"][2]["source_bibliography_keys"]["libraries"],"libraries")
        self.assertEqual(sum(x["sections_after"]-x["sections_before"] for x in r["results"]),44)
        self.assertEqual(sum(x["new_source_count"] for x in r["results"]),31)
        self.assertEqual(r["canonical_writes"],0)
        self.assertEqual(r["local_tasks_completed"],0)

    def test_eleventh_batch_fauna_living_heritage(self):
        r=history(paths=MANIFESTS[:11])
        self.assertEqual(r["recorded_runs"],33)
        self.assertEqual(r["distinct_query_texts"],53)
        self.assertEqual(len(r["batches"]),11)
        self.assertEqual(len(r["policy_blobs"]),3)
        self.assertEqual(r["results"][:30],history(paths=MANIFESTS[:10])["results"])
        eleventh=replay(path=MANIFESTS[10])
        self.assertEqual(eleventh["results"],r["results"][30:])
        self.assertEqual(eleventh["policy_blob"],"10be57d593e6011829ee2e0347dc65590346cc39")
        for row,key,sections,refs in zip(eleventh["results"],
            ("arabian_wolf_genetics","falconry_heritage","sadu_weaving"),
            (5,4,5),(0,1,2)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],sections)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertIsNone(row["publication_decision"])
        for key in ("wolf","wolfgen"):
            self.assertEqual(eleventh["results"][0]["source_bibliography_keys"][key],key)
        self.assertEqual(sum(x["sections_after"]-x["sections_before"] for x in r["results"]),49)
        self.assertEqual(sum(x["new_source_count"] for x in r["results"]),34)
        self.assertEqual(r["canonical_writes"],0)
        self.assertEqual(r["local_tasks_completed"],0)

    def test_twelfth_batch_settlement_population(self):
        r=history(paths=MANIFESTS[:12])
        self.assertEqual(r["recorded_runs"],36)
        self.assertEqual(r["distinct_query_texts"],57)
        self.assertEqual(len(r["batches"]),12)
        self.assertEqual(len(r["policy_blobs"]),3)
        self.assertEqual(r["results"][:33],history(paths=MANIFESTS[:11])["results"])
        twelfth=replay(path=MANIFESTS[11])
        self.assertEqual(twelfth["results"],r["results"][33:])
        self.assertEqual(twelfth["policy_blob"],"10be57d593e6011829ee2e0347dc65590346cc39")
        for row,key,refs in zip(twelfth["results"],
            ("baljurashi_local","saudi_census_1974","hajj_resident_networks"),(0,2,1)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],5)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertIsNone(row["publication_decision"])
        for key in ("baljurashi","market"):
            self.assertEqual(twelfth["results"][0]["source_bibliography_keys"][key],key)
        self.assertEqual(twelfth["results"][2]["source_bibliography_keys"]["jeddah"],"jeddah")
        self.assertEqual(sum(x["sections_after"]-x["sections_before"] for x in r["results"]),55)
        self.assertEqual(sum(x["new_source_count"] for x in r["results"]),37)
        self.assertEqual(r["canonical_writes"],0)
        self.assertEqual(r["local_tasks_completed"],0)

    def test_thirteenth_batch_completes_v3_domestic_sample(self):
        r=history(paths=MANIFESTS[:13])
        self.assertEqual(r["recorded_runs"],39)
        self.assertEqual(r["distinct_query_texts"],62)
        self.assertEqual(len(r["batches"]),13)
        self.assertEqual(len(r["policy_blobs"]),3)
        self.assertEqual(r["results"][:36],history(paths=MANIFESTS[:12])["results"])
        final=replay(path=MANIFESTS[12])
        self.assertEqual(final["results"],r["results"][36:])
        self.assertEqual(final["policy_blob"],"10be57d593e6011829ee2e0347dc65590346cc39")
        for row,key,refs in zip(final["results"],
            ("khawlani_coffee","raised_coral_terraces","al_wajh_local"),(2,1,2)):
            self.assertEqual(row["target_article"],key)
            self.assertEqual(row["sections_after"],5)
            self.assertEqual(row["new_source_count"],refs)
            self.assertEqual(row["regional_coverage"]["status"],"partial")
            self.assertEqual(row["local_coverage"]["status"],"not_explored")
            self.assertIsNone(row["publication_decision"])
        self.assertEqual(final["results"][1]["source_bibliography_keys"]["terraces"],"terraces")
        self.assertEqual(sum(x["sections_after"]-x["sections_before"] for x in r["results"]),61)
        self.assertEqual(sum(x["new_source_count"] for x in r["results"]),42)
        self.assertEqual(r["canonical_writes"],0)
        self.assertEqual(r["local_tasks_completed"],0)
        queue=next_cycle()
        self.assertEqual([p["seed_id"] for p in queue["selected"]],["saudi-freshwater-fish-distribution"])
        self.assertEqual(queue["budget_deferred"],[])

    def test_v4_literary_epigraphic_batch(self):
        r=history(paths=MANIFESTS[:14])
        old=history(paths=MANIFESTS[:13])
        self.assertEqual(r["results"][:39],old["results"])
        self.assertEqual((r["recorded_runs"],len(r["batches"]),len(r["policy_blobs"])),(42,14,4))
        rows=r["results"][39:]
        self.assertEqual([x["target_article"] for x in rows],["hajr_yamama","region_najran","early_arabic_writing"])
        self.assertEqual([x["new_source_count"] for x in rows],[3,2,3])
        self.assertTrue(all(x["sections_after"]==5 and x["publication_decision"] is None and x["local_coverage"]["status"]=="not_explored" for x in rows))
        self.assertEqual(r["canonical_writes"],0)

    def test_d24_dadan_new_scope_is_not_research_or_local_presence(self):
        from pipelines.h3_scoped_growth import authorize, report as scope_report
        r=scope_report(limit=24)
        p=next(p for p in r["selected"]+r["budget_deferred"] if p["seed_id"]=="dadan-palm-archaeobotany")
        self.assertEqual(p["anchor_article_id"],"dadan_early_date_palms")
        self.assertEqual(p["plan"]["definition_id"],"agriculture")
        self.assertEqual(p["scope"],"domestic")
        self.assertEqual(p["path"],[])
        self.assertEqual(p["plan"]["coverage"]["status"],"not_explored")
        self.assertFalse(p["executed"])
        self.assertFalse(p["local_presence_asserted"])
        self.assertFalse(p["temporal_extent_asserted"])
        self.assertIsNone(p["publication_decision"])
        self.assertEqual(authorize(p),p["scope_authorization_id"])
        self.assertEqual(r["new_searches_executed"],0)

    def test_d24_dadan_recorded_research_reuses_existing_source(self):
        old=history(paths=MANIFESTS[:14])
        r=history()
        self.assertEqual(r["results"][:42],old["results"])
        self.assertEqual((r["recorded_runs"],len(r["batches"]),len(r["policy_blobs"])),(43,15,5))
        result=r["results"][-1]
        self.assertEqual(result["target_article"],"dadan_early_date_palms")
        self.assertEqual(result["source_bibliography_keys"]["excavation"],"dadan")
        self.assertEqual(result["new_source_count"],1)
        self.assertEqual((result["sections_before"],result["sections_after"]),(3,5))
        self.assertIn("1215 و1015 ق.م.",result["article_preview"]["sections"][-1]["text"])
        self.assertEqual(result["local_coverage"]["status"],"not_explored")
        self.assertEqual(result["regional_coverage"]["status"],"partial")
        self.assertIsNone(result["publication_decision"])
        self.assertEqual(r["canonical_writes"],0)
        self.assertNotIn("dadan-palm-archaeobotany",[p["seed_id"] for p in next_cycle()["selected"]])

    def test_d25_freshwater_fish_scope_does_not_assert_presence(self):
        from pipelines.h3_scoped_growth import authorize
        r=next_cycle()
        p,=r["selected"]
        self.assertEqual(p["anchor_article_id"],"saudi_freshwater_fish")
        self.assertEqual(p["plan"]["definition_id"],"fauna")
        self.assertEqual(p["scope"],"domestic")
        self.assertEqual(p["path"],[])
        self.assertEqual(p["plan"]["coverage"]["status"],"not_explored")
        self.assertFalse(p["executed"])
        self.assertFalse(p["local_presence_asserted"])
        self.assertFalse(p["temporal_extent_asserted"])
        self.assertIsNone(p["publication_decision"])
        self.assertEqual(authorize(p),p["scope_authorization_id"])
        self.assertEqual(r["new_searches_executed"],0)
