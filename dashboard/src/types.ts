// Severity classes from the model (AHI 5 / 15 / 30). 'Insufficient data' = under 4 valid hours.
export type RiskLevel = 'Normal' | 'Mild' | 'Moderate' | 'Severe' | 'Insufficient data';
// Screening action from the model. Refer when predicted AHI >= model referral cutoff.
export type ScreeningAction = 'no_referral' | 'consider_referral' | 'refer_sleep_lab' | 'repeat_recording';
export type PatientStatus = 'Active' | 'Review Needed' | 'Paused';
export type AlertLevel = 'Critical' | 'Warning' | 'Info';

export interface Patient {
  id: string;
  name: string;
  initials: string;
  age: number;
  sex: 'Female' | 'Male';
  sensorSerial: string;
  risk: RiskLevel;
  action: ScreeningAction;
  lastNight: string;
  lastNightTime: string;
  status: PatientStatus;
  avgSpo2: number;
  nadirSpo2: number;
  odi: number;
  ahi: number;
  eventsCount: number;
  validHours: number;
  recordingWindow: string;
  meanHr: number;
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

// A breathing event found by the model (from SpO2 and pulse only: it cannot tell
// apnea from hypopnea, obstructive from central, or sleep stage).
export interface DetectedEvent {
  time: string;
  durationSec: number;
  prob: number;
  nadirSpo2: number | null;
}

export interface ClinicalReport {
  id: string;
  patientId: string;
  patientName: string;
  studyDate: string;
  risk: RiskLevel;
  ahi: number;
  avgSpo2: number;
  // 'PDF (printed)': made with the browser's print dialog (Save as PDF); 'CSV summary': one-line table
  format: 'PDF (printed)' | 'CSV summary';
  generatedAt: string;
  status: 'Ready' | 'Reviewed';
}

export interface TrendPoint {
  label: string;
  ahi: number;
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

// I3: model output, see docs/interfaces/I3-result.md (source of truth: ml/sleepguard_ml/schemas.py AnalysisResult)
export interface AnalysisResult {
  recording_id: string;
  model_version: string;
  valid_hours: number;
  ahi_est: number | null;
  severity: 'normal' | 'mild' | 'moderate' | 'severe' | 'insufficient_data';
  action: ScreeningAction;
  refer_cutoff?: number | null;
  ahi_low?: number | null; // prediction range (about ahi_range_level of nights fall inside)
  ahi_high?: number | null;
  ahi_range_level?: number | null;
  odi3?: number | null;
  spo2_mean?: number | null;
  spo2_min?: number | null;
  t90_min?: number | null;
  events: { start: number; end: number; prob: number }[];
  // top night features behind the AHI estimate (TreeSHAP); effect > 0 raises it
  explanation?: { feature: string; label: string; value: number | null; unit: string; effect: number }[];
  quality: { valid_fraction: number; warnings: string[] };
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
