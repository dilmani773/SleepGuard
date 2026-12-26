import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RiskBadge } from '../components/Badges';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import type { ClinicalReport } from '../types';

export function ReportsPage() {
  const { patients, reports, addReport } = useApp();
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0].id);
  const [selectedFormat, setSelectedFormat] = useState<ClinicalReport['format']>('PDF Summary');
  const [toast, setToast] = useState<string | null>(null);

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
    setToast(`Generated ${created.format} (${created.id}) for ${pt.name}.`);
  };

  const handleDownloadCsv = (report: ClinicalReport) => {
    const csv = [
      'ReportID,PatientID,PatientName,StudyDate,Severity,AHI,AvgSpO2,Format',
      `${report.id},${report.patientId},"${report.patientName}","${report.studyDate}",${report.risk},${report.ahi},${report.avgSpo2},"${report.format}"`,
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.id}-${report.patientId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToast(`Downloaded ${report.id}-${report.patientId}.csv`);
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
                  {r.patientId === 'UPLOAD' ? (
                    <span className="font-title text-title-md">{r.patientName}</span>
                  ) : (
                    <Link
                      to={`/patients/${r.patientId}`}
                      className="font-title text-title-md hover:text-light-secondary dark:hover:text-dark-secondary"
                    >
                      {r.patientName}
                    </Link>
                  )}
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
                    onClick={() => handleDownloadCsv(r)}
                    className="inline-flex items-center gap-1 font-label text-label-md text-light-secondary dark:text-dark-secondary hover:underline"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      download
                    </span>
                    <span>Download</span>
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
