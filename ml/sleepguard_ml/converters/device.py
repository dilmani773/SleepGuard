"""SleepGuard device data -> SGR.

Two parts:
  1. parse_ble_line / DeviceCsvWriter: turn the firmware's BLE lines into the agreed CSV.
     Used by scripts/ble_logger.py on the laptop (no BLE code here, so it is easy to test).
  2. from_device_csv: read that CSV into a Recording for the model and the backend.

Firmware line (once per second, HR first, then SpO2):
    W:72,97 F:74,98      wrist HR 72, SpO2 97; finger HR 74, SpO2 98
    W:--,97              no valid HR this second
    F:NC                 no skin contact
    F:ERR                sensor not found at startup

CSV format (Hardware Guide, section 2):
    start_time,2026-12-05T22:30:00+05:30
    second,spo2_finger,hr_finger,q_finger,spo2_wrist,hr_wrist,q_wrist
    0,97,62,1,96,63,1
    1,,,0,95,64,1
Empty = no valid value. Never 0. q = 1 when that sensor's SpO2 is valid, else 0.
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
COLUMNS = ["second", "spo2_finger", "hr_finger", "q_finger", "spo2_wrist", "hr_wrist", "q_wrist"]

Reading = Tuple[Optional[int], Optional[int], int]  # (spo2, hr, quality)
EMPTY: Reading = (None, None, 0)


def _num(text: str, lo: int, hi: int) -> Optional[int]:
    try:
        v = int(text)
    except ValueError:
        return None  # "--" and anything odd
    return v if lo <= v <= hi else None


def parse_ble_line(line: str) -> Optional[Dict[str, Reading]]:
    """One firmware line -> {"finger": (spo2, hr, q), "wrist": (...)}. None if not a data line."""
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
        hr_txt, _, spo2_txt = body.partition(",")
        hr = _num(hr_txt, HR_MIN, HR_MAX)
        spo2 = _num(spo2_txt, SPO2_MIN, SPO2_MAX)
        out[name] = (spo2, hr, 1 if spo2 is not None else 0)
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
        cells = [sec]
        for name in ("finger", "wrist"):
            spo2, hr, q = data.get(name, EMPTY)
            cells += ["" if spo2 is None else spo2, "" if hr is None else hr, q]
            self.valid[name] += q
        self.w.writerow(cells)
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
    missing = [c for c in COLUMNS if c not in df.columns and not c.endswith("_wrist")]
    if missing:
        raise ValueError(f"{path.name}: missing columns {missing}")
    df = df.drop_duplicates("second", keep="last").set_index("second").sort_index()
    df = df.reindex(range(0, int(df.index.max()) + 1))  # missing seconds -> empty
    return start_time, df


def from_device_csv(path: Union[str, Path], sensor: str = "finger", recording_id: Optional[str] = None,
                    device_id: Optional[str] = None, fw: Optional[str] = None) -> Recording:
    """Device CSV -> Recording for one sensor ("finger" is what the model was trained for)."""
    if sensor not in ("finger", "wrist"):
        raise ValueError("sensor must be 'finger' or 'wrist'")
    start_time, df = read_device_csv(path)
    q = df[f"q_{sensor}"].fillna(0).to_numpy(dtype=float, copy=True)
    spo2 = df[f"spo2_{sensor}"].to_numpy(dtype=float, copy=True)
    hr = df[f"hr_{sensor}"].to_numpy(dtype=float, copy=True)
    spo2[q < 1] = np.nan  # quality 0 -> SpO2 not used, even if a number is there
    spo2, hr = clean(spo2, hr)
    return from_arrays(
        recording_id or f"{Path(path).stem}_{sensor}",
        Source(type="sleepguard_clip", device_id=device_id, fw=fw),
        spo2, hr, quality=np.where(np.isfinite(spo2), 1, 0), start_time=start_time,
    )
