"""Seasonality may use 2024 gasoline SA/NSA CPI as known Sep 30 2025."""
import json,math,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research"))
import cpi_2025_gasoline_seasonal_pit as m

frozen=json.loads((Path(__file__).resolve().parents[1]/
 "research/data/cpi_2025_09_frozen_alFRED_asof_2025_09_30.json").read_text())

class TestGasolineSeasonality(unittest.TestCase):
 def test_known_2024_seasonal_relative_translates_observed_pump_change(self):
   # 2024 as-of vintages are synthetic here, NEVER actual values.
   sa={"2024-08-01":100,"2024-09-01":105}
   nsa={"2024-08-01":100,"2024-09-01":102}
   result=m.gasoline_seasonality_from_asof(sa,nsa,frozen)
   self.assertAlmostEqual(result["historicalRelativeSeasonalMultiplier"],105/102)
   self.assertAlmostEqual(result["suggestedGasolineCpiSeasonallyAdjustedMoMPct"],
       ((1+1.0566640063846888/100)*105/102-1)*100)
   self.assertFalse(result["usedOctober2025BlsGasolineResult"])
   self.assertTrue(result["modelSelectionUsesAfterReleaseInformation"])

 def test_october_first_release_future_index_never_enters_nowcast(self):
   sa={"2024-08-01":100,"2024-09-01":105,"2025-09-01":101}
   nsa={"2024-08-01":100,"2024-09-01":102}
   with self.assertRaisesRegex(ValueError,"leaked"):
     m.gasoline_seasonality_from_asof(sa,nsa,frozen)

 def test_missing_asof_quote_not_copied_from_today(self):
   sa={"2024-08-01":100}
   nsa={"2024-08-01":100,"2024-09-01":101}
   with self.assertRaisesRegex(ValueError,"unavailable"):
     m.gasoline_seasonality_from_asof(sa,nsa,frozen)

 def test_original_baseline_stays_unchanged_when_seasonality_added(self):
   sa={"2024-08-01":100,"2024-09-01":103}
   nsa={"2024-08-01":100,"2024-09-01":102}
   m.gasoline_seasonality_from_asof(sa,nsa,frozen)
   self.assertEqual(frozen["forecastMoMSA"]["headline"],.2885)
   self.assertEqual(frozen["forecastMoMSA"]["energy"],.56407)

if __name__=="__main__":unittest.main()
