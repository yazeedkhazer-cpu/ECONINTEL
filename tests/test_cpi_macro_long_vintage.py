"""Unit tests: long CPI chronology must not lose actual first CPI release."""
import sys,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research"))
import cpi_macro_long_vintage as m

class FirstReleaseCalendar:
 def get(self,endpoint,**params):
    return {"release_dates":[{"date":"2024-04-08"},{"date":"2024-04-10"},{"date":"2024-05-15"}]}
 def observations(self,series,cutoff,begin):
    # The candidate Apr 8 and actual Apr 10 both have previous Feb CPI.
    if cutoff<"2024-04-08":
        return {"2024-01-01":310,"2024-02-01":311}
    return {"2024-02-01":311,"2024-03-01":312}

class TestHistoricalRoster(unittest.TestCase):
 def test_keep_both_placeholder_and_genuine_release_candidate(self):
    cases,skips=m.discover(FirstReleaseCalendar(),"2024-04-01","2024-05-31",lead=7)
    self.assertEqual([x["release"] for x in cases],["2024-04-08","2024-04-10","2024-05-15"])
    self.assertEqual([x["target"] for x in cases],["2024-03","2024-03","2024-04"])
    self.assertEqual(cases[0]["cutoff"],"2024-04-01")
    self.assertEqual(cases[1]["cutoff"],"2024-04-03")
    self.assertFalse(skips)

 def test_windows_keep_2026_out_of_pre_2026(self):
    def record(target):
        return {"target":target,
             "actual":{"cpi":.25,"core":.30},
             "predictions":{k:{
               "baseline":.2,"macro_only":.24,"regime_adjusted":.25,
               "calendar_macro_only":None,"calendar_regime_adjusted":None,
             } for k in ("cpi","core")}}
    x=m.windows({"cases":[record("2019-03"),record("2024-05"),record("2026-06")]})
    self.assertEqual(x["2018_2020"]["cases"],1)
    self.assertEqual(x["2023_2025"]["cases"],1)
    self.assertEqual(x["2026"]["cases"],1)
    self.assertEqual(x["2026"]["targets"]["cpi"]["scores"]["baseline"]["n"],1)
    self.assertEqual(x["2026"]["targets"]["cpi"]["scores"]["macro_only"]["n"],1)
    self.assertFalse(x["2026"]["targets"]["cpi"]["matched"]["macro_only"]["eligibleForPromotion"])

if __name__=="__main__":unittest.main()
