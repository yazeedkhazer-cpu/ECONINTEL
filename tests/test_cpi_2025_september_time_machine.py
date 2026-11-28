"""Strict blind 2025-09-30 CPI time machine tests, no Oct 2025 price prints."""
import sys,unittest,datetime,math
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research"))
import cpi_2025_september_time_machine as m

def fake():
    snap={}
    for k in m.SOURCE:
        if k in m.EXOGENOUS:
            begin=datetime.date(2021,1,1)
            d={}
            for j in range((datetime.date(2025,10,1)-begin).days):
                day=begin+datetime.timedelta(days=j)
                if day>datetime.date(2025,9,29):break
                if k in ("gas","claims") and j%7:continue
                if k in ("brent","dollar") and day.weekday()>=5:continue
                d[day.isoformat()]=(100+(day.year-2021)*2+day.month*.1+j*.0001)
            snap[k]=d
        else:
            d={}
            for year in range(2021,2026):
                for month in range(1,13):
                    if year==2025 and month>8:continue
                    n=(year-2021)*12+month
                    d[f"{year:04d}-{month:02d}-01"]=100*(1+.003)**n+(hash(k)%12)*.1
            snap[k]=d
    return snap

W={
 "food":13.691,"energy":6.216,"goods":19.388,"shelter":35.483,"other":25.222,
 "publishedOn":"2025-01-15","referenceMonth":"2024-12",
}

class TestBlind(unittest.TestCase):
    def test_precisely_2025_09_target_and_asof(self):
        r=m.predict(fake(),W)
        self.assertEqual(r["timeMachineAsOf"],"2025-09-30")
        self.assertEqual(r["referenceMonth"],"2025-09")
        self.assertFalse(r["releaseOutcomeIncluded"])
        self.assertGreaterEqual(r["historyTrainingPairs"]["core"],25)
        self.assertTrue(math.isfinite(r["forecast"]["headlineMoM"]))
        self.assertTrue(math.isfinite(r["forecast"]["coreMoM"]))
        self.assertAlmostEqual(
          sum(r["forecast"]["headlineComponentContributionsPp"].values()),
          r["forecast"]["headlineMoM"],places=4)

    def test_no_september_cpi_can_appear_in_snapshot(self):
        snapshot=fake()
        snapshot["core"]["2025-09-01"]=1000
        with self.assertRaisesRegex(ValueError,"leakage|latest published month"):
            m.predict(snapshot,W)

    def test_no_future_weights(self):
        with self.assertRaisesRegex(ValueError,"Future CPI weights"):
            m.predict(fake(),{**W,"publishedOn":"2025-10-15"})

    def test_no_after_sep30_quotes_in_forecast(self):
        a=fake()
        original=m.predict(a,W)
        b=fake()
        for k in m.EXOGENOUS:
            b[k]["2025-10-04"]=1e12
        revised=m.predict(b,W)
        self.assertEqual(original["forecast"],revised["forecast"])
        self.assertEqual(original["macroeconomicFeatures"],
                         revised["macroeconomicFeatures"])

    def test_missing_market_gasoline_is_not_faked(self):
        data=fake()
        data["gas"]={k:v for k,v in data["gas"].items() if k<"2025-09-01"}
        with self.assertRaisesRegex(ValueError,"gas"):
            m.predict(data,W)

if __name__=="__main__":unittest.main()
