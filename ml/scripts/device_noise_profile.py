"""Save the prototype's real noise from a rest recording, for training and testing the model.

At rest the true SpO2 and pulse hardly change, so what is left around their slow trend
(61 s rolling median) is the device's noise: its size AND its second-to-second structure.
The 4 s buffer in the firmware and the R smoothing make neighbouring seconds alike, which
plain random noise does not copy (checked 12 Dec: random noise SD 0.5 jumps 0.58 per second,
our device only 0.19).

    python scripts/device_noise_profile.py ../data/bench/rest10.csv --calib ../data/bench/calib_v4.json --sensor wrist
Writes ../data/bench/device_noise.npz (our own bench recording, no NSRR data).
"""
import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sleepguard_ml.converters.device import load_calibration, read_device_csv, spo2_from_r  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("csv")
ap.add_argument("--calib", required=True)
ap.add_argument("--sensor", default="wrist", choices=["finger", "wrist"])
ap.add_argument("--out", default="../data/bench/device_noise.npz")
ap.add_argument("--trend", type=int, default=61, help="seconds of rolling median taken as the true signal")
a = ap.parse_args()

_, df = read_device_csv(a.csv)
spo2 = spo2_from_r(df, a.sensor, load_calibration(a.calib))  # exactly what the model will receive
hr = df[f"hr_{a.sensor}"].to_numpy(dtype=float, copy=True)


def resid(x):
    tr = pd.Series(x).rolling(a.trend, center=True, min_periods=a.trend // 3).median().to_numpy(copy=True)
    out = x - tr
    out[~np.isfinite(tr)] = np.nan
    return out


rs, rh = resid(spo2), resid(hr)
ok = np.isfinite(rs) & np.isfinite(rh)
rs[~ok], rh[~ok] = np.nan, np.nan


def show(name, x):
    v = x[np.isfinite(x)]
    d = np.diff(x)
    d = d[np.isfinite(d)]
    print(f"  {name}: SD {v.std():.2f}, second-to-second {d.std() / np.sqrt(2):.2f}, "
          f"min {v.min():+.1f}, max {v.max():+.1f}")


print(f"{Path(a.csv).name}: {len(rs)} s, {ok.mean():.1%} usable")
show("SpO2 noise (%)", rs)
show("pulse noise (bpm)", rh)
Path(a.out).parent.mkdir(parents=True, exist_ok=True)
np.savez(a.out, spo2_resid=rs, hr_resid=rh)
print(f"saved {a.out}")
