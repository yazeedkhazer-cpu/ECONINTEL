#!/usr/bin/env python3
"""FORENSIC TIME MACHINE: What would ECONINTEL forecast on 2025-09-30?

A genuinely frozen-date CPI NOWCAST. No September 2025 CPI/food/energy/core
target series can enter training or prediction. All observations are reconstructed
from ALFRED *as they existed at 2025-09-30*, never using today's revision.

Forecast month: September 2025; release subsequently on October 24, 2025
(BLS shutdown delay, NOT known in September). No data after the freeze date.

Economic upstream drivers:
 - weekly EIA retail gasoline month vs prior month
 - Brent crude monthly spot change
 - dollar broad trade-weighted monthly change
 - weekly initial jobless claims trend
 - PREVIOUSLY PUBLISHED month CPI rent, OER, food, energy and core
 - PREVIOUSLY PUBLISHED PPI, commodity PPI, wages
The trailing prior CPI series are lag/cost pass-through variables, not the
sole forecast rule. Train 3 separate strict as-of REGRESSIONS and aggregate
food + energy + core with prepublished BLS 2024-12 CPI weights.

Training target observations (historical CPI up to Aug 2025) are the revised
values available *on Sep 30*, not necessarily each month's initial release.
This is valid for one hypothetical Sep 30 decision, but is NOT a strict
multi-date backtest and should never be mislabeled as one.

Run requires GitHub FRED_API_KEY secret, stored only in runner env.
"""
from __future__ import annotations

import argparse
from datetime import date,datetime,timezone
from pathlib import Path
import hashlib,json,math,os,statistics

from cpi_backtest import Fred, solve
from shelter_v2_pit import month,ix,rate
from cpi_calendar_market_signals import summary_month,previous_month

ASOF="2025-09-30"
TARGET="2025-09"
REF_MONTH="2025-08"
SOURCE={
 "headline":"CPIAUCSL",
 "core":"CPILFESL",
 "food":"CPIUFDSL",
 "energy":"CPIENGSL",
 "rent":"CUSR0000SEHA",
 "oer":"CUSR0000SEHC",
 "ppi":"PPIFIS",
 "ppi_commod":"PPIACO",
 "wages":"CES0500000003",
 "gas":"GASREGW",
 "brent":"DCOILBRENTEU",
 "dollar":"DTWEXBGS",
 "claims":"ICSA",
}
EXOGENOUS={
 "gas":(3,12),
 "brent":(10,14),
 "dollar":(10,14),
 "claims":(3,12),
}
REGRESSORS={
 "core":("core_prev","rent_prev","oer_prev","wages_prev",
         "ppi_prev","dollar_target","brent_target","claims_target"),
 "food":("food_prev","ppi_commod_prev","ppi_prev","wages_prev",
         "brent_target","dollar_target"),
 "energy":("energy_prev","gas_target","brent_target","season_sin","season_cos"),
}
RIDGE_ALPHA=20.0
TRAIN_FIRST="2022-01"
TRAIN_MIN=18
WEIGHTS_FILE=Path(__file__).parent/"data/cpi_annual_weights_pit.json"

def good(x):
 return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)

def monthly_prices(snap,key,period,cutoff):
 conf=EXOGENOUS[key]
 return summary_month(snap[key],period,cutoff,*conf)

def covariates(snap,target,cutoff):
 prev=previous_month(target)
 out={}
 for key in EXOGENOUS:
  a=monthly_prices(snap,key,prev,cutoff)
  b=monthly_prices(snap,key,target,cutoff)
  if a is None or b is None or not a["mean"]>0:
   raise ValueError(f"{key}: insufficient real-time monthly quote coverage {prev}/{target}")
  out[key+"_target"]=100*(b["mean"]/a["mean"]-1)
  out[key+"_coverage"]={"prior":a,"month":b}
 for key in ("core","food","energy","rent","oer","wages","ppi","ppi_commod"):
  x=rate(snap[key],prev+"-01")
  if not good(x):
   raise ValueError(f"{key}: prior published monthly inflation not available {prev}")
  out[key+"_prev"]=x
 mm=int(target[-2:])
 out["season_sin"]=math.sin(2*math.pi*mm/12.0)
 out["season_cos"]=math.cos(2*math.pi*mm/12.0)
 return out

def ridge(training,values,cols,alpha=RIDGE_ALPHA):
 if len(training)<TRAIN_MIN:
  raise ValueError(f"Not enough training pairs: {len(training)}")
 means={k:statistics.mean(x[0][k] for x in training) for k in cols}
 stds={k:max(statistics.pstdev(x[0][k] for x in training),1e-6) for k in cols}
 def vec(d):
  return [1.0]+[(d[k]-means[k])/stds[k] for k in cols]
 x=[vec(f) for f,y in training]; y=[y for f,y in training]
 size=len(cols)+1
 mat=[[sum(z[i]*z[j] for z in x)+(alpha if i==j and i>0 else 0.0)
      for j in range(size)] for i in range(size)]
 rhs=[sum(z[i]*obs for z,obs in zip(x,y)) for i in range(size)]
 coefs=solve(mat,rhs)
 if coefs is None:raise ValueError("Singular CPI regression")
 pred=sum(a*b for a,b in zip(vec(values),coefs))
 return pred,{"n":len(training),"ridgeAlpha":alpha,
              "columns":list(cols),"coefficients":coefs,
              "trainMean":means,"trainStd":stds}

def predict(snap,weights,asof=ASOF,target=TARGET):
 if asof!=ASOF or target!=TARGET:
  raise ValueError("Freeze target and date immutable; new study requires separate version")
 for name in ("headline","core","food","energy"):
  observed=snap[name]
  if not observed or max(observed)!=REF_MONTH+"-01":
   raise ValueError(f"{name} has wrong latest published month; September CPI leakage!")
  if TARGET+"-01" in observed:
   raise ValueError("CRITICAL: target CPI label leaked to pre-news snapshot")
 training={name:[] for name in REGRESSORS}
 skipped=[]
 start=ix(TRAIN_FIRST+"-01");end=ix(REF_MONTH+"-01")
 for j in range(start,end+1):
  period=month(j)[:7]
  try:
   x=covariates(snap,period,asof)
   for name in REGRESSORS:
    y=rate(snap[name],period+"-01")
    if not good(y):raise ValueError(name+" label not available")
   for name in REGRESSORS:
    training[name].append((x,rate(snap[name],period+"-01")))
  except (ValueError,KeyError) as e:
   skipped.append({"month":period,"reason":str(e)})
 x=covariates(snap,TARGET,asof)
 raw,meta={},{}
 for name,cols in REGRESSORS.items():
  raw[name],meta[name]=ridge(training[name],x,cols)
 w=dict(weights)
 for k in ("food","energy","goods","shelter","other"):
  if k not in w or not good(w[k]) or w[k]<=0:raise ValueError("Weight error "+k)
 if w["publishedOn"]>asof:
  raise ValueError("Future CPI weights leaked")
 core_weight=w["goods"]+w["shelter"]+w["other"]
 total=w["food"]+w["energy"]+core_weight
 if not 99.9<total<100.1:raise ValueError("BLS basket weights don't sum 100")
 result=(
   w["food"]/total*raw["food"]+
   w["energy"]/total*raw["energy"]+
   core_weight/total*raw["core"]
 )
 no_latest={k:v for k,v in x.items() if not k.endswith("_coverage")}
 return {
  "schemaVersion":1,"status":"hypothetical_pre_release_frozen_asof",
  "timeMachineAsOf":asof,"referenceMonth":target,
  "lastPublishedCpiMonth":REF_MONTH,
  "model":"macro causes -> core, food and energy -> BLS-published prior-year relative-importance approximate CPI",
  "usedOnlyAlfredSep30Vintages":True,
  "fullNationalBlsReconstruction":False,
  "reportReleaseDateKnownAtFreeze":False,
  "forecast":{
    "headlineMoM":round(result,5),
    "coreMoM":round(raw["core"],5),
    "foodMoM":round(raw["food"],5),
    "energyMoM":round(raw["energy"],5),
    "headlineComponentContributionsPp":{
      "food":round(w["food"]/total*raw["food"],5),
      "energy":round(w["energy"]/total*raw["energy"],5),
      "core":round(core_weight/total*raw["core"],5),
    },
    "baselineLast3Months":{
      k:round(statistics.mean(rate(snap[k],month(ix(REF_MONTH+"-01")-j)) for j in range(3)),5)
      for k in ("headline","core")
    }
  },
  "fixedWeights":{"reference":w["referenceMonth"],"publishedAt":w["publishedOn"],
                  "food":w["food"],"energy":w["energy"],"core":core_weight},
  "macroeconomicFeatures":no_latest,
  "sourceCoverage":{
    key:x[key+"_coverage"] for key in EXOGENOUS
  },
  "modelCoefficients":meta,
  "historyTrainingPairs":{k:len(v) for k,v in training.items()},
  "trainingSkipped":skipped,
  "releaseOutcomeIncluded":False,
  "limitations":[
   "Retrospective time machine using actual 2025-09-30 ALFRED vintages, not a 2025 archived forecast",
   "Regression coefficients and weight partitions are research assumptions, not BLS price quote equations",
   "ALFRED date-level availability does not guarantee exact intraday release time; same-day exogenous quotes excluded separately",
   "Historical labels are historical Sep-30-2025 vintages, not preserved as-of each earlier CPI release",
   "Small-sample Ridge may produce outlier predictions; compare monthly first-release actual only after forecast frozen",
   "Do NOT use October 24 CPI, October PPI/wages or September official CPI in September 30 forecast",
  ]
 }

def main():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument("--cache",default=".cache/econintel-alfred")
 p.add_argument("--output",default="data/cpi-september-2025-asof-2025-09-30-blind.json")
 a=p.parse_args()
 client=Fred(os.getenv("FRED_API_KEY"),a.cache)
 begin="2021-01-01"
 snap={k:client.observations(series,ASOF,begin) for k,series in SOURCE.items()}
 # ALFRED day precision is not quote time precision. Exclude observations
 # dated September 30 to avoid mistakenly incorporating later intraday data.
 for name in EXOGENOUS:
  snap[name]={k:v for k,v in snap[name].items() if k<ASOF}
 wbook=json.loads(WEIGHTS_FILE.read_text(encoding="utf8"))
 available=[w for w in wbook["weights"] if w["publishedOn"]<=ASOF]
 if not available:raise SystemExit("No BLS prepublished weights")
 weights=max(available,key=lambda w:w["publishedOn"])
 result=predict(snap,weights)
 result["inputVintageFingerprintSha256"]=hashlib.sha256(
  json.dumps(snap,sort_keys=True,separators=(",",":")).encode()).hexdigest()
 result["generatedAt"]=datetime.now(timezone.utc).isoformat()
 out=Path(a.output);out.parent.mkdir(parents=True,exist_ok=True)
 out.write_text(json.dumps(result,indent=2,ensure_ascii=False)+"\n",encoding="utf8")
 print(json.dumps({"asOf":ASOF,"target":TARGET,"forecast":result["forecast"],
   "training":result["historyTrainingPairs"],"skipped":len(result["trainingSkipped"]),
   "vintageFingerprint":result["inputVintageFingerprintSha256"]},indent=2))
if __name__=="__main__":main()
