#!/usr/bin/env python3
"""Audit a previously archived hypothetical CPI nowcast against later BLS news.

Research principle: the frozen forecast and first BLS prints are stored in
SEPARATE files. The audit sees both, but the model-building script never
opens the actual outcome. Distinguish hitting 0.1pp rounded press release
from improving unrounded errors over a before-news simple baseline.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
import json
import math
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
FORECAST=ROOT/"research/data/cpi_2025_09_frozen_alFRED_asof_2025_09_30.json"
FIRST_PRINT=ROOT/"research/data/cpi_2025_09_bls_first_print_2025_10_24.json"

def rounded_print(value):
    return float(Decimal(str(value)).quantize(Decimal("0.1"),rounding=ROUND_HALF_UP))

def compare_month(frozen, print_):
    asof=frozen["forecastAsOf"]
    official_date=print_["releasedOn"]
    target=frozen["forecastTarget"]
    if frozen["status"]!="frozen_original_alFRED_asof_reconstructed_2026":
        raise ValueError("Forecast record not tagged as archival reconstructed as-of")
    if print_["type"]!="official_initial_BLS_prints_AFTER_frozen_date":
        raise ValueError("Official print must be a separate after-release document")
    if print_["referenceMonth"]!=target:
        raise ValueError("Cannot compare different CPI reference months")
    if not asof<official_date:
        raise ValueError("FORECAST FREEZE must precede BLS print")
    if frozen["weights"]["publishedOn"]>asof:
        raise ValueError("BLS weights not yet public on prediction day")
    forecasts=frozen["forecastMoMSA"]
    official=print_["published"]
    w=frozen["weights"]
    if abs(sum(w[k] for k in ("food","energy","core"))-100)>0.01:
        raise ValueError("Missing published CPI expenditure partition")
    results={}
    for name in ("headline","core","food","energy"):
        estimate=forecasts[name]
        actual=official[name]
        if not (isinstance(estimate,(int,float)) and isinstance(actual,(int,float))
                and math.isfinite(estimate) and math.isfinite(actual)):
            raise ValueError("Missing or invalid model/actual value")
        error=estimate-actual
        results[name]={
            "modelPredictedMoMPct":estimate,
            "firstBlsPublishedMoMPct":actual,
            "signedErrorPp":round(error,5),
            "absoluteErrorPp":round(abs(error),5),
            "predictedRoundedToBlsPrecision":rounded_print(estimate),
            "exactOneDecimalPublishedPrintMatch":rounded_print(estimate)==actual,
        }
    baselines={}
    for target in ("headline","core"):
        val=frozen["previousThreeMonthBaselineMoMSA"][target]
        actual=official[target]
        baselines[target]={
            "baselineMoMPct":val,
            "baselineAbsoluteErrorPp":round(abs(val-actual),5),
            "modelAbsoluteErrorPp":results[target]["absoluteErrorPp"],
            "modelImprovementVs3MonthBaselinePp":round(abs(val-actual)-
                results[target]["absoluteErrorPp"],5),
            "baselineBlsPrintedTenthHit":rounded_print(val)==actual,
        }
    signed_component_errors={
        name:round(w[name]/100*(forecasts[name]-official[name]),5)
        for name in ("food","energy","core")
    }
    actual_component_approx=sum(w[k]/100*official[k] for k in ("food","energy","core"))
    forecast_component_approx=sum(w[k]/100*forecasts[k] for k in ("food","energy","core"))
    diff=forecast_component_approx-actual_component_approx
    actual_aggregation_gap=official["headline"]-actual_component_approx
    # The model is based on rounded forecast components, so tolerate their
    # 5-decimal precision but refuse illogical non-reconciliation.
    if abs(forecasts["headline"]-forecast_component_approx)>0.00002:
        raise ValueError("Headline not derived from archived components")
    if abs(sum(signed_component_errors.values())-diff)>0.00002:
        raise AssertionError("Miscomputed component error contributions")
    return {
      "schemaVersion":1,
      "result":"BLIND_ASOF_RECONSTRUCTION_AUDITED_POST_RELEASE",
      "dateFrozenHypothetically":asof,
      "dateActuallyReconstructed":frozen["forecastReconstructedOn"],
      "modelDesignSelectedRetrospectively":True,
      "blsPublishedOn":official_date,
      "forecastMonth":target,
      "modelOriginalArtifact":frozen["originalArtifactUrl"],
      "sourceVintageFingerprint":frozen["inputVintageFingerprintSha256"],
      "officialBlsFirstPrint":print_["officialSource"],
      "metrics":results,
      "comparisonToSimpleBaseline":baselines,
      "componentAttribution":{
        "weightedSignedForecastErrorsPp":signed_component_errors,
        "sumWeightedComponentPredictionErrorPp":round(diff,5),
        "fiveGroupApproximationOfOfficialRoundedComponentsPp":round(actual_component_approx,5),
        "firstOfficialHeadlineMinusFiveGroupApproximationPp":round(actual_aggregation_gap,5),
        "explanation":"This diagnostic mixes known one-decimal category BLS release prints with pre-release model component estimates. Error cancellation cannot demonstrate high predictive skill."
      },
      "overallVerdict":{
        "headlinePrintedTenthHit":results["headline"]["exactOneDecimalPublishedPrintMatch"],
        "corePrintedTenthHit":results["core"]["exactOneDecimalPublishedPrintMatch"],
        "headlineBeatsThreeMonthBaseline":baselines["headline"]["modelImprovementVs3MonthBaselinePp"]>0,
        "coreBeatsThreeMonthBaseline":baselines["core"]["modelImprovementVs3MonthBaselinePp"]>0,
        "modelValidated":False,
        "whyNotValidated":"One retrospectively reconstructed month, core print mismatch, energy miss and component error offsetting, baseline headline also printed the same 0.3%",
        "approvedForProduction":False,
      },
      "generatedAuditAt":datetime.now(timezone.utc).isoformat(),
      "limitations":[
        "Official BLS category MoM values are rounded to 0.1pp, so numeric signed errors are differences to printed figures, not exact underlying unrounded print errors.",
        "Frozen inputs genuinely use ALFRED as it existed in 2025-09-30 but the model was specified retrospectively in 2026: not a historical live real-money forecast.",
        "An exact 0.1pp print match can be accidental when food/core prediction overshoots cancel energy undershoots.",
        "BLS seasonally adjusted national CPI is not exactly a fixed 3-category weighted sum; official rounded category aggregation gap is reported separately.",
        "Independent out-of-sample multi-release validation and archived contemporary market consensus are not yet established."
      ]
    }

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--frozen",default=str(FORECAST))
    p.add_argument("--actual",default=str(FIRST_PRINT))
    p.add_argument("--output",default="data/cpi-2025-09-blind-after-release-audit.json")
    args=p.parse_args()
    doc=compare_month(json.loads(Path(args.frozen).read_text(encoding="utf8")),
                      json.loads(Path(args.actual).read_text(encoding="utf8")))
    path=Path(args.output)
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print(json.dumps({"month":doc["forecastMonth"],"metrics":doc["metrics"],
           "baseline":doc["comparisonToSimpleBaseline"],
           "verdict":doc["overallVerdict"]},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
