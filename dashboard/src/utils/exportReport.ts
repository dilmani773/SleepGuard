import { jsPDF } from 'jspdf';
import { ACTION_LABELS } from '../components/Badges';
import { MODEL_REFER_CUTOFF } from '../mock/mockData';
import type {
  AppSettings,
  ClinicalReport,
  DetectedEvent,
  Patient,
  RiskLevel,
  ScreeningAction,
} from '../types';

export interface PdfReportPayload {
  reportId: string;
  patient: Patient;
  studyDate: string;
  risk: RiskLevel;
  action: ScreeningAction;
  ahi: number | null;
  ahiLow?: number | null;
  ahiHigh?: number | null;
  ahiRangeLevel?: number | null;
  referCutoff?: number | null;
  validHours: number;
  avgSpo2: number | null;
  nadirSpo2: number | null;
  odi3: number | null;
  t90Min?: number | null;
  meanHr?: number | null;
  eventsCount: number;
  events?: DetectedEvent[];
  modelVersion?: string;
  qualityWarnings?: string[];
  validFraction?: number | null;
  explanation?: { label: string; value: number | null; unit: string; effect: number }[];
  notes: string;
  settings: AppSettings;
  generatedAt?: string;
}

const RISK_RGB: Record<RiskLevel, { bg: [number, number, number]; fg: [number, number, number] }> = {
  Normal: { bg: [204, 251, 241], fg: [17, 94, 89] },
  Mild: { bg: [219, 234, 254], fg: [30, 64, 175] },
  Moderate: { bg: [254, 243, 199], fg: [146, 64, 14] },
  Severe: { bg: [255, 218, 214], fg: [147, 0, 10] },
  'Insufficient data': { bg: [229, 232, 235], fg: [66, 71, 78] },
};

// Replace common Unicode characters not supported by jsPDF built-in Helvetica font.
function pdfSafe(text: string): string {
  return text
    .replace(/₂/g, '2')
    .replace(/–|—/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function downloadReportPdf(payload: PdfReportPayload): string {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentW = pageW - margin * 2;
  const cutoff = payload.referCutoff ?? MODEL_REFER_CUTOFF;
  const generatedLabel = payload.generatedAt || new Date().toLocaleString();

  // ---- Header Banner ----
  doc.setFillColor(0, 39, 71); // #002747 light-primary
  doc.rect(0, 0, pageW, 30, 'F');
  doc.setFillColor(0, 105, 109); // #00696D light-secondary accent strip
  doc.rect(0, 30, pageW, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('SleepGuard', margin, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(210, 228, 255);
  doc.text('Overnight Oximetry & AI Screening Report', margin, 20);
  doc.text(pdfSafe(payload.settings.clinicName), margin, 25.5);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(pdfSafe(payload.reportId), pageW - margin, 13, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(210, 228, 255);
  doc.text(pdfSafe(`Generated: ${generatedLabel}`), pageW - margin, 19.5, { align: 'right' });
  doc.text(pdfSafe(`Model: ${payload.modelVersion || 'demo data'}`), pageW - margin, 25, { align: 'right' });

  let y = 40;

  // ---- Patient & Study Metadata ----
  doc.setFillColor(241, 244, 247);
  doc.setDrawColor(194, 199, 207);
  doc.roundedRect(margin, y, contentW, 27, 2, 2, 'FD');

  doc.setTextColor(66, 71, 78);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('PATIENT INFORMATION', margin + 4, y + 6);
  doc.text('STUDY DETAILS', margin + contentW / 2 + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(24, 28, 30);
  doc.text(pdfSafe(`Name: ${payload.patient.name} (${payload.patient.id})`), margin + 4, y + 12.5);
  const ageSex = payload.patient.age > 0 ? `${payload.patient.age} / ${payload.patient.sex}` : 'N/A';
  doc.text(pdfSafe(`Age / Sex: ${ageSex}`), margin + 4, y + 18);
  doc.text(pdfSafe(`Sensor: ${payload.patient.sensorSerial}`), margin + 4, y + 23.5);

  doc.text(pdfSafe(`Study Date: ${payload.studyDate}`), margin + contentW / 2 + 4, y + 12.5);
  doc.text(pdfSafe(`Valid Recording: ${payload.validHours.toFixed(1)} h`), margin + contentW / 2 + 4, y + 18);
  doc.text(pdfSafe(`Clinician: ${payload.settings.clinicianName}`), margin + contentW / 2 + 4, y + 23.5);

  y += 34;

  // ---- AI Screening Summary ----
  doc.setTextColor(0, 39, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('AI Screening Summary', margin, y);
  y += 4;

  const badgeColors = RISK_RGB[payload.risk];
  doc.setDrawColor(194, 199, 207);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, y, contentW, 25, 2, 2, 'FD');

  // Severity pill
  doc.setFillColor(...badgeColors.bg);
  doc.roundedRect(margin + 4, y + 5, 38, 8, 4, 4, 'F');
  doc.setTextColor(...badgeColors.fg);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(pdfSafe(payload.risk), margin + 23, y + 10.2, { align: 'center' });

  // Recommended action text
  doc.setTextColor(24, 28, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(pdfSafe(`Action: ${ACTION_LABELS[payload.action]}`), margin + 46, y + 10.2);

  // Predicted AHI
  const ahiText =
    payload.risk === 'Insufficient data' || payload.ahi == null
      ? 'Not valid (< 4 h)'
      : `${payload.ahi.toFixed(1)} events/h`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfSafe(`Predicted AHI: ${ahiText}`), margin + 4, y + 19.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(66, 71, 78);
  const subParts = [`Referral cutoff: >= ${cutoff} events/h`];
  if (
    payload.ahiLow != null &&
    payload.ahiHigh != null &&
    payload.risk !== 'Insufficient data'
  ) {
    const pct = Math.round((payload.ahiRangeLevel ?? 0.9) * 100);
    subParts.unshift(`Range: ${payload.ahiLow.toFixed(1)} to ${payload.ahiHigh.toFixed(1)} (${pct}%)`);
  }
  doc.text(pdfSafe(subParts.join('  |  ')), pageW - margin - 4, y + 19.5, { align: 'right' });

  y += 32;

  // ---- Key Metrics Grid ----
  doc.setTextColor(0, 39, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Overnight Oximetry Metrics', margin, y);
  y += 4;

  const metrics: { label: string; value: string }[] = [
    { label: 'Mean SpO2', value: payload.avgSpo2 != null ? `${payload.avgSpo2.toFixed(1)}%` : '-' },
    { label: 'Nadir SpO2', value: payload.nadirSpo2 != null ? `${payload.nadirSpo2}%` : '-' },
    { label: 'ODI (3%)', value: payload.odi3 != null ? `${payload.odi3.toFixed(1)} /h` : '-' },
    { label: 'Detected Events', value: `${payload.eventsCount}` },
    { label: 'Mean Pulse', value: payload.meanHr ? `${Math.round(payload.meanHr)} bpm` : '-' },
    {
      label: 'Time < 90%',
      value: payload.t90Min != null ? `${payload.t90Min.toFixed(1)} min` : '-',
    },
  ];

  const cols = 3;
  const gap = 4;
  const cardW = (contentW - gap * (cols - 1)) / cols;
  const cardH = 16;

  metrics.forEach((m, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = margin + col * (cardW + gap);
    const cy = y + row * (cardH + gap);
    doc.setFillColor(247, 250, 253);
    doc.setDrawColor(194, 199, 207);
    doc.roundedRect(cx, cy, cardW, cardH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(66, 71, 78);
    doc.text(pdfSafe(m.label), cx + 3.5, cy + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(24, 28, 30);
    doc.text(pdfSafe(m.value), cx + 3.5, cy + 12.2);
  });

  y += 2 * (cardH + gap) + 4;

  // ---- Quality Warnings ----
  if (payload.qualityWarnings && payload.qualityWarnings.length > 0) {
    const warningText = pdfSafe(
      `Signal quality (${payload.validFraction != null ? `${Math.round(payload.validFraction * 100)}% valid` : 'warning'}): ${payload.qualityWarnings.join('; ')}`,
    );
    const lines = doc.splitTextToSize(warningText, contentW - 8);
    const boxH = Math.max(12, lines.length * 4.5 + 6);
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(180, 83, 9);
    doc.roundedRect(margin, y, contentW, boxH, 1.5, 1.5, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(lines, margin + 4, y + 6);
    y += boxH + 6;
  }

  // ---- Why this estimate (SHAP) ----
  if (payload.explanation && payload.explanation.length > 0 && payload.risk !== 'Insufficient data') {
    doc.setTextColor(0, 39, 71);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Why this estimate (main factors)', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    payload.explanation.forEach((x) => {
      const val = x.value != null ? ` (${x.value}${x.unit ? ` ${x.unit}` : ''})` : '';
      doc.setTextColor(x.effect > 0 ? 186 : 15, x.effect > 0 ? 26 : 118, x.effect > 0 ? 26 : 110);
      doc.text(pdfSafe(`${x.effect > 0 ? 'Raises' : 'Lowers'}:  ${x.label}${val}`), margin + 3, y);
      y += 5;
    });
    y += 3;
  }

  // ---- Detected Events Table (if available) ----
  const eventsToShow = (payload.events || []).slice(0, 12);
  if (eventsToShow.length > 0) {
    doc.setTextColor(0, 39, 71);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`Detected Events (showing ${eventsToShow.length} of ${payload.events!.length})`, margin, y);
    y += 4;

    // Table header
    doc.setFillColor(0, 39, 71);
    doc.rect(margin, y, contentW, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Start Time', margin + 3, y + 4.8);
    doc.text('Duration', margin + 52, y + 4.8);
    doc.text('AI Probability', margin + 96, y + 4.8);
    doc.text('Lowest SpO2 After', margin + 140, y + 4.8);
    y += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    eventsToShow.forEach((ev, idx) => {
      if (y > pageH - 42) {
        doc.addPage();
        y = 18;
      }
      if (idx % 2 === 1) {
        doc.setFillColor(241, 244, 247);
        doc.rect(margin, y, contentW, 6.2, 'F');
      }
      doc.setTextColor(24, 28, 30);
      doc.text(pdfSafe(ev.time), margin + 3, y + 4.3);
      doc.text(`${ev.durationSec}s`, margin + 52, y + 4.3);
      doc.text(ev.prob.toFixed(2), margin + 96, y + 4.3);
      doc.text(ev.nadirSpo2 != null ? `${ev.nadirSpo2}%` : '-', margin + 140, y + 4.3);
      y += 6.2;
    });

    y += 3;
    doc.setFontSize(7.5);
    doc.setTextColor(95, 101, 109);
    doc.text(
      'Note: Fingertip oximetry detects oxygen-drop events from SpO2 and pulse only. It cannot identify sleep stages, apnea vs. hypopnea, or obstructive vs. central events.',
      margin,
      y + 2,
      { maxWidth: contentW },
    );
    y += 10;
  }

  // ---- Clinical Notes ----
  if (y > pageH - 52) {
    doc.addPage();
    y = 18;
  }
  doc.setTextColor(0, 39, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Clinical Notes', margin, y);
  y += 4;

  const cleanNotes = pdfSafe(payload.notes || 'No clinician notes recorded.');
  const noteLines = doc.splitTextToSize(cleanNotes, contentW - 8);
  const noteBoxH = Math.max(20, noteLines.length * 4.8 + 8);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(194, 199, 207);
  doc.roundedRect(margin, y, contentW, noteBoxH, 1.5, 1.5, 'FD');

  doc.setTextColor(24, 28, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.text(noteLines, margin + 4, y + 6.5);

  // ---- Footer Disclaimer on Every Page ----
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(194, 199, 207);
    doc.line(margin, pageH - 16, pageW - margin, pageH - 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(95, 101, 109);
    doc.text(
      'SleepGuard is a screening research prototype, not a medical device. A doctor reviews every result and PSG confirms the diagnosis.',
      margin,
      pageH - 11,
    );
    doc.text(
      pdfSafe(`${payload.settings.clinicName}  |  Page ${p} of ${pageCount}`),
      pageW - margin,
      pageH - 6.5,
      { align: 'right' },
    );
  }

  const filename = `${payload.reportId}-${payload.patient.id}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadReportCsv(report: ClinicalReport): string {
  const csv = [
    'ReportID,PatientID,PatientName,StudyDate,Severity,AHI,AvgSpO2,Format',
    `${report.id},${report.patientId},"${report.patientName.replace(/"/g, '""')}","${report.studyDate}",${report.risk},${report.ahi},${report.avgSpo2},"${report.format}"`,
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const filename = `${report.id}-${report.patientId}.csv`;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}

export function downloadReportJson(report: ClinicalReport, patient?: Patient): string {
  const payload = {
    report_id: report.id,
    generated_at: report.generatedAt,
    patient_id: report.patientId,
    patient_name: report.patientName,
    study_date: report.studyDate,
    severity: report.risk,
    predicted_ahi: report.ahi,
    avg_spo2: report.avgSpo2,
    valid_hours: patient?.validHours ?? null,
    odi3: patient?.odi ?? null,
    action: patient?.action ?? null,
    sensor_serial: patient?.sensorSerial ?? null,
    notes: patient?.notes ?? null,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const filename = `${report.id}-${report.patientId}.json`;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}
