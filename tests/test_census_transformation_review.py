import copy
import json
import unittest
from pipelines.census_transformation_review import DOSSIER, review


class CensusTransformationReviewTests(unittest.TestCase):
    def setUp(self):
        self.dossier=json.loads(DOSSIER.read_bytes())

    def test_recorded_source_and_population_difference(self):
        r=review()
        self.assertEqual(r["difference_persons"],{"saudi":6091692,"non_saudi":3847230,"total":9938922})
        self.assertEqual(r["origin"]["seed_id"],"census-population")
        self.assertEqual(r["state_claim_binding"],"unavailable_in_dossier")
        self.assertEqual(r["new_research_dispatches"],0)
        self.assertEqual(r["canonical_writes"],0)
        self.assertIsNone(r["publication_decision"])
        for k in ("transformation_candidate_created","local_presence_asserted","temporal_extent_asserted",
                  "historical_change_asserted","causality_asserted","public_dispatch_allowed"):
            self.assertFalse(r[k])

    def test_arithmetic_and_source_transcription_frozen(self):
        d=copy.deepcopy(self.dossier)
        d["observations"][0]["total"]+=1
        with self.assertRaisesRegex(ValueError,"arithmetic"):
            review(d)
        d["observations"][0]["saudi"]+=1
        with self.assertRaisesRegex(ValueError,"transcribed"):
            review(d)

    def test_no_scope_expansion_or_invented_claim_binding(self):
        for field,value in [("spatial_scope","h3_cell"),("canonical_claim_versions",["invented"]),
                            ("publication_decision","approved"),("metric","net_migration")]:
            d=copy.deepcopy(self.dossier);d[field]=value
            with self.assertRaises(ValueError):
                review(d)
        d=copy.deepcopy(self.dossier);d["origin"]["seed_id"]="other"
        with self.assertRaises(ValueError):
            review(d)

    def test_source_access_and_precision_not_promoted(self):
        d=copy.deepcopy(self.dossier);d["source"]["original_census_volumes_read"]=True
        with self.assertRaises(ValueError):
            review(d)
        d=copy.deepcopy(self.dossier);d["observations"][0]["year"]="1974-01-01"
        with self.assertRaises(ValueError):
            review(d)
