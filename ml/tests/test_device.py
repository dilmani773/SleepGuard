import io
from datetime import datetime, timedelta, timezone

import numpy as np

from sleepguard_ml.converters.device import DeviceCsvWriter, from_device_csv, parse_ble_line

T0 = datetime(2026, 12, 5, 22, 30, tzinfo=timezone(timedelta(hours=5, minutes=30)))


def test_parse_normal_line():
    p = parse_ble_line("W:72,97 F:74,98")
    assert p == {"wrist": (97, 72, 1), "finger": (98, 74, 1)}  # (spo2, hr, q): firmware sends HR first


def test_parse_missing_values():
    p = parse_ble_line("W:--,97 F:74,--")
    assert p["wrist"] == (97, None, 1)
    assert p["finger"] == (None, 74, 0)


def test_parse_no_contact_error_and_out_of_range():
    p = parse_ble_line("W:NC F:ERR")
    assert p == {"wrist": (None, None, 0), "finger": (None, None, 0)}
    assert parse_ble_line("F:70,0")["finger"] == (None, 70, 0)       # SpO2 0 is never a reading
    assert parse_ble_line("F:70,-999")["finger"] == (None, 70, 0)
    assert parse_ble_line("ERR:MUX") is None and parse_ble_line("") is None


def test_writer_fills_gaps_and_bursts():
    f = io.StringIO()
    w = DeviceCsvWriter(f, T0)
    good = parse_ble_line("W:72,97 F:74,98")
    w.add(0.1, good)
    w.add(1.0, good)
    w.add(4.0, good)      # seconds 2 and 3 missing -> empty rows
    w.add(4.3, good)      # burst: moved to second 5
    assert w.add(2.0, good) is None  # would land 4 s ahead of the clock -> dropped
    assert w.last == 5
    lines = f.getvalue().splitlines()
    assert lines[0].startswith("start_time,2026-12-05T22:30:00+05:30")
    secs = [int(r.split(",")[0]) for r in lines[2:]]
    assert secs == list(range(len(secs)))
    assert lines[2 + 2] == "2,,,0,,,0"


def test_from_device_csv(tmp_path):
    p = tmp_path / "rest.csv"
    p.write_text("start_time,2026-12-05T22:30:00+05:30\n"
                 "second,spo2_finger,hr_finger,q_finger,spo2_wrist,hr_wrist,q_wrist\n"
                 "0,97,62,1,96,63,1\n"
                 "1,96,62,0,95,64,1\n"      # quality 0 -> SpO2 dropped
                 "3,98,61,1,,,0\n"          # second 2 missing -> filled
                 "4,120,61,1,95,63,1\n")    # 120% impossible -> dropped
    rec = from_device_csv(p)
    assert rec.n_seconds == 5 and rec.source.type == "sleepguard_clip"
    assert rec.spo2 == [97, None, None, 98, None]
    assert rec.hr == [62, 62, None, 61, 61]
    assert rec.quality == [1, 0, 0, 1, 0]
    assert rec.start_time.hour == 22
    wrist = from_device_csv(p, sensor="wrist")
    assert wrist.spo2 == [96, 95, None, None, 95]


def test_device_csv_runs_through_model(tmp_path):
    from sleepguard_ml import analyze
    rng = np.random.default_rng(0)
    n = 5 * 3600
    spo2 = np.clip(np.round(96 + rng.normal(0, 0.5, n)), 50, 100).astype(int)
    p = tmp_path / "night.csv"
    with p.open("w") as f:
        w = DeviceCsvWriter(f, T0)
        for s in range(n):
            w.add(s, {"finger": (int(spo2[s]), 65, 1), "wrist": (None, None, 0)})
    res = analyze(from_device_csv(p))  # default M0 model; M1 needs the trained folder
    assert res.valid_hours >= 4.9 and res.severity != "insufficient_data"
