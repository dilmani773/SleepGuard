"""Which model works on OUR device?

Round 2 (12 Dec): give --profile (from device_noise_profile.py). The first round tested with plain
random noise, but the prototype's noise is smoother second to second; M1-device then failed in the
final test on the conditions that look like it ("noise + 4 s avg"). With --profile, every night is
also scored with the prototype's OWN recorded noise ("empirical"), two more candidates are trained
on that noise, and the choice rule uses the empirical condition. Predictions go to cv_device2_*.csv.
 5-fold CV on SHHS train + val (428 nights), test sets untouched.

Why: cv_cutoff_robust.py showed that M1-robust under-predicts AHI with the noise measured on the
prototype (rest test: calibrated SpO2 SD about 0.5 %, Maxim pulse SD 8.6 bpm): no cutoff reached
sensitivity 0.95. The pulse noise is far above what M1-robust was trained with (1 to 4 bpm).

Candidates (each trained with one noisy copy per night):
  robust        current M1-robust (cheap-sensor copies, pulse features kept)
  robust_nohr   same, without the pulse features
  device        copies that look like our prototype (augment.random_device), pulse kept
  device_nohr   device copies, without the pulse features

Each held-out night is scored clean and "device-like" (augment.device_like).

Choice rule (fixed BEFORE seeing results):
  1. keep candidates whose clean AUROC (AHI >= 15) is at most 0.02 below "robust";
  2. pick the highest device-like AUROC;
  3. cutoff = highest predicted AHI (grid 2 to 30, step 0.5) with device-like sensitivity >= 0.95.

    python scripts/cv_device.py                          # about 25 min per candidate, resumable
    python scripts/cv_device.py --train-final ../data/models/m1_device
--train-final trains the chosen candidate on all 428 nights and saves it with its cutoff.
Predictions with night IDs go to ../data/results/cv_device_<name>.csv: keep them on this laptop.
"""
import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

from sleepguard_ml.augment import device_like, empirical_device, load_device_profile, perturb, random_empirical
from sleepguard_ml.io import load_parquet
from sleepguard_ml.m1 import analyze_m1, train_m1
from sleepguard_ml.metrics import ahi_agreement, to_severity

HR_WIN = ["hr_mean", "hr_std", "hr_rise_max", "hr_rise_max_next", "hr_rise_max_prev"]
HR_NIGHT = ["hr_mean", "hr_std"]
CANDIDATES = {
    "robust": dict(augment=1),
    "robust_nohr": dict(augment=1, drop_window_cols=HR_WIN, drop_night_cols=HR_NIGHT),
    "device": dict(augment=1, augment_kind="device"),
    "device_nohr": dict(augment=1, augment_kind="device", drop_window_cols=HR_WIN, drop_night_cols=HR_NIGHT),
}
GRID = np.arange(2, 30.5, 0.5)

p = argparse.ArgumentParser()
p.add_argument("--data", default="../data/sgr/shhs")
p.add_argument("--split", default="../data/splits/shhs_split.json")
p.add_argument("--folds", type=int, default=5)
p.add_argument("--results", default="../data/results")
p.add_argument("--candidates", nargs="*", default=list(CANDIDATES))
p.add_argument("--min-sens", type=float, default=0.95)
p.add_argument("--train-final", help="train the chosen candidate on all nights and save it here")
p.add_argument("--profile", help="device noise profile (.npz); turns on round 2")
a = p.parse_args()

EVAL = {"device": device_like}
prefix = "cv_device"
if a.profile:
    prof = load_device_profile(a.profile)
    EVAL["emp"] = empirical_device(prof)
    CANDIDATES["empirical"] = dict(augment=1, augment_kind=random_empirical(prof))
    CANDIDATES["empirical_nohr"] = dict(augment=1, augment_kind=random_empirical(prof),
                                        drop_window_cols=HR_WIN, drop_night_cols=HR_NIGHT)
    prefix = "cv_device2"
    if a.candidates == ["robust", "robust_nohr", "device", "device_nohr"]:
        a.candidates = ["robust", "device", "empirical", "empirical_nohr"]
KEY = "emp" if a.profile else "device"  # the condition the rule uses

out = Path(a.results)
out.mkdir(parents=True, exist_ok=True)
split = json.loads(Path(a.split).read_text())
use = set(split["train"]) | set(split["val"])
recs = [r for r in (load_parquet(f) for f in sorted(Path(a.data).glob("*.parquet")))
        if r.recording_id in use and r.labels is not None and r.labels.ahi is not None]
ahi = np.array([r.labels.ahi for r in recs])
sev = np.array(to_severity(ahi))
rng = np.random.default_rng(7)  # same folds as cv_compare.py, cv_robust.py, cv_cutoff_robust.py
fold = np.zeros(len(recs), int)
for s in np.unique(sev):
    idx = np.where(sev == s)[0]
    fold[idx[rng.permutation(len(idx))]] = np.arange(len(idx)) % a.folds
t15 = ahi >= 15
print(f"{len(recs)} nights, {a.folds} folds, test sets untouched")

t0 = time.time()
summary = {}
for name in a.candidates:
    csv = out / f"{prefix}_{name}.csv"
    if csv.exists():
        df = pd.read_csv(csv)
        print(f"{name}: using saved predictions")
    else:
        preds = {c: np.zeros(len(recs)) for c in ["clean", *EVAL]}
        for k in range(a.folds):
            m = train_m1([recs[i] for i in range(len(recs)) if fold[i] != k], verbose=False, **CANDIDATES[name])
            for i in np.where(fold == k)[0]:
                preds["clean"][i] = analyze_m1(recs[i], m).ahi_est or 0.0
                for j, (c, fn) in enumerate(EVAL.items()):
                    preds[c][i] = analyze_m1(perturb(recs[i], fn, 5000 + 100000 * j + int(i)), m).ahi_est or 0.0
            print(f"  {name}: fold {k + 1}/{a.folds} ({time.time() - t0:.0f} s)")
        df = pd.DataFrame({"id": [r.recording_id for r in recs], "true_ahi": ahi,
                           **{f"pred_{c}": v for c, v in preds.items()}}).round(2)
        df.to_csv(csv, index=False)
    res = {}
    for cond in ("clean", *EVAL):
        q = df[f"pred_{cond}"].to_numpy()
        res[f"auc_{cond}"] = float(roc_auc_score(t15, q))
        res[f"mae_{cond}"] = float(ahi_agreement(ahi, q)["mae"])
    qd = df[f"pred_{KEY}"].to_numpy()
    ok = [c for c in GRID if (qd[t15] >= c).mean() >= a.min_sens]
    if ok:
        c = float(max(ok))
        res.update(cutoff=c, sens_device=float((qd[t15] >= c).mean()), spec_device=float((qd[~t15] < c).mean()))
        qc = df["pred_clean"].to_numpy()
        res.update(sens_clean=float((qc[t15] >= c).mean()), spec_clean=float((qc[~t15] < c).mean()))
    summary[name] = res

print(f"\n(rule condition: {KEY}; 'dev' columns below = {KEY})")
print(f"{'candidate':<16}{'AUC clean':>10}{'AUC dev':>9}{'MAE clean':>10}{'MAE dev':>9}"
      f"{'cutoff':>8}{'sens dev':>9}{'spec dev':>9}{'sens cl':>8}{'spec cl':>8}")
for n, r in summary.items():
    line = f"{n:<16}{r['auc_clean']:10.3f}{r[f'auc_{KEY}']:9.3f}{r['mae_clean']:10.1f}{r[f'mae_{KEY}']:9.1f}"
    line += (f"{r['cutoff']:8.1f}{r['sens_device']:9.2f}{r['spec_device']:9.2f}{r['sens_clean']:8.2f}{r['spec_clean']:8.2f}"
             if "cutoff" in r else "      no cutoff reaches the sensitivity")
    print(line)

chosen = None
if "robust" in summary:
    floor = summary["robust"]["auc_clean"] - 0.02
    keep = [n for n, r in summary.items() if r["auc_clean"] >= floor and "cutoff" in r]
    if keep:
        chosen = max(keep, key=lambda n: summary[n][f"auc_{KEY}"])
        print(f"\nchoice rule -> {chosen}, cutoff {summary[chosen]['cutoff']:g}")
        if summary[chosen]["spec_device"] < 0.7:
            print("WARNING: device-like specificity below 0.7 at that cutoff. Send this output before using it.")
    else:
        print("\nno candidate passes the rule; send this output to the ML side")
(out / f"{prefix}.json").write_text(json.dumps({"summary": summary, "chosen": chosen,
                                                "rule": __doc__.split("Choice rule")[1].split("python")[0]},
                                               indent=2))
print(f"saved {out / (prefix + '.json')}  ({time.time() - t0:.0f} s)")

if a.train_final and chosen:
    print(f"\ntraining {chosen} on all {len(recs)} nights ...")
    m = train_m1(recs, verbose=True, **CANDIDATES[chosen])
    m.refer_cutoff = summary[chosen]["cutoff"]
    m.save(a.train_final)
    print(f"saved {a.train_final} (version {m.version}, refer_cutoff {m.refer_cutoff:g})")
