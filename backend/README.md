# SleepGuard local backend

A small FastAPI server so the dashboard can analyze a night straight from the device file.
It runs on this laptop only (`127.0.0.1`) and stores nothing: the file is analyzed in memory
and the result goes back to the browser.

## Run (Windows PowerShell, from the repo root, with the ml `.venv` active)

```powershell
cd backend
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000
```

Check it: open http://127.0.0.1:8000/health . It should show the model version, the referral
cutoff and the calibration file. If port 8000 is blocked on Windows, use another port and start
the dashboard with `$env:VITE_API_URL="http://127.0.0.1:<port>"; npm run dev -- --port 3000 --host 127.0.0.1`.

Settings (environment variables): `SG_MODEL` (model folder, default `../data/models/m1_device2`),
`SG_CALIB` (default `../data/bench/calib_v4.json`), `SG_SENSOR` (default `finger`; use `wrist` for
recordings made before firmware 0.3.0 with the calibrated module on the wrist channel).

## Use

Dashboard, Night Analyses page, **Analyze device night**: choose a device CSV from `ble_logger.py`
(or an SGR JSON). The page shows the recording, the AI result, the prediction range, and
"Why this estimate" (the night measures that moved the estimate most).

## API

- `GET /health`
- `POST /analyze` (multipart field `file`, optional query `sensor`) returns
  `{"recording": <SGR v1, I2>, "result": <analysis result, I3>}`

Data rules: use it only with our own bench and home recordings. NSRR (SHHS/MESA) files must not be
uploaded anywhere; this server is local, but keep the habit.
