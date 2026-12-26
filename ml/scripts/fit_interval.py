"""Fit the AHI prediction range for the chosen model, from cross-validation only.

Uses the out-of-fold predictions that cv_device.py saved (train + val nights, test sets untouched),
under the device-noise condition the model was chosen on ("emp" in round 2). Two scales are tried
(see sleepguard_ml/intervals.py): log(1 + AHI) and sqrt(AHI).

Rule, fixed before looking (CV only): pick the scale whose coverage by true severity is most even,
i.e. the smallest largest gap between a severity's coverage and the target level; if the two are
within 0.02 of each other, pick the one with the narrower median range.

    python scripts/fit_interval.py                                     # look
    python scripts/fit_interval.py --write ../data/models/m1_device2   # save the chosen one into meta.json

After --write, every result from that model has ahi_low / ahi_high, and the dashboard shows the range.
The coverage on the sealed test sets is reported by eval_subgroups.py (reporting only, no choices).
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sleepguard_ml.intervals import SCALES, ahi_range, fit_conformal, summary  # noqa: E402
from sleepguard_ml.metrics import SEVERITY_ORDER, to_severity  # noqa: E402

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("--cv", default="../data/results/cv_device2_empirical.csv", help="out-of-fold predictions from cv_device.py")
p.add_argument("--col", default="pred_emp", help="prediction column (the condition the model was chosen on)")
p.add_argument("--level", type=float, default=0.9)
p.add_argument("--cutoff", type=float, default=12.5, help="referral cutoff of the model")
p.add_argument("--write", help="model folder: save the chosen range into its meta.json")
a = p.parse_args()

df = pd.read_csv(a.cv)
if a.col not in df.columns:
    sys.exit(f"column {a.col} not in {a.cv}. Columns: {[c for c in df.columns if c.startswith('pred_')]}")
t, pr = df["true_ahi"].to_numpy(float), df[a.col].to_numpy(float)
sev = np.array(to_severity(t))
rng = np.random.default_rng(7)
idx = rng.permutation(len(t))
half = len(t) // 2
print(f"{len(t)} CV nights, column {a.col}, target level {a.level:.0%}, referral cutoff {a.cutoff:g}\n")

res = {}
for sc in SCALES:
    q = fit_conformal(t, pr, a.level, sc)
    q_half = fit_conformal(t[idx[:half]], pr[idx[:half]], a.level, sc)
    s_all = summary(t, pr, q, a.cutoff, sc)
    by_sev = {n: summary(t[sev == n], pr[sev == n], q, a.cutoff, sc)["coverage"] for n in SEVERITY_ORDER if (sev == n).any()}
    res[sc] = dict(q=q, half_cov=summary(t[idx[half:]], pr[idx[half:]], q_half, a.cutoff, sc)["coverage"],
                   s=s_all, by_sev=by_sev, gap=max(abs(v - a.level) for v in by_sev.values()))

print(f"{'scale':<6}{'q':>7}{'cover':>7}{'half-check':>11}{'width':>7}{'border':>8}"
      + "".join(f"{n:>10}" for n in SEVERITY_ORDER) + f"{'max gap':>9}")
for sc, r in res.items():
    print(f"{sc:<6}{r['q']:7.3f}{r['s']['coverage']:7.2f}{r['half_cov']:11.2f}{r['s']['median_width']:7.1f}"
          f"{r['s']['share_borderline']:8.0%}" + "".join(f"{r['by_sev'].get(n, float('nan')):10.2f}" for n in SEVERITY_ORDER)
          + f"{r['gap']:9.2f}")

a_, b_ = res["log"], res["sqrt"]
if abs(a_["gap"] - b_["gap"]) <= 0.02:
    chosen = "log" if a_["s"]["median_width"] <= b_["s"]["median_width"] else "sqrt"
else:
    chosen = "log" if a_["gap"] < b_["gap"] else "sqrt"
q = res[chosen]["q"]
print(f"\nchosen by the rule: {chosen} (q = {q:.3f}). Example ranges:")
for ahi in (1, 3, 8, 12.5, 20, 40):
    lo, hi = ahi_range(ahi, q, chosen)
    print(f"  predicted {ahi:5.1f}  ->  {lo:5.1f} to {hi:5.1f}")
s = res[chosen]["s"]
print(f"people with AHI >= 15: {s['pos_sure']:.0%} sure refer, {s['pos_borderline']:.0%} borderline; "
      f"AHI < 15: {s['neg_sure']:.0%} sure no-refer")

if a.write:
    meta_path = Path(a.write) / "meta.json"
    meta = json.loads(meta_path.read_text())
    meta.update(interval_q=round(q, 4), interval_level=a.level, interval_scale=chosen)
    meta_path.write_text(json.dumps(meta, indent=2))
    print(f"\nsaved interval_q={q:.4f}, interval_scale={chosen}, interval_level={a.level} into {meta_path}")
