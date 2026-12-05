import unittest
from pipelines.wolf_taxonomy import report, association_specs


class WolfTaxonomyTests(unittest.TestCase):
    def test_source_specific_taxa_not_occurrences(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual([e["kind"] for e in r["entities"]],["Taxon","Taxon"])
        self.assertEqual([c["predicate"] for c in r["claims"]],["NAME","NAME","TAXON_PARENT"])
        self.assertEqual(r["rank_basis"],{"taxon-canis-lupus-arabs":"subspecies","taxon-canis-lupus":"species"})
        self.assertEqual(len(association_specs()["arabian_wolf_genetics"]),2)
        self.assertFalse(r["local_presence_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertIsNone(r["publication_decision"])
