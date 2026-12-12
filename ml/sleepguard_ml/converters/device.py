"""SleepGuard device data -> SGR.

Two parts:
  1. parse_ble_line / DeviceCsvWriter: turn the firmware's BLE lines into the agreed CSV.
     Used by scripts/ble_logger.py on the laptop (no BLE code here, so it is easy to test).
  2. from_device_csv: read that CSV into a Recording for the model and the backend.

Firmware line (once per second, HR first, then SpO2, then the red/IR ratio R from firmware 0.2.0):
    W:72,97 F:74,98                firmware 0.1.0
    W:72,97,0.612 F:74,98,0.534    firmware 0.2.0
    W:--,97              no valid HR this second
    F:NC                 no skin contact
    F:ERR                sensor not found at startup

CSV format (Hardware Guide, section 2):
    start_time,2026-12-05T22:30:00+05:30
    second,spo2_finger,hr_finger,q_finger,spo2_wrist,hr_wrist,q_wrist,r_finger,r_wrist
    0,97,62,1,96,63,1,0.534,0.612
    1,,,0,95,64,1,,0.598
Empty = no valid value. Never 0. q = 1 when that sensor's SpO2 is valid, else 0.
r_* columns are empty with firmware 0.1.0 and may be missing in older files.

SpO2 calibration: the Maxim table SpO2 stays at 98-100 during real drops, so with a calibration
{"a": ..., "b": ...} (from scripts/calibrate_spo2.py) SpO2 is taken as a + b * R instead.
"""
from __future__ import annotations

import csv
from datetime import datetime
from pathlib import Path
from typing import Dict, Optional, TextIO, Tuple, Union

import numpy as np
import pandas as pd

from ..io import from_arrays
from ..preprocess import HR_MAX, HR_MIN, SPO2_MAX, SPO2_MIN, clean
from ..schemas import Recording, Source

SENSORS = {"W": "wrist", "F": "finger"}
COLUMNS = ["second", "spo2_finger", "hr_finger", "q_finger", "spo2_wrist", "hr_wrist", "q_wrist",
           "r_finger", "r_wrist"]
REQUIRED = ["second", "spo2_finger", "hr_finger", "q_finger"]
R_MIN, R_MAX = 0.1, 3.0

Reading = Tuple[Optional[int], Optional[int], int, Optional[float]]  # (spo2, hr, quality, r)
EMPTY: Reading = (None, None, 0, None)


def _num(text: str, lo: int, hi: int) -> Optional[int]:
    try:
        v = int(text)
    except ValueError:
        return None  # "--" and anything odd
    return v if lo <= v <= hi else None


def _ratio(text: str) -> Optional[float]:
    try:
        v = float(text)
    except ValueError:
        return None
    return v if R_MIN < v < R_MAX else None


def parse_ble_line(line: str) -> Optional[Dict[str, Reading]]:
    """One firmware line -> {"finger": (spo2, hr, q, r), "wrist": (...)}. None if not a data line."""
    line = line.strip()
    if not line or line.startswith("ERR:"):
        return None
    out: Dict[str, Reading] = {}
    for part in line.split():
        if ":" not in part:
            continue
        tag, _, body = part.partition(":")
        name = SENSORS.get(tag)
        if name is None:
            continue
        if body in ("NC", "ERR") or "," not in body:
            out[name] = EMPTY
            continue
        fields = body.split(",")
        hr = _num(fields[0], HR_MIN, HR_MAX)
        spo2 = _num(fields[1], SPO2_MIN, SPO2_MAX)
        r = _ratio(fields[2]) if len(fields) > 2 else None
        out[name] = (spo2, hr, 1 if spo2 is not None else 0, r)
    return out or None


class DeviceCsvWriter:
    """Writes one row per second. Seconds with no line get empty rows, so the timeline has no holes.

    `elapsed` is seconds since recording start (the caller's clock). Lines that arrive in a burst
    are moved to the next free second; a line more than 2 s ahead of the clock is dropped.
    """

    def __init__(self, f: TextIO, start_time: datetime):
        self.f = f
        self.w = csv.writer(f, lineterminator="\n")
        self.f.write(f"start_time,{start_time.isoformat(timespec='seconds')}\n")
        self.w.writerow(COLUMNS)
        self.last = -1
        self.rows = 0
        self.valid = {"finger": 0, "wrist": 0}

    def _row(self, sec: int, data: Dict[str, Reading]):
        cells, ratios = [sec], []
        for name in ("finger", "wrist"):
            spo2, hr, q, r = data.get(name, EMPTY)
            cells += ["" if spo2 is None else spo2, "" if hr is None else hr, q]
            ratios.append("" if r is None else f"{r:.3f}")
            self.valid[name] += q
        self.w.writerow(cells + ratios)
        self.rows += 1

    def add(self, elapsed: float, data: Dict[str, Reading]) -> Optional[int]:
        sec = int(round(elapsed))
        if sec <= self.last:
            sec = self.last + 1
        if sec > round(elapsed) + 2:
            return None
        for gap in range(self.last + 1, sec):
            self._row(gap, {})
        self._row(sec, data)
        self.last = sec
        self.f.flush()
        return sec


def read_device_csv(path: Union[str, Path]) -> Tuple[Optional[datetime], pd.DataFrame]:
    """Start time and a table with one row for every second from 0 to the last one."""
    path = Path(path)
    with path.open(encoding="utf-8") as fh:
        first = fh.readline().strip()
    start_time, skip = None, 0
    if first.startswith("start_time"):
        start_time = datetime.fromisoformat(first.split(",", 1)[1].strip())
        skip = 1
    df = pd.read_csv(path, skiprows=skip)
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise ValueError(f"{path.name}: missing columns {missing}")
    df = df.drop_duplicates("second", keep="last").set_index("second").sort_index()
    df = df.reindex(range(0, int(df.index.max()) + 1))  # missing seconds -> empty
    return start_time, df


def calibrated_spo2(r: np.ndarray, calib: dict) -> np.ndarray:
    """SpO2 = a + b * R, rounded and capped at 100 like a normal oximeter. NaN where R is missing.
    (Without the cap a value of 101 would be thrown away as out of range.)"""
    r = np.asarray(r, dtype=float)
    return np.minimum(np.round(calib["a"] + calib["b"] * r), 100.0)


def smooth_median(x: np.ndarray, k: int) -> np.ndarray:
    """Centred rolling median over k seconds (k <= 1: unchanged). Gaps stay gaps."""
    x = np.asarray(x, dtype=float)
    if k <= 1:
        return x.copy()
    out = pd.Series(x).rolling(k, center=True, min_periods=k // 2 + 1).median().to_numpy(copy=True)
    out[~np.isfinite(x)] = np.nan
    return out


def motion_mask(hr: np.ndarray, jump: float, pad: int = 2) -> np.ndarray:
    """Seconds where the pulse jumps by more than `jump` bpm from the second before, +- pad seconds.
    In the rest test a fake SpO2 drop came together with a pulse jump from about 70 to 125."""
    hr = np.asarray(hr, dtype=float)
    d = np.abs(np.diff(hr, prepend=np.nan))
    bad = np.nan_to_num(d, nan=0.0) > jump
    if pad > 0 and bad.any():
        bad = np.convolve(bad.astype(int), np.ones(2 * pad + 1, int), mode="same") > 0
    return bad


def process_r(df: pd.DataFrame, sensor: str, r_smooth: int = 1, motion_jump: Optional[float] = None) -> np.ndarray:
    """R for one sensor: motion seconds removed, then median-smoothed."""
    r = df[f"r_{sensor}"].to_numpy(dtype=float, copy=True)
    bad = (motion_mask(df[f"hr_{sensor}"].to_numpy(dtype=float, copy=True), motion_jump)
           if motion_jump else np.zeros(len(r), bool))
    r[bad] = np.nan
    r = smooth_median(r, r_smooth)
    r[bad] = np.nan
    return r


def spo2_from_r(df: pd.DataFrame, sensor: str, calib: dict) -> np.ndarray:
    """Calibrated SpO2 with the processing stored in the calibration file."""
    return calibrated_spo2(process_r(df, sensor, int(calib.get("r_smooth", 1)), calib.get("motion_jump")), calib)


def load_calibration(path: Union[str, Path]) -> dict:
    import json
    c = json.loads(Path(path).read_text(encoding="utf-8"))
    jump = c.get("motion_jump")
    return {"a": float(c["a"]), "b": float(c["b"]), "r_smooth": int(c.get("r_smooth", 1)),
            "motion_jump": None if jump is None else float(jump)}


def from_device_csv(path: Union[str, Path], sensor: str = "finger", recording_id: Optional[str] = None,
                    device_id: Optional[str] = None, fw: Optional[str] = None,
                    spo2_calib: Optional[dict] = None) -> Recording:
    """Device CSV -> Recording for one sensor ("finger" is what the model was trained for).

    spo2_calib: {"a", "b"} from calibrate_spo2.py. Given, SpO2 comes from R instead of the Maxim table.
    """
    if sensor not in ("finger", "wrist"):
        raise ValueError("sensor must be 'finger' or 'wrist'")
    start_time, df = read_device_csv(path)
    q = df[f"q_{sensor}"].fillna(0).to_numpy(dtype=float, copy=True)
    spo2 = df[f"spo2_{sensor}"].to_numpy(dtype=float, copy=True)
    hr = df[f"hr_{sensor}"].to_numpy(dtype=float, copy=True)
    if spo2_calib is not None:
        if f"r_{sensor}" not in df or df[f"r_{sensor}"].isna().all():
            raise ValueError(f"{Path(path).name}: no R values (firmware 0.2.0 needed for calibrated SpO2)")
        spo2 = spo2_from_r(df, sensor, spo2_calib)
        q = np.where(np.isfinite(spo2), 1.0, 0.0)
    spo2[q < 1] = np.nan  # quality 0 -> SpO2 not used, even if a number is there
    spo2, hr = clean(spo2, hr)
    return from_arrays(
        recording_id or f"{Path(path).stem}_{sensor}",
        Source(type="sleepguard_clip", device_id=device_id, fw=fw),
        spo2, hr, quality=np.where(np.isfinite(spo2), 1, 0), start_time=start_time,
    )
