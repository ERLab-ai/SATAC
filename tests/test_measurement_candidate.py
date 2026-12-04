"""Review-only observation contract tests; non-census numbers are test fixtures."""
import copy
import unittest
from pipelines.census_measurement_candidate import candidate_report
from pipelines.measurement_candidate import validate, compare

class MeasurementCandidateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report=candidate_report()
        cls.definitions={"population":1}

    def pair(self):
        return copy.deepcopy([r for r in self.report["observations"] if r["stratum"]["key"]=="total"])

    def test_real_census_adapter(self):
        self.assertEqual(len(self.report["observations"]),6)
        self.assertEqual({k:r["difference"] for k,r in self.report["comparisons"].items()},
                         {"total":"9938922","saudi":"6091692","non_saudi":"3847230"})
        self.assertIsNone(self.report["canonical_claim_versions"])
        self.assertFalse(self.report["public_dispatch_allowed"])
        self.assertTrue(all(r["subject"]["entity_id"] is None for r in self.report["observations"]))
        self.assertTrue(all(r["method_comparability"]=="not_assessed" and not r["causality_asserted"]
                            for r in self.report["comparisons"].values()))

    def test_comparison_refuses_incompatible_context(self):
        for field,key,value in [("metric","unit","thousand_persons"),("metric","quantity","net_migration"),
                                ("scope","key","city"),("stratum","key","saudi"),("subject","reference_key","other")]:
            b,a=self.pair();a[field][key]=value
            with self.assertRaisesRegex(ValueError,"comparison context differs"):
                compare(b,a,self.definitions)
        b,a=self.pair();a["metric"]["definition_version"]=2
        with self.assertRaisesRegex(ValueError,"unknown KDB"):
            compare(b,a,self.definitions)

    def test_missing_is_not_zero_and_unknown_time_is_not_zero_year(self):
        b,a=self.pair();a["value"]=None;a["missing_reason"]="not reported"
        validate(a,self.definitions)
        with self.assertRaisesRegex(ValueError,"unreported"):
            compare(b,a,self.definitions)
        b,a=self.pair();a["time"].update(kind="unknown",**{"from":None,"to":None})
        validate(a,self.definitions)
        with self.assertRaisesRegex(ValueError,"time kinds"):
            compare(b,a,self.definitions)
        a["time"]["from"]="0"
        with self.assertRaises(ValueError):
            validate(a,self.definitions)

    def test_reject_noncanonical_numbers_and_fake_intervals(self):
        for v in [1,True,"1e6","-1","1.2","NaN","Infinity","-0","01","1"*31]:
            _,a=self.pair();a["value"]=v
            with self.assertRaises(ValueError):
                validate(a,self.definitions)
        _,a=self.pair()
        a["uncertainty"]={"kind":"as_reported_interval","lower":"0","upper":"5","description":"fixture interval"}
        with self.assertRaises(ValueError):
            validate(a,self.definitions)

    def test_exact_decimal_arithmetic_and_no_implicit_unit_conversion(self):
        b,a=self.pair()
        for r in (b,a):
            r["metric"].update(kind="continuous",quantity="fixture_quantity",unit="fixture_unit")
        b["value"]="999999999999999999999999999999.000000000001"
        a["value"]="999999999999999999999999999999.000000000003"
        result=compare(b,a,self.definitions)
        self.assertEqual(result["difference"],"0.000000000002")
        self.assertFalse(result["uncertainty_propagated"])
        self.assertFalse(result["historical_change_asserted"])
        a["time"]=copy.deepcopy(b["time"])
        with self.assertRaisesRegex(ValueError,"non-overlapping"):
            compare(b,a,self.definitions)

    def test_reported_uncertainty_retained_not_propagated(self):
        b,a=self.pair()
        b["uncertainty"]={"kind":"as_reported_interval","lower":"7000000","upper":"7010000","description":"invented test interval"}
        validate(b,self.definitions)
        self.assertFalse(compare(b,a,self.definitions)["uncertainty_propagated"])
        self.assertIsNone(self.report["observations"][0]["uncertainty"])
