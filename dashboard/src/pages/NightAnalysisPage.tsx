import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RiskBadge } from '../components/Badges';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import { RECORDING_DATES, RESPIRATORY_EVENTS } from '../mock/mockData';
import type { SgrRecording } from '../types';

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

export function NightAnalysisPage() {
  const { patients, updatePatient, addReport, settings } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const initialId = searchParams.get('id') || patients[0].id;
  const [selectedPatientId, setSelectedPatientId] = useState(
    patients.some((p) => p.id === initialId) ? initialId : patients[0].id,
  );
  const [selectedDate, setSelectedDate] = useState(searchParams.get('date') || RECORDING_DATES[0].value);
  const [eventFilter, setEventFilter] = useState('All');
  const [toast, setToast] = useState<string | null>(null);
  const [noteSaved, setNoteSaved] = useState(false);

  const patient = patients.find((p) => p.id === selectedPatientId) || patients[0];
  const [notes, setNotes] = useState(patient.notes);

  // Optional local SGR v1 JSON recording preview (client-side only)
  const [sgrData, setSgrData] = useState<SgrRecording | null>(null);
  const [sgrError, setSgrError] = useState<string | null>(null);

  useEffect(() => {
    setNotes(patient.notes);
    setNoteSaved(false);
  }, [patient.id, patient.notes]);

  const filteredEvents = RESPIRATORY_EVENTS.filter((ev) => eventFilter === 'All' || ev.type === eventFilter);

  const handlePatientChange = (id: string) => {
    setSelectedPatientId(id);
    setSgrData(null);
    setSearchParams({ id, date: selectedDate });
  };

  const handleDateChange = (date: string) => {
    setSelectedDate(date);
    setSearchParams({ id: selectedPatientId, date });
  };

  const handleSaveNote = () => {
    updatePatient(patient.id, { notes });
    setNoteSaved(true);
    setToast('Clinical note saved to patient summary.');
  };

  const handleExportPdf = () => {
    addReport({
      patientId: patient.id,
      patientName: patient.name,
      studyDate: RECORDING_DATES.find((d) => d.value === selectedDate)?.label.split(' (')[0] || patient.lastNight,
      risk: patient.risk,
      ahi: patient.ahi,
      avgSpo2: patient.avgSpo2,
      format: 'PDF Summary',
      status: 'Ready',
    });
    setToast(`Polysomnography PDF exported for ${patient.name} (${patient.id}).`);
  };

  const handleSgrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setSgrError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SgrRecording;
      if (parsed.format !== 'SGR' || !Array.isArray(parsed.spo2) || !Array.isArray(parsed.hr)) {
        setSgrError('File does not match SGR v1 format (expected format: "SGR", spo2[], hr[]).');
        return;
      }
      setSgrData(parsed);
      setToast(`Loaded local SGR v1 recording: ${parsed.recording_id} (${parsed.spo2.length} samples at ${parsed.fs} Hz).`);
    } catch {
      setSgrError('Could not parse JSON file. Select a valid SGR v1 JSON recording.');
    }
    e.target.value = '';
  };

  const sgrSpo2Stats = (() => {
    if (!sgrData) return null;
    const validSpo2 = sgrData.spo2.filter((v): v is number => typeof v === 'number');
    const validHr = sgrData.hr.filter((v): v is number => typeof v === 'number');
    if (validSpo2.length === 0) return null;
    const meanSpo2 = validSpo2.reduce((a, b) => a + b, 0) / validSpo2.length;
    const nadirSpo2 = Math.min(...validSpo2);
    const meanHr = validHr.length ? validHr.reduce((a, b) => a + b, 0) / validHr.length : 0;
    return { meanSpo2, nadirSpo2, meanHr };
  })();

  const spo2Path = sgrData
    ? downsampleToPath(sgrData.spo2, 80, 100)
    : 'M 40 36 L 85 38 L 125 42 L 160 74 L 185 45 L 230 48 L 270 112 L 295 52 L 340 120 L 365 55 L 410 88 L 445 42';

  const hrPath = sgrData
    ? downsampleToPath(sgrData.hr, 50, 95)
    : 'M 40 68 L 85 78 L 125 84 L 160 52 L 185 79 L 230 82 L 270 42 L 295 76 L 340 38 L 365 74 L 410 56 L 445 72';

  const displayMeanSpo2 = sgrSpo2Stats ? `${sgrSpo2Stats.meanSpo2.toFixed(1)}%` : `${patient.avgSpo2.toFixed(1)}%`;
  const displayNadirSpo2 = sgrSpo2Stats ? `${sgrSpo2Stats.nadirSpo2}%` : `${patient.nadirSpo2}%`;
  const displayMeanHr = sgrSpo2Stats && sgrSpo2Stats.meanHr ? `${Math.round(sgrSpo2Stats.meanHr)} bpm` : `${patient.meanHr} bpm`;
  const thresholdY = 130 - ((settings.spo2AlertThreshold - 80) / 20) * 110;

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg">Overnight Polysomnography &amp; Oximetry</h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Inspect synchronized sleep stages, continuous SpO₂, heart rate, and SGR v1 recordings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 no-print">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleSgrUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary" aria-hidden="true">
              upload_file
            </span>
            <span>Load SGR v1 JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      <Toast message={toast} onClose={() => setToast(null)} />

      {sgrError && (
        <div
          role="alert"
          className="rounded-md bg-light-error-container text-light-on-error-container px-4 py-3 flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            error
          </span>
          <span className="font-body text-body-md">{sgrError}</span>
        </div>
      )}

      {sgrData && (
        <div className="rounded-md bg-light-secondary-container/40 border border-light-secondary/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-body text-body-sm text-light-on-secondary-container">
            Viewing local SGR v1 file:{' '}
            <strong className="font-mono text-mono-sm">{sgrData.recording_id}</strong> ({sgrData.spo2.length} samples • fs={sgrData.fs} Hz)
          </span>
          <button
            type="button"
            onClick={() => setSgrData(null)}
            className="font-label text-label-sm text-light-secondary hover:underline"
          >
            Clear local file
          </button>
        </div>
      )}

      {/* Patient & Date Selector + SGR Classification */}
      <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-5 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Patient
            </span>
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
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Recording night
            </span>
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

        <div className="lg:col-span-6 flex flex-wrap items-center justify-between lg:justify-end gap-4 pt-2 lg:pt-0 border-t lg:border-t-0 border-light-outline-variant/40 dark:border-dark-outline-variant">
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              SGR classification
            </span>
            <div className="flex items-center gap-2 mt-1">
              <RiskBadge risk={patient.risk} />
              <span className="font-mono text-mono-md tabular-nums">AHI {patient.ahi} /hr</span>
            </div>
          </div>
          <div className="flex items-center gap-4 border-l border-light-outline-variant/60 dark:border-dark-outline-variant pl-4">
            <div>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                Mean SpO₂
              </span>
              <span className="font-mono text-mono-md tabular-nums">{displayMeanSpo2}</span>
            </div>
            <div>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                Nadir SpO₂
              </span>
              <span className="font-mono text-mono-md text-light-error dark:text-dark-error tabular-nums">
                {displayNadirSpo2}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Sleep-stage hypnogram */}
      <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-5">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-sm">
              Sleep-stage hypnogram &amp; respiratory event timeline
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Synchronized 8-hour nocturnal architecture (22:30 – 06:30)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-label-sm font-label">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-light-primary" />
              Deep (N3)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-light-secondary" />
              Light (N1/N2)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-info" />
              REM
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-light-error" />
              Apnea cluster
            </span>
          </div>
        </header>

        <svg viewBox="0 0 800 150" className="w-full h-40" role="img" aria-label="Sleep stage hypnogram and respiratory event timeline">
          <g stroke="#DFE2EC" strokeWidth="1" className="dark:opacity-25">
            <line x1="55" y1="20" x2="780" y2="20" />
            <line x1="55" y1="50" x2="780" y2="50" />
            <line x1="55" y1="80" x2="780" y2="80" />
            <line x1="55" y1="110" x2="780" y2="110" />
          </g>
          <g fontFamily="PT Sans, sans-serif" fontSize="11" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
            <text x="6" y="24">Wake</text>
            <text x="6" y="54">REM</text>
            <text x="6" y="84">Light</text>
            <text x="6" y="114">Deep</text>
          </g>
          <path
            d="M 55 20 H 95 V 80 H 165 V 110 H 240 V 80 H 285 V 50 H 335 V 80 H 410 V 110 H 460 V 80 H 510 V 50 H 590 V 80 H 655 V 50 H 715 V 80 H 750 V 20 H 780"
            fill="none"
            stroke="#0F3D66"
            strokeWidth="2.5"
            className="dark:stroke-dark-primary"
          />
          <g fill="#BA1A1A">
            <rect x="288" y="122" width="6" height="12" rx="1" />
            <rect x="302" y="122" width="8" height="12" rx="1" />
            <rect x="318" y="122" width="6" height="12" rx="1" />
            <rect x="515" y="122" width="9" height="12" rx="1" />
            <rect x="530" y="122" width="7" height="12" rx="1" />
            <rect x="545" y="122" width="10" height="12" rx="1" />
            <rect x="562" y="122" width="8" height="12" rx="1" />
            <rect x="665" y="122" width="7" height="12" rx="1" />
            <rect x="682" y="122" width="9" height="12" rx="1" />
          </g>
          <g
            fontFamily="Source Code Pro, monospace"
            fontSize="10"
            textAnchor="middle"
            className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant"
          >
            <text x="55" y="146">22:30</text>
            <text x="236" y="146">00:30</text>
            <text x="417" y="146">02:30</text>
            <text x="598" y="146">04:30</text>
            <text x="775" y="146">06:30</text>
          </g>
        </svg>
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

      {/* Event Table & Clinical Notes */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <article className="lg:col-span-7 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-headline text-headline-sm">Respiratory event log</h2>
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              aria-label="Filter respiratory events"
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-1.5 font-body text-body-sm"
            >
              <option value="All">All events</option>
              <option value="Obstructive Apnea">Obstructive Apnea</option>
              <option value="Hypopnea">Hypopnea</option>
              <option value="Desaturation">Desaturation</option>
            </select>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="border-b border-light-outline-variant/60 dark:border-dark-outline-variant">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Time
                  </th>
                  <th scope="col" className="py-2 px-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Event type
                  </th>
                  <th scope="col" className="py-2 px-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Stage
                  </th>
                  <th scope="col" className="py-2 px-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Duration
                  </th>
                  <th scope="col" className="py-2 pl-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Nadir SpO₂
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant">
                {filteredEvents.map((ev) => (
                  <tr key={ev.time} className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container">
                    <td className="py-2.5 pr-3 font-mono text-mono-sm">{ev.time}</td>
                    <td className="py-2.5 px-3 font-body text-body-md">{ev.type}</td>
                    <td className="py-2.5 px-3 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {ev.stage}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {ev.durationSec}s
                    </td>
                    <td className="py-2.5 pl-3 font-mono text-mono-sm text-light-error dark:text-dark-error">
                      {ev.nadirSpo2}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
