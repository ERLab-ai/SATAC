import unittest

from pipelines.curate_multilane_corpus import (
    CANONICAL_CATEGORIES,
    FORMAT_VERSION,
    audit_multilane,
    canonicalize_category,
    classify_record,
)


class CurateMultilaneCorpusTests(unittest.TestCase):
    def test_canonical_taxonomy_covers_varied_inputs(self):
        samples = {
            "تاريخ التعليم": "التعليم والبحث العلمي",
            "التعليم والبحث العلمي": "التعليم والبحث العلمي",
            "سجل ثورات شمال حرة رهط": "الجيولوجيا وعلوم الأرض",
            "تاريخ الموانئ والنقل البحري": "المياه والبحار والسواحل",
            "الفنون والثقافة": "الفنون والثقافة والتراث غير المادي",
            "تاريخ المؤسسات": "الاقتصاد والتجارة والمؤسسات",
        }
        for raw, expected in samples.items():
            actual = canonicalize_category(raw)
            self.assertIn(actual, CANONICAL_CATEGORIES)
            self.assertEqual(actual, expected)

    def test_classifier_distinguishes_news_gallery_paper_and_durable(self):
        spa = classify_record(
            {
                "id": "n1",
                "title": "برنامج المقهى الثقافي في الأحساء خلال رمضان 1436هـ",
                "category": "الفنون والثقافة",
                "eras": ["modern"],
                "location": [50.1092, 26.442],
                "summary": "أعلن فرع الجمعية برنامجا رمضانيا.",
                "sections": [],
                "sources": ["s1"],
            },
            {"s1": ["SPA", "https://www.spa.gov.sa/1373174"]},
            anchor="article:region_eastern",
        )
        self.assertEqual(spa["record_kind"], "ephemeral_news_or_announcement")
        self.assertTrue(spa["cluttered_anchor"])
        self.assertFalse(spa["ready_for_encyclopedia_tier"])

        gallery = classify_record(
            {
                "id": "g1",
                "title": "«Untitled» — عمل تشكيلي",
                "category": "الفنون والثقافة",
                "eras": ["modern"],
                "location": [55.27, 25.20],
                "summary": "لوحة ضمن مجموعة فنية.",
                "sections": [],
                "sources": ["s1"],
            },
            {"s1": ["Barjeel", "https://www.barjeelartfoundation.org/work/1"]},
            anchor="article:gulf_pearling",
        )
        self.assertEqual(gallery["record_kind"], "cultural_work_or_exhibition")
        self.assertEqual(gallery["non_saudi_cluster"], "dubai_uae")
        self.assertTrue(gallery["reanchor_recommended"])

        durable = classify_record(
            {
                "id": "d1",
                "title": "جبل بقرة: مخروط معزول قرب حرة البرك",
                "category": "الجيولوجيا البركانية",
                "eras": ["deep"],
                "location": [41.61, 18.21],
                "summary": "مخروط بركاني معزول في جنوب غرب المملكة العربية السعودية.",
                "sections": [{"title": "الجيولوجيا", "text": "تفاصيل الصخور البازلتية."}],
                "sources": ["s1"],
            },
            {"s1": ["USGS", "https://pubs.usgs.gov/publication/123"]},
            anchor="article:harrat_al_birk",
        )
        self.assertEqual(durable["record_kind"], "encyclopedic_durable")
        self.assertEqual(durable["canonical_category"], "الجيولوجيا وعلوم الأرض")
        self.assertTrue(durable["ready_for_encyclopedia_tier"])

    def test_full_multilane_audit_reconciles_all_23247_records(self):
        report = audit_multilane()
        self.assertEqual(report["format"], FORMAT_VERSION)
        self.assertIsNone(report["publication_decision"])
        self.assertEqual(report["baseline_plus_curated_thematic_articles"], 1161)
        self.assertEqual(report["multilane_batches"], 184)
        self.assertEqual(report["multilane_articles"], 23247)
        self.assertEqual(sum(report["record_kinds"].values()), 23247)
        self.assertEqual(sum(report["canonical_categories"].values()), 23247)
        self.assertLessEqual(report["canonical_distinct_categories"], len(CANONICAL_CATEGORIES))
        self.assertGreater(report["raw_distinct_categories"], 1000)


if __name__ == "__main__":
    unittest.main()
