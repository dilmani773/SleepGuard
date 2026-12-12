"""FINAL evaluation of the device model (M1-device, "device" in cv_device.py). Run ONCE.

Chosen by the fixed rule in cv_device.py on cross-validation only (SHHS train + val), with its
referral cutoff (12.5) also chosen there. The model is already trained on those 428 nights by
`cv_device.py --train-final`; this script only loads it. The test sets were used before for M1 and
M1-robust, but never for any choice about this model.

Tests on the SHHS test split and MESA: clean, the device-like noise measured on our prototype,
and the same cheap-sensor conditions and seeds as robustness.py, so the numbers compare directly.

    python scripts/final_eval_device.py --confirm

Round 2: a model chosen by cv_device.py --profile, tested with the prototype's recorded noise too:
    python scripts/final_eval_device.py --model ../data/models/m1_device2 --tag device2 --profile ../data/bench/device_noise.npz --confirm
Note for the paper: the sealed test sets have now been used for several models (M1, M1-robust,
M1-device, ...). No model choice was made from them, but the numbers should be read with that in mind.
"""
import argparse
import json
import time
from pathlib import Path

import numpy as np

from sleepguard_ml.augment import combo, device_like, drop, empirical_device, load_device_profile, perturb, smooth
from sleepguard_ml.io import load_parquet
from sleepguard_ml.m1 import M1Model, analyze_m1
from sleepguard_ml.metrics import ahi_agreement, bootstrap_ci, screening, severity_metrics

# same order and functions as robustness.py (seed = 1000 * condition index + night index)
CONDITIONS = {
    "clean (reference)":        lambda s, h, r: (s, h),
    "raw noise SD 1% (worst)":  lambda s, h, r: (s + r.normal(0, 1, len(s)), h + r.normal(0, 2, len(h))),
    "noise SD 1% + 4 s avg":    lambda s, h, r: (smooth(s + r.normal(0, 1, len(s)), 4), smooth(h + r.normal(0, 2, len(h)), 4)),
    "noise SD 2% + 4 s avg":    lambda s, h, r: (smooth(s + r.normal(0, 2, len(s)), 4), smooth(h + r.normal(0, 4, len(h)), 4)),
    "bias -2%":                 lambda s, h, r: (s - 2, h),
    "bias +2%":                 lambda s, h, r: (s + 2, h),
    "dropouts 5%":              lambda s, h, r: drop(s, h, 0.05, r),
    "dropouts 15%":             lambda s, h, r: drop(s, h, 0.15, r),
    "4 s averaging":            lambda s, h, r: (smooth(s, 4), smooth(h, 4)),
    "realistic MAX30102 combo": combo,
    "OUR DEVICE (measured)":    device_like,
}

p = argparse.ArgumentParser()
p.add_argument("--shhs", default="../data/sgr/shhs")
p.add_argument("--mesa", default="../data/sgr/mesa")
p.add_argument("--split", default="../data/splits/shhs_split.json")
p.add_argument("--results", default="../data/results")
p.add_argument("--model", default="../data/models/m1_device")
p.add_argument("--tag", default="device", help="results go to final_eval_<tag>.json")
p.add_argument("--profile", help="device noise profile (.npz): adds the recorded-noise condition")
p.add_argument("--confirm", action="store_true")
p.add_argument("--force", action="store_true")
a = p.parse_args()

if a.profile:
    CONDITIONS["OUR DEVICE (recorded noise)"] = empirical_device(load_device_profile(a.profile))
out = Path(a.results) / f"final_eval_{a.tag}.json"
out.parent.mkdir(parents=True, exist_ok=True)
if not a.confirm:
    raise SystemExit("This uses the sealed test sets. Run again with --confirm.")
if out.exists() and not a.force:
    raise SystemExit(f"{out} already exists. The final evaluation is done once only.")


def load(folder):
    return [r for r in (load_parquet(f) for f in sorted(Path(folder).glob("*.parquet")))
            if r.labels is not None and r.labels.ahi is not None]


t0 = time.time()
split = json.loads(Path(a.split).read_text())
shhs = {r.recording_id: r for r in load(a.shhs)}
tests = {"shhs_test": [shhs[i] for i in split["test"] if i in shhs], "mesa_external": load(a.mesa)}
print(" | ".join(f"{k}: {len(v)}" for k, v in tests.items()))

m = M1Model.load(a.model)
REFER_CUTOFF = m.refer_cutoff
print(f"loaded {a.model}: version {m.version}, refer_cutoff {REFER_CUTOFF:g}")


def s15(t, q):
    return screening(t, q, 15)["sensitivity"]


def sp15(t, q):
    return screening(t, q, 15)["specificity"]


report = {"model": f"M1-device ({m.version})", "refer_cutoff": REFER_CUTOFF, "sets": {}}
for sname, recs in tests.items():
    ahi = np.array([r.labels.ahi for r in recs])
    t = ahi >= 15
    print(f"\n== {sname}: {len(recs)} nights")
    print(f"{'condition':<28}{'MAE':>6}{'ICC':>6}{'kappa':>7}{'sens15':>8}{'spec15':>8}{'refer_sens':>12}{'refer_spec':>12}")
    report["sets"][sname] = {}
    for ci, (cname, fn) in enumerate(CONDITIONS.items()):
        q = np.array([analyze_m1(recs[k] if ci == 0 else perturb(recs[k], fn, 1000 * ci + k), m).ahi_est or 0.0
                      for k in range(len(recs))])
        ag, sv, sc = ahi_agreement(ahi, q), severity_metrics(ahi, q), screening(ahi, q, 15)
        ref = q >= REFER_CUTOFF
        row = {"ahi": ag, "kappa": sv["kappa_linear"], "accuracy4": sv["accuracy"], "screen_15": sc,
               "screen_30": screening(ahi, q, 30),
               "refer_sens": float(ref[t].mean()), "refer_spec": float((~ref[~t]).mean())}
        if ci == 0:
            row["sens15_ci"], row["spec15_ci"] = bootstrap_ci(s15, ahi, q), bootstrap_ci(sp15, ahi, q)
        report["sets"][sname][cname] = row
        print(f"{cname:<28}{ag['mae']:6.1f}{ag['icc']:6.2f}{sv['kappa_linear']:7.2f}{sc['sensitivity']:8.2f}"
              f"{sc['specificity']:8.2f}{row['refer_sens']:12.2f}{row['refer_spec']:12.2f}")

out.write_text(json.dumps(report, indent=2))
print(f"\nsaved {out}  ({time.time() - t0:.0f} s)")
