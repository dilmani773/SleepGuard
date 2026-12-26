import { useState } from 'react';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import { MODEL_REFER_CUTOFF } from '../mock/mockData';

export function SettingsPage() {
  const { settings, updateSettings } = useApp();
  const [draft, setDraft] = useState(settings);
  const [toast, setToast] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings(draft);
    setToast('Clinical workstation preferences saved.');
  };

  return (
    <>
      <div>
        <h1 className="font-headline text-headline-lg">Settings</h1>
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Manage clinician profile, screening thresholds, notification rules, and display theme.
        </p>
      </div>

      <Toast message={toast} onClose={() => setToast(null)} />

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* Profile */}
          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
            <h2 className="font-headline text-headline-sm">Clinician profile</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Full name</span>
                <input
                  type="text"
                  value={draft.clinicianName}
                  onChange={(e) => setDraft({ ...draft, clinicianName: e.target.value })}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Department</span>
                <input
                  type="text"
                  value={draft.department}
                  onChange={(e) => setDraft({ ...draft, department: e.target.value })}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md"
                />
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Clinician email</span>
              <input
                type="email"
                value={draft.clinicianEmail}
                onChange={(e) => setDraft({ ...draft, clinicianEmail: e.target.value })}
                className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Clinic name</span>
              <input
                type="text"
                value={draft.clinicName}
                onChange={(e) => setDraft({ ...draft, clinicName: e.target.value })}
                className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md"
              />
            </label>
          </section>

          {/* Screening Thresholds */}
          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-headline-sm">Screening alert thresholds</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                The referral cutoff comes from the model. The SpO₂ threshold only changes how the charts are drawn.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-md">Referral cutoff (predicted AHI / h)</span>
                <span className="rounded border border-light-outline-variant/60 dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container px-3.5 py-2 font-mono text-mono-md">
                  {MODEL_REFER_CUTOFF} (fixed by the model)
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Set by cross-validation for sensitivity of at least 0.95. Changing it would change the validated accuracy, so it is not editable here.
                </span>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">SpO₂ chart threshold line (%)</span>
                <input
                  type="number"
                  min={80}
                  max={94}
                  value={draft.spo2AlertThreshold}
                  onChange={(e) => setDraft({ ...draft, spo2AlertThreshold: Number(e.target.value) })}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-mono text-mono-md"
                />
              </label>
            </div>
          </section>
        </div>

        {/* Notifications & Theme */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
            <h2 className="font-headline text-headline-sm">Notifications</h2>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="font-label text-label-md block">Critical SpO₂ push alerts</span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Alert when a morning result has nadir below the threshold
                </span>
              </div>
              <input
                type="checkbox"
                checked={draft.criticalPushAlerts}
                onChange={(e) => setDraft({ ...draft, criticalPushAlerts: e.target.checked })}
                className="w-4 h-4 rounded border-light-outline-variant text-light-secondary focus:ring-light-secondary"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="font-label text-label-md block">Email escalations</span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Send severe AHI escalations to clinician inbox
                </span>
              </div>
              <input
                type="checkbox"
                checked={draft.emailAlerts}
                onChange={(e) => setDraft({ ...draft, emailAlerts: e.target.checked })}
                className="w-4 h-4 rounded border-light-outline-variant text-light-secondary focus:ring-light-secondary"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="font-label text-label-md block">Morning rounds digest</span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Daily summary sent at 06:30 AM
                </span>
              </div>
              <input
                type="checkbox"
                checked={draft.dailyDigest}
                onChange={(e) => setDraft({ ...draft, dailyDigest: e.target.checked })}
                className="w-4 h-4 rounded border-light-outline-variant text-light-secondary focus:ring-light-secondary"
              />
            </label>
          </section>

          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
            <h2 className="font-headline text-headline-sm">Appearance</h2>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="font-label text-label-md block">Dark workstation mode</span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Low-glare palette for sleep lab night shifts
                </span>
              </div>
              <input
                type="checkbox"
                checked={draft.darkMode}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setDraft({ ...draft, darkMode: checked });
                  updateSettings({ darkMode: checked });
                }}
                className="w-4 h-4 rounded border-light-outline-variant text-light-secondary focus:ring-light-secondary"
              />
            </label>
          </section>

          <button
            type="submit"
            className="w-full px-4 py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors"
          >
            Save preferences
          </button>

          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant rounded bg-light-surface-container-low dark:bg-dark-surface-container p-3">
            SleepGuard is a screening research prototype, not a medical device. All clinical data shown in Demo Workspace is synthetic.
          </p>
        </div>
      </form>
    </>
  );
}
