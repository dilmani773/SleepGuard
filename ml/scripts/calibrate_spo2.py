"""Fit SpO2 = a + b * R for our MAX30102, against the reference fingertip oximeter.

Why: the Maxim lookup table in the firmware stays at 98-100 % while the reference shows real
3-4 % drops (bench tests, Dec 2026). Firmware 0.2.0 sends the red/IR ratio R, and this script
learns the line that maps R to the reference SpO2.

Each recording needs a reference file read from the phone video (second = logger second):
    second,spo2_ref,hr_ref
    5,97,102
    10,96,104

Run from the ml folder, one pair per recording (breath-hold recordings give the widest range):
    python scripts/calibrate_spo2.py ../data/bench/bh1.csv:../data/bench/bh1_ref.csv ^
        ../data/bench/bh2.csv:../data/bench/bh2_ref.csv --out ../data/bench/spo2_calib.json --plot

--compare tries R smoothing (1, 3, 5 s median) with and without the motion filter (pulse jump
> 30 bpm) and keeps the setting with the lowest leave-one-recording-out MAE, measured on the
reference readings that every setting keeps (so a filter cannot win by dropping hard points).
Rule fixed before looking: ties within 0.02 % go to the simpler setting. The setting is saved in the JSON and
used everywhere the calibration is used.

Then use it:  python scripts/analyze_device.py night.csv --calib ../data/bench/spo2_calib.json
Bench tests on team members only. The fit is only trusted inside the reference range it saw.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sleepguard_ml.converters.device import process_r, read_device_csv  # noqa: E402


def pairs_for(dev_csv: str, ref_csv: str, sensor: str, window: int, offset: int,
              r_smooth: int = 1, motion_jump=None) -> pd.DataFrame:
    _, df = read_device_csv(dev_csv)
    if f"r_{sensor}" not in df or df[f"r_{sensor}"].isna().all():
        raise SystemExit(f"{Path(dev_csv).name}: no R values. Record with firmware 0.2.0.")
    df = df.copy()
    df[f"r_{sensor}"] = process_r(df, sensor, r_smooth, motion_jump)
    ref = pd.read_csv(ref_csv).dropna(subset=["spo2_ref"])
    rows = []
    for _, row in ref.iterrows():
        s = int(row["second"]) + offset
        seg = df.loc[max(s - window, 0): s + window]
        r = seg[f"r_{sensor}"].dropna()
        if len(r) == 0:
            continue
        table = seg[f"spo2_{sensor}"].where(seg[f"q_{sensor}"] == 1).dropna()
        rows.append({"recording": Path(dev_csv).stem, "ref_second": int(row["second"]), "second": s, "r": r.mean(),
                     "spo2_ref": float(row["spo2_ref"]),
                     "spo2_table": table.mean() if len(table) else np.nan})
    return pd.DataFrame(rows)


def fit(d: pd.DataFrame):
    b, a = np.polyfit(d["r"], d["spo2_ref"], 1)
    return float(a), float(b)


def loro_errors(d: pd.DataFrame) -> pd.Series:
    """Fit on the other recordings, test on this one (needs >= 2 recordings)."""
    out = []
    for rec in d["recording"].unique():
        tr, te = d[d["recording"] != rec], d[d["recording"] == rec]
        a2, b2 = fit(tr)
        out.append((a2 + b2 * te["r"]) - te["spo2_ref"])
    return pd.concat(out)


def with_delay(files, sensor, window, max_lag, ref_offset, r_smooth, motion_jump):
    """Matched points, choosing the reference delay (0..max_lag s) with the strongest negative correlation."""
    def collect(offset):
        return pd.concat([pairs_for(dv, rf, sensor, window, offset, r_smooth, motion_jump) for dv, rf in files],
                         ignore_index=True)
    if ref_offset is not None:
        return collect(ref_offset), ref_offset, None, None
    scores = []
    for lag in range(0, max_lag + 1):
        dd = collect(-lag)
        if len(dd) >= 10 and dd["r"].std() > 0 and dd["spo2_ref"].std() > 0:
            scores.append((np.corrcoef(dd["r"], dd["spo2_ref"])[0, 1], lag))
    if not scores:
        raise SystemExit("not enough matched points to search the delay")
    corr0 = dict((l, c) for c, l in scores).get(0, float("nan"))
    best_corr, best_lag = min(scores)
    return collect(-best_lag), -best_lag, best_corr, corr0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pairs", nargs="+", help="device.csv:reference.csv")
    ap.add_argument("--sensor", default="finger", choices=["finger", "wrist"])
    ap.add_argument("--window", type=int, default=2, help="average device R over +- this many seconds")
    ap.add_argument("--ref-offset", type=int, default=None,
                    help="seconds to add to the reference times; default: found automatically (see --max-lag)")
    ap.add_argument("--max-lag", type=int, default=15,
                    help="search reference delays from 0 to this many seconds; the reference oximeter "
                         "averages and shows a value late, so its reading belongs to an earlier device second")
    ap.add_argument("--out", default="../data/bench/spo2_calib.json")
    ap.add_argument("--smooth", type=int, default=1, help="median of R over this many seconds (1 = none)")
    ap.add_argument("--motion-jump", type=float, default=None, help="drop seconds where pulse jumps more than this")
    ap.add_argument("--compare", action="store_true", help="try smoothing / motion filter settings, keep the best")
    ap.add_argument("--plot", action="store_true")
    args = ap.parse_args()

    files = []
    for p in args.pairs:
        dev, _, ref = p.partition(":")
        if not ref:
            raise SystemExit(f"use device.csv:reference.csv, got {p}")
        files.append((dev, ref))

    r_smooth, motion_jump = args.smooth, args.motion_jump
    if args.compare:
        if len(files) < 2:
            raise SystemExit("--compare needs at least 2 recordings")
        settings = [(1, None), (3, None), (5, None), (1, 30.0), (3, 30.0), (5, 30.0)]
        runs = {}
        for sm, mj in settings:
            runs[(sm, mj)] = with_delay(files, args.sensor, args.window, args.max_lag, args.ref_offset, sm, mj)
        keys = set.intersection(*[set(zip(v[0]["recording"], v[0]["ref_second"])) for v in runs.values()])
        print(f"compared on the {len(keys)} reference readings that every setting keeps")
        print("setting                      delay  points(all)  LORO MAE(common)")
        results = []
        for (sm, mj), (dd, off, _, _) in runs.items():
            common = dd[[k in keys for k in zip(dd["recording"], dd["ref_second"])]]
            err = loro_errors(dd)  # fit uses all of this setting's points ...
            mae = float(err[common.index].abs().mean())  # ... scored only on the common readings
            results.append((mae, sm, mj))
            print(f"  R median {sm} s, motion {'30 bpm' if mj else 'off':<6}  {-off:4d} s  {len(dd):11d}  {mae:16.2f}")
        best = min(r[0] for r in results)
        _, r_smooth, motion_jump = next(r for r in results if r[0] <= best + 0.02)  # simplest within 0.02
        print(f"chosen: R median {r_smooth} s, motion filter {motion_jump or 'off'}\n")

    d, offset, best_corr, corr0 = with_delay(files, args.sensor, args.window, args.max_lag, args.ref_offset,
                                             r_smooth, motion_jump)
    if best_corr is not None:
        print(f"Reference delay: {-offset} s (correlation {best_corr:.2f}; at 0 s it was {corr0:.2f})")
    if len(d) < 10:
        raise SystemExit(f"only {len(d)} matched points; need at least 10")

    a, b = fit(d)
    pred = a + b * d["r"]
    err = pred - d["spo2_ref"]
    lo, hi = d["spo2_ref"].min(), d["spo2_ref"].max()
    print(f"{len(d)} points from {d['recording'].nunique()} recordings, reference SpO2 {lo:.0f} to {hi:.0f} %")
    print(f"SpO2 = {a:.2f} + {b:.2f} * R      (correlation R vs reference: {np.corrcoef(d['r'], d['spo2_ref'])[0, 1]:.2f})")
    print(f"Calibrated SpO2:   bias {err.mean():+.2f}, MAE {err.abs().mean():.2f}  (same data used to fit)")

    if d["recording"].nunique() >= 2:  # honest error: fit on the other recordings, test on this one
        e = loro_errors(d)
        print(f"Leave-one-recording-out: bias {e.mean():+.2f}, MAE {e.abs().mean():.2f}")

    t = (d["spo2_table"] - d["spo2_ref"]).dropna()
    if len(t):
        print(f"Maxim table SpO2:  bias {t.mean():+.2f}, MAE {t.abs().mean():.2f}  (what firmware 0.1.0 reports)")
    if b >= 0:
        print("WARNING: b should be negative (more red absorption = lower SpO2). Check the data before using this.")
    if hi - lo < 4:
        print("WARNING: reference range under 4 %. Add breath-hold recordings so the drops are covered.")

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({
        "a": round(a, 4), "b": round(b, 4), "sensor": args.sensor, "n_points": int(len(d)),
        "recordings": sorted(d["recording"].unique().tolist()), "ref_range": [float(lo), float(hi)],
        "ref_offset_s": int(offset), "r_smooth": int(r_smooth), "motion_jump": motion_jump,
        "firmware": "0.2.0", "created": date.today().isoformat(),
    }, indent=2), encoding="utf-8")
    print(f"Saved {out}")

    if args.plot:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(1, 2, figsize=(9, 3.8))
        for rec, g in d.groupby("recording"):
            ax[0].scatter(g["r"], g["spo2_ref"], s=14, label=rec)
        xs = np.linspace(d["r"].min(), d["r"].max(), 50)
        ax[0].plot(xs, a + b * xs, "k-", lw=1)
        ax[0].set_xlabel("R (red/IR ratio)")
        ax[0].set_ylabel("Reference SpO2 (%)")
        ax[0].legend(fontsize=7)
        ax[1].plot([lo - 1, hi + 1], [lo - 1, hi + 1], color="0.6", lw=1)
        ax[1].scatter(d["spo2_ref"], d["spo2_table"], s=14, marker="x", label="Maxim table (0.1.0)")
        ax[1].scatter(d["spo2_ref"], pred, s=14, label="Calibrated from R")
        ax[1].set_xlabel("Reference SpO2 (%)")
        ax[1].set_ylabel("Device SpO2 (%)")
        ax[1].legend(fontsize=7)
        for x in ax:
            x.grid(alpha=0.3)
        fig.tight_layout()
        png = out.with_suffix(".png")
        fig.savefig(png, dpi=200)
        print(f"Saved {png}")


if __name__ == "__main__":
    main()
