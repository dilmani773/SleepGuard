"""Referral cutoff for M1-robust, chosen by cross-validation (test sets untouched).

The cutoff AHI 12 was chosen for M1. M1-robust predicts differently, so it needs its own.
Same 5 folds as cv_compare.py / cv_robust.py on SHHS train + val (428 nights), config "aug1".
Each held-out night is scored twice: clean, and "device-like" = the noise we measured on our
prototype in the rest test (SpO2 SD 0.65 %, pulse SD 8.6 bpm, rounded to whole numbers).

Choice rule (fixed BEFORE seeing results, same as for M1):
  the HIGHEST cutoff whose referral sensitivity for AHI >= 15 is at least 0.95 under the
  device-like condition (missing a patient costs more than an extra PSG).

    python scripts/cv_cutoff_robust.py                 # about 40-60 minutes
    python scripts/cv_cutoff_robust.py --write ../data/models/m1_robust
--write stores the chosen cutoff in that model's meta.json ("refer_cutoff"), so the backend uses it.
Writes ../data/results/cv_cutoff_robust.json and cv_cutoff_robust_predictions.csv
(the CSV has night IDs: keep it on this laptop, like the other prediction files).
"""
import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd

from sleepguard_ml.augment import perturb
from sleepguard_ml.io import load_parquet
from sleepguard_ml.m1 import analyze_m1, train_m1
from sleepguard_ml.metrics import to_severity

DEVICE_SPO2_SD, DEVICE_HR_SD = 0.65, 8.6  # rest test, 12 Dec 2026 (calibrated SpO2 from R)


def device_like(s, h, r):
    return np.round(s + r.normal(0, DEVICE_SPO2_SD, len(s))), np.round(h + r.normal(0, DEVICE_HR_SD, len(h)))


p = argparse.ArgumentParser()
p.add_argument("--data", default="../data/sgr/shhs")
p.add_argument("--split", default="../data/splits/shhs_split.json")
p.add_argument("--folds", type=int, default=5)
p.add_argument("--results", default="../data/results")
p.add_argument("--min-sens", type=float, default=0.95)
p.add_argument("--write", help="model folder whose meta.json gets the chosen refer_cutoff")
a = p.parse_args()

out = Path(a.results)
out.mkdir(parents=True, exist_ok=True)
pred_csv = out / "cv_cutoff_robust_predictions.csv"

split = json.loads(Path(a.split).read_text())
use = set(split["train"]) | set(split["val"])
recs = [r for r in (load_parquet(f) for f in sorted(Path(a.data).glob("*.parquet")))
        if r.recording_id in use and r.labels is not None and r.labels.ahi is not None]
ahi = np.array([r.labels.ahi for r in recs])
sev = np.array(to_severity(ahi))
rng = np.random.default_rng(7)  # same folds as cv_compare.py and cv_robust.py
fold = np.zeros(len(recs), int)
for s in np.unique(sev):
    idx = np.where(sev == s)[0]
    fold[idx[rng.permutation(len(idx))]] = np.arange(len(idx)) % a.folds
print(f"{len(recs)} nights, {a.folds} folds, test sets untouched")

if pred_csv.exists():  # resume: predictions are the slow part
    df = pd.read_csv(pred_csv)
    print(f"using saved predictions in {pred_csv} (delete it to recompute)")
else:
    t0 = time.time()
    clean, dev = np.zeros(len(recs)), np.zeros(len(recs))
    for k in range(a.folds):
        m = train_m1([recs[i] for i in range(len(recs)) if fold[i] != k], verbose=False, augment=1)
        for i in np.where(fold == k)[0]:
            clean[i] = analyze_m1(recs[i], m).ahi_est or 0.0
            dev[i] = analyze_m1(perturb(recs[i], device_like, 5000 + int(i)), m).ahi_est or 0.0
        print(f"  fold {k + 1}/{a.folds} ({time.time() - t0:.0f} s)")
    df = pd.DataFrame({"id": [r.recording_id for r in recs], "true_ahi": ahi,
                       "pred_clean": clean, "pred_device": dev}).round(2)
    df.to_csv(pred_csv, index=False)

t = df["true_ahi"].to_numpy() >= 15
rows = []
for c in np.arange(8, 30.5, 0.5):
    row = {"cutoff": float(c)}
    for cond in ("clean", "device"):
        ref = df[f"pred_{cond}"].to_numpy() >= c
        row[f"sens_{cond}"] = float(ref[t].mean())
        row[f"spec_{cond}"] = float((~ref[~t]).mean())
    rows.append(row)
tab = pd.DataFrame(rows)
print("\ncutoff  sens(clean) spec(clean)  sens(device) spec(device)")
for _, r in tab.iterrows():
    print(f"{r.cutoff:6.1f}  {r.sens_clean:11.2f} {r.spec_clean:11.2f}  {r.sens_device:12.2f} {r.spec_device:12.2f}")

ok = tab[tab["sens_device"] >= a.min_sens]
if ok.empty:
    raise SystemExit(f"no cutoff reaches sensitivity {a.min_sens} under device-like noise")
best = ok.iloc[-1]
if best.cutoff >= tab["cutoff"].max():
    print("\nWARNING: the rule picked the top of the range: under device-like noise the model over-predicts.")
if best.spec_device < 0.7:
    print("WARNING: device-like specificity is below 0.7. Send this output to the ML side before using it;"
          " the model may need retraining with the measured device noise.")
print(f"\nchoice rule -> cutoff {best.cutoff:g}: device-like sens {best.sens_device:.2f}, spec {best.spec_device:.2f}"
      f" (clean sens {best.sens_clean:.2f}, spec {best.spec_clean:.2f})")

(out / "cv_cutoff_robust.json").write_text(json.dumps({
    "rule": f"highest cutoff with device-like sensitivity >= {a.min_sens}",
    "device_noise": {"spo2_sd": DEVICE_SPO2_SD, "hr_sd": DEVICE_HR_SD},
    "chosen": best.to_dict(), "table": rows}, indent=2))
print(f"saved {out / 'cv_cutoff_robust.json'}")

if a.write:
    meta_path = Path(a.write) / "meta.json"
    meta = json.loads(meta_path.read_text())
    meta["refer_cutoff"] = float(best.cutoff)
    meta_path.write_text(json.dumps(meta, indent=2))
    print(f"wrote refer_cutoff = {best.cutoff:g} into {meta_path}")
