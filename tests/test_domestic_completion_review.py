import tempfile
import unittest
from pathlib import Path

from pipelines.domestic_completion_review import review, integration_inventory


class DomesticCompletionReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.r=review()

    def test_frozen_sample_growth_and_definition_gaps(self):
        r=self.r
        self.assertEqual(r["catalog_articles"],500)
        self.assertEqual((r["recorded_runs_before"],r["recorded_runs_after"]),(21,39))
        self.assertEqual((r["added_sections_before"],r["added_sections_after"]),(31,61))
        self.assertEqual((r["bibliography_additions_before"],r["bibliography_additions_after"]),(25,42))
        self.assertEqual((r["batches"],r["recorded_query_texts"]),(13,62))
        self.assertEqual(len(r["direct_definition_counts_after"]),52)
        self.assertEqual(sum(x>0 for x in r["direct_definition_counts_before"].values()),16)
        self.assertEqual(sum(x>0 for x in r["direct_definition_counts_after"].values()),34)
        self.assertEqual(len(r["unsearched_root_ids"]),13)
        self.assertEqual(r["unsearched_child_ids"],["events","exchange","pilgrimage","regions","technology"])
        self.assertEqual(sum(len(x["after_direct_child_ids"]) for x in r["root_progress"]),34)
        self.assertEqual(r["new_searches_executed"],0)
        self.assertEqual(r["canonical_writes"],0)
        self.assertIsNone(r["publication_decision"])
        self.assertFalse(r["scope_revision_created"])

    def test_region_and_era_indicators_remain_editorial(self):
        r=self.r
        self.assertEqual(r["recorded_anchor_era_memberships_before"],
            {"deep":7,"ancient":4,"islamic":3,"states":3,"modern":12})
        self.assertEqual(r["recorded_anchor_era_memberships_after"],
            {"deep":11,"ancient":4,"islamic":4,"states":8,"modern":24})
        self.assertEqual((r["linked_recorded_anchors_before"],r["linked_recorded_anchors_after"]),(14,25))
        self.assertEqual((r["unlinked_recorded_anchors_before"],r["unlinked_recorded_anchors_after"]),(7,14))
        self.assertEqual([len(x["before_article_ids"]) for x in r["region_editorial_progress"]],
            [2,1,3,1,2,2,0,0,1,1,1,0,0])
        self.assertEqual([len(x["after_article_ids"]) for x in r["region_editorial_progress"]],
            [2,1,3,2,3,2,3,2,2,3,2,1,0])
        self.assertEqual(r["local_tasks_completed"],0)

    def test_integration_inventory_discloses_missing_cases_and_pending_topics(self):
        r=self.r
        i=r["integration_inventory"]
        self.assertEqual((i["declared_stage_cases"],i["declared_assertion_cases"],i["declared_both_count"]),(30,30,30))
        self.assertEqual(i["missing_both_count"],9)
        self.assertEqual([x["seed_id"] for x in i["missing_both_case_records"]],
            ["wolf-fauna","falconry-living-heritage","sadu-crafts","baljurashi-settlement",
             "census-population","hejaz-migration","khawlani-agriculture","tabuk-landforms","wajh-maritime"])
        self.assertEqual(i["stage_only_article_ids"],[])
        self.assertEqual(i["assertion_only_article_ids"],[])
        self.assertFalse(i["test_executed_by_review"])
        self.assertEqual([x["seed_id"] for x in r["pending_external"]],["kufa-pilgrimage","san-francisco-diplomacy"])
        self.assertEqual({p["definition_id"] for p in r["proposals"]},{"regions","technology","events","exchange"})
        self.assertTrue(all(p["state"]=="proposal_only_not_authorized" and not p["executed"] for p in r["proposals"]))

    def test_static_inventory_rejects_inconsistent_expected_counts(self):
        # Synthetic source only, never executed or used to replace the actual test.
        sample='''class FoundationKnowledgeIntegration:
    def test_articles_and_periods(self):
        for seed, key in (("fixture","article"),):
            pass
        for key, expected_sections, added_bib in (("article",8,0),):
            pass
'''
        recorded=[{"seed_id":"fixture","target_article":"article","sections_after":4,"new_source_count":0}]
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"fixture.py"
            p.write_text(sample,encoding="utf-8")
            with self.assertRaises(ValueError):
                integration_inventory(p,recorded)
            p.write_text(sample.replace('("article",8,0)','("article",4,0)'),encoding="utf-8")
            result=integration_inventory(p,recorded)
            self.assertEqual(result["declared_both_count"],1)
            self.assertFalse(result["test_executed_by_review"])
