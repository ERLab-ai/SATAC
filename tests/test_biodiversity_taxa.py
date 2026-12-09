import unittest
from pipelines.biodiversity_taxa import report, association_specs


class BiodiversityTaxaTests(unittest.TestCase):
    def test_recorded_identities_and_habitat(self):
        r=report()
        self.assertEqual(r,report())
        self.assertEqual([e["kind"] for e in r["entities"]],["Taxon","Taxon","Taxon","Concept"])
        self.assertEqual([c["predicate"] for c in r["claims"]],["NAME","NAME","NAME","TAXON_USES_HABITAT"])
        self.assertEqual(r["claims"][-1]["object"],"seagrass-meadows")
        self.assertEqual(set(association_specs()),{"arabian_oryx","marine_turtles","juniper_dieback"})
        self.assertFalse(r["local_presence_asserted"])
        self.assertFalse(r["temporal_extent_asserted"])
        self.assertFalse(r["distribution_asserted"])
        self.assertIsNone(r["publication_decision"])
