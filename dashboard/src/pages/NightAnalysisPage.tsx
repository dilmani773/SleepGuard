import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ActionBadge, RiskBadge } from '../components/Badges';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import { DEMO_EVENTS, MODEL_REFER_CUTOFF, RECORDING_DATES } from '../mock/mockData';
import type { AnalysisResult, DetectedEvent, RiskLevel, ScreeningAction, SgrRecording } from '../types';
import { computeRecordingStats, parseRecordingCsv } from '../utils/parseRecordingCsv';
import { downloadReportPdf } from '../utils/exportReport';

/**
 * Bucket-based downsampling so long 1 Hz recordings render fast without missing
 * brief SpO2 drops (mode='min') or spikes (mode='avg').
 */
function downsampleToPath(
  values: (number | null)[],
  minVal: number,
  maxVal: number,
  mode: 'min' | 'avg' = 'avg',
  width = 410,
  xOffset = 40,
  topY = 20,
  bottomY = 130,
  maxPoints = 140,
): string {
  const n = values.length;
  if (n === 0) return '';
  const buckets = Math.min(maxPoints, n);
  const points: string[] = [];
  let penDown = false;
  const span = Math.max(1e-6, maxVal - minVal);

  for (let b = 0; b < buckets; b++) {
    const lo = Math.floor((b / buckets) * n);
    const hi = Math.max(lo + 1, Math.floor(((b + 1) / buckets) * n));
    let sum = 0;
    let count = 0;
    let min = Infinity;

    for (let i = lo; i < hi && i < n; i++) {
      const v = values[i];
      if (typeof v === 'number' && Number.isFinite(v)) {
        sum += v;
        count++;
        if (v < min) min = v;
      }
    }

    if (count === 0) {
      penDown = false;
      continue;
    }

    const chosen = mode === 'min' ? min : sum / count;
    const x = xOffset + (buckets === 1 ? width / 2 : (b / (buckets - 1)) * width);
    const norm = Math.max(0, Math.min(1, (chosen - minVal) / span));
    const y = bottomY - norm * (bottomY - topY);
    points.push(`${penDown ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    penDown = true;
  }

  return points.join(' ');
}

const SEVERITY_TO_RISK: Record<AnalysisResult['severity'], RiskLevel> = {
  normal: 'Normal',
  mild: 'Mild',
  moderate: 'Moderate',
  severe: 'Severe',
  insufficient_data: 'Insufficient data',
};

// "HH:MM" -> seconds after midnight
function clockToSec(hhmm: string): number {
  const [h, m, s] = hhmm.split(':').map(Number);
  return (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
}

function secToClock(sec: number, withSeconds = false): string {
  const t = ((Math.round(sec) % 86400) + 86400) % 86400;
  const h = String(Math.floor(t / 3600)).padStart(2, '0');
  const m = String(Math.floor((t % 3600) / 60)).padStart(2, '0');
  const s = String(t % 60).padStart(2, '0');
  return withSeconds ? `${h}:${m}:${s}` : `${h}:${m}`;
}

interface TimelineEvent extends DetectedEvent {
  offsetSec: number; // seconds from recording start
  source: 'ai' | 'trace' | 'demo';
  dropPct?: number;
}

export function NightAnalysisPage() {
  const { patients, updatePatient, addReport, settings } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const sgrInputRef = useRef<HTMLInputElement>(null);
  const resultInputRef = useRef<HTMLInputElement>(null);
  const deviceInputRef = useRef<HTMLInputElement>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const initialId = searchParams.get('id') || patients[0].id;
  const [selectedPatientId, setSelectedPatientId] = useState(
    patients.some((p) => p.id === initialId) ? initialId : patients[0].id,
  );
  const [selectedDate, setSelectedDate] = useState(searchParams.get('date') || RECORDING_DATES[0].value);
  const [eventFilter, setEventFilter] = useState<'all' | 'high'>('all');
  const [toast, setToast] = useState<string | null>(null);
  const [noteSaved, setNoteSaved] = useState(false);

  const patient = patients.find((p) => p.id === selectedPatientId) || patients[0];
  const [notes, setNotes] = useState(patient.notes);

  // Local files (read in the browser only, nothing is uploaded)
  const [sgrData, setSgrData] = useState<SgrRecording | null>(null);
  const [csvWarnings, setCsvWarnings] = useState<string[]>([]);
  const [uploadedSensor, setUploadedSensor] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const recordingStats = useMemo(() => (sgrData ? computeRecordingStats(sgrData) : null), [sgrData]);

  // Replace demo clinical note whenever a recording or AI result is loaded/cleared
  useEffect(() => {
    setNoteSaved(false);
    if (!sgrData && !result) {
      setNotes(patient.notes);
      return;
    }
    if (result) {
      if (result.severity === 'insufficient_data' || result.ahi_est == null) {
        setNotes(
          `Uploaded recording ${result.recording_id}: only ${result.valid_hours.toFixed(1)} h of valid signal (at least 4 h needed). No AHI estimate. Check finger sensor placement and repeat.`,
        );
        return;
      }
      const rangeText =
        result.ahi_low != null && result.ahi_high != null
          ? ` (range ${result.ahi_low.toFixed(1)} to ${result.ahi_high.toFixed(1)})`
          : '';
      setNotes(
        `AI result draft for ${result.recording_id}: predicted AHI ${result.ahi_est.toFixed(1)}/h${rangeText}, ${result.severity}. ` +
          `${result.events.length} detected events over ${result.valid_hours.toFixed(1)} valid hours` +
          (result.spo2_mean != null ? `; mean SpO₂ ${result.spo2_mean.toFixed(1)}%` : '') +
          (result.spo2_min != null ? `, nadir ${result.spo2_min}%` : '') +
          '. Clinician review required.',
      );
      return;
    }
    if (sgrData && recordingStats) {
      const meanText = recordingStats.meanSpo2 != null ? `${recordingStats.meanSpo2.toFixed(1)}%` : 'N/A';
      const nadirText = recordingStats.nadirSpo2 != null ? `${recordingStats.nadirSpo2}%` : 'N/A';
      const odiText = recordingStats.odi3 != null ? `${recordingStats.odi3.toFixed(1)}/h` : 'N/A';
      setNotes(
        `Uploaded recording ${sgrData.recording_id}: ${(recordingStats.totalSeconds / 60).toFixed(0)} min recorded, ` +
          `${recordingStats.validHours.toFixed(2)} valid h (${Math.round(recordingStats.validFraction * 100)}% valid). ` +
          `Mean SpO₂ ${meanText}, nadir ${nadirText}, trace ODI 3% ${odiText} (${recordingStats.desatEvents.length} >=3% drops). ` +
          `Load an AI result (I3 JSON) for predicted AHI screening.`,
      );
    }
  }, [patient.id, patient.notes, sgrData, result, recordingStats]);

  const handlePatientChange = (id: string) => {
    setSelectedPatientId(id);
    setSgrData(null);
    setCsvWarnings([]);
    setUploadedSensor(null);
    setResult(null);
    setFileError(null);
    setSearchParams({ id, date: selectedDate });
  };

  const handleDateChange = (date: string) => {
    setSelectedDate(date);
    setSearchParams({ id: selectedPatientId, date });
  };

  const handleSaveNote = () => {
    setNoteSaved(true);
    if (sgrData || result) {
      setToast('Note kept with this uploaded recording (not linked to a demo patient).');
      return;
    }
    updatePatient(patient.id, { notes });
    setToast('Clinical note saved to patient summary.');
  };

  const handleRecordingUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    setCsvWarnings([]);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const text = await file.text();
    const isCsv = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';

    if (isCsv) {
      try {
        const parsed = parseRecordingCsv(text, file.name);
        setSgrData(parsed.recording);
        setUploadedSensor(parsed.sensorUsed);
        setCsvWarnings(parsed.warnings);
        // Clear any previous AI result so an old result cannot stay paired with a new CSV
        setResult(null);
        setEventFilter('all');
        setToast(
          `Loaded CSV ${file.name} (${(parsed.recording.spo2.length / 60).toFixed(1)} min, ${parsed.sensorUsed} sensor).`,
        );
      } catch (err) {
        setFileError(err instanceof Error ? err.message : 'Could not parse CSV recording.');
      }
      return;
    }

    try {
      const parsed = JSON.parse(text) as SgrRecording;
      if (parsed.format !== 'SGR' || !Array.isArray(parsed.spo2) || !Array.isArray(parsed.hr)) {
        setFileError('This is not an SGR v1 recording (expected "format": "SGR", spo2[], hr[]) or a device CSV.');
        return;
      }
      setSgrData(parsed);
      setUploadedSensor(parsed.source?.type ?? 'sgr_json');
      setResult((prev) => (prev && prev.recording_id === parsed.recording_id ? prev : null));
      setEventFilter('all');
      setToast(`Loaded recording ${parsed.recording_id} (${(parsed.spo2.length / 3600).toFixed(1)} h at ${parsed.fs} Hz).`);
    } catch {
      setFileError('Could not read this file as JSON or CSV.');
    }
  };

  const handleResultUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as AnalysisResult;
      if (typeof parsed.model_version !== 'string' || !(parsed.severity in SEVERITY_TO_RISK) || !Array.isArray(parsed.events)) {
        setFileError('This is not a SleepGuard result file (I3: expected model_version, severity, action, events[]).');
        return;
      }
      setResult(parsed);
      setToast(`Loaded AI result for ${parsed.recording_id} (model ${parsed.model_version}).`);
    } catch {
      setFileError('Could not read this AI result file as JSON.');
    }
  };

  // Send a device CSV (or SGR JSON) to the local backend (backend/app.py). It calibrates SpO2 from R,
  // runs the SleepGuard model and returns the recording + AI result (with range and explanation).
  const API_URL = (import.meta.env.VITE_API_URL as string | undefined) || 'http://127.0.0.1:8000';
  const handleDeviceAnalyze = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    setCsvWarnings([]);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalyzing(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const resp = await fetch(`${API_URL}/analyze`, { method: 'POST', body });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setFileError(`Backend could not analyze ${file.name}: ${data.detail ?? resp.statusText}`);
        return;
      }
      setSgrData(data.recording as SgrRecording);
      setUploadedSensor(
        file.name.toLowerCase().endsWith('.csv') ? 'sleepguard_clip, SpO2 calibrated' : (data.recording?.source?.type ?? 'sgr_json'),
      );
      setResult(data.result as AnalysisResult);
      setEventFilter('all');
      setToast(`Analyzed ${file.name} with model ${data.result.model_version}.`);
    } catch {
      setFileError(`Backend not reachable at ${API_URL}. Start it with: cd backend; uvicorn app:app --host 127.0.0.1 --port 8000`);
    } finally {
      setAnalyzing(false);
    }
  };

  const clearFiles = () => {
    setSgrData(null);
    setResult(null);
    setCsvWarnings([]);
    setUploadedSensor(null);
    setFileError(null);
  };

  // ---- What to show: uploaded recording/result strictly overrides ALL demo fields
  const demoMode = !sgrData && !result;
  const activeId = sgrData?.recording_id ?? result?.recording_id ?? patient.id;
  const activeName = demoMode ? patient.name : activeId;

  const validHours = result
    ? result.valid_hours
    : recordingStats
      ? recordingStats.validHours
      : patient.validHours;

  const risk: RiskLevel | null = result
    ? SEVERITY_TO_RISK[result.severity]
    : recordingStats
      ? recordingStats.validHours < 4
        ? 'Insufficient data'
        : null
      : patient.risk;

  const action: ScreeningAction | null = result
    ? result.action
    : recordingStats
      ? recordingStats.validHours < 4
        ? 'repeat_recording'
        : null
      : patient.action;

  const ahi: number | null = result
    ? result.ahi_est
    : demoMode
      ? patient.risk === 'Insufficient data'
        ? null
        : patient.ahi
      : null;

  const odi3: number | null = result
    ? result.odi3 ?? recordingStats?.odi3 ?? null
    : recordingStats
      ? recordingStats.odi3
      : patient.odi;

  const t90Min: number | null = result?.t90_min ?? (recordingStats ? recordingStats.t90Min : null);

  const modelVersion = result
    ? result.model_version
    : demoMode
      ? 'demo data'
      : 'no AI result loaded';

  const cutoff = result?.refer_cutoff ?? MODEL_REFER_CUTOFF;
  const ahiLow = result?.ahi_low ?? null;
  const ahiHigh = result?.ahi_high ?? null;
  const hasRange = ahiLow != null && ahiHigh != null && risk != null && risk !== 'Insufficient data';
  const borderline = hasRange && ahiLow! < cutoff && ahiHigh! >= cutoff;
  const idMismatch = Boolean(sgrData && result && sgrData.recording_id !== result.recording_id);

  const startClockSec = sgrData
    ? sgrData.start_time.length >= 19
      ? clockToSec(sgrData.start_time.slice(11, 19))
      : 0
    : demoMode
      ? clockToSec(patient.recordingWindow.split('–')[0].trim())
      : 0;

  const nightSec = sgrData
    ? Math.max(1, sgrData.spo2.length / (sgrData.fs || 1))
    : result
      ? Math.max(result.valid_hours * 3600, ...result.events.map((ev) => ev.end), 3600)
      : Math.max(1, patient.validHours * 3600);

  const nadirIn = (start: number, end: number): number | null => {
    if (!sgrData) return null;
    // the oxygen low comes 10 to 30 s after the breathing event
    const win = sgrData.spo2.slice(Math.max(0, start), Math.min(sgrData.spo2.length, end + 30));
    const valid = win.filter((v): v is number => typeof v === 'number');
    return valid.length ? Math.min(...valid) : null;
  };

  const timelineEvents: TimelineEvent[] = result
    ? result.events.map((ev) => ({
        offsetSec: ev.start,
        time: secToClock(startClockSec + ev.start, true),
        durationSec: ev.end - ev.start,
        prob: ev.prob,
        nadirSpo2: nadirIn(ev.start, ev.end),
        source: 'ai' as const,
      }))
    : recordingStats
      ? recordingStats.desatEvents.map((ev) => ({
          offsetSec: ev.start,
          time: secToClock(startClockSec + ev.start, true),
          durationSec: ev.end - ev.start,
          prob: ev.dropPct >= 4 ? 0.9 : 0.6,
          dropPct: ev.dropPct,
          nadirSpo2: ev.nadirSpo2,
          source: 'trace' as const,
        }))
      : demoMode
        ? DEMO_EVENTS.map((ev) => ({
            ...ev,
            offsetSec: (clockToSec(ev.time) - startClockSec + 86400) % 86400,
            source: 'demo' as const,
          }))
        : [];

  const shownEvents = timelineEvents.filter((ev) => eventFilter === 'all' || ev.prob >= 0.8);
  const MAX_ROWS = 15;

  const meanSpo2 = result?.spo2_mean ?? (recordingStats ? recordingStats.meanSpo2 : demoMode ? patient.avgSpo2 : null);
  const nadirSpo2 = result?.spo2_min ?? (recordingStats ? recordingStats.nadirSpo2 : demoMode ? patient.nadirSpo2 : null);
  const meanHr = recordingStats ? recordingStats.meanHr : demoMode ? patient.meanHr : null;

  const handleExportPdf = () => {
    const studyDate = sgrData
      ? sgrData.start_time.slice(0, 10)
      : RECORDING_DATES.find((d) => d.value === selectedDate)?.label.split(' (')[0] || patient.lastNight;
    const reportRisk: RiskLevel = risk ?? 'Insufficient data';
    const reportAction: ScreeningAction = action ?? 'repeat_recording';
    const reportPatient = demoMode
      ? patient
      : {
          ...patient,
          id: activeId,
          name: activeName,
          age: 0,
          sex: 'Unknown' as unknown as 'Female' | 'Male',
          sensorSerial: uploadedSensor || 'uploaded file',
          risk: reportRisk,
          action: reportAction,
          lastNight: studyDate,
          avgSpo2: meanSpo2 ?? 0,
          nadirSpo2: nadirSpo2 ?? 0,
          odi: odi3 ?? 0,
          ahi: ahi ?? 0,
          eventsCount: timelineEvents.length,
          validHours,
          meanHr: meanHr ?? 0,
          notes,
        };
    const created = addReport({
      patientId: activeId,
      patientName: activeName,
      studyDate,
      risk: reportRisk,
      ahi: ahi ?? 0,
      avgSpo2: meanSpo2 ?? 0,
      format: 'PDF Summary',
      status: 'Ready',
    });
    const filename = downloadReportPdf({
      reportId: created.id,
      patient: reportPatient,
      studyDate,
      risk: reportRisk,
      action: reportAction,
      ahi,
      ahiLow,
      ahiHigh,
      ahiRangeLevel: result?.ahi_range_level ?? null,
      referCutoff: cutoff,
      validHours,
      avgSpo2: meanSpo2,
      nadirSpo2,
      odi3,
      t90Min,
      meanHr,
      eventsCount: timelineEvents.length,
      events: timelineEvents,
      modelVersion,
      qualityWarnings: combinedWarnings,
      validFraction: result?.quality.valid_fraction ?? recordingStats?.validFraction ?? null,
      explanation: result?.explanation,
      notes,
      settings,
      generatedAt: created.generatedAt,
    });
    setToast(`Downloaded ${filename} and added to Reports.`);
  };

  // ---- Dynamic chart scaling so real CSV/SGR recordings never clip or show old demo traces
  const spo2MinBound = nadirSpo2 != null && nadirSpo2 < 80 ? Math.max(50, Math.floor(nadirSpo2 / 5) * 5 - 5) : 80;
  const spo2MaxBound = 100;
  const spo2Ticks = [
    spo2MaxBound,
    Math.round(spo2MinBound + (spo2MaxBound - spo2MinBound) * 0.67),
    Math.round(spo2MinBound + (spo2MaxBound - spo2MinBound) * 0.33),
    spo2MinBound,
  ];
  const thresholdY = 130 - ((settings.spo2AlertThreshold - spo2MinBound) / (spo2MaxBound - spo2MinBound)) * 110;

  const spo2Path = sgrData
    ? downsampleToPath(sgrData.spo2, spo2MinBound, spo2MaxBound, 'min')
    : demoMode
      ? 'M 40 36 L 85 38 L 125 42 L 160 74 L 185 45 L 230 48 L 270 112 L 295 52 L 340 120 L 365 55 L 410 88 L 445 42'
      : '';

  const hrMinBound =
    recordingStats?.hrMin != null ? Math.max(30, Math.floor((recordingStats.hrMin - 5) / 10) * 10) : 50;
  const hrMaxBound =
    recordingStats?.hrMax != null ? Math.min(220, Math.ceil((recordingStats.hrMax + 5) / 10) * 10) : 90;
  const hrTicks = [hrMaxBound, Math.round((hrMinBound + hrMaxBound) / 2), hrMinBound];

  const hrPath = sgrData
    ? downsampleToPath(sgrData.hr, hrMinBound, hrMaxBound, 'avg')
    : demoMode
      ? 'M 40 68 L 85 78 L 125 84 L 160 52 L 185 79 L 230 82 L 270 42 L 295 76 L 340 38 L 365 74 L 410 56 L 445 72'
      : '';

  const displayMeanSpo2 = meanSpo2 != null ? `${meanSpo2.toFixed(1)}%` : '-';
  const displayNadirSpo2 = nadirSpo2 != null ? `${nadirSpo2}%` : '-';
  const displayMeanHr = meanHr != null ? `${Math.round(meanHr)} bpm` : '-';

  const TL_X0 = 55;
  const TL_W = 725;
  const tlX = (sec: number) => TL_X0 + (Math.max(0, Math.min(nightSec, sec)) / Math.max(1, nightSec)) * TL_W;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    x: TL_X0 + f * TL_W,
    label: secToClock(startClockSec + f * nightSec),
  }));
  const chartTicks = [0, 0.5, 1].map((f) => ({
    x: 40 + f * 410,
    anchor: f === 0 ? 'start' : f === 1 ? 'end' : 'middle',
    label: secToClock(startClockSec + f * nightSec),
  }));

  const combinedWarnings = [
    ...csvWarnings,
    ...(result?.quality.warnings ?? []),
  ];

  const cardCls =
    'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md shadow-sm';
  const labelCls = 'font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant';
  const btnCls =
    'inline-flex items-center gap-2 px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors duration-state-change';

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg">Overnight Oximetry &amp; AI Screening</h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Load a recording (device CSV or SGR v1 JSON) and optionally its AI result (I3 JSON). Without files, synthetic demo data is shown.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 no-print">
          <input
            ref={sgrInputRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            onChange={handleRecordingUpload}
            className="hidden"
          />
          <input
            ref={resultInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleResultUpload}
            className="hidden"
          />
          <input ref={deviceInputRef} type="file" accept=".csv,.json" onChange={handleDeviceAnalyze} className="hidden" />
          <button
            type="button"
            onClick={() => deviceInputRef.current?.click()}
            disabled={analyzing}
            title="Calibrated SpO2 and the AI result, from the local backend"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-60 transition-opacity"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              monitor_heart
            </span>
            <span>{analyzing ? 'Analyzing…' : 'Analyze device night (AI)'}</span>
          </button>
          <button type="button" onClick={() => sgrInputRef.current?.click()} className={btnCls}>
            <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary" aria-hidden="true">
              upload_file
            </span>
            <span>Load recording (SGR / CSV)</span>
          </button>
          <button type="button" onClick={() => resultInputRef.current?.click()} className={btnCls}>
            <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary" aria-hidden="true">
              psychology
            </span>
            <span>Load AI result</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>Export report</span>
          </button>
        </div>
      </div>

      <Toast message={toast} onClose={() => setToast(null)} />

      {(fileError || idMismatch) && (
        <div role="alert" className="rounded-md bg-light-error-container text-light-on-error-container px-4 py-3 flex items-center gap-2">
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            error
          </span>
          <span className="font-body text-body-md">
            {fileError ||
              `The AI result (${result?.recording_id}) is for a different recording than the one loaded (${sgrData?.recording_id}).`}
          </span>
        </div>
      )}

      {!demoMode && (
        <div className="rounded-md bg-light-secondary-container/40 border border-light-secondary/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-body text-body-sm text-light-on-secondary-container">
            {sgrData && (
              <>
                Recording <strong className="font-mono text-mono-sm">{sgrData.recording_id}</strong> (
                {(sgrData.spo2.length / 60).toFixed(0)} min
                {uploadedSensor ? `, ${uploadedSensor}` : ''})
              </>
            )}
            {result ? (
              <>
                {sgrData ? ' • ' : ''}AI result <strong className="font-mono text-mono-sm">{result.model_version}</strong>
              </>
            ) : (
              ' • Trace stats shown from uploaded file (no AI result loaded).'
            )}
          </span>
          <button
            type="button"
            onClick={clearFiles}
            className="font-label text-label-sm text-light-secondary hover:underline"
          >
            Clear files
          </button>
        </div>
      )}

      {/* Patient & night selector (demo) OR Uploaded recording info + screening summary */}
      <section className={`${cardCls} p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center`}>
        {demoMode ? (
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1">
              <span className={labelCls}>Patient (demo)</span>
              <select
                value={selectedPatientId}
                onChange={(e) => handlePatientChange(e.target.value)}
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className={labelCls}>Recording night</span>
              <select
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
              >
                {RECORDING_DATES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <div className="lg:col-span-5 flex flex-col gap-1">
            <span className={labelCls}>Uploaded recording</span>
            <span className="font-mono text-mono-md break-all">{activeId}</span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {sgrData
                ? `Start ${sgrData.start_time.slice(0, 10)} ${sgrData.start_time.slice(11, 16) || '00:00'} • ${(nightSec / 60).toFixed(0)} min recorded (${Math.round((recordingStats?.validFraction ?? 0) * 100)}% valid)`
                : 'AI result JSON only (no recording trace loaded)'}
            </span>
          </div>
        )}

        <div className="lg:col-span-7 flex flex-wrap items-center justify-between lg:justify-end gap-x-6 gap-y-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-light-outline-variant/40 dark:border-dark-outline-variant">
          <div className="flex flex-col">
            <span className={labelCls}>AI screening result</span>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              {risk ? (
                <RiskBadge risk={risk} />
              ) : (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                  Awaiting AI result
                </span>
              )}
              {action && <ActionBadge action={action} />}
            </div>
          </div>
          <div>
            <span className={`${labelCls} block`}>Predicted AHI</span>
            <span className="font-mono text-mono-md tabular-nums">{ahi != null ? `${ahi.toFixed(1)} /h` : '-'}</span>
            {hasRange && (
              <span className="block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                range {ahiLow!.toFixed(1)} to {ahiHigh!.toFixed(1)} ({Math.round((result?.ahi_range_level ?? 0.9) * 100)}%)
              </span>
            )}
            {borderline && (
              <span className="block font-label text-label-sm text-warning">borderline: range crosses {cutoff}</span>
            )}
            {risk === 'Insufficient data' && (
              <span className="block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                not valid: under 4 h
              </span>
            )}
            {!demoMode && !result && risk !== 'Insufficient data' && (
              <span className="block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                load I3 JSON
              </span>
            )}
          </div>
          <div>
            <span className={`${labelCls} block`}>Valid hours</span>
            <span className="font-mono text-mono-md tabular-nums">{validHours.toFixed(2)} h</span>
          </div>
          <div>
            <span className={`${labelCls} block`}>Mean / nadir SpO₂</span>
            <span className="font-mono text-mono-md tabular-nums">
              {displayMeanSpo2} / <span className="text-light-error dark:text-dark-error">{displayNadirSpo2}</span>
            </span>
          </div>
          <div>
            <span className={`${labelCls} block`}>{result ? 'ODI 3%' : recordingStats ? 'ODI 3% (trace)' : 'ODI 3%'}</span>
            <span className="font-mono text-mono-md tabular-nums">{odi3 != null ? `${odi3.toFixed(1)} /h` : '-'}</span>
          </div>
          {t90Min != null && (
            <div>
              <span className={`${labelCls} block`}>Time &lt; 90%</span>
              <span className="font-mono text-mono-md tabular-nums">{t90Min.toFixed(1)} min</span>
            </div>
          )}
        </div>

        <p className="lg:col-span-12 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant border-t border-light-outline-variant/40 dark:border-dark-outline-variant pt-3">
          Model <span className="font-mono text-mono-sm">{modelVersion}</span>. Refer for a sleep study when predicted AHI is{' '}
          {cutoff} or more. SleepGuard is a screening tool; a doctor reviews every result and PSG confirms the diagnosis.
          {combinedWarnings.length > 0 && (
            <span className="block mt-1 text-warning">
              Signal quality{result ? ` (${Math.round(result.quality.valid_fraction * 100)}% valid)` : ''}:{' '}
              {combinedWarnings.join('; ')}
            </span>
          )}
        </p>
      </section>

      {result?.explanation && result.explanation.length > 0 && risk !== 'Insufficient data' && (
        <section className={`${cardCls} p-6 flex flex-col gap-3`}>
          <div>
            <h2 className="font-headline text-headline-sm">Why this estimate</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              The night measures that moved the AI's AHI estimate most (SHAP values of the night model).
            </p>
          </div>
          <ul className="flex flex-col gap-2">
            {(() => {
              const maxAbs = Math.max(...result.explanation.map((x) => Math.abs(x.effect)), 1e-6);
              return result.explanation.map((x) => (
                <li key={x.feature} className="grid grid-cols-12 items-center gap-3">
                  <span className="col-span-5 font-body text-body-md">
                    {x.label}
                    {x.value != null && (
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {' '}({x.value}
                        {x.unit ? ` ${x.unit}` : ''})
                      </span>
                    )}
                  </span>
                  <span className="col-span-5 h-3 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                    <span
                      className={`block h-full ${x.effect > 0 ? 'bg-light-error' : 'bg-success'}`}
                      style={{ width: `${(Math.abs(x.effect) / maxAbs) * 100}%` }}
                    />
                  </span>
                  <span className={`col-span-2 font-label text-label-sm ${x.effect > 0 ? 'text-light-error' : 'text-success'}`}>
                    {x.effect > 0 ? 'raises' : 'lowers'}
                  </span>
                </li>
              ));
            })()}
          </ul>
        </section>
      )}

      {/* Detected event timeline */}
      <section className={`${cardCls} p-6 flex flex-col gap-4`}>
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-sm">
              {result || demoMode ? 'Detected event timeline' : 'Oxygen-drop timeline (≥3% from trace)'}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {result
                ? `Each mark is a breathing event found by the AI from SpO₂ and pulse (${timelineEvents.length} events).`
                : recordingStats
                  ? `Showing ${timelineEvents.length} oxygen-drop events (≥3% below baseline) found directly in your uploaded file.`
                  : `Each mark is a synthetic demo event (${timelineEvents.length} events).`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-label-sm font-label">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-light-error" />
              {result || demoMode ? 'probability ≥ 0.8' : 'deep drop (≥4%)'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-warning" />
              {result || demoMode ? 'below 0.8' : 'moderate drop'}
            </span>
          </div>
        </header>

        <svg viewBox="0 0 800 70" className="w-full h-20" role="img" aria-label="Detected event timeline">
          <rect x={TL_X0} y="14" width={TL_W} height="26" rx="3" fill="#EBEEF1" className="dark:opacity-20" />
          {timelineEvents.map((ev, i) => (
            <rect
              key={`${ev.offsetSec}-${i}`}
              x={tlX(ev.offsetSec)}
              y="14"
              width={Math.max(2, (ev.durationSec / Math.max(1, nightSec)) * TL_W)}
              height="26"
              fill={ev.prob >= 0.8 ? '#BA1A1A' : '#B45309'}
              opacity={0.85}
            />
          ))}
          <g
            fontFamily="Source Code Pro, monospace"
            fontSize="10"
            textAnchor="middle"
            className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant"
          >
            {ticks.map((t) => (
              <text key={t.x} x={t.x} y="60">
                {t.label}
              </text>
            ))}
          </g>
        </svg>
        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Oximetry cannot tell apnea from hypopnea, obstructive from central events, or sleep stages, so these are not shown. AHI is per hour of recording.
        </p>
      </section>

      {/* SpO2 & Heart Rate Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <article className={`${cardCls} p-6 flex flex-col gap-3`}>
          <header className="flex items-center justify-between">
            <h2 className="font-headline text-headline-sm">Continuous SpO₂ (%)</h2>
            <span className="font-mono text-mono-sm text-light-error dark:text-dark-error">
              Threshold &lt; {settings.spo2AlertThreshold}%
            </span>
          </header>
          {spo2Path ? (
            <svg viewBox="0 0 460 155" className="w-full h-44" role="img" aria-label="SpO2 overnight trace">
              {thresholdY >= 15 && thresholdY <= 135 && (
                <line
                  x1="40"
                  y1={thresholdY}
                  x2="450"
                  y2={thresholdY}
                  stroke="#BA1A1A"
                  strokeWidth="1"
                  strokeDasharray="4 3"
                />
              )}
              <g fontFamily="Source Code Pro, monospace" fontSize="10" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
                <text x="4" y="24">{spo2Ticks[0]}</text>
                <text x="8" y="60">{spo2Ticks[1]}</text>
                <text x="8" y="96">{spo2Ticks[2]}</text>
                <text x="8" y="132">{spo2Ticks[3]}</text>
              </g>
              <path d={spo2Path} fill="none" stroke="#00696D" strokeWidth="2.2" strokeLinejoin="round" />
              <g fontFamily="Source Code Pro, monospace" fontSize="10" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
                {chartTicks.map((t) => (
                  <text key={t.x} x={t.x} y="149" textAnchor={t.anchor as 'start' | 'middle' | 'end'}>
                    {t.label}
                  </text>
                ))}
              </g>
            </svg>
          ) : (
            <div className="h-44 flex items-center justify-center rounded bg-light-surface-container-low dark:bg-dark-surface-container font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {result && !sgrData
                ? 'Load the recording (SGR or CSV) to display the SpO₂ trace.'
                : 'No valid SpO₂ samples found in this recording.'}
            </div>
          )}
        </article>

        <article className={`${cardCls} p-6 flex flex-col gap-3`}>
          <header className="flex items-center justify-between">
            <h2 className="font-headline text-headline-sm">Heart rate (bpm)</h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Mean {displayMeanHr}
            </span>
          </header>
          {hrPath ? (
            <svg viewBox="0 0 460 155" className="w-full h-44" role="img" aria-label="Heart rate overnight trace">
              <g stroke="#DFE2EC" strokeWidth="1" strokeDasharray="3 3" className="dark:opacity-25">
                <line x1="40" y1="24" x2="450" y2="24" />
                <line x1="40" y1="77" x2="450" y2="77" />
                <line x1="40" y1="130" x2="450" y2="130" />
              </g>
              <g fontFamily="Source Code Pro, monospace" fontSize="10" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
                <text x="6" y="28">{hrTicks[0]}</text>
                <text x="6" y="81">{hrTicks[1]}</text>
                <text x="6" y="134">{hrTicks[2]}</text>
              </g>
              <path d={hrPath} fill="none" stroke="#1D4ED8" strokeWidth="2.2" strokeLinejoin="round" />
              <g fontFamily="Source Code Pro, monospace" fontSize="10" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
                {chartTicks.map((t) => (
                  <text key={t.x} x={t.x} y="149" textAnchor={t.anchor as 'start' | 'middle' | 'end'}>
                    {t.label}
                  </text>
                ))}
              </g>
            </svg>
          ) : (
            <div className="h-44 flex items-center justify-center rounded bg-light-surface-container-low dark:bg-dark-surface-container font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {result && !sgrData
                ? 'Load the recording (SGR or CSV) to display the heart rate trace.'
                : 'No valid pulse samples found in this recording.'}
            </div>
          )}
        </article>
      </section>

      {/* Event table & clinical notes */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <article className={`lg:col-span-7 ${cardCls} p-6 flex flex-col gap-4`}>
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-headline text-headline-sm">
              {result || demoMode ? 'Detected event log' : 'Trace desaturation log'}
            </h2>
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value as 'all' | 'high')}
              aria-label="Filter detected events"
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-1.5 font-body text-body-sm"
            >
              <option value="all">All events</option>
              <option value="high">{result || demoMode ? 'Probability ≥ 0.8' : 'Deep drops (≥ 4%)'}</option>
            </select>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="border-b border-light-outline-variant/60 dark:border-dark-outline-variant">
                <tr>
                  {[
                    'Start time',
                    'Duration',
                    result || demoMode ? 'AI probability' : 'SpO₂ drop',
                    'Lowest SpO₂ after',
                  ].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="py-2 pr-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant">
                {shownEvents.slice(0, MAX_ROWS).map((ev, i) => (
                  <tr key={`${ev.time}-${i}`} className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container">
                    <td className="py-2.5 pr-3 font-mono text-mono-sm">{ev.time}</td>
                    <td className="py-2.5 pr-3 font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {ev.durationSec}s
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-mono-sm">
                      {ev.source === 'trace' && ev.dropPct != null ? `-${ev.dropPct.toFixed(1)}%` : ev.prob.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-mono-sm text-light-error dark:text-dark-error">
                      {ev.nadirSpo2 != null ? `${ev.nadirSpo2}%` : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shownEvents.length > MAX_ROWS && (
              <p className="pt-2 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Showing the first {MAX_ROWS} of {shownEvents.length} events.
              </p>
            )}
            {shownEvents.length === 0 && (
              <p className="pt-2 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {result
                  ? 'The AI found no breathing events in this recording.'
                  : recordingStats
                    ? 'No ≥3% oxygen desaturation drops (lasting ≥10 s) detected in this recording.'
                    : 'No events to show.'}
              </p>
            )}
          </div>
        </article>

        <article className={`${cardCls} lg:col-span-5 p-6 flex flex-col gap-4`}>
          <header>
            <h2 className="font-headline text-headline-sm">Clinical notes</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {demoMode ? 'Attending physician interpretation (demo)' : 'Draft summary for uploaded recording'}
            </p>
          </header>
          <textarea
            rows={6}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setNoteSaved(false);
            }}
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-3 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
          />
          <div className="flex items-center justify-between gap-3">
            {noteSaved && <span className="font-body text-body-sm text-success">Note saved.</span>}
            <button
              type="button"
              onClick={handleSaveNote}
              className="ml-auto px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:bg-light-primary transition-colors duration-state-change"
            >
              Save clinical note
            </button>
          </div>
        </article>
      </section>
    </>
  );
}
