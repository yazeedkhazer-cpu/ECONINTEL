"""No-lookahead CPI calendar market signal coverage tests."""
import sys,unittest
from pathlib import Path
from datetime import date,timedelta
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research"))
import cpi_calendar_market_signals as m

def build():
    first=date(2025,1,1)
    d={}
    for j in range(100):
        day=first+timedelta(days=j)
        if j%7==0:
            d[day.isoformat()]=3.0 if day.month==1 else 3.3 if day.month==2 else 3.8 if day.month==3 else 99.0
    records={}
    for key in ("gas","oil","dollar"):
        if key=="gas":
            records[key]=d.copy()
        else:
            records[key]={ (first+timedelta(days=j)).isoformat():
              (80 if key=="oil" else 100)*(1+(.03 if (first+timedelta(days=j)).month==3 else 0))
              for j in range(100) if j%7<5 }
    return records

BASE={"weekly_claims_change":-.1,"ppi_latest_change":.2,
      "producer_commodity_change":.4,"private_wages_latest_change":.22}

class TestCalendarSignals(unittest.TestCase):
    def test_true_cpi_month_comparison_not_latest_four_weeks(self):
        raw=build()
        v=m.calendar_signals(raw,"2025-03","2025-04-04",BASE)
        self.assertTrue(v["valid"],v["missing"])
        self.assertGreater(v["features"]["brent_price_change"],2)
        self.assertEqual(v["features"]["ppi_latest_change"],.2)
        self.assertEqual(v["marketCoverage"]["brent_price_change"]["comparisonMonths"],
                         ["2025-02","2025-03"])

    def test_future_valuation_cannot_change_forecast_features(self):
        raw=build()
        old=m.calendar_signals(raw,"2025-03","2025-04-04",BASE)
        for s in raw.values():
            s["2025-04-08"]=100000
            s["2025-03-30"]=500000
        # Rewriting an as-of included quote changes inputs, so compare only
        # truly after cutoff observations, which must NEVER count.
        modified=build()
        for s in modified.values():
            s["2025-04-08"]=100000
            s["2025-05-01"]=500000
        new=m.calendar_signals(modified,"2025-03","2025-04-04",BASE)
        self.assertEqual(old["features"],new["features"])

    def test_missing_week_or_insufficient_month_span_rejects(self):
        raw=build()
        raw["gas"]={k:v for k,v in raw["gas"].items()
                    if not (k.startswith("2025-03") and k[-2:] not in ("05","12"))}
        r=m.calendar_signals(raw,"2025-03","2025-04-04",BASE)
        self.assertFalse(r["valid"])
        self.assertIsNone(r["features"])
        self.assertTrue(any("retail_gasoline_change" in x for x in r["missing"]))

    def test_missing_upstream_variable_must_not_come_from_last_cpi(self):
        raw=build()
        r=m.calendar_signals(raw,"2025-03","2025-04-04",
                             {**BASE,"ppi_latest_change":None})
        self.assertFalse(r["valid"])
        self.assertTrue(any("ppi_latest_change" in x for x in r["missing"]))

    def test_december_to_january_calendar(self):
        self.assertEqual(m.previous_month("2025-01"),"2024-12")

if __name__=="__main__":unittest.main()
