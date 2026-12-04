import json
import tempfile
import unittest
from pathlib import Path

from pipelines.domestic_gap_audit import audit, successor, POOL, REGION_IDS, BASE_POLICY_BLOB
from pipelines.scope_revisions import active_policy_path, policy_for_blob


class DomesticGapAuditTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = audit()

    def test_catalog_counts_are_memberships_not_coverage(self):
        r=self.report
        self.assertEqual(r["catalog_articles"],500)
        self.assertEqual(r["recorded_domestic_runs"],21)
        self.assertEqual(r["policy_blob"],BASE_POLICY_BLOB)
        self.assertEqual(r["domain_article_memberships"],{
            "natural_history":17,"geology":35,"geography":67,"water":21,
            "climate":14,"biodiversity":43,"human":63,"civilization":118,
            "culture":49,"science":41,"economy":65,"urbanism":55,"global_connections":88})
        self.assertEqual(r["thematic_era_article_memberships"],{
            "deep":90,"ancient":124,"islamic":124,"states":91,"modern":231})
        self.assertEqual(len(r["direct_recorded_definition_counts"]),52)
        self.assertEqual(sum(r["direct_recorded_definition_counts"].values()),21)
        self.assertEqual(len(r["unsearched_direct_definition_ids"]),36)
        self.assertEqual(r["new_searches_executed"],0)
        self.assertEqual(r["local_tasks_completed"],0)
        self.assertEqual(r["canonical_writes"],0)
        self.assertIsNone(r["publication_decision"])

    def test_region_links_are_explicit_nonexclusive_editorial_associations(self):
        r=self.report
        self.assertEqual([x["region_article_id"] for x in r["regions"]],list(REGION_IDS))
        self.assertEqual([x["editorial_association_count"] for x in r["regions"]],
                         [21,22,20,14,16,19,16,13,11,17,8,10,11])
        linked=set().union(*(set(x["associated_article_ids"]) for x in r["regions"]))
        self.assertEqual(len(linked),170)
        self.assertEqual(r["catalog_articles_with_region_editorial_links"],170)
        self.assertEqual(r["catalog_articles_without_region_editorial_links"],330)
        self.assertGreater(sum(x["editorial_association_count"] for x in r["regions"]),len(linked))

    def test_rank_and_registered_successor_match_exactly(self):
        ranked=self.report["ranked_candidates"]
        self.assertEqual(len(ranked),18)
        self.assertEqual(len({x["seed"]["definition_id"] for x in ranked}),18)
        self.assertTrue(all(x["seed"]["definition_id"] in self.report["unsearched_direct_definition_ids"] for x in ranked))
        order=[(x["priority_root_article_memberships"],x["seed"]["id"]) for x in ranked]
        self.assertEqual(order,sorted(order))
        self.assertEqual([x["seed"]["id"] for x in ranked[:6]],[
            "asir-juniper-change","shamal-weather","shield-earth-history",
            "wajid-palaeolandscape","habawnah-watercourses","jazan-tectonics"])
        self.assertTrue(all(not x["executed"] and not x["local_presence_asserted"]
                            and not x["temporal_extent_asserted"] and x["publication_decision"] is None
                            for x in ranked))
        new=successor()
        old=json.loads(policy_for_blob(BASE_POLICY_BLOB).read_bytes())
        self.assertEqual(new["domestic"][:21],old["domestic"])
        self.assertEqual(new["external"],old["external"])
        self.assertEqual(new,json.loads(policy_for_blob("10be57d593e6011829ee2e0347dc65590346cc39").read_bytes()))
        self.assertEqual(len(new["domestic"]),39)

    def test_reject_previously_recorded_definition(self):
        data=json.loads(POOL.read_bytes())
        data["candidates"][0]["definition_id"]="archaeology"
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"pool.json"
            path.write_text(json.dumps(data),encoding="utf-8")
            with self.assertRaises(ValueError):
                audit(pool_path=path)
