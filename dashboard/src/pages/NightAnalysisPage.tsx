import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ActionBadge, RiskBadge } from '../components/Badges';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import { DEMO_EVENTS, MODEL_REFER_CUTOFF, RECORDING_DATES } from '../mock/mockData';
import type { AnalysisResult, DetectedEvent, RiskLevel, ScreeningAction, SgrRecording } from '../types';

function downsampleToPath(
  values: (number | null)[],
  minVal: number,
  maxVal: number,
  width = 410,
  xOffset = 40,
  topY = 20,
  bottomY = 130,
  maxPoints = 96,
): string {
  const valid = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length === 0) return '';
  const step = Math.max(1, Math.floor(values.length / maxPoints));
  const points: string[] = [];
  let penDown = false;
  for (let i = 0; i < values.length; i += step) {
    const v = values[i];
    if (v === null || typeof v !== 'number') {
      penDown = false;
      continue;
    }
    const x = xOffset + (i / Math.max(1, values.length - 1)) * width;
    const norm = Math.max(0, Math.min(1, (v - minVal) / (maxVal - minVal)));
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
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    setNotes(patient.notes);
    setNoteSaved(false);
  }, [patient.id, patient.notes]);

  // A loaded AI result replaces the demo patient's note with a draft written from the result
  useEffect(() => {
    if (!result) {
      setNotes(patient.notes);
      return;
    }
    setNoteSaved(false);
    if (result.severity === 'insufficient_data' || result.ahi_est == null) {
      setNotes(
        `Draft from AI result (please review): only ${result.valid_hours.toFixed(1)} h of valid signal; at least 4 h are needed. ` +
          'No AHI estimate. Check the finger sensor and repeat the recording.',
      );
      return;
    }
    const range =
      result.ahi_low != null && result.ahi_high != null ? ` (range ${result.ahi_low.toFixed(1)} to ${result.ahi_high.toFixed(1)})` : '';
    const actionText: Record<ScreeningAction, string> = {
      refer_sleep_lab: 'Refer for a sleep study (PSG).',
      consider_referral: 'Consider referral if symptoms are strong.',
      no_referral: 'Low risk on this night.',
      repeat_recording: 'Repeat the recording.',
    };
    const top = result.explanation?.[0];
    setNotes(
      `Draft from AI result (please review): predicted AHI ${result.ahi_est.toFixed(1)}/h${range}, ${result.severity}. ` +
        `${actionText[result.action]} ${result.events.length} detected events over ${result.valid_hours.toFixed(1)} valid hours` +
        (result.spo2_mean != null ? `; mean SpO₂ ${result.spo2_mean.toFixed(1)}%` : '') +
        (result.spo2_min != null ? `, lowest ${result.spo2_min}%` : '') +
        '.' +
        (top ? ` Main factor: ${top.label.toLowerCase()}${top.value != null ? ` (${top.value}${top.unit ? ' ' + top.unit : ''})` : ''}.` : ''),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const handlePatientChange = (id: string) => {
    setSelectedPatientId(id);
    setSgrData(null);
    setResult(null);
    setSearchParams({ id, date: selectedDate });
  };

  const handleDateChange = (date: string) => {
    setSelectedDate(date);
    setSearchParams({ id: selectedPatientId, date });
  };

  const handleSaveNote = () => {
    setNoteSaved(true);
    if (sgrData || result) {
      // an uploaded recording is not linked to a patient record in this prototype
      setToast('Note kept with this uploaded recording (not linked to a patient record).');
      return;
    }
    updatePatient(patient.id, { notes });
    setToast('Clinical note saved to patient summary.');
  };

  const readJson = async (e: React.ChangeEvent<HTMLInputElement>): Promise<unknown | null> => {
    setFileError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return null;
    try {
      return JSON.parse(await file.text());
    } catch {
      setFileError('Could not read this file as JSON.');
      return null;
    }
  };

  const handleSgrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = (await readJson(e)) as SgrRecording | null;
    if (!parsed) return;
    if (parsed.format !== 'SGR' || !Array.isArray(parsed.spo2) || !Array.isArray(parsed.hr)) {
      setFileError('This is not an SGR v1 recording (expected "format": "SGR", spo2[], hr[]).');
      return;
    }
    setSgrData(parsed);
    setToast(`Loaded recording ${parsed.recording_id} (${(parsed.spo2.length / 3600).toFixed(1)} h at ${parsed.fs} Hz).`);
  };

  const handleResultUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = (await readJson(e)) as AnalysisResult | null;
    if (!parsed) return;
    if (typeof parsed.model_version !== 'string' || !(parsed.severity in SEVERITY_TO_RISK) || !Array.isArray(parsed.events)) {
      setFileError('This is not a SleepGuard result file (I3: expected model_version, severity, action, events[]).');
      return;
    }
    setResult(parsed);
    setToast(`Loaded AI result for ${parsed.recording_id} (model ${parsed.model_version}).`);
  };

  // Send a device CSV (or SGR JSON) to the local backend (backend/app.py), get recording + AI result back
  const API_URL = (import.meta.env.VITE_API_URL as string | undefined) || 'http://127.0.0.1:8000';
  const handleDeviceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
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
      setResult(data.result as AnalysisResult);
      setToast(`Analyzed ${file.name} with model ${data.result.model_version}.`);
    } catch {
      setFileError(`Backend not reachable at ${API_URL}. Start it with: cd backend; uvicorn app:app --host 127.0.0.1 --port 8000`);
    } finally {
      setAnalyzing(false);
    }
  };

  // ---- What to show: loaded files first, synthetic demo data otherwise
  const demoMode = !sgrData && !result;
  const risk: RiskLevel = result ? SEVERITY_TO_RISK[result.severity] : patient.risk;
  const action: ScreeningAction = result ? result.action : patient.action;
  const ahi: number | null = result ? result.ahi_est : patient.risk === 'Insufficient data' ? null : patient.ahi;
  const validHours = result ? result.valid_hours : patient.validHours;
  const odi3 = result ? result.odi3 ?? null : patient.odi;
  const modelVersion = result ? result.model_version : 'demo data';
  const cutoff = result?.refer_cutoff ?? MODEL_REFER_CUTOFF;
  const ahiLow = result?.ahi_low ?? null;
  const ahiHigh = result?.ahi_high ?? null;
  const hasRange = ahiLow != null && ahiHigh != null && risk !== 'Insufficient data';
  const borderline = hasRange && ahiLow! < cutoff && ahiHigh! >= cutoff;
  const idMismatch = Boolean(sgrData && result && sgrData.recording_id !== result.recording_id);

  const startClockSec = sgrData
    ? clockToSec(sgrData.start_time.slice(11, 19))
    : clockToSec(patient.recordingWindow.split('–')[0].trim());
  const nightSec = sgrData
    ? sgrData.spo2.length / (sgrData.fs || 1)
    : result
      ? Math.max(result.valid_hours * 3600, ...result.events.map((ev) => ev.end), 3600)
      : patient.validHours * 3600;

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
      }))
    : demoMode
      ? DEMO_EVENTS.map((ev) => ({ ...ev, offsetSec: (clockToSec(ev.time) - startClockSec + 86400) % 86400 }))
      : [];
  const shownEvents = timelineEvents.filter((ev) => eventFilter === 'all' || ev.prob >= 0.8);
  const MAX_ROWS = 15;

  const handleExportPdf = () => {
    if (!demoMode) {
      const recId = sgrData?.recording_id ?? result?.recording_id ?? 'uploaded';
      addReport({
        patientId: 'UPLOAD',
        patientName: `Uploaded recording ${recId}`,
        studyDate: sgrData ? sgrData.start_time.slice(0, 10) : new Date().toISOString().slice(0, 10),
        risk,
        ahi: ahi ?? 0,
        avgSpo2: result?.spo2_mean ?? sgrSpo2Stats?.meanSpo2 ?? 0,
        format: 'PDF (printed)',
        status: 'Ready',
      });
      setToast(`Print dialog opened for uploaded recording ${recId}: choose "Save as PDF".`);
      setTimeout(() => window.print(), 300);
      return;
    }
    addReport({
      patientId: patient.id,
      patientName: patient.name,
      studyDate: RECORDING_DATES.find((d) => d.value === selectedDate)?.label.split(' (')[0] || patient.lastNight,
      risk,
      ahi: ahi ?? 0,
      avgSpo2: patient.avgSpo2,
      format: 'PDF (printed)',
      status: 'Ready',
    });
    setToast(`Print dialog opened for ${patient.name} (${patient.id}): choose "Save as PDF".`);
    setTimeout(() => window.print(), 300);
  };

  const sgrSpo2Stats = (() => {
    if (!sgrData) return null;
    const validSpo2 = sgrData.spo2.filter((v): v is number => typeof v === 'number');
    const validHr = sgrData.hr.filter((v): v is number => typeof v === 'number');
    if (validSpo2.length === 0) return null;
    const meanSpo2 = validSpo2.reduce((a, b) => a + b, 0) / validSpo2.length;
    const nadirSpo2 = validSpo2.reduce((a, b) => Math.min(a, b), 100);
    const meanHr = validHr.length ? validHr.reduce((a, b) => a + b, 0) / validHr.length : 0;
    return { meanSpo2, nadirSpo2, meanHr };
  })();

  const spo2Path = sgrData
    ? downsampleToPath(sgrData.spo2, 80, 100)
    : 'M 40 36 L 85 38 L 125 42 L 160 74 L 185 45 L 230 48 L 270 112 L 295 52 L 340 120 L 365 55 L 410 88 L 445 42';

  const hrPath = sgrData
    ? downsampleToPath(sgrData.hr, 50, 95)
    : 'M 40 68 L 85 78 L 125 84 L 160 52 L 185 79 L 230 82 L 270 42 L 295 76 L 340 38 L 365 74 L 410 56 L 445 72';

  const meanSpo2 = result?.spo2_mean ?? (sgrSpo2Stats ? sgrSpo2Stats.meanSpo2 : patient.avgSpo2);
  const nadirSpo2 = result?.spo2_min ?? (sgrSpo2Stats ? sgrSpo2Stats.nadirSpo2 : patient.nadirSpo2);
  const displayMeanSpo2 = meanSpo2 != null ? `${meanSpo2.toFixed(1)}%` : '-';
  const displayNadirSpo2 = nadirSpo2 != null ? `${nadirSpo2}%` : '-';
  const displayMeanHr = sgrSpo2Stats && sgrSpo2Stats.meanHr ? `${Math.round(sgrSpo2Stats.meanHr)} bpm` : `${patient.meanHr} bpm`;
  const thresholdY = 130 - ((settings.spo2AlertThreshold - 80) / 20) * 110;

  const TL_X0 = 55;
  const TL_W = 725;
  const tlX = (sec: number) => TL_X0 + (Math.max(0, Math.min(nightSec, sec)) / Math.max(1, nightSec)) * TL_W;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ x: TL_X0 + f * TL_W, label: secToClock(startClockSec + f * nightSec) }));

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
            Load a night's recording (SGR v1) and its AI result (I3) to review them. Without files, synthetic demo data is shown.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 no-print">
          <input ref={sgrInputRef} type="file" accept=".json,application/json" onChange={handleSgrUpload} className="hidden" />
          <input ref={resultInputRef} type="file" accept=".json,application/json" onChange={handleResultUpload} className="hidden" />
          <input ref={deviceInputRef} type="file" accept=".csv,.json" onChange={handleDeviceUpload} className="hidden" />
          <button
            type="button"
            onClick={() => deviceInputRef.current?.click()}
            disabled={analyzing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-60 transition-opacity"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              monitor_heart
            </span>
            <span>{analyzing ? 'Analyzing…' : 'Analyze device night'}</span>
          </button>
          <button type="button" onClick={() => sgrInputRef.current?.click()} className={btnCls}>
            <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary" aria-hidden="true">
              upload_file
            </span>
            <span>Load recording (SGR)</span>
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
            <span>Print / save PDF</span>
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
        <div className="no-print rounded-md bg-light-secondary-container/40 border border-light-secondary/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-body text-body-sm text-light-on-secondary-container">
            {sgrData && (
              <>
                Recording <strong className="font-mono text-mono-sm">{sgrData.recording_id}</strong> ({sgrData.spo2.length} s){' '}
              </>
            )}
            {result && (
              <>
                • AI result <strong className="font-mono text-mono-sm">{result.model_version}</strong>
              </>
            )}
            {!result && ' • No AI result loaded: summary values are demo data.'}
          </span>
          <button
            type="button"
            onClick={() => {
              setSgrData(null);
              setResult(null);
            }}
            className="font-label text-label-sm text-light-secondary hover:underline"
          >
            Clear files
          </button>
        </div>
      )}

      {/* Patient & night selector + AI screening result */}
      <section className={`${cardCls} p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center`}>
        {demoMode ? (
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Patient</span>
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
            <span className="font-mono text-mono-md">{sgrData?.recording_id ?? result?.recording_id}</span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {sgrData
                ? `Started ${sgrData.start_time.slice(0, 10)} at ${sgrData.start_time.slice(11, 16)}, ${(sgrData.spo2.length / 60).toFixed(0)} min recorded`
                : 'AI result only (no recording loaded)'}
            </span>
          </div>
        )}
        <div className="lg:col-span-7 flex flex-wrap items-center justify-between lg:justify-end gap-x-6 gap-y-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-light-outline-variant/40 dark:border-dark-outline-variant">
          <div className="flex flex-col">
            <span className={labelCls}>AI screening result</span>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <RiskBadge risk={risk} />
              <ActionBadge action={action} />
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
            {risk === 'Insufficient data' && ahi != null && (
              <span className="block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                not valid: under 4 h
              </span>
            )}
          </div>
          <div>
            <span className={`${labelCls} block`}>Valid hours</span>
            <span className="font-mono text-mono-md tabular-nums">{validHours.toFixed(1)} h</span>
          </div>
          <div>
            <span className={`${labelCls} block`}>Mean / nadir SpO₂</span>
            <span className="font-mono text-mono-md tabular-nums">
              {displayMeanSpo2} / <span className="text-light-error dark:text-dark-error">{displayNadirSpo2}</span>
            </span>
          </div>
          <div>
            <span className={`${labelCls} block`}>ODI 3%</span>
            <span className="font-mono text-mono-md tabular-nums">{odi3 != null ? `${odi3.toFixed(1)} /h` : '-'}</span>
          </div>
          {result?.t90_min != null && (
            <div>
              <span className={`${labelCls} block`}>Time &lt; 90%</span>
              <span className="font-mono text-mono-md tabular-nums">{result.t90_min.toFixed(1)} min</span>
            </div>
          )}
        </div>

        <p className="lg:col-span-12 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant border-t border-light-outline-variant/40 dark:border-dark-outline-variant pt-3">
          Model <span className="font-mono text-mono-sm">{modelVersion}</span>. Refer for a sleep study when predicted AHI is
          {' '}{cutoff} or more. SleepGuard is a screening tool; a doctor reviews every result and PSG confirms the diagnosis.
          {result && result.quality.warnings.length > 0 && (
            <span className="block mt-1 text-warning">
              Signal quality ({Math.round(result.quality.valid_fraction * 100)}% valid): {result.quality.warnings.join('; ')}
            </span>
          )}
        </p>
      </section>

      {result?.explanation && result.explanation.length > 0 && risk !== 'Insufficient data' && (
        <section className={`${cardCls} p-6 flex flex-col gap-3`}>
          <header>
            <h2 className="font-headline text-headline-sm">Why this estimate</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              The night measures that moved the AI's AHI estimate most (SHAP values of the night model).
            </p>
          </header>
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

      {/* Detected event timeline (no sleep stages: oximetry cannot measure them) */}
      <section className={`${cardCls} p-6 flex flex-col gap-4`}>
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-sm">Detected event timeline</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Each mark is a breathing event found by the AI from SpO₂ and pulse ({timelineEvents.length} events).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-label-sm font-label">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-light-error" />
              probability ≥ 0.8
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-warning" />
              below 0.8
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
              width={Math.max(1.5, (ev.durationSec / Math.max(1, nightSec)) * TL_W)}
              height="26"
              fill={ev.prob >= 0.8 ? '#BA1A1A' : '#B45309'}
              opacity={0.85}
            />
          ))}
          <g fontFamily="Source Code Pro, monospace" fontSize="10" textAnchor="middle" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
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
        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-3">
          <header className="flex items-center justify-between">
            <h2 className="font-headline text-headline-sm">Continuous SpO₂ (%)</h2>
            <span className="font-mono text-mono-sm text-light-error dark:text-dark-error">
              Threshold &lt; {settings.spo2AlertThreshold}%
            </span>
          </header>
          <svg viewBox="0 0 460 150" className="w-full h-40" role="img" aria-label="SpO2 overnight trace">
            <line
              x1="36"
              y1={thresholdY}
              x2="450"
              y2={thresholdY}
              stroke="#BA1A1A"
              strokeWidth="1"
              strokeDasharray="4 3"
            />
            <g fontFamily="Source Code Pro, monospace" fontSize="10" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
              <text x="4" y="24">100</text>
              <text x="8" y="60">94</text>
              <text x="8" y="98">88</text>
              <text x="8" y="132">80</text>
            </g>
            <path d={spo2Path} fill="none" stroke="#00696D" strokeWidth="2.2" strokeLinejoin="round" />
          </svg>
        </article>

        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-3">
          <header className="flex items-center justify-between">
            <h2 className="font-headline text-headline-sm">Heart rate (bpm)</h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Mean {displayMeanHr}
            </span>
          </header>
          <svg viewBox="0 0 460 150" className="w-full h-40" role="img" aria-label="Heart rate overnight trace">
            <g stroke="#DFE2EC" strokeWidth="1" strokeDasharray="3 3" className="dark:opacity-25">
              <line x1="36" y1="30" x2="450" y2="30" />
              <line x1="36" y1="75" x2="450" y2="75" />
              <line x1="36" y1="120" x2="450" y2="120" />
            </g>
            <g fontFamily="Source Code Pro, monospace" fontSize="10" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
              <text x="8" y="34">90</text>
              <text x="8" y="79">70</text>
              <text x="8" y="124">50</text>
            </g>
            <path d={hrPath} fill="none" stroke="#1D4ED8" strokeWidth="2.2" strokeLinejoin="round" />
          </svg>
        </article>
      </section>

      {/* Event table & clinical notes */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <article className={`lg:col-span-7 ${cardCls} p-6 flex flex-col gap-4`}>
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-headline text-headline-sm">Detected event log</h2>
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value as 'all' | 'high')}
              aria-label="Filter detected events"
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-1.5 font-body text-body-sm"
            >
              <option value="all">All events</option>
              <option value="high">Probability ≥ 0.8</option>
            </select>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="border-b border-light-outline-variant/60 dark:border-dark-outline-variant">
                <tr>
                  {['Start time', 'Duration', 'AI probability', 'Lowest SpO₂ after'].map((h) => (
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
                    <td className="py-2.5 pr-3 font-mono text-mono-sm">{ev.prob.toFixed(2)}</td>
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
                {result ? 'The AI found no breathing events in this recording.' : 'No events to show. Load an AI result to see its events.'}
              </p>
            )}
          </div>
        </article>

        <article className="lg:col-span-5 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <header>
            <h2 className="font-headline text-headline-sm">Clinical notes</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Attending physician interpretation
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
            {noteSaved && <span className="font-body text-body-sm text-success">Note saved to EHR summary.</span>}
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
