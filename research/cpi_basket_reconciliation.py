#!/usr/bin/env python3
"""ECONINTEL: can published CPI components reproduce the INITIAL headline print?

Accounting comes before prediction. At each historical CPI release:
  1. Get CPI annual relative-importance weights published before forecast cutoff.
  2. Obtain first ALFRED same-release-date all-items, core, food, energy,
     core goods, total services-less-energy-services, shelter.
  3. Approximate the *otherwise unobserved* ex-shelter core-services monthly
     growth via services minus shelter with the event-vintage weight shares.
  4. Reaggregate the five observed components and measure the EXACT residual
     against FIRST same-day aggregate headline and core index changes.
This is an ORACLE-input diagnostic: unlike a forecast, it uses the component
index numbers released on the CPI day only AFTER publication. Its purpose is
to quantify why 5-basket arithmetic is NOT an exact official CPI formula,
even when all the category actuals are known.

ALFRED publishes CPI values at limited index precision. Report both exact
MoM pp residual and same 0.1pp rounded index-derived print comparison; do NOT
misrepresent it as a direct audit of BLS printed release text.

Research-only. No model deployment, and no pre-release information leak.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
import json
import math
import os
from pathlib import Path
import statistics

from cpi_backtest import Fred
from shelter_v2_pit import ix,month,rate

ROOT=Path(__file__).resolve().parents[1]
WEIGHTS_PATH=ROOT/"research/data/cpi_annual_weights_pit.json"
SOURCES={
  "headline":"CPIAUCSL",
  "core":"CPILFESL",
  "food":"CPIUFDSL",
  "energy":"CPIENGSL",
  "goods":"CUSR0000SACL1E",
  "shelter":"CUSR0000SAH1",
  "services_less_energy":"CUSR0000SASLE",
}
GROUPS=("food","energy","goods","shelter","other")

def finite(x):
    return isinstance(x,(int,float)) and math.isfinite(x)

def source_weight_as_of(book,cutoff):
    eligible=[x for x in book["weights"] if x["publishedOn"]<=cutoff]
    if not eligible:
        raise ValueError("No published BLS weights by cutoff")
    w=max(eligible,key=lambda x:x["publishedOn"])
    if w["referenceMonth"]>cutoff[:7]:
        raise ValueError("Weight reference month after cutoff")
    for name in GROUPS:
        if not finite(w[name]) or w[name]<=0:
            raise ValueError("BLS basket weights missing/invalid")
    total=sum(w[k] for k in GROUPS)
    if not 99.9<total<100.1:
        raise ValueError("BLS basket partition sum not near 100")
    return w

def first_vintage_rates(client,release,target):
    prior=month(ix(target)-1)
    start=f"{date.fromisoformat(release).year-2:04d}-01-01"
    actual={}
    for name,series in SOURCES.items():
        history=client.observations(series,release,start)
        if max(history,default="")!=target or prior not in history:
            raise ValueError(f"{name} not available in first ALFRED release vintage")
        v=rate(history,target)
        if not finite(v):raise ValueError(f"{name} cannot compute first-vintage MoM")
        actual[name]=v
    return actual

def reconstruct(actual,w):
    # This is the structural approximation, not BLS index-level exact method.
    # Services less energy includes shelter. Using annual weights to strip
    # shelter from its parent does NOT reproduce BLS seasonal aggregation.
    group_service_weight=w["shelter"]+w["other"]
    other=(group_service_weight*actual["services_less_energy"] -
           w["shelter"]*actual["shelter"])/w["other"]
    growth={**{k:actual[k] for k in ("food","energy","goods","shelter")},
            "other":other}
    total=sum(w[k] for k in GROUPS)
    contributions={k:w[k]*growth[k]/total for k in GROUPS}
    approximate_headline=sum(contributions.values())
    core_total=w["goods"]+w["shelter"]+w["other"]
    approximate_core=(w["goods"]*growth["goods"]+
                      w["shelter"]*growth["shelter"]+
                      w["other"]*growth["other"])/core_total
    result={
      "fiveBasketApproxHeadline":approximate_headline,
      "threeCoreBasketApprox":approximate_core,
      "impliedOtherServicesMoM":other,
      "componentRates":growth,
      "componentContributionsPp":contributions,
      "originalHeadlineMoM":actual["headline"],
      "originalCoreMoM":actual["core"],
      "headlineReconstructionErrorPp":approximate_headline-actual["headline"],
      "coreReconstructionErrorPp":approximate_core-actual["core"],
      "theoreticalInterpretation":"Post-release bookkeeping gap under yearly weights and seasonally adjusted index approximations, NOT a pre-release forecast error",
    }
    return result

def study(client,events,book):
    rows,skips=[],[]
    for row in sorted(events,key=lambda x:x["release"]):
        try:
            cutoff=row["cutoff"];release=row["release"];target=row["target"]+"-01"
            if not cutoff<release:
                raise ValueError("Forecast cutoff must precede news release")
            weights=source_weight_as_of(book,cutoff)
            actual=first_vintage_rates(client,release,target)
            analysis=reconstruct(actual,weights)
            rows.append({
              "target":row["target"],"cutoff":cutoff,
              "release":release,"weightRef":weights["referenceMonth"],
              "weightPublishedOn":weights["publishedOn"],
              "firstReleaseRates":actual,**analysis,
            })
            print("BLS CPI five-basket official-print reconciliation:",
                  row["target"],flush=True)
        except (ValueError,KeyError,TypeError,ArithmeticError) as e:
            skips.append({"target":row.get("target"),"release":row.get("release"),
                          "reason":str(e)})
    def stats(key):
        errors=[r[key] for r in rows]
        if not errors:return None
        return {"n":len(errors),
                "maePp":round(statistics.mean(abs(x) for x in errors),5),
                "rmsePp":round(math.sqrt(statistics.mean(x*x for x in errors)),5),
                "maxAbsGapPp":round(max(map(abs,errors)),5),
                "gapOver0_05Pp":sum(abs(x)>0.05 for x in errors),
                "exactOneDecimalApproxHitCount":sum(
                    round(r["fiveBasketApproxHeadline" if key=="headlineReconstructionErrorPp"
                            else "threeCoreBasketApprox"],1)==
                    round(r["originalHeadlineMoM" if key=="headlineReconstructionErrorPp"
                            else "originalCoreMoM"],1) for r in rows)}
    return {
      "schemaVersion":1,"status":"accounting_reconstruction_diagnostic",
      "generatedAt":datetime.now(timezone.utc).isoformat(),
      "n":len(rows),"candidates":len(events),
      "headlineGap":stats("headlineReconstructionErrorPp"),
      "coreGap":stats("coreReconstructionErrorPp"),
      "rows":rows,"skipped":skips,
      "cautions":[
       "This is POST-RELEASE only: all components are the official release-day outcome",
       "Five annually weighted seasonally adjusted CPI components DO NOT equal the official BLS lower-level cost-weight and seasonal procedure",
       "No private item-area price quotes, exact basic-region CPI weights or BLS seasonal factors available",
       "Original ALFRED SA index levels may not match literal published BLS rounded news",
       "If reconstruction has a high gap, even perfect component predictions cannot exactly replicate official CPI using these five baskets",
       "Never read same-month category actuals when producing an ex-ante inflation prediction",
      ],
    }

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--events",default="data/shelter-hotel-streak-holdout.json")
    p.add_argument("--weights",default=str(WEIGHTS_PATH))
    p.add_argument("--cache",default=".cache/econintel-alfred")
    p.add_argument("--output",default="data/cpi-basket-reconstruction-gap.json")
    a=p.parse_args()
    event_data=json.loads(Path(a.events).read_text(encoding="utf8"))
    if event_data.get("status")!="evaluated_holdout":
        p.error("Expect strictly audited first-release event roster")
    book=json.loads(Path(a.weights).read_text(encoding="utf8"))
    result=study(Fred(os.getenv("FRED_API_KEY"),a.cache),event_data["cases"],book)
    output=Path(a.output);output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print(json.dumps({k:result[k] for k in ("n","candidates","headlineGap","coreGap")},
        indent=2),flush=True)
    if result["n"]<12:
        raise SystemExit("Insufficient months for useful CPI accounting-gap report")

if __name__=="__main__":
    main()
