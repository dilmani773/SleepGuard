export type RiskLevel = 'Normal' | 'Mild' | 'Moderate' | 'Severe';
export type PatientStatus = 'Active' | 'Review Needed' | 'Paused';
export type AlertLevel = 'Critical' | 'Warning' | 'Info';
export type RespiratoryEventType = 'Obstructive Apnea' | 'Hypopnea' | 'Desaturation';

export interface Patient {
  id: string;
  name: string;
  initials: string;
  age: number;
  sex: 'Female' | 'Male';
  sensorSerial: string;
  cpapAdherence: number;
  score: number;
  risk: RiskLevel;
  lastNight: string;
  lastNightTime: string;
  status: PatientStatus;
  avgSpo2: number;
  nadirSpo2: number;
  odi: number;
  ahi: number;
  eventsCount: number;
  duration: string;
  sleepWindow: string;
  meanHr: number;
  baselineScore: number;
  ahiHistory: { date: string; ahi: number }[];
  notes: string;
}

export interface ClinicalAlert {
  id: string;
  patientId: string;
  patientName: string;
  level: AlertLevel;
  title: string;
  message: string;
  timestamp: string;
  date: string;
  read: boolean;
}

export interface RespiratoryEvent {
  time: string;
  type: RespiratoryEventType;
  durationSec: number;
  nadirSpo2: number;
  stage: 'REM' | 'Light' | 'Deep';
}

export interface ClinicalReport {
  id: string;
  patientId: string;
  patientName: string;
  studyDate: string;
  risk: RiskLevel;
  ahi: number;
  avgSpo2: number;
  format: 'PDF Summary' | 'SGR v1 JSON' | 'CSV Export';
  generatedAt: string;
  status: 'Ready' | 'Reviewed';
}

export interface TrendPoint {
  label: string;
  score: number;
  spo2: number;
}

export interface SgrRecording {
  format: 'SGR';
  version: number;
  recording_id: string;
  source?: {
    type?: string;
    device_id?: string | null;
    fw?: string | null;
    original_id?: string | null;
  };
  start_time: string;
  fs: number;
  spo2: (number | null)[];
  hr: (number | null)[];
  quality: (number | null)[];
}

export interface AppSettings {
  clinicianName: string;
  clinicianEmail: string;
  department: string;
  clinicName: string;
  referralCutoffAhi: number;
  spo2AlertThreshold: number;
  emailAlerts: boolean;
  criticalPushAlerts: boolean;
  dailyDigest: boolean;
  darkMode: boolean;
}
