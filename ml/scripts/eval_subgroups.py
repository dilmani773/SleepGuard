"""Fairness check and prediction-range check of the final model on the test nights. Reporting only.

For each group (race/ethnicity, sex, age, BMI) on the SHHS test split, MESA and both together:
referral sensitivity and specificity (AHI >= 15 as truth, the model's own cutoff), AHI error and bias.
Runs on clean signals and with the prototype's recorded noise, with the same seeds as
final_eval_device.py, so the "all" rows must match that report.
If the model has a prediction range (fit_interval.py --write), it also reports how often the true
AHI fell inside it, and how many nights were "borderline" (range crosses the cutoff).

No model choice is made from these numbers. Only group summaries are saved (no night IDs).

    python scripts/eval_subgroups.py --model ../data/models/m1_device2 --profile ../data/bench/device_noise.npz --confirm

Check the variable codes against the NSRR data dictionaries before writing them in the paper
(the script prints the raw codes it found).
"""
import argparse
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sleepguard_ml.augment import empirical_device, load_device_profile, perturb  # noqa: E402
from sleepguard_ml.intervals import summary as range_summary  # noqa: E402
from sleepguard_ml.io import load_parquet  # noqa: E402
from sleepguard_ml.m1 import M1Model, analyze_m1  # noqa: E402

RECORDED_NOISE_INDEX = 11  # position of "OUR DEVICE (recorded noise)" in final_eval_device.py -> seed 1000*11 + k

# dataset CSV, id column, and (column, code -> label) for each group
DEMO = {
    "shhs": dict(csv="raw/shhs/datasets/shhs1-dataset-0.21.0.csv", id="nsrrid",
                 race=("race", {1: "White", 2: "Black", 3: "Other"}),
                 sex=("gender", {1: "Male", 2: "Female"}),
                 age="age_s1", bmi="bmi_s1"),
    "mesa": dict(csv="raw/mesa/datasets/mesa-sleep-dataset-0.8.0.csv", id="mesaid",
                 race=("race1c", {1: "White", 2: "Chinese American", 3: "Black", 4: "Hispanic"}),
                 sex=("gender1", {0: "Female", 1: "Male"}),
                 age="sleepage5c", bmi="bmi5c"),
}

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("--data", default="../data")
p.add_argument("--shhs", default="../data/sgr/shhs")
p.add_argument("--mesa", default="../data/sgr/mesa")
p.add_argument("--split", default="../data/splits/shhs_split.json")
p.add_argument("--model", default="../data/models/m1_device2")
p.add_argument("--profile", default="../data/bench/device_noise.npz")
p.add_argument("--results", default="../data/results")
p.add_argument("--tag", default="device2")
p.add_argument("--min-n", type=int, default=10, help="groups smaller than this are marked 'small'")
p.add_argument("--confirm", action="store_true")
a = p.parse_args()
if not a.confirm:
    sys.exit("This uses the sealed test sets (reporting only). Run again with --confirm.")


def wilson(k, n, z=1.96):
    if n == 0:
        return (float("nan"), float("nan"))
    ph = k / n
    d = 1 + z * z / n
    c = (ph + z * z / (2 * n)) / d
    h = z * np.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / d
    return (float(max(0, c - h)), float(min(1, c + h)))


def numeric_id(rec):
    oid = rec.source.original_id or ""
    nums = re.findall(r"\d+", oid)
    return int(nums[-1]) if nums else None


def load(folder):
    return [r for r in (load_parquet(f) for f in sorted(Path(folder).glob("*.parquet")))
            if r.labels is not None and r.labels.ahi is not None]


def demographics(ds, ids):
    cfg = DEMO[ds]
    df = pd.read_csv(Path(a.data) / cfg["csv"], low_memory=False)
    need = [cfg["id"], cfg["race"][0], cfg["sex"][0], cfg["age"], cfg["bmi"]]
    miss = [c for c in need if c not in df.columns]
    if miss:
        sys.exit(f"{ds}: columns {miss} not in {cfg['csv']}. Similar: "
                 f"{[c for c in df.columns if any(m[:3] in c.lower() for m in miss)][:20]}")
    df = df.set_index(df[cfg["id"]].astype(int))
    print(f"{ds} raw codes  {cfg['race'][0]}: {df[cfg['race'][0]].value_counts().to_dict()}  "
          f"{cfg['sex'][0]}: {df[cfg['sex'][0]].value_counts().to_dict()}")
    rows = []
    for i in ids:
        r = df.loc[i] if i in df.index else None
        if r is None:
            rows.append(dict(race="unknown", sex="unknown", age="unknown", bmi="unknown"))
            continue
        age, bmi = r[cfg["age"]], r[cfg["bmi"]]
        rows.append(dict(
            race=cfg["race"][1].get(int(r[cfg["race"][0]]), "unknown") if pd.notna(r[cfg["race"][0]]) else "unknown",
            sex=cfg["sex"][1].get(int(r[cfg["sex"][0]]), "unknown") if pd.notna(r[cfg["sex"][0]]) else "unknown",
            age="unknown" if pd.isna(age) else ("65 or older" if age >= 65 else "under 65"),
            bmi="unknown" if pd.isna(bmi) else ("30 or more" if bmi >= 30 else "under 30"),
        ))
    return pd.DataFrame(rows)


def group_stats(true, pred, cutoff, q):
    t = np.asarray(true) >= 15
    ref = np.asarray(pred) >= cutoff
    tp, fn = int((ref & t).sum()), int((~ref & t).sum())
    tn, fp = int((~ref & ~t).sum()), int((ref & ~t).sum())
    d = np.asarray(pred) - np.asarray(true)
    out = {"n": int(len(t)), "n_pos": int(t.sum()),
           "refer_sens": tp / (tp + fn) if tp + fn else None, "refer_sens_ci": wilson(tp, tp + fn),
           "refer_spec": tn / (tn + fp) if tn + fp else None, "refer_spec_ci": wilson(tn, tn + fp),
           "missed": fn, "mae": float(np.abs(d).mean()), "bias": float(d.mean()),
           "small": bool(t.sum() < a.min_n or (~t).sum() < a.min_n)}
    if q is not None:
        rs = range_summary(true, pred, q, cutoff, model.interval_scale)
        out.update(range_coverage=rs["coverage"], share_borderline=rs["share_borderline"])
    return out


t0 = time.time()
model = M1Model.load(a.model)
cutoff, q = model.refer_cutoff, model.interval_q
noise = empirical_device(load_device_profile(a.profile))
print(f"model {model.version}, refer cutoff {cutoff:g}, prediction range "
      f"{'q=%.3f, %s scale (%d%%)' % (q, model.interval_scale, round(100 * model.interval_level)) if q is not None else 'not fitted'}")

split = json.loads(Path(a.split).read_text())
shhs = {r.recording_id: r for r in load(a.shhs)}
sets = {"shhs_test": ("shhs", [shhs[i] for i in split["test"] if i in shhs]), "mesa_external": ("mesa", load(a.mesa))}

frames = []
for sname, (ds, recs) in sets.items():
    demo = demographics(ds, [numeric_id(r) for r in recs])
    clean = [analyze_m1(r, model).ahi_est or 0.0 for r in recs]
    noisy = [analyze_m1(perturb(r, noise, 1000 * RECORDED_NOISE_INDEX + k), model).ahi_est or 0.0
             for k, r in enumerate(recs)]
    demo["set"], demo["true"], demo["clean"], demo["noise"] = sname, [r.labels.ahi for r in recs], clean, noisy
    frames.append(demo)
    print(f"{sname}: {len(recs)} nights ({time.time() - t0:.0f} s)")
df = pd.concat(frames, ignore_index=True)

report = {"model": model.version, "refer_cutoff": cutoff, "interval_q": q, "interval_level": model.interval_level,
          "interval_scale": model.interval_scale,
          "note": "reporting only, no choices made; groups marked small have under %d nights with or without OSA" % a.min_n,
          "sets": {}}
for sname in ("shhs_test", "mesa_external", "all_test"):
    part = df if sname == "all_test" else df[df["set"] == sname]
    report["sets"][sname] = {}
    for cond in ("clean", "noise"):
        res = {"all": group_stats(part["true"], part[cond], cutoff, q)}
        for g in ("race", "sex", "age", "bmi"):
            for val, sub in part.groupby(g):
                if val != "unknown":
                    res[f"{g}: {val}"] = group_stats(sub["true"], sub[cond], cutoff, q)
        report["sets"][sname][cond] = res

for sname in ("mesa_external", "all_test"):
    print(f"\n== {sname}, recorded device noise (refer at predicted AHI >= {cutoff:g})")
    print(f"{'group':<26}{'n':>5}{'AHI>=15':>8}{'sens':>7}{'spec':>7}{'MAE':>6}{'bias':>7}"
          + (f"{'in range':>10}{'border':>8}" if q is not None else ""))
    for g, s in report["sets"][sname]["noise"].items():
        line = (f"{g:<26}{s['n']:5d}{s['n_pos']:8d}"
                f"{s['refer_sens'] if s['refer_sens'] is not None else float('nan'):7.2f}"
                f"{s['refer_spec'] if s['refer_spec'] is not None else float('nan'):7.2f}"
                f"{s['mae']:6.1f}{s['bias']:7.1f}")
        if q is not None:
            line += f"{s['range_coverage']:10.2f}{s['share_borderline']:8.0%}"
        print(line + ("   (small)" if s["small"] else ""))

out = Path(a.results)
out.mkdir(parents=True, exist_ok=True)
(out / f"subgroups_{a.tag}.json").write_text(json.dumps(report, indent=2))
print(f"\nsaved {out / f'subgroups_{a.tag}.json'}  (group summaries only)")

# figure: referral sensitivity and specificity by group, all 232 test nights, recorded noise
try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    rows = [(g, s) for g, s in report["sets"]["all_test"]["noise"].items()]
    fig, axes = plt.subplots(1, 2, figsize=(7.2, 0.32 * len(rows) + 1.0), sharey=True)
    ys = np.arange(len(rows))[::-1]
    for ax, key, title in ((axes[0], "refer_sens", "Referral sensitivity"), (axes[1], "refer_spec", "Referral specificity")):
        for y, (g, s) in zip(ys, rows):
            v, (lo, hi) = s[key], s[key + "_ci"]
            if v is None:
                continue
            col = "#2b6cb0" if g == "all" else ("#999999" if s["small"] else "#c0582b")
            ax.plot([lo, hi], [y, y], color=col, lw=1.2)
            ax.plot(v, y, "o", color=col, ms=4)
        ax.set_xlim(0, 1.02)
        ax.set_title(title, fontsize=9)
        ax.grid(axis="x", color="#e5e5e5", lw=0.6)
        ax.tick_params(labelsize=8)
        for sp in ("top", "right"):
            ax.spines[sp].set_visible(False)
    axes[0].set_yticks(ys)
    axes[0].set_yticklabels([f"{g} (n={s['n']}, {s['n_pos']} OSA)" for g, s in rows], fontsize=8)
    fig.suptitle(f"All {rows[0][1]['n']} test nights with recorded device noise (95% CI; grey = small group)", fontsize=8.5)
    fig.tight_layout()
    fig.savefig(out / f"fig5_subgroups_{a.tag}.png", dpi=200)
    print(f"saved {out / f'fig5_subgroups_{a.tag}.png'}")
except ImportError:
    pass
