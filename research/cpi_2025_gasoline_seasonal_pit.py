#!/usr/bin/env python3
"""Sep 2025 CPI gasoline: reconstruct seasonal *relative* factor known Sep 30.

Do NOT borrow the actual Sep-2025 CPI gasoline index or adjust the previously
frozen model using information published Oct-24-2025.

BLS January-2025 seasonality coefficients (and revised 2024 SA index history)
were available to the public before September 2025. Approximate their effect
on September gasoline relative by comparing Aug->Sep 2024 original unadjusted
and 2025-vintage adjusted BLS gasoline index ratios.

  Seasonal-multiplier approx =
     (CPI_GAS_SA_Sep2024/CPI_GAS_SA_Aug2024) /
     (CPI_GAS_NSA_Sep2024/CPI_GAS_NSA_Aug2024)

  Sept2025 SA-gasoline proxy =
      (1 + observed_EIA_retail_mean_Sept_vs_Aug / 100) *
      Seasonal-multiplier - 1

This is only a candidate upstream gasoline predictor. BLS's gasoline price
sampling, intervention adjustments and seasonal factors are more granular
than EIA's nationwide weekly retail gasoline average. An exact official
seasonal adjustment match is NOT claimed.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import json, math, os
from pathlib import Path

from cpi_backtest import Fred

CUTOFF="2025-09-30"
REFERENCE_MONTH="2024-09"
LATEST_ALLOWED_GASOLINE_CPI_MONTH="2025-08"
STORED_FROZEN=Path(__file__).parent/"data/cpi_2025_09_frozen_alFRED_asof_2025_09_30.json"
BLS_SA="CUSR0000SETB01"
BLS_NSA="CUUR0000SETB01"

def gasoline_seasonality_from_asof(sa,nsa,frozen):
    if frozen.get("forecastAsOf")!=CUTOFF or frozen.get("forecastTarget")!="2025-09":
        raise ValueError("Frozen scenario mismatch")
    prev="2024-08-01";current="2024-09-01"
    if any(m not in s for m in (prev,current) for s in (sa,nsa)):
        raise ValueError("2024 historical gasoline seasonal indices unavailable at cutoff")
    if any(not math.isfinite(s[m]) or s[m]<=0 for m in (prev,current) for s in (sa,nsa)):
        raise ValueError("Invalid BLS CPI gasoline seasonal data")
    # No future month CPI gasoline values can enter adjustment computation.
    if "2025-09-01" in sa or "2025-09-01" in nsa:
        raise ValueError("Unreleased 2025-09 CPI gasoline quote leaked!")
    sa_relative=sa[current]/sa[prev]
    nsa_relative=nsa[current]/nsa[prev]
    seasonal_multiplier=sa_relative/nsa_relative
    if not .7<seasonal_multiplier<1.3:
        raise ValueError("Implausible seasonal adjustment multiplier")
    raw=frozen.get("marketFeatures",frozen.get("macroeconomicFeatures",{})).get("gas_target")
    if raw is None or not math.isfinite(raw):
        raise ValueError("No EIA retail gasoline price growth in pre-release freeze")
    adjusted=(1+raw/100)*seasonal_multiplier
    return {
       "status":"2025-09-30_realtime_input_preliminary_seasonality_candidate",
       "referenceMonth":"2025-09","freezeDate":CUTOFF,
       "historicalSeasonalRatioReference":"2024-08_to_2024-09",
       "source":"ALFRED initial observable BLS CPI gasoline SA + NSA vintages at 2025-09-30",
       "sourceSA":BLS_SA,"sourceNSA":BLS_NSA,
       "historicalAdjustedRelative":sa_relative,
       "historicalUnadjustedRelative":nsa_relative,
       "historicalRelativeSeasonalMultiplier":seasonal_multiplier,
       "independentlyObservedEiaRetailGasolineMoMPct":raw,
       "suggestedGasolineCpiSeasonallyAdjustedMoMPct":(adjusted-1)*100,
       "modelSelectionUsesAfterReleaseInformation":True,
       "usedOctober2025BlsGasolineResult":False,
       "limitations":[
         "Hypothesis triggered by ex-post September 2025 energy miss; cannot claim a fresh untouched 2025 evaluation.",
         "EIA weekly gasoline price average is not exactly BLS sampled gasoline unadjusted CPI change.",
         "BLS forward seasonal factors may be published separately; the revised as-of-Sep2025 historic index ratio is a proxy, not a verbatim 2025 factor table.",
         "Do not change the frozen Sep 2025 ECONINTEL prediction or production without new out-of-sample evidence."
       ]
    }

def run(key,cache,frozen):
    client=Fred(key,cache)
    asof=CUTOFF
    begin="2024-07-01"
    sa=client.observations(BLS_SA,asof,begin)
    nsa=client.observations(BLS_NSA,asof,begin)
    return gasoline_seasonality_from_asof(sa,nsa,frozen)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cache",default=".cache/econintel-alfred")
    p.add_argument("--frozen",default=str(STORED_FROZEN))
    p.add_argument("--output",default="data/cpi-2025-09-gasoline-seasonal-known-before-news.json")
    args=p.parse_args()
    frozen=json.loads(Path(args.frozen).read_text(encoding="utf8"))
    out=run(os.getenv("FRED_API_KEY"),args.cache,frozen)
    out["reconstructedOn"]=datetime.now(timezone.utc).isoformat()
    path=Path(args.output);path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print(json.dumps({
       "EIArawRetailGasolineMoM":out["independentlyObservedEiaRetailGasolineMoMPct"],
       "historicalFactor":out["historicalRelativeSeasonalMultiplier"],
       "CPIgasolineSAcandidate":out["suggestedGasolineCpiSeasonallyAdjustedMoMPct"],
       "freeze":CUTOFF
    },indent=2))
if __name__=="__main__":main()
