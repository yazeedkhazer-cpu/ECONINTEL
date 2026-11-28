#!/usr/bin/env python3
"""Post-hoc interpretability: which upstream market factor HELPED CPI predictions?

Use the FROZEN historical macro event set created by cpi_macro_dynamic.py.
For each pre-release CPI target, recompute the pre-specified macro forecast
with exactly one upstream factor neutralized to the training-set mean.
All model coefficient and normalization training is limited to observations
whose CPI label was published BEFORE the target's as-of cutoff.

Comparison of leave-one-factor-out changes in 2026 forecast errors is a
DESCRIPTIVE ABLATION, NOT proof of causality, and does NOT validate using the
best-looking feature. Neither train nor ex-post label is leaked to the model.
"""
import argparse
from datetime import datetime,timezone
import json,math,statistics
from pathlib import Path
from cpi_macro_dynamic import FEATURES,forecast_one,is_number,TRAIN_MIN,HOLDOUT_START

def replace_feature_with_training_mean(prior,current,feature):
    if feature not in FEATURES:raise ValueError("Unknown upstream macro feature")
    if len(prior)<TRAIN_MIN:return None,None
    center=statistics.mean(row["features"][feature] for row in prior)
    modified=[{**row,"features":{**row["features"],feature:center}}
              for row in prior]
    return modified,{**current,feature:center}

def calculate(report):
    rows=report.get("cases") or []
    if report.get("status")!="unvalidated_macro_factor_research":
        raise ValueError("Expected original macro-first PIT cases")
    by_target={}
    for target in ("cpi","core"):
        outcomes=[]
        for case in rows:
            if case["target"]<HOLDOUT_START:continue
            prior=[r for r in rows if r["release"]<case["cutoff"]]
            if len(prior)<TRAIN_MIN:continue
            base=case["baseline"][target]
            original=forecast_one(prior,case["features"],target,base)
            actual=case["actual"][target]
            if not all(is_number(original.get(name)) for name in ("macro_only","regime_adjusted")):
                continue
            per_factor={}
            for key in FEATURES:
                cropped,neutral=replace_feature_with_training_mean(prior,case["features"],key)
                alt=forecast_one(cropped,neutral,target,base)
                per_factor[key]={
                    "noFactorMacroOnlyForecast":alt["macro_only"],
                    "noFactorRegimeAdjustedForecast":alt["regime_adjusted"],
                    "macroOnlyAbsoluteErrorChangePp":abs(alt["macro_only"]-actual)-abs(original["macro_only"]-actual),
                    "regimeAdjustedAbsoluteErrorChangePp":abs(alt["regime_adjusted"]-actual)-abs(original["regime_adjusted"]-actual),
                    "originalInput":case["features"][key],
                    "neutralizedAtKnownTrainingMean":neutral[key],
                }
            outcomes.append({"target":case["target"],"release":case["release"],"cutoff":case["cutoff"],
                             "trainingCount":len(prior),"actual":actual,"baseline":base,
                             "originalMacro":original,"factorAblations":per_factor})
        summary={}
        for feature in FEATURES:
            summary[feature]={}
            for type_,key in (("macro_only","macroOnlyAbsoluteErrorChangePp"),
                              ("regime_adjusted","regimeAdjustedAbsoluteErrorChangePp")):
                values=[r["factorAblations"][feature][key] for r in outcomes]
                summary[feature][type_]={
                   "n":len(values),
                   "meanErrorChangeWhenDroppedPp":round(statistics.mean(values),5) if values else None,
                   "monthsWhereFeatureHelped":sum(v>0 for v in values),
                   "monthsWhereFeatureHurt":sum(v<0 for v in values),
                   "interpretation":"Positive means excluding the factor worsens historical error, NOT causal effect",
                }
        by_target[target]={"n":len(outcomes),"summary":summary,"months":outcomes}
    return {
        "schemaVersion":1,"status":"retrospective_no_peek_macro_factor_ablation",
        "generatedAt":datetime.now(timezone.utc).isoformat(),
        "source":"data/cpi-macro-dynamic-replay.json",
        "testPeriod":">=2026-01, as selected before 2026 evaluation",
        "description":"Leave-one-market-feature-out, refit training-only dynamic CPI and Core CPI models",
        "targets":by_target,
        "warnings":[
          "These feature rankings are post-hoc explanatory diagnostics and cannot be used to select winning features on the same 2026 set",
          "Model is re-fit for each as-of cutoff and cannot use its own target CPI actual or future PPI/wage releases",
          "Correlated gasoline/oil and PPI factors may substitute for each other; ablation is not causal identification",
          "Do not deploy; require independent later release-window validation and exact official CPI news print check",
        ]
    }

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--input",default="data/cpi-macro-dynamic-replay.json")
    p.add_argument("--output",default="data/cpi-macro-factor-ablation.json")
    args=p.parse_args()
    d=json.loads(Path(args.input).read_text(encoding="utf8"))
    output=calculate(d)
    f=Path(args.output);f.parent.mkdir(parents=True,exist_ok=True)
    f.write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print(json.dumps({k:{"n":v["n"],"summary":v["summary"]}
         for k,v in output["targets"].items()},indent=2),flush=True)
    if min(v["n"] for v in output["targets"].values())<5:
        raise SystemExit("Insufficient held-out CPI events for factor attribution")
if __name__=="__main__":main()
