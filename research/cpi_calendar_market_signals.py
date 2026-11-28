#!/usr/bin/env python3
"""Calendar-aligned *as-of* market shocks for CPI forecast month.

Why: the original macro benchmark used rolling 4-week / 20-trading-day
changes around the cutoff, not necessarily the actual CPI reference month.
For a CPI announcement in April we should compare observable March vs
February gasoline/oil/USD prices, not arbitrary recent windows that include
early April. ALFRED vintage guarantees observations were known on cutoff.

Use both a minimum number of observations and calendar coverage; do not fill
missing weeks with future-known realized values. These are market signals,
NOT an exact mapping to monthly BLS consumer quote or seasonal factors.
"""
from __future__ import annotations
from datetime import date
from collections import defaultdict
import math
import statistics

MONTHLY_SIGNALS={
    "retail_gasoline_change":("gas",3,15),
    "brent_price_change":("oil",12,16),
    "usd_broad_change":("dollar",12,16),
}
OTHER_ALIGNED=("weekly_claims_change","ppi_latest_change",
               "producer_commodity_change","private_wages_latest_change")

def finite(v):
    return isinstance(v,(int,float)) and math.isfinite(v)

def previous_month(yyyymm):
    year,mo=map(int,yyyymm.split("-"))
    return f"{year-1:04d}-12" if mo==1 else f"{year:04d}-{mo-1:02d}"

def summary_month(history,period,cutoff,min_count,min_span):
    """Observed timestamps must predate cutoff AND belong to target month."""
    selected=[]
    for key,val in history.items():
        try:
            dt=date.fromisoformat(key)
        except (TypeError,ValueError):
            continue
        if key[:7]!=period or key>cutoff or not finite(val) or val<=0:continue
        selected.append((dt,val))
    if len(selected)<min_count:
        return None
    selected.sort()
    span=(selected[-1][0]-selected[0][0]).days
    if span<min_span:
        return None
    return {"mean":statistics.mean(v for _,v in selected),
            "count":len(selected),
            "first":selected[0][0].isoformat(),
            "last":selected[-1][0].isoformat(),
            "daySpan":span}

def calendar_signals(snapshot,target_month,cutoff,base):
    if len(target_month)!=7 or target_month[4]!="-":
        raise ValueError("Invalid target month")
    if not cutoff>target_month+"-01":
        raise ValueError("Cutoff must follow start of CPI target month")
    result={}
    coverage={}
    missing=[]
    prior=previous_month(target_month)
    for name,(source,min_count,min_span) in MONTHLY_SIGNALS.items():
        series=snapshot.get(source,{})
        old=summary_month(series,prior,cutoff,min_count,min_span)
        new=summary_month(series,target_month,cutoff,min_count,min_span)
        if not old or not new:
            missing.append(f"{name}: unavailable {prior} or {target_month} monthly observation coverage")
            continue
        result[name]=100*(new["mean"]/old["mean"]-1)
        coverage[name]={"comparisonMonths":[prior,target_month],
                        "previous":old,"target":new,
                        "marketSource":source,
                        "measure":"percent change of actually published monthly mean"}
    for key in OTHER_ALIGNED:
        if not finite(base.get(key)):
            missing.append(f"{key}: unavailable at forecast cutoff")
        else:result[key]=base[key]
    if missing:
        return {"valid":False,"features":None,"missing":missing,"marketCoverage":coverage}
    return {"valid":True,"features":result,"missing":[],"marketCoverage":coverage}
