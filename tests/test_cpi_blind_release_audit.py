"""Audit code compares only AFTER forecast is independently archived."""
import json,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research"))
import cpi_blind_release_audit as a
root=Path(__file__).resolve().parents[1]
frozen=json.loads((root/"research/data/cpi_2025_09_frozen_alFRED_asof_2025_09_30.json").read_text())
bls=json.loads((root/"research/data/cpi_2025_09_bls_first_print_2025_10_24.json").read_text())

class SeptemberAudit(unittest.TestCase):
 def test_source_release_chronology_and_real_2025_mom(self):
    d=a.compare_month(frozen,bls)
    self.assertEqual(d["forecastMonth"],"2025-09")
    self.assertEqual(d["blsPublishedOn"],"2025-10-24")
    self.assertEqual(d["metrics"]["headline"]["predictedRoundedToBlsPrecision"],.3)
    self.assertTrue(d["overallVerdict"]["headlinePrintedTenthHit"])
    self.assertFalse(d["overallVerdict"]["corePrintedTenthHit"])
    self.assertFalse(d["overallVerdict"]["modelValidated"])

 def test_headline_baseline_did_just_as_well_as_model(self):
    r=a.compare_month(frozen,bls)
    self.assertFalse(r["overallVerdict"]["headlineBeatsThreeMonthBaseline"])
    self.assertEqual(r["comparisonToSimpleBaseline"]["headline"]["baselineMoMPct"],.28867)
    self.assertTrue(r["comparisonToSimpleBaseline"]["headline"]["baselineBlsPrintedTenthHit"])
    self.assertTrue(r["overallVerdict"]["coreBeatsThreeMonthBaseline"])

 def test_error_cancellation_bls_components(self):
    d=a.compare_month(frozen,bls)
    c=d["componentAttribution"]["weightedSignedForecastErrorsPp"]
    self.assertLess(c["energy"],-.05)
    self.assertGreater(c["core"],.04)
    self.assertGreater(c["food"],.01)
    self.assertAlmostEqual(d["componentAttribution"]["fiveGroupApproximationOfOfficialRoundedComponentsPp"],
                           .280808,places=5)

 def test_no_future_release_information_can_enter_frozen_record(self):
    late={**frozen,"forecastAsOf":"2025-10-25"}
    with self.assertRaisesRegex(ValueError,"FREEZE"):
        a.compare_month(late,bls)
    mismatch={**bls,"referenceMonth":"2025-08"}
    with self.assertRaisesRegex(ValueError,"reference months"):
        a.compare_month(frozen,mismatch)
    late_weight={**frozen,"weights":{**frozen["weights"],"publishedOn":"2025-10-02"}}
    with self.assertRaisesRegex(ValueError,"weights"):
        a.compare_month(late_weight,bls)

 def test_reject_fake_frozen_label_or_misreported_headline_sum(self):
    with self.assertRaises(ValueError):
        a.compare_month({**frozen,"status":"faked"},bls)
    wrong={**frozen,"forecastMoMSA":{**frozen["forecastMoMSA"],"headline":.99}}
    with self.assertRaisesRegex(ValueError,"not derived"):
        a.compare_month(wrong,bls)

if __name__=="__main__":
 unittest.main()
