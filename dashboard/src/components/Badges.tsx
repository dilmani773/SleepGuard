import type { AlertLevel, PatientStatus, RiskLevel } from '../types';

const RISK_STYLES: Record<RiskLevel, string> = {
  Normal: 'bg-success-container text-on-success-container',
  Mild: 'bg-info-container text-on-info-container',
  Moderate: 'bg-warning-container text-on-warning-container',
  Severe: 'bg-light-error-container text-light-on-error-container',
};

export function RiskBadge({ risk, suffix }: { risk: RiskLevel; suffix?: string }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${RISK_STYLES[risk]}`}
    >
      {suffix ? `${risk} ${suffix}` : risk}
    </span>
  );
}

export function StatusBadge({ status }: { status: PatientStatus }) {
  if (status === 'Review Needed') {
    return (
      <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-error dark:text-dark-error whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-light-error dark:bg-dark-error" />
        {status}
      </span>
    );
  }
  if (status === 'Paused') {
    return (
      <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-light-outline dark:bg-dark-outline" />
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-success whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-success" />
      {status}
    </span>
  );
}

const ALERT_STYLES: Record<AlertLevel, string> = {
  Critical: 'bg-light-error-container text-light-on-error-container',
  Warning: 'bg-warning-container text-on-warning-container',
  Info: 'bg-info-container text-on-info-container',
};

export function AlertLevelBadge({ level }: { level: AlertLevel }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full font-label text-label-sm ${ALERT_STYLES[level]}`}>
      {level}
    </span>
  );
}
