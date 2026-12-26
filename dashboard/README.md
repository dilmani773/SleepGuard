# SleepGuard Clinician Dashboard

React + TypeScript + Vite + Tailwind CSS frontend for the SleepGuard clinical portal.

## Run locally

```bash
cd dashboard
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Pages

- `/login`: Clinician sign-in with validation, password visibility toggle, and Demo Mode
- `/`: overview with patient count, referrals, mean predicted AHI, cohort AHI and SpO₂ trend, severity donut, recent alerts and patients
- `/patients`: Searchable, filterable, sortable cohort directory with pagination, responsive mobile cards, and Add Patient modal
- `/patients/:id`: Patient profile, physiological metrics, predicted AHI by night, night history timeline, and Edit Patient modal
- `/night-analysis`: AI screening result (severity, action, predicted AHI, valid hours, ODI, quality warnings), detected event timeline and log, SpO₂ and pulse traces, clinical notes. Load a recording (**SGR v1**, `docs/interfaces/I2-sgr.md`) and its AI result (**I3**, `docs/interfaces/I3-result.md`) from local JSON files; try `docs/interfaces/examples/sgr_example_moderate.json` with `result_example_moderate.json`.
- `/alerts`: Clinical alert triage with severity/read filters and mark-all-as-read
- `/reports`: Report generation history and CSV download
- `/settings`: clinician profile, SpO₂ chart threshold, notification toggles and dark mode. The referral cutoff (12.5) is shown read-only because it belongs to the validated model.

## What the dashboard must not show

The model only sees SpO₂ and pulse from a fingertip sensor. So the dashboard shows no sleep stages
(hypnogram), no apnea/hypopnea or obstructive/central labels, and no CPAP data. AHI is per hour of
recording. Every result shows the model version and the note that a doctor decides and PSG confirms.

> All demo patient records in this dashboard are synthetic. SleepGuard is a screening research prototype, not a medical device.
