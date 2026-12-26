# sleepguard-ml

ML package for SleepGuard. Owner: Hiyumi (+ Model member).
Covers interface I2 (SGR format) and I4 (`analyze()`), dataset converters, the M0 baseline and evaluation metrics.

## Setup (Windows, VS Code terminal)

```powershell
cd ml
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[convert,dev]"
pytest
```

All 13 tests should pass.

## What is here

| File | What |
| --- | --- |
| `sleepguard_ml/schemas.py` | `Recording` (SGR v1), `AnalysisResult`. Shared with the backend |
| `sleepguard_ml/io.py` | SGR JSON / Parquet read and write |
| `sleepguard_ml/preprocess.py` | Resample to 1 Hz, clean out-of-range values |
| `sleepguard_ml/baseline.py` | M0: ODI rule + linear AHI calibration |
| `sleepguard_ml/api.py` | `load_model()`, `analyze()` for the backend |
| `sleepguard_ml/metrics.py` | Event F1, AHI agreement (MAE, ICC, Bland-Altman), severity kappa, screening, bootstrap CI |
| `sleepguard_ml/synthetic.py` | Synthetic nights with labels |
| `sleepguard_ml/converters/` | UCD (PhysioNet) and SHHS / MESA (NSRR) to SGR |
| `scripts/` | Command line tools (below) |

## Commands

```powershell
# synthetic data for the app / backend / dashboard team
python scripts/make_synthetic.py --out ../data/synthetic --n 40 --examples ../docs/interfaces/examples

# M0 on any labelled folder (5-fold calibration)
python scripts/eval_baseline.py --data ../data/synthetic --cv 5
```

**Synthetic results mean nothing.** The generator makes clean dips, so M0 looks almost perfect on it.
Use synthetic data only to test code. Real numbers come from UCD, SHHS and MESA.

## Real data, step by step

### 1. UCD (open, start now)

1. Download the St. Vincent's University Hospital / UCD Sleep Apnea Database from PhysioNet into `data/raw/ucd/`.
2. Save `SubjectDetails` as CSV in the same folder.
3. Check the events parser on one file first:
   ```python
   from sleepguard_ml.converters.ucd import debug_respevt
   debug_respevt("../data/raw/ucd/ucddb002_respevt.txt")
   ```
   Compare the parsed events with the raw lines. Fix `parse_respevt` if columns do not match.
4. Convert, then evaluate:
   ```powershell
   python scripts/convert_ucd.py --src ../data/raw/ucd --out ../data/sgr/ucd --ahi-csv ../data/raw/ucd/SubjectDetails.csv
   python scripts/eval_baseline.py --data ../data/sgr/ucd --cv 5
   ```
   If `pyedflib` will not open a `.rec` file, copy it with an `.edf` extension.

### 2. SHHS / MESA (after NSRR approval, Hiyumi only)

1. Download with the NSRR tools into `data/raw/shhs/` on the secure laptop.
2. Pick ONE AHI variable from the NSRR data dictionary. Write it in the model card.
3. Test on 5 files first: `python scripts/convert_nsrr.py --source shhs ... --limit 5`
4. Then convert all.

## NSRR rules (do not break these)

- SHHS / MESA files and converted Parquet files stay on Hiyumi's secure laptop. Never in git, Drive or Colab.
- Share results (tables, metric plots) only. Never a participant's signal plot.
- Acknowledge `NSRR R24 HL114473` and cite SHHS / MESA in every paper or slide deck.

## Next (plan Section 11.4)

- Week 2: UCD converted, M0 results on UCD
- Week 3: M1 features + XGBoost
- Week 4: M2 CNN-BiLSTM, ONNX export, `load_model("*.onnx")`

## Device data (prototype, Dec 2026)

The prototype firmware sends one line per second over BLE (`W:72,97 F:74,98`, HR first).
These scripts turn it into the agreed CSV and run the model on it.

```powershell
pip install bleak                       # once, for the logger only
cd ml
# 1. record (device on, not connected to a phone); Ctrl+C or --minutes to stop
python scripts/ble_logger.py --out ../data/bench/rest_test.csv --minutes 10
# 2. noise and agreement with the reference oximeter (rest_ref.csv: second,spo2_ref,hr_ref)
python scripts/bench_noise.py ../data/bench/rest_test.csv --ref ../data/bench/rest_ref.csv --plot
# 3. full chain, the same call the backend will make (a bench test gives "insufficient_data": needs 4 h)
python scripts/analyze_device.py ../data/bench/rest_test.csv --model ../data/models/m1_final
```

SpO2 calibration (firmware 0.2.0). The Maxim table SpO2 hides 3-4 % drops, so SpO2 is computed
from the red/IR ratio R with a line fitted against the reference oximeter on breath-hold recordings:

```powershell
python scripts/calibrate_spo2.py ../data/bench/bh1.csv:../data/bench/bh1_ref.csv ../data/bench/bh2.csv:../data/bench/bh2_ref.csv --plot
python scripts/analyze_device.py night.csv --model ../data/models/m1_final --calib ../data/bench/spo2_calib.json
```

`--compare` picks R smoothing and the motion filter (pulse jump) by leave-one-recording-out error;
the choice is stored in the calibration JSON. Rest test noise of calibrated SpO2:
`python scripts/bench_noise.py rest10.csv --calib spo2_calib.json --sensor wrist --plot`.

Model for the device: M1-robust (rest-test SpO2 noise 0.64 % > 0.5 rule). Its referral cutoff is
chosen by CV under device-like noise and stored in the model's meta.json:
`python scripts/cv_cutoff_robust.py --write ../data/models/m1_robust`

Update 12 Dec: with device-like noise (pulse SD 8.6 bpm from the Maxim algorithm) M1-robust
under-predicts and no cutoff reaches sensitivity 0.95. `scripts/cv_device.py` compares M1-robust
with models trained on device-like copies and/or without pulse features, picks one by a fixed rule,
and `--train-final ../data/models/m1_device` trains it on all 428 nights with its cutoff.

Round 2 (12 Dec): the final test showed M1-device fails on smoothed noise, and the prototype's
noise IS smooth second to second (rest test: SD 0.46, second-to-second 0.19; plain random noise
of that size jumps 0.58). `device_noise_profile.py` saves the prototype's own recorded noise,
and `cv_device.py --profile` tests and trains with it.

In Python (backend): `from sleepguard_ml.converters.device import from_device_csv`, then
`analyze(from_device_csv(path), load_model(folder))`. Bench and device data are team members'
own recordings, not NSRR data, but keep them in `data/` (git-ignored) anyway.

## Fairness check and AHI prediction range (Dec 2026)

Both are reporting steps: no model choice is made from the test sets.

1. Prediction range, fitted on cross-validation only (out-of-fold predictions under the recorded
   device noise), on the log scale so it is wider for high AHI (`sleepguard_ml/intervals.py`):

       python scripts/fit_interval.py                                     # look
       python scripts/fit_interval.py --write ../data/models/m1_device2   # save into meta.json

   After that, results have `ahi_low` / `ahi_high` and the dashboard shows the range and a
   "borderline" note when the range crosses the referral cutoff.

2. Subgroups (race/ethnicity, sex, age, BMI) on the SHHS test split, MESA and both, clean and with
   recorded device noise, with the same seeds as `final_eval_device.py`. Also coverage of the range:

       python scripts/eval_subgroups.py --model ../data/models/m1_device2 --profile ../data/bench/device_noise.npz --confirm

   Saves group summaries only (`subgroups_device2.json`, `fig5_subgroups_device2.png`). Check the
   race and sex codes against the NSRR data dictionaries; the script prints the raw codes.
