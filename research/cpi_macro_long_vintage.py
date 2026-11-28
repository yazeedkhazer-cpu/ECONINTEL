#!/usr/bin/env python3
"""Expanded CPI macro market-factor walk-forward with true ALFRED release roster.

Pre-registration:
 - 2018-2025 all available CPI releases in chronological expanding training
 - 2026 holdout never influences coefficients on its own/earlier forecasts
 - midpoint method set BEFORE evaluating expanded era: original rolling,
   calendar-aligned gas/oil/USD and simple 3m CPI benchmark.
 - No future-posted CPI months: dates derived solely from ALFRED cutoff.
 - 7 CALENDAR days before actual first CPI release; no intra-day assumptions.
 - Source unavailability creates exclusions, never interpolation from today.

Run on a research branch; do not promote merely because one era wins.
"""
from __future__ import annotations
import argparse
from datetime import date,datetime,timedelta,timezone
import json,os
from pathlib import Path
from cpi_backtest import Fred
from inflation_releases import release_calendar
from shelter_v2_pit import ix,month
from cpi_macro_dynamic import SOURCE,replay,paired_model_gate,mean_abs

def discover(client,start,end,lead=7,max_candidates=0):
    dates=release_calendar(client,10,start,end)
    if max_candidates:
        dates=dates[:max_candidates]
    accepted=[]
    skipped=[]
    for published in dates:
        cutoff=(date.fromisoformat(published)-timedelta(days=lead)).isoformat()
        begin=f"{int(cutoff[:4])-3:04d}-01-01"
        try:
            a=client.observations(SOURCE["cpi"],cutoff,begin)
            b=client.observations(SOURCE["core"],cutoff,begin)
            last=max(a,default="")
            if not last or max(b,default="")!=last:
                raise ValueError("Core/all-items CPI last available month not aligned")
            target=month(ix(last)+1)[:7]
            if not target<published[:7]:
                raise ValueError("CPI target must precede BLS release month")
            # Do NOT deduplicate pre-release calendar candidates here.
            # The FRED CPI release calendar sometimes has an earlier placeholder
            # date; the *later*, true first-vintage release must remain eligible.
            # replay() accepts only the first event actually publishing the label.
            accepted.append({"release":published,"cutoff":cutoff,"target":target})
            print("candidate:",target,"release:",published,"cutoff:",cutoff,flush=True)
        except (ValueError,KeyError,TypeError) as e:
            skipped.append({"release":published,"reason":str(e)})
    return accepted,skipped

def windows(report):
    rows=report.get("cases",[])
    periods=(
      ("2018_2020", "2018-01","2021-01"),
      ("2021_2022", "2021-01","2023-01"),
      ("2023_2025", "2023-01","2026-01"),
      ("2026", "2026-01","2027-01"),
    )
    method_keys=("baseline","macro_only","regime_adjusted",
                 "calendar_macro_only","calendar_regime_adjusted")
    results={}
    for name,start,end in periods:
        subset=[r for r in rows if start<=r["target"]<end]
        results[name]={
           "cases":len(subset),
           "targets":{target:{
              "scores":{m:mean_abs(subset,m,target) for m in method_keys},
              "matched":{m:paired_model_gate(subset,m,target) for m in method_keys if m!="baseline"},
           } for target in ("cpi","core")},
        }
    return results

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--start",default="2018-01-01")
    p.add_argument("--end",default="2026-11-28")
    p.add_argument("--lead",type=int,default=7)
    p.add_argument("--max-candidates",type=int,default=0)
    p.add_argument("--cache",default=".cache/econintel-alfred")
    p.add_argument("--output",default="data/cpi-macro-long-vintage-2018-2026.json")
    a=p.parse_args()
    if date.fromisoformat(a.end)>date.today() or a.start>a.end or a.lead<1:
        p.error("Invalid date window")
    client=Fred(os.getenv("FRED_API_KEY"),a.cache)
    events,excluded=discover(client,a.start,a.end,a.lead,a.max_candidates)
    study=replay(client,events)
    study["candidateRoster"]={
       "requested":[a.start,a.end],"leadDays":a.lead,
       "eventCandidates":len(events),"rosterSkipped":excluded,
    }
    study["timelineWindows"]=windows(study)
    study["comparabilityWarning"]="Historical growth of sample does not magically create validation; 2026 heldout still small and all coefficients are fit only to earlier published CPI labels"
    study["replayGeneratedAtUtc"]=datetime.now(timezone.utc).isoformat()
    output=Path(a.output);output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(study,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print(json.dumps({
       "cases":study["evaluated"],"2026":study["holdoutN"],
       "calendarAligned":study["calendarAlignedEventCount"],
       "timeline":{era:{"n":r["cases"],
          "headline":{k:v["MAE_pp"] if v else None for k,v in r["targets"]["cpi"]["scores"].items()},
          "core":{k:v["MAE_pp"] if v else None for k,v in r["targets"]["core"]["scores"].items()}}
          for era,r in study["timelineWindows"].items()},
    },indent=2),flush=True)
    if study["evaluated"]<30 or study["holdoutN"]<5:
        raise SystemExit("Not enough verified monthly CPI releases to measure the 2026 holdout")

if __name__=="__main__":main()
