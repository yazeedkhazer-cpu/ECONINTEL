"""CPI macro factor ablation must remain strictly post-hoc and no-peek."""
import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research"))
import cpi_macro_factor_ablation as a
import cpi_macro_dynamic as m

def mkrow(i):
    yr=2025 if i<12 else 2026
    mo=i%12+1
    release=f"{yr}-{mo:02d}-13"
    cutoff=f"{yr}-{mo:02d}-06"
    f={k:(.2*i + j*.4 + ((i*j)%3)*.13) for j,k in enumerate(m.FEATURES)}
    return {
      "release":release,"cutoff":cutoff,"target":f"{yr}-{mo:02d}",
      "features":f,
      "actual":{"cpi":.20+(.025*i if i<12 else -.04),
                "core":.31+(.009*i if i<12 else .03)},
      "baseline":{"cpi":.28,"core":.32},
      "predictions":{},
    }

class TestFactorExperiment(unittest.TestCase):
    def test_zeroing_feature_uses_only_known_training_observations(self):
        p=[mkrow(i) for i in range(12)]
        current=mkrow(12)["features"]
        train,neutral=a.replace_feature_with_training_mean(p,current,"usd_broad_change")
        self.assertEqual(len(train),12)
        self.assertAlmostEqual(
            neutral["usd_broad_change"],
            sum(x["features"]["usd_broad_change"] for x in p)/12)
        self.assertEqual(p[0]["features"]["usd_broad_change"],
                         mkrow(0)["features"]["usd_broad_change"])
        self.assertEqual(train[0]["features"]["brent_price_change"],
                         p[0]["features"]["brent_price_change"])
        with self.assertRaises(ValueError):
            a.replace_feature_with_training_mean(p,current,"NEXT_CPI_ACTUAL")

    def test_replay_never_lets_an_unreleased_2026_cpi_label_train_its_own_prediction(self):
        rows=[mkrow(i) for i in range(18)]
        report={"status":"unvalidated_macro_factor_research","cases":rows}
        first=a.calculate(report)
        self.assertEqual(first["targets"]["cpi"]["n"],6)
        self.assertEqual(first["targets"]["core"]["n"],6)
        self.assertEqual(
            set(first["targets"]["cpi"]["summary"]),
            set(m.FEATURES))
        # Changing current, unreleased future labels CANNOT alter same-month forecast
        modified=[dict(r,actual=dict(r["actual"])) for r in rows]
        modified[12]["actual"]["cpi"]+=10
        second=a.calculate({"status":"unvalidated_macro_factor_research",
                            "cases":modified})
        forecast_before=first["targets"]["cpi"]["months"][0]["originalMacro"]
        forecast_after=second["targets"]["cpi"]["months"][0]["originalMacro"]
        self.assertEqual(forecast_before,forecast_after)
        # But the ex-post error explanation MUST reflect the new target.
        before_error=first["targets"]["cpi"]["months"][0]["factorAblations"]
        after_error=second["targets"]["cpi"]["months"][0]["factorAblations"]
        self.assertNotEqual(first["targets"]["cpi"]["months"][0]["actual"],
                            second["targets"]["cpi"]["months"][0]["actual"])
        self.assertEqual(set(before_error),set(after_error))

    def test_wrong_input_is_rejected(self):
        with self.assertRaises(ValueError):
            a.calculate({"status":"fake","cases":[]})

if __name__=="__main__":unittest.main()
