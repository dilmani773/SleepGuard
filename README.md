# SleepGuard

Low-cost AI screening for obstructive sleep apnea using overnight pulse oximetry.
Student project for the AIconomy International AI Challenge 2026/27 (University of Peradeniya).

| Folder | What | Status |
| --- | --- | --- |
| `ml/` | `sleepguard_ml` package: SGR format, converters, M1 model, calibration, prediction range, explanation, evaluation scripts | Working |
| `firmware/` | ESP32-C3 firmware (Arduino), BLE output of pulse, SpO2 and R | Working (0.2.1; 0.3.0 single sensor in testing) |
| `backend/` | Local FastAPI server: device CSV in, recording + AI result out | Working (local only) |
| `dashboard/` | React clinician dashboard | Working prototype (synthetic patient list) |
| `app/` | Phone app | Planned |

## Data rule

No NSRR (SHHS, MESA) files, patient data or split ID lists in this repo. Ever.
The `data/` folder is git-ignored. See `ml/README.md`.

This is a screening research prototype, not a medical device.
