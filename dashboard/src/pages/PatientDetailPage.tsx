import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ActionBadge, RiskBadge } from '../components/Badges';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import { MODEL_REFER_CUTOFF } from '../mock/mockData';
import type { RiskLevel } from '../types';
import { downloadReportPdf } from '../utils/exportReport';

export function PatientDetailPage() {
  const { id: paramId } = useParams();
  const [searchParams] = useSearchParams();
  const { patients, updatePatient, addReport, settings } = useApp();

  const targetId = paramId || searchParams.get('id') || 'SG-1042';
  const patient = patients.find((p) => p.id === targetId) || patients[0];

  const [toast, setToast] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(patient.name);
  const [editRisk, setEditRisk] = useState<RiskLevel>(patient.risk);

  const openEdit = () => {
    setEditName(patient.name);
    setEditRisk(patient.risk);
    setEditOpen(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    updatePatient(patient.id, {
      name: editName.trim() || patient.name,
      risk: editRisk,
    });
    setEditOpen(false);
    setToast('Patient profile updated.');
  };

  const handleDownloadReport = () => {
    const created = addReport({
      patientId: patient.id,
      patientName: patient.name,
      studyDate: patient.lastNight,
      risk: patient.risk,
      ahi: patient.ahi,
      avgSpo2: patient.avgSpo2,
      format: 'PDF Summary',
      status: 'Ready',
    });
    const filename = downloadReportPdf({
      reportId: created.id,
      patient,
      studyDate: patient.lastNight,
      risk: patient.risk,
      action: patient.action,
      ahi: patient.risk === 'Insufficient data' ? null : patient.ahi,
      validHours: patient.validHours,
      avgSpo2: patient.avgSpo2,
      nadirSpo2: patient.nadirSpo2,
      odi3: patient.odi,
      meanHr: patient.meanHr,
      eventsCount: patient.eventsCount,
      notes: patient.notes,
      settings,
      generatedAt: created.generatedAt,
    });
    setToast(`Downloaded ${filename} and added to Reports.`);
  };

  const history = patient.ahiHistory;
  const xStep = 500 / Math.max(1, history.length - 1);
  const yForAhi = (ahi: number) => {
    const clamped = Math.max(0, Math.min(40, ahi));
    return 175 - (clamped / 40) * 160;
  };
  const chartPts = history.map((h, i) => ({ x: 65 + i * xStep, y: yForAhi(h.ahi), ...h }));
  const pathD = chartPts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/patients"
          className="inline-flex items-center gap-1.5 font-label text-label-md text-light-secondary dark:text-dark-secondary hover:text-light-primary dark:hover:text-dark-primary"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Patients</span>
        </Link>
      </div>

      <Toast message={toast} onClose={() => setToast(null)} />

      {/* Patient Profile Header */}
      <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start sm:items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-light-primary-container text-light-on-primary font-headline text-headline-md flex items-center justify-center shrink-0">
            {patient.initials}
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-headline text-headline-lg">{patient.name}</h1>
              <RiskBadge risk={patient.risk} />
              <ActionBadge action={patient.action} />
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span className="font-mono text-mono-sm">{patient.id}</span> • Age {patient.age} • {patient.sex} • Sensor{' '}
              <span className="font-mono text-mono-sm">{patient.sensorSerial}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={openEdit}
            className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              edit
            </span>
            <span>Edit patient</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadReport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              download
            </span>
            <span>Download report</span>
          </button>
        </div>
      </section>

      {/* 5 Key Telemetry Metrics */}
      <section aria-label="Overnight physiological metrics" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Predicted AHI
          </span>
          <span
            className={`font-headline text-headline-lg tabular-nums ${
              patient.action === 'refer_sleep_lab' ? 'text-light-error dark:text-dark-error' : ''
            }`}
          >
            {patient.risk === 'Insufficient data' ? '-' : patient.ahi.toFixed(1)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            events / h (refer at ≥ {MODEL_REFER_CUTOFF})
          </span>
        </article>

        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Average SpO₂
          </span>
          <span
            className={`font-headline text-headline-lg tabular-nums ${
              patient.avgSpo2 < 90 ? 'text-light-error dark:text-dark-error' : ''
            }`}
          >
            {patient.avgSpo2.toFixed(1)}%
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Nadir: {patient.nadirSpo2}%
          </span>
        </article>

        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            ODI (3% threshold)
          </span>
          <span className="font-headline text-headline-lg tabular-nums">{patient.odi.toFixed(1)}</span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            events / hr
          </span>
        </article>

        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Detected events
          </span>
          <span className="font-headline text-headline-lg tabular-nums">{patient.eventsCount}</span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            oxygen-drop events (model)
          </span>
        </article>

        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm flex flex-col gap-1 col-span-2 sm:col-span-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Valid recording
          </span>
          <span className="font-headline text-headline-lg tabular-nums">{patient.validHours.toFixed(1)} h</span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {patient.recordingWindow}
          </span>
        </article>
      </section>

      {/* Severity Trend Chart & Night History Timeline */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <article className="lg:col-span-7 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm">Predicted AHI by night</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Predicted apnea-hypopnea index (events/h) with severity bands. Screening estimate, not a PSG result.
              </p>
            </div>
            <Link
              to={`/night-analysis?id=${patient.id}`}
              className="font-label text-label-md text-light-secondary dark:text-dark-secondary hover:underline"
            >
              Full night analysis
            </Link>
          </header>

          <svg viewBox="0 0 600 210" className="w-full h-52" role="img" aria-label="Patient AHI severity trend chart">
            <rect x="42" y="15" width="540" height="40" fill="#FFDAD6" fillOpacity="0.35" />
            <rect x="42" y="55" width="540" height="60" fill="#FEF3C7" fillOpacity="0.45" />
            <rect x="42" y="115" width="540" height="40" fill="#DBEAFE" fillOpacity="0.45" />
            <rect x="42" y="155" width="540" height="20" fill="#CCFBF1" fillOpacity="0.45" />
            <g fontFamily="Source Code Pro, monospace" fontSize="10" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
              <text x="6" y="59">30+</text>
              <text x="6" y="119">15</text>
              <text x="12" y="159">5</text>
              <text x="12" y="177">0</text>
            </g>
            <path d={pathD} fill="none" stroke="#002747" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            {chartPts.map((pt, idx) => (
              <circle
                key={pt.date}
                cx={pt.x}
                cy={pt.y}
                r={idx === chartPts.length - 1 ? 5.5 : 4.5}
                fill={pt.ahi >= 30 ? '#BA1A1A' : pt.ahi >= 15 ? '#B45309' : pt.ahi >= 5 ? '#1D4ED8' : '#0F766E'}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            ))}
            <g fontFamily="PT Sans, sans-serif" fontSize="11" textAnchor="middle" className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant">
              {chartPts.map((pt) => (
                <text key={pt.date} x={pt.x} y="196">
                  {pt.date}
                </text>
              ))}
            </g>
          </svg>
        </article>

        <article className="lg:col-span-5 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <header>
            <h2 className="font-headline text-headline-sm">Night history timeline</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Select a night to inspect its oximetry and detected events
            </p>
          </header>

          <div className="flex flex-col gap-3">
            {[
              { dateLabel: 'Dec 25, 2026', dateParam: '2026-12-25', ahi: patient.ahi, spo2: patient.avgSpo2, dur: `${patient.validHours.toFixed(1)} h`, risk: patient.risk },
              {
                dateLabel: 'Dec 24, 2026',
                dateParam: '2026-12-24',
                ahi: Math.max(0.8, Number((patient.ahi - 2.4).toFixed(1))),
                spo2: Math.min(99, Number((patient.avgSpo2 + 0.9).toFixed(1))),
                dur: '6.7 h',
                risk: patient.risk,
              },
              {
                dateLabel: 'Dec 23, 2026',
                dateParam: '2026-12-23',
                ahi: Math.max(0.6, Number((patient.ahi - 5.2).toFixed(1))),
                spo2: Math.min(99, Number((patient.avgSpo2 + 1.8).toFixed(1))),
                dur: '7.1 h',
                risk: patient.risk === 'Severe' ? ('Moderate' as RiskLevel) : patient.risk,
              },
            ].map((night) => (
              <Link
                key={night.dateParam}
                to={`/night-analysis?id=${patient.id}&date=${night.dateParam}`}
                className="p-3 rounded border border-light-outline-variant/60 dark:border-dark-outline-variant hover:border-light-secondary hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container transition-colors duration-state-change flex items-center justify-between gap-3"
              >
                <div>
                  <span className="font-title text-title-md block">{night.dateLabel}</span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    AHI {night.ahi} • SpO₂ {night.spo2.toFixed(1)}% • {night.dur}
                  </span>
                </div>
                <RiskBadge risk={night.risk} />
              </Link>
            ))}
          </div>
        </article>
      </section>

      {/* Clinical Analysis Summaries */}
      <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
        <header className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-headline-sm">Clinical analysis summaries</h2>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Reviewed by {settings.clinicianName}
          </span>
        </header>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
              Overnight respiratory summary
            </span>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {patient.notes}
            </p>
          </div>
          <div className="p-4 rounded bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
              Follow-up plan
            </span>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {patient.action === 'refer_sleep_lab'
                ? 'Predicted AHI is at or above the referral cutoff. Refer for a sleep study (PSG) to confirm.'
                : patient.action === 'consider_referral'
                  ? 'Predicted AHI is in the mild range. Consider referral if symptoms (snoring, daytime sleepiness) are strong.'
                  : patient.action === 'repeat_recording'
                    ? 'Too little valid signal for a result. Check finger sensor placement and repeat the recording.'
                    : 'Low risk on this night. Reassess if symptoms continue.'}
              {' '}A doctor makes the final decision; SleepGuard is a screening tool.
            </p>
          </div>
        </div>
      </section>

      {/* Edit Patient Modal */}
      {editOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-light-on-surface/50"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low rounded-lg border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-6 flex flex-col gap-4">
            <header className="flex items-center justify-between">
              <h2 id="edit-modal-title" className="font-headline text-headline-md">
                Edit patient profile
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close dialog"
                className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>
            <form onSubmit={handleSaveEdit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Patient name</span>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Severity override (clinician)</span>
                <select
                  value={editRisk}
                  onChange={(e) => setEditRisk(e.target.value as RiskLevel)}
                  className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md"
                >
                  <option value="Normal">Normal</option>
                  <option value="Mild">Mild</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Severe">Severe</option>
                  <option value="Insufficient data">Insufficient data</option>
                </select>
              </label>
              <footer className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Save changes
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
