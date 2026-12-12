import io
from datetime import datetime, timedelta, timezone

import numpy as np

from sleepguard_ml.converters.device import (DeviceCsvWriter, calibrated_spo2, from_device_csv,
                                             parse_ble_line)

T0 = datetime(2026, 12, 5, 22, 30, tzinfo=timezone(timedelta(hours=5, minutes=30)))


def test_parse_normal_line():
    p = parse_ble_line("W:72,97 F:74,98")
    assert p == {"wrist": (97, 72, 1, None), "finger": (98, 74, 1, None)}  # (spo2, hr, q, r): HR first


def test_parse_missing_values():
    p = parse_ble_line("W:--,97 F:74,--")
    assert p["wrist"] == (97, None, 1, None)
    assert p["finger"] == (None, 74, 0, None)


def test_parse_no_contact_error_and_out_of_range():
    p = parse_ble_line("W:NC F:ERR")
    assert p == {"wrist": (None, None, 0, None), "finger": (None, None, 0, None)}
    assert parse_ble_line("F:70,0")["finger"] == (None, 70, 0, None)       # SpO2 0 is never a reading
    assert parse_ble_line("F:70,-999")["finger"] == (None, 70, 0, None)


def test_parse_ratio_fw020():
    p = parse_ble_line("W:72,97,0.612 F:74,--,0.534")
    assert p["wrist"] == (97, 72, 1, 0.612)
    assert p["finger"] == (None, 74, 0, 0.534)   # R kept even when the table SpO2 is invalid
    assert parse_ble_line("F:74,98,--")["finger"][3] is None
    assert parse_ble_line("F:74,98,7.5")["finger"][3] is None  # out of range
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
    assert lines[2 + 2] == "2,,,0,,,0,,"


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
            w.add(s, {"finger": (int(spo2[s]), 65, 1, None), "wrist": (None, None, 0, None)})
    res = analyze(from_device_csv(p))  # default M0 model; M1 needs the trained folder
    assert res.valid_hours >= 4.9 and res.severity != "insufficient_data"


def test_calibrated_spo2_from_r(tmp_path):
    p = tmp_path / "bh.csv"
    with p.open("w") as f:
        w = DeviceCsvWriter(f, T0)
        for s, r in enumerate([0.50, 0.50, 0.70, None, 0.60]):
            w.add(s, {"finger": (99, 70, 1, r)})
    calib = {"a": 110.0, "b": -25.0}
    rec = from_device_csv(p, spo2_calib=calib)
    assert rec.spo2 == [98, 98, 92, None, 95]   # the table said 99 every second
    assert rec.quality == [1, 1, 1, 0, 1]
    assert np.isnan(calibrated_spo2([np.nan], calib)[0])
    assert calibrated_spo2([0.3], calib)[0] == 100  # 102.5 capped, not dropped


def test_old_csv_without_r_columns(tmp_path):
    p = tmp_path / "old.csv"
    p.write_text("start_time,2026-12-05T22:30:00+05:30\n"
                 "second,spo2_finger,hr_finger,q_finger,spo2_wrist,hr_wrist,q_wrist\n"
                 "0,97,62,1,96,63,1\n")
    assert from_device_csv(p).spo2 == [97]
    import pytest
    with pytest.raises(ValueError):
        from_device_csv(p, spo2_calib={"a": 110, "b": -25})


def test_smoothing_and_motion_filter():
    from sleepguard_ml.converters.device import motion_mask, smooth_median
    r = np.array([0.40, 0.40, 0.90, 0.40, 0.40, np.nan, 0.41])
    sm = smooth_median(r, 3)
    assert abs(sm[2] - 0.40) < 1e-9 and np.isnan(sm[5])       # one-second spike removed, gap kept
    hr = np.array([70, 71, 70, 125, 72, 70, 71, 70, 70, 70], dtype=float)
    m = motion_mask(hr, 30, pad=1)
    assert m.tolist() == [False, False, True, True, True, True, False, False, False, False]


def test_calibration_settings_applied(tmp_path):
    p = tmp_path / "x.csv"
    with p.open("w") as f:
        w = DeviceCsvWriter(f, T0)
        for s, (r, h) in enumerate([(0.4, 70), (0.4, 70), (0.9, 70), (0.4, 70), (0.4, 70)]):
            w.add(s, {"finger": (99, h, 1, r)})
    rec = from_device_csv(p, spo2_calib={"a": 110.0, "b": -25.0, "r_smooth": 3, "motion_jump": None})
    assert rec.spo2 == [100, 100, 100, 100, 100]  # spike at R 0.9 (SpO2 87) smoothed away, capped at 100
