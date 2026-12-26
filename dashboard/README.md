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

- `/login` — Clinician sign-in with validation, password visibility toggle, and Demo Mode
- `/` — Overview dashboard with KPI cards, cohort sleep/SpO₂ trend chart (7D/14D/30D), SGR severity donut chart, recent alerts, and recent patient activity
- `/patients` — Searchable, filterable, sortable cohort directory with pagination, responsive mobile cards, and Add Patient modal
- `/patients/:id` — Patient profile, physiological metrics, 7-night AHI trend, night history timeline, and Edit Patient modal
- `/night-analysis` — Sleep-stage hypnogram, continuous SpO₂ & heart rate traces, respiratory event log, clinical notes editor, and optional local **SGR v1 JSON** viewer (`docs/interfaces/I2-sgr.md`)
- `/alerts` — Clinical alert triage with severity/read filters and mark-all-as-read
- `/reports` — Report generation history and CSV download
- `/settings` — Clinician profile, screening alert thresholds, notification toggles, and dark workstation mode

> All demo patient records in this dashboard are synthetic. SleepGuard is a screening research prototype, not a medical device.
