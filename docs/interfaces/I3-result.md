# I3: Analysis result (model output) v1

Owner: Data / ML. Source of truth: `ml/sleepguard_ml/schemas.py` (`AnalysisResult`).
Made by `analyze()` in `ml/sleepguard_ml/api.py`, or `ml/scripts/analyze_device.py --json`.
Read by the clinician dashboard (`dashboard/src/types.ts`, `AnalysisResult`).

Examples: `docs/interfaces/examples/result_example_*.json`. They were made by running the
baseline model (`sg-m0`, ODI rule) on the synthetic `sgr_example_*.json` files, so the numbers
show the format only, not the accuracy of the real model (`sg-m1-0.5.0`, M1-device2).

| Field | Type | Meaning |
|---|---|---|
| `recording_id` | string | Same as the SGR file it came from (I2). |
| `model_version` | string | e.g. `sg-m1-0.5.0`. Show it on every report. |
| `valid_hours` | number | Hours with valid SpO2. Under 4 h gives `insufficient_data`. |
| `ahi_est` | number or null | Predicted AHI (events/h of recording). null when no valid data. |
| `severity` | `normal` / `mild` / `moderate` / `severe` / `insufficient_data` | From `ahi_est` with cutoffs 5, 15, 30. |
| `action` | `no_referral` / `consider_referral` / `refer_sleep_lab` / `repeat_recording` | Refer when `ahi_est` is at or above the model's referral cutoff (12.5 for `sg-m1-0.5.0`). |
| `refer_cutoff` | number or null | The model's referral cutoff (12.5 for `sg-m1-0.5.0`). |
| `ahi_low`, `ahi_high` | number or null | Prediction range for the AHI, when the model has one (`fit_interval.py`). About `ahi_range_level` of nights have their true AHI inside it. A range that crosses `refer_cutoff` is "borderline". |
| `ahi_range_level` | number or null | e.g. 0.9. |
| `odi3` | number or null | Oxygen desaturation index, 3% drops per hour. |
| `spo2_mean`, `spo2_min` | number or null | Mean and lowest SpO2 (%). |
| `t90_min` | number or null | Minutes with SpO2 below 90%. |
| `events` | list of `{start, end, prob}` | Detected events. `start`/`end` are seconds from the SGR `start_time`; `prob` is the model's event probability (1.0 for the baseline). |
| `explanation` | list of `{feature, label, value, unit, effect}` | Top 4 night measures behind the AHI estimate (TreeSHAP on the night model, M1 only). `effect` is on the log(1 + AHI) scale: above 0 raises the estimate, below 0 lowers it. |
| `quality.valid_fraction` | number | Share of seconds with valid SpO2 (0 to 1). |
| `quality.warnings` | list of string | e.g. `low signal 04:19 to 04:31` (clock time). |

What the result cannot say: the model only sees SpO2 and pulse. It cannot tell apnea from
hypopnea, obstructive from central events, or sleep from wake (AHI is per recording hour),
and it has no sleep stages. The dashboard must not show these.

Changes need a PR approved by everyone who uses the format, and a version bump.
