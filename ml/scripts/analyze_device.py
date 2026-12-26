"""Run the model on one device CSV, the same way the backend will.

    python scripts/analyze_device.py ../data/bench/night1.csv --model ../data/models/m1_final
    python scripts/analyze_device.py ../data/bench/night1.csv --model ../data/models/m1_robust --sensor wrist

For the clinician dashboard, save both files and load them on the Night Analyses page:

    python scripts/analyze_device.py ../data/bench/night1.csv --model ../data/models/m1_device2 \
        --calib ../data/bench/calib_v4.json --sgr ../data/bench/night1.sgr.json --json ../data/bench/night1.result.json

A bench test (minutes, not hours) always gives severity "insufficient_data": a result needs
at least 4 valid hours. That is expected; it still shows the whole chain works.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sleepguard_ml import analyze, load_model  # noqa: E402
from sleepguard_ml.converters.device import from_device_csv, load_calibration  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv")
    ap.add_argument("--model", default="../data/models/m1_final", help="model folder (with meta.json)")
    ap.add_argument("--sensor", default="finger", choices=["finger", "wrist"])
    ap.add_argument("--calib", help="SpO2 calibration JSON from calibrate_spo2.py (firmware 0.2.0 files)")
    ap.add_argument("--json", help="also save the result here (I3, 'Load AI result' in the dashboard)")
    ap.add_argument("--sgr", help="also save the recording as SGR v1 JSON (I2, 'Load recording' in the dashboard)")
    args = ap.parse_args()

    calib = load_calibration(args.calib) if args.calib else None
    rec = from_device_csv(args.csv, sensor=args.sensor, spo2_calib=calib)
    model = load_model(args.model)
    res = analyze(rec, model)
    text = res.model_dump_json(indent=2, exclude={"events"})
    print(text)
    print(f"\n{len(res.events)} detected events, {rec.n_seconds} s recorded")
    if args.sgr:
        Path(args.sgr).write_text(rec.model_dump_json(), encoding="utf-8")
        print(f"Saved {args.sgr} (SpO2 {'calibrated from R' if calib else 'from the sensor algorithm'})")
    if args.json:
        Path(args.json).write_text(res.model_dump_json(indent=2), encoding="utf-8")
        print(f"Saved {args.json}")


if __name__ == "__main__":
    main()
