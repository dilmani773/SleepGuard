import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RiskBadge } from '../components/Badges';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import type { ClinicalReport, Patient } from '../types';
import {
  downloadReportCsv,
  downloadReportJson,
  downloadReportPdf,
} from '../utils/exportReport';

function buildFallbackPatient(report: ClinicalReport): Patient {
  return {
    id: report.patientId,
    name: report.patientName,
    initials: report.patientName.slice(0, 2).toUpperCase(),
    age: 0,
    sex: 'Female',
    sensorSerial: 'N/A',
    risk: report.risk,
    action:
      report.risk === 'Insufficient data'
        ? 'repeat_recording'
        : report.ahi >= 12.5
          ? 'refer_sleep_lab'
          : report.risk === 'Mild'
            ? 'consider_referral'
            : 'no_referral',
    lastNight: report.studyDate,
    lastNightTime: report.generatedAt,
    status: 'Active',
    avgSpo2: report.avgSpo2,
    nadirSpo2: Math.max(70, Math.round(report.avgSpo2 - 6)),
    odi: report.ahi,
    ahi: report.ahi,
    eventsCount: 0,
    validHours: report.risk === 'Insufficient data' ? 0 : 6.5,
    recordingWindow: '-',
    meanHr: 0,
    ahiHistory: [],
    notes: 'Report exported from SleepGuard Clinical Reports table.',
  };
}

export function ReportsPage() {
  const { patients, reports, addReport, settings } = useApp();
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0].id);
  const [selectedFormat, setSelectedFormat] = useState<ClinicalReport['format']>('PDF Summary');
  const [toast, setToast] = useState<string | null>(null);

  const handleDownload = (report: ClinicalReport, overridePatient?: Patient) => {
    const patient = overridePatient || patients.find((p) => p.id === report.patientId);
    let filename: string;
    if (report.format === 'PDF Summary') {
      const pt = patient || buildFallbackPatient(report);
      filename = downloadReportPdf({
        reportId: report.id,
        patient: pt,
        studyDate: report.studyDate,
        risk: report.risk,
        action: pt.action,
        ahi: report.risk === 'Insufficient data' ? null : report.ahi,
        validHours: pt.validHours,
        avgSpo2: report.avgSpo2,
        nadirSpo2: pt.nadirSpo2,
        odi3: pt.odi,
        meanHr: pt.meanHr || null,
        eventsCount: pt.eventsCount,
        notes: pt.notes,
        settings,
        generatedAt: report.generatedAt,
      });
    } else if (report.format === 'SGR v1 JSON') {
      filename = downloadReportJson(report, patient);
    } else {
      filename = downloadReportCsv(report);
    }
    setToast(`Downloaded ${filename}`);
    return filename;
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const pt = patients.find((p) => p.id === selectedPatientId) || patients[0];
    const created = addReport({
      patientId: pt.id,
      patientName: pt.name,
      studyDate: pt.lastNight,
      risk: pt.risk,
      ahi: pt.ahi,
      avgSpo2: pt.avgSpo2,
      format: selectedFormat,
      status: 'Ready',
    });
    const filename = handleDownload(created, pt);
    setToast(`Generated ${created.format} (${created.id}) and downloaded ${filename}.`);
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg">Clinical Reports</h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Generate, audit, and export overnight screening summaries and SGR v1 packages.
          </p>
        </div>
      </div>

      <Toast message={toast} onClose={() => setToast(null)} />

      {/* Generator Card */}
      <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm">
        <h2 className="font-headline text-headline-sm mb-4">Generate new report</h2>
        <form onSubmit={handleGenerate} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <label className="md:col-span-5 flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Patient
            </span>
            <select
              value={selectedPatientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-md"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id}) — {p.risk}
                </option>
              ))}
            </select>
          </label>

          <label className="md:col-span-4 flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Export format
            </span>
            <select
              value={selectedFormat}
              onChange={(e) => setSelectedFormat(e.target.value as ClinicalReport['format'])}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-md"
            >
              <option value="PDF Summary">PDF Summary</option>
              <option value="SGR v1 JSON">SGR v1 JSON</option>
              <option value="CSV Export">CSV Export</option>
            </select>
          </label>

          <div className="md:col-span-3">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_chart
              </span>
              <span>Generate</span>
            </button>
          </div>
        </form>
      </section>

      {/* Reports Table */}
      <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant/60 dark:border-dark-outline-variant">
            <tr>
              <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Report ID
              </th>
              <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Patient
              </th>
              <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Study date
              </th>
              <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Severity
              </th>
              <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                AHI
              </th>
              <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Format
              </th>
              <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant">
            {reports.map((r) => (
              <tr key={r.id} className="hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container transition-colors">
                <td className="px-4 py-3.5 font-mono text-mono-sm">{r.id}</td>
                <td className="px-4 py-3.5">
                  <Link
                    to={`/patients/${r.patientId}`}
                    className="font-title text-title-md hover:text-light-secondary dark:hover:text-dark-secondary"
                  >
                    {r.patientName}
                  </Link>
                  <span className="block font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {r.patientId}
                  </span>
                </td>
                <td className="px-4 py-3.5 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {r.studyDate} • {r.generatedAt}
                </td>
                <td className="px-4 py-3.5">
                  <RiskBadge risk={r.risk} />
                </td>
                <td className="px-4 py-3.5 font-mono text-mono-sm tabular-nums">{r.ahi.toFixed(1)}</td>
                <td className="px-4 py-3.5 font-body text-body-sm">{r.format}</td>
                <td className="px-4 py-3.5 text-right">
                  <button
                    type="button"
                    onClick={() => handleDownload(r)}
                    className="inline-flex items-center gap-1 font-label text-label-md text-light-secondary dark:text-dark-secondary hover:underline"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {r.format === 'PDF Summary' ? 'picture_as_pdf' : 'download'}
                    </span>
                    <span>
                      {r.format === 'PDF Summary'
                        ? 'Download PDF'
                        : r.format === 'SGR v1 JSON'
                          ? 'Download JSON'
                          : 'Download CSV'}
                    </span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
