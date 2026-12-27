"""SleepGuard local backend: analyze one night from the device and return it to the dashboard.

Runs on this laptop only (127.0.0.1). Nothing is stored: the uploaded file is read into memory,
analyzed with the SleepGuard model and returned. No database, no accounts.

    cd backend
    pip install -r requirements.txt
    uvicorn app:app --host 127.0.0.1 --port 8000

Settings (environment variables, defaults in brackets):
    SG_MODEL   model folder              [../data/models/m1_device2]
    SG_CALIB   SpO2 calibration JSON     [../data/bench/calib_v4.json]  (empty = sensor's own SpO2)
    SG_SENSOR  sensor columns to use     [finger]

Endpoints:
    GET  /health    model version, referral cutoff, calibration in use
    POST /analyze   form file: a device CSV (from ble_logger.py) or an SGR v1 JSON
                    -> {"recording": SGR v1 (I2), "result": analysis result (I3)}
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ml"))
from sleepguard_ml import analyze, load_model  # noqa: E402
from sleepguard_ml.converters.device import from_device_csv, load_calibration  # noqa: E402
from sleepguard_ml.schemas import Recording  # noqa: E402

HERE = Path(__file__).resolve().parent
MODEL_PATH = os.environ.get("SG_MODEL", str(HERE / "../data/models/m1_device2"))
CALIB_PATH = os.environ.get("SG_CALIB", str(HERE / "../data/bench/calib_v4.json"))
SENSOR = os.environ.get("SG_SENSOR", "finger")
MAX_BYTES = 50 * 1024 * 1024  # a full night CSV is about 1 MB

model = load_model(MODEL_PATH) if Path(MODEL_PATH).exists() else None
calib = load_calibration(CALIB_PATH) if CALIB_PATH and Path(CALIB_PATH).exists() else None

app = FastAPI(title="SleepGuard local backend", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",  # the dashboard on this laptop
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {
        "status": "ok" if model is not None else "no model",
        "model_path": MODEL_PATH,
        "model_version": getattr(model, "version", None),
        "refer_cutoff": getattr(model, "refer_cutoff", None),
        "prediction_range": getattr(model, "interval_q", None) is not None,
        "calibration": Path(CALIB_PATH).name if calib is not None else None,
        "sensor": SENSOR,
    }


@app.post("/analyze")
async def analyze_file(file: UploadFile = File(...), sensor: str = Query(None)):
    if model is None:
        raise HTTPException(503, f"model not found at {MODEL_PATH} (set SG_MODEL)")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "file too large")
    name = (file.filename or "").lower()
    try:
        if name.endswith(".json"):
            rec = Recording.model_validate(json.loads(data))
        elif name.endswith(".csv"):
            # the converter reads from a path: use a temporary file, deleted straight after
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / Path(file.filename).name
                path.write_bytes(data)
                rec = from_device_csv(path, sensor=sensor or SENSOR, spo2_calib=calib)
        else:
            raise HTTPException(400, "send a device .csv (ble_logger.py) or an SGR .json")
    except HTTPException:
        raise
    except Exception as e:  # bad file: say why, but never echo the data
        raise HTTPException(400, f"could not read the file: {type(e).__name__}: {str(e)[:200]}")
    res = analyze(rec, model)
    return {"recording": rec.model_dump(mode="json"), "result": res.model_dump(mode="json")}
