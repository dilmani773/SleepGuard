"""Bench test analysis: how noisy is our device, and how close is it to the reference oximeter?

Rest test (most important): sit still, so the true SpO2 hardly changes. Any jumping is noise.
    python scripts/bench_noise.py ../data/bench/rest_test.csv

With the reference oximeter readings (typed from the phone video, every 10 s):
    python scripts/bench_noise.py ../data/bench/rest_test.csv --ref ../data/bench/rest_ref.csv --plot

rest_ref.csv format (second = the CSV's second, i.e. the number the logger prints every 10 s.
Tip: film the reference oximeter next to the laptop screen, so both numbers are in the same frame):
    second,spo2_ref,hr_ref
    10,98,71
    20,97,72

For comparison: M1 fell apart at noise SD 1% in our robustness test; M1-robust was trained on SD 0.5 to 2%.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sleepguard_ml.converters.device import load_calibration, read_device_csv, spo2_from_r  # noqa: E402


def noise_stats(x: np.ndarray) -> dict:
    ok = np.isfinite(x)
    out = {"valid_fraction": round(float(ok.mean()), 3) if x.size else 0.0}
    if ok.sum() < 30:
        return out
    v = x[ok]
    med = float(np.median(v))
    # spread around a 31 s rolling median: slow changes removed, fast jumping kept
    trend = pd.Series(x).rolling(31, center=True, min_periods=10).median().to_numpy()
    resid = (x - trend)[ok & np.isfinite(trend)]
    d = np.diff(x)
    d = d[np.isfinite(d)]
    out.update({
        "median": round(med, 1),
        "noise_sd": round(float(np.std(resid)), 2),            # main number
        "noise_sd_from_diff": round(float(np.std(d) / np.sqrt(2)), 2) if d.size else None,
        "within_1_of_median": round(float(np.mean(np.abs(v - med) <= 1)), 3),
        "min": int(v.min()), "max": int(v.max()),
    })
    return out


def compare_ref(dev: pd.Series, ref: pd.Series, offset: int, window: int = 2) -> dict:
    """Device value = mean of +-window s around each reference time."""
    diffs = []
    for sec, r in ref.dropna().items():
        s = int(sec) + offset
        seg = dev.loc[max(s - window, 0): s + window].dropna()
        if len(seg):
            diffs.append(seg.mean() - r)
    if not diffs:
        return {"pairs": 0}
    d = np.array(diffs)
    return {"pairs": len(d), "bias": round(float(d.mean()), 2), "mae": round(float(np.abs(d).mean()), 2),
            "sd_of_diff": round(float(d.std(ddof=1)), 2) if len(d) > 1 else None}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv")
    ap.add_argument("--ref", help="reference oximeter readings CSV (second,spo2_ref,hr_ref)")
    ap.add_argument("--ref-offset", type=int, default=0, help="add this many seconds to the reference times")
    ap.add_argument("--plot", action="store_true", help="save <csv>.png with device and reference")
    ap.add_argument("--calib", help="SpO2 calibration JSON (firmware 0.2.0): use SpO2 from R, as the model will")
    ap.add_argument("--sensor", choices=["finger", "wrist"], help="only this sensor (needed with --calib)")
    args = ap.parse_args()

    _, df = read_device_csv(args.csv)
    calib = load_calibration(args.calib) if args.calib else None
    if calib and not args.sensor:
        raise SystemExit("--calib is fitted for one sensor module; add --sensor finger or --sensor wrist")
    if calib:
        col = f"r_{args.sensor}"
        if col not in df or df[col].isna().all():
            raise SystemExit("no R values in this file (record with firmware 0.2.0)")
        df[f"spo2_{args.sensor}"] = spo2_from_r(df, args.sensor, calib)
        df[f"q_{args.sensor}"] = df[f"spo2_{args.sensor}"].notna().astype(int)
        print(f"SpO2 for {args.sensor} calibrated from R: {calib['a']:.2f} + {calib['b']:.2f} * R"
              f" (R median over {calib['r_smooth']} s, motion filter: {calib['motion_jump'] or 'off'})")
    ref = pd.read_csv(args.ref).set_index("second") if args.ref else None
    print(f"{Path(args.csv).name}: {len(df)} s")
    for sensor in ([args.sensor] if args.sensor else ["finger", "wrist"]):
        if f"spo2_{sensor}" not in df:
            continue
        spo2 = df[f"spo2_{sensor}"].where(df[f"q_{sensor}"] == 1).astype(float)
        hr = df[f"hr_{sensor}"].astype(float)
        print(f"\n[{sensor}]")
        print("  SpO2:", noise_stats(spo2.to_numpy()))
        print("  HR:  ", noise_stats(hr.to_numpy()))
        if ref is not None:
            print("  SpO2 vs reference:", compare_ref(spo2, ref["spo2_ref"], args.ref_offset))
            print("  HR vs reference:  ", compare_ref(hr, ref["hr_ref"], args.ref_offset))

    if args.plot:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, axes = plt.subplots(2, 1, figsize=(9, 5), sharex=True)
        for ax, (sig, unit) in zip(axes, [("spo2", "SpO2 (%)"), ("hr", "Pulse (bpm)")]):
            for sensor, col in (("finger", "#1f77b4"), ("wrist", "#ff7f0e")):
                if f"{sig}_{sensor}" in df:
                    y = df[f"{sig}_{sensor}"]
                    if sig == "spo2":
                        y = y.where(df[f"q_{sensor}"] == 1)
                    ax.plot(df.index / 60, y, lw=1, color=col, label=f"SleepGuard {sensor}")
            if ref is not None and f"{sig}_ref" in ref:
                r = ref[f"{sig}_ref"].dropna()
                ax.plot((r.index + args.ref_offset) / 60, r, "ko", ms=4, label="Reference oximeter")
            ax.set_ylabel(unit)
            ax.grid(alpha=0.3)
        axes[0].legend(fontsize=8, loc="lower left")
        axes[1].set_xlabel("Minutes")
        fig.tight_layout()
        png = Path(args.csv).with_suffix(".png")
        fig.savefig(png, dpi=200)
        print(f"\nSaved {png}")


if __name__ == "__main__":
    main()
