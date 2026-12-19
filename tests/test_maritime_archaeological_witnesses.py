import unittest
from collections import Counter
from pipelines.maritime_archaeological_witnesses import report, association_specs


class MaritimeArchaeologicalWitnessTests(unittest.TestCase):
    def test_bounded_archaeological_records(self):
        r = report()
        self.assertEqual(r, report())
        self.assertEqual(Counter(e['kind'] for e in r['entities']),
                         {'Place': 2, 'Artifact': 2, 'Concept': 2})
        self.assertEqual(len(r['claims']), 6)
        self.assertEqual(len({c['subject'] for c in r['claims']}), 6)
        self.assertEqual(len({c['locator'] for c in r['claims']}), 6)
        self.assertEqual(len({c['source']['url'] for c in r['claims']}), 4)
        self.assertTrue(all(c['predicate'] == 'NAME' for c in r['claims']))
        self.assertEqual({k: len(v) for k, v in association_specs().items()},
                         {'aynuna_leuke_kome': 2, 'ocean': 4})
        self.assertFalse(r['geometry_asserted'])
        self.assertFalse(r['temporal_extent_asserted'])
        self.assertFalse(r['individual_travel_asserted'])
        self.assertIsNone(r['publication_decision'])
