import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  INITIAL_ALERTS,
  INITIAL_PATIENTS,
  INITIAL_REPORTS,
  INITIAL_SETTINGS,
} from '../mock/mockData';
import type {
  AppSettings,
  ClinicalAlert,
  ClinicalReport,
  Patient,
  RiskLevel,
  ScreeningAction,
} from '../types';

interface NewPatientInput {
  name: string;
  age: number;
  risk: RiskLevel;
  sensorSerial: string;
}

interface AppContextValue {
  userEmail: string | null;
  signIn: (email: string) => void;
  signInDemo: () => void;
  signOut: () => void;
  patients: Patient[];
  addPatient: (input: NewPatientInput) => Patient;
  updatePatient: (id: string, patch: Partial<Pick<Patient, 'name' | 'risk' | 'notes' | 'status'>>) => void;
  alerts: ClinicalAlert[];
  unreadCount: number;
  markAlertRead: (id: string) => void;
  markAllAlertsRead: () => void;
  reports: ClinicalReport[];
  addReport: (report: Omit<ClinicalReport, 'id' | 'generatedAt'>) => ClinicalReport;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

// Demo only: the real action comes from the model output (I3), not from the risk class.
function actionFor(risk: RiskLevel): ScreeningAction {
  if (risk === 'Moderate' || risk === 'Severe') return 'refer_sleep_lab';
  if (risk === 'Mild') return 'consider_referral';
  if (risk === 'Insufficient data') return 'repeat_recording';
  return 'no_referral';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [userEmail, setUserEmail] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('sleepguard_user');
    } catch {
      return null;
    }
  });
  const [patients, setPatients] = useState<Patient[]>(INITIAL_PATIENTS);
  const [alerts, setAlerts] = useState<ClinicalAlert[]>(INITIAL_ALERTS);
  const [reports, setReports] = useState<ClinicalReport[]>(INITIAL_REPORTS);
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem('sleepguard_dark_mode');
      if (saved === 'true' || saved === 'false') {
        return { ...INITIAL_SETTINGS, darkMode: saved === 'true' };
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_SETTINGS;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.darkMode);
    try {
      localStorage.setItem('sleepguard_dark_mode', String(settings.darkMode));
    } catch {
      // ignore storage errors
    }
  }, [settings.darkMode]);

  const signIn = (email: string) => {
    setUserEmail(email);
    try {
      sessionStorage.setItem('sleepguard_user', email);
    } catch {
      // ignore storage errors
    }
  };

  const signInDemo = () => {
    signIn('demo@sleepguard.example');
  };

  const signOut = () => {
    setUserEmail(null);
    try {
      sessionStorage.removeItem('sleepguard_user');
    } catch {
      // ignore storage errors
    }
  };

  const addPatient = (input: NewPatientInput): Patient => {
    const nextNum = 1042 + patients.length;
    const id = `SG-${nextNum}`;
    const newPatient: Patient = {
      id,
      name: input.name.trim(),
      initials: getInitials(input.name),
      age: input.age,
      sex: 'Female',
      sensorSerial: input.sensorSerial.trim().toUpperCase(),
      risk: input.risk,
      action: actionFor(input.risk),
      lastNight: 'Dec 25, 2026',
      lastNightTime: 'Just enrolled',
      status: input.risk === 'Severe' ? 'Review Needed' : 'Active',
      avgSpo2: input.risk === 'Severe' ? 90.0 : input.risk === 'Moderate' ? 93.8 : input.risk === 'Mild' ? 95.5 : 97.0,
      nadirSpo2: input.risk === 'Severe' ? 83 : input.risk === 'Moderate' ? 88 : input.risk === 'Mild' ? 91 : 94,
      odi: input.risk === 'Severe' ? 28.0 : input.risk === 'Moderate' ? 16.5 : input.risk === 'Mild' ? 7.8 : 2.1,
      ahi: input.risk === 'Severe' ? 31.0 : input.risk === 'Moderate' ? 18.2 : input.risk === 'Mild' ? 8.6 : 2.5,
      eventsCount: input.risk === 'Severe' ? 180 : input.risk === 'Moderate' ? 110 : input.risk === 'Mild' ? 52 : 16,
      validHours: 7.0,
      recordingWindow: '22:45 – 05:45',
      meanHr: 63,
      ahiHistory: [
        { date: 'Dec 19', ahi: 12 },
        { date: 'Dec 20', ahi: 14 },
        { date: 'Dec 21', ahi: 13 },
        { date: 'Dec 22', ahi: 15 },
        { date: 'Dec 23', ahi: 14 },
        { date: 'Dec 24', ahi: 15 },
        { date: 'Dec 25', ahi: input.risk === 'Severe' ? 31 : input.risk === 'Moderate' ? 18.2 : input.risk === 'Mild' ? 8.6 : 2.5 },
      ],
      notes: 'Newly enrolled patient. First overnight recording awaiting clinician review.',
    };
    setPatients((prev) => [newPatient, ...prev]);
    return newPatient;
  };

  const updatePatient = (
    id: string,
    patch: Partial<Pick<Patient, 'name' | 'risk' | 'notes' | 'status'>>,
  ) => {
    setPatients((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              ...patch,
              initials: patch.name ? getInitials(patch.name) : p.initials,
            }
          : p,
      ),
    );
  };

  const unreadCount = alerts.filter((a) => !a.read).length;

  const markAlertRead = (id: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
  };

  const markAllAlertsRead = () => {
    setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
  };

  const addReport = (report: Omit<ClinicalReport, 'id' | 'generatedAt'>): ClinicalReport => {
    const newReport: ClinicalReport = {
      ...report,
      id: `RPT-${2042 + reports.length}`,
      generatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setReports((prev) => [newReport, ...prev]);
    return newReport;
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  return (
    <AppContext.Provider
      value={{
        userEmail,
        signIn,
        signInDemo,
        signOut,
        patients,
        addPatient,
        updatePatient,
        alerts,
        unreadCount,
        markAlertRead,
        markAllAlertsRead,
        reports,
        addReport,
        settings,
        updateSettings,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
