"""CPI accounting-gap research cannot be confused with a before-news forecast."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research"))
import cpi_basket_reconciliation as a

WEIGHTS={"weights":[
 {"referenceMonth":"2023-12","publishedOn":"2024-01-11",
  "food":13.555,"energy":6.655,"goods":18.891,"shelter":36.191,"other":24.708},
 {"referenceMonth":"2024-12","publishedOn":"2025-01-15",
  "food":13.691,"energy":6.216,"goods":19.388,"shelter":35.483,"other":25.222}
]}
class Reader:
 def __init__(self):self.calls=[]
 def observations(self,code,when,start):
  self.calls.append((code,when))
  # Fake FIRST publication of Mar 2024 CPI at Apr 10, none at cutoff.
  if when=="2024-04-10":
   return {"2024-02-01":100.0,"2024-03-01":100.5}
  return {"2024-02-01":100.0}

class TestReconciliation(unittest.TestCase):
 def test_annual_weights_never_use_future(self):
  w=a.source_weight_as_of(WEIGHTS,"2024-04-03")
  self.assertEqual(w["referenceMonth"],"2023-12")
  self.assertEqual(a.source_weight_as_of(WEIGHTS,"2025-03-01")["referenceMonth"],"2024-12")
  with self.assertRaisesRegex(ValueError,"No published"):
   a.source_weight_as_of(WEIGHTS,"2023-12-30")

 def test_weights_and_components_reconcile_exactly_if_same_growth(self):
  w=a.source_weight_as_of(WEIGHTS,"2024-04-03")
  values=dict.fromkeys(a.SOURCES,0.3)
  x=a.reconstruct(values,w)
  self.assertAlmostEqual(x["fiveBasketApproxHeadline"],0.3,places=9)
  self.assertAlmostEqual(x["threeCoreBasketApprox"],0.3,places=9)
  self.assertAlmostEqual(x["headlineReconstructionErrorPp"],0,places=9)

 def test_divergent_actuals_create_a_real_visible_gap(self):
  w=a.source_weight_as_of(WEIGHTS,"2024-04-03")
  rates={"headline":.4,"core":.36,"food":.8,"energy":-2,
         "goods":.1,"shelter":.6,"services_less_energy":.3}
  x=a.reconstruct(rates,w)
  self.assertGreater(abs(x["headlineReconstructionErrorPp"]),.01)
  self.assertAlmostEqual(sum(x["componentContributionsPp"].values()),
                         x["fiveBasketApproxHeadline"])

 def test_only_same_day_initial_vintage_accepted(self):
  c=Reader()
  d=a.first_vintage_rates(c,"2024-04-10","2024-03-01")
  self.assertEqual(set(d),set(a.SOURCES))
  self.assertTrue(all(x>0 for x in d.values()))
  self.assertTrue(all(when=="2024-04-10" for _,when in c.calls))
  with self.assertRaisesRegex(ValueError,"first ALFRED release"):
   a.first_vintage_rates(Reader(),"2024-04-03","2024-03-01")

 def test_event_excludes_missing_and_out_of_order_releases(self):
  row={"target":"2024-03","cutoff":"2024-04-03","release":"2024-04-10"}
  r=a.study(Reader(),[row,dict(row,cutoff="2024-04-12")],WEIGHTS)
  self.assertEqual(r["n"],1)
  self.assertEqual(len(r["skipped"]),1)
  self.assertEqual(r["headlineGap"]["n"],1)
  self.assertEqual(r["coreGap"]["n"],1)
  self.assertEqual(r["status"],"accounting_reconstruction_diagnostic")

if __name__=="__main__":unittest.main()
