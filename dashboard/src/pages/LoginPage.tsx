import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SleepGuardLogo } from '../components/Logo';
import { useApp } from '../context/AppContext';

export function LoginPage() {
  const { signIn, signInDemo, settings, updateSettings } = useApp();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [bannerError, setBannerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setPasswordError('');
    setBannerError('');

    let valid = true;
    const emailVal = email.trim();
    if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      setEmailError('Enter a valid clinician email address.');
      valid = false;
    }
    if (!password || password.length < 6) {
      setPasswordError('Password must be at least 6 characters.');
      valid = false;
    }
    if (!valid) {
      setBannerError('Please correct the highlighted fields before signing in.');
      return;
    }

    setSubmitting(true);
    signIn(emailVal);
    setTimeout(() => {
      setSubmitting(false);
      setVerified(true);
    }, 550);
  };

  const handleDemo = () => {
    signInDemo();
    navigate('/');
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 text-light-on-surface dark:text-dark-on-surface p-0 lg:p-4 gap-0 lg:gap-4">
      {/* Left Clinical Context Panel */}
      <aside className="lg:col-span-5 sg-glass-sidebar lg:rounded-[28px] text-light-on-primary p-8 lg:p-12 flex flex-col justify-between gap-8">
        <div className="flex flex-col gap-8">
          <div className="flex items-center gap-3">
            <SleepGuardLogo size={24} boxClass="w-10 h-10" />
            <div>
              <span className="font-headline text-headline-md text-light-on-primary block leading-none">
                SleepGuard
              </span>
              <span className="font-body text-body-sm text-light-on-primary-container">
                Sleep Apnea Screening
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-4 pt-4">
            <h1 className="font-headline text-display-md-mobile lg:text-display-md text-light-on-primary text-balance">
              Overnight respiratory insight, ready for morning rounds.
            </h1>
            <p className="font-body text-body-lg text-light-on-primary-container text-pretty max-w-prose">
              Review overnight SpO₂ and pulse, the AI's predicted AHI and severity, and who should be referred for a sleep study.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4 pt-2">
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4 flex items-start gap-3">
              <span className="material-symbols-outlined text-light-secondary-container shrink-0" aria-hidden="true">
                ecg_heart
              </span>
              <div>
                <p className="font-title text-title-md text-light-on-primary">Continuous nocturnal telemetry</p>
                <p className="font-body text-body-sm text-light-on-primary-container">
                  Overnight SpO₂ and pulse traces with AI-detected events.
                </p>
              </div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4 flex items-start gap-3">
              <span className="material-symbols-outlined text-light-secondary-container shrink-0" aria-hidden="true">
                verified_user
              </span>
              <div>
                <p className="font-title text-title-md text-light-on-primary">HIPAA-aligned clinical audit</p>
                <p className="font-body text-body-sm text-light-on-primary-container">
                  Research prototype: demo sign-in and synthetic patient data only.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-light-on-primary/15 flex items-center justify-between gap-4">
          <span className="font-body text-body-sm text-light-on-primary-container">
            {settings.clinicName}
          </span>
          <span className="font-mono text-mono-sm text-light-secondary-container">v4.2.1</span>
        </div>
      </aside>

      {/* Right Sign-In Form */}
      <main className="relative lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <button
          type="button"
          onClick={() => updateSettings({ darkMode: !settings.darkMode })}
          aria-label={settings.darkMode ? 'Switch to day mode' : 'Switch to night mode'}
          title={settings.darkMode ? 'Switch to day mode' : 'Switch to night mode'}
          aria-pressed={settings.darkMode}
          className={`absolute top-5 right-5 w-14 h-8 rounded-full p-1 inline-flex items-center border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary dark:focus-visible:ring-dark-primary ${
            settings.darkMode
              ? 'bg-dark-surface-container-highest border-dark-outline'
              : 'bg-white/70 border-white/90 shadow-sm'
          }`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-1.5 flex items-center justify-between text-[13px]"
          >
            <span className={`material-symbols-outlined ${settings.darkMode ? 'text-dark-on-surface-variant/60' : 'opacity-0'}`}>
              light_mode
            </span>
            <span className={`material-symbols-outlined ${settings.darkMode ? 'opacity-0' : 'text-light-on-surface-variant/60'}`}>
              dark_mode
            </span>
          </span>
          <span
            aria-hidden="true"
            className={`relative z-10 w-6 h-6 rounded-full inline-flex items-center justify-center shadow-sm transition-transform duration-200 ${
              settings.darkMode ? 'translate-x-6 bg-info text-white' : 'translate-x-0 bg-white text-warning'
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">
              {settings.darkMode ? 'dark_mode' : 'light_mode'}
            </span>
          </span>
        </button>

        <div className="w-full max-w-md flex flex-col gap-6">
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-[24px] p-8 shadow-sm flex flex-col gap-6">
            <header className="flex flex-col gap-1.5">
              <h2 className="font-headline text-headline-lg">Clinician sign in</h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Access your patient cohort and overnight sleep analyses.
              </p>
            </header>

            {bannerError && (
              <div
                role="alert"
                className="rounded bg-light-error-container text-light-on-error-container px-4 py-3 flex items-start gap-2.5"
              >
                <span className="material-symbols-outlined shrink-0 text-title-md" aria-hidden="true">
                  error
                </span>
                <p className="font-body text-body-md">{bannerError}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md">Clinician email</span>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined absolute left-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none"
                    aria-hidden="true"
                  >
                    mail
                  </span>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@clinic.lk"
                    aria-invalid={Boolean(emailError)}
                    className={`w-full rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container pl-10 pr-3.5 py-2.5 font-body text-body-md placeholder:text-light-on-surface-variant/60 focus:border-light-secondary focus:ring-2 focus:ring-light-secondary/20 focus:outline-none transition-colors duration-state-change ${
                      emailError
                        ? 'border-light-error'
                        : 'border-light-outline-variant dark:border-dark-outline-variant'
                    }`}
                  />
                </div>
                {emailError && (
                  <span role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
                    {emailError}
                  </span>
                )}
              </label>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="password-input" className="font-label text-label-md">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgot((v) => !v)}
                    className="font-label text-label-md text-light-secondary dark:text-dark-secondary hover:text-light-primary focus-visible:outline-none focus-visible:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined absolute left-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none"
                    aria-hidden="true"
                  >
                    lock
                  </span>
                  <input
                    id="password-input"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    aria-invalid={Boolean(passwordError)}
                    className={`w-full rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container pl-10 pr-11 py-2.5 font-body text-body-md placeholder:text-light-on-surface-variant/60 focus:border-light-secondary focus:ring-2 focus:ring-light-secondary/20 focus:outline-none transition-colors duration-state-change ${
                      passwordError
                        ? 'border-light-error'
                        : 'border-light-outline-variant dark:border-dark-outline-variant'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-2.5 w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
                {passwordError && (
                  <span role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
                    {passwordError}
                  </span>
                )}
              </div>

              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="w-4 h-4 rounded border-light-outline-variant text-light-primary focus:ring-light-secondary"
                />
                <span className="font-body text-body-md">Remember this workstation for 12 hours</span>
              </label>

              <button
                type="submit"
                disabled={submitting || verified}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary focus-visible:ring-offset-2 transition-colors duration-state-change disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {submitting && (
                  <span className="material-symbols-outlined animate-spin-slow text-title-md" aria-hidden="true">
                    progress_activity
                  </span>
                )}
                <span>{submitting ? 'Authenticating...' : verified ? 'Signed in' : 'Sign in to SleepGuard'}</span>
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-light-outline-variant/60 dark:border-dark-outline-variant" />
              <span className="px-3 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                or
              </span>
              <div className="flex-grow border-t border-light-outline-variant/60 dark:border-dark-outline-variant" />
            </div>

            <button
              type="button"
              onClick={handleDemo}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-primary dark:text-dark-primary border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg hover:bg-light-secondary-container/40 hover:border-light-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary" aria-hidden="true">
                play_circle
              </span>
              <span>Explore Demo Mode (No Auth Required)</span>
            </button>

            {verified && (
              <div role="status" className="rounded bg-success-container text-on-success-container p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    check_circle
                  </span>
                  <span className="font-label text-label-lg">
                    Credentials verified for {settings.clinicianName}
                  </span>
                </div>
                <Link
                  to="/"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
                >
                  <span>Continue to SleepGuard Dashboard</span>
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    arrow_forward
                  </span>
                </Link>
              </div>
            )}

            {showForgot && (
              <p
                role="status"
                className="font-body text-body-sm text-light-secondary dark:text-dark-secondary bg-light-secondary-container/30 rounded px-3 py-2"
              >
                Password reset instructions are managed by your clinic IT administrator or via SSO.
              </p>
            )}
          </div>

          <p className="text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Demo credentials:{' '}
            <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
              demo@sleepguard.example
            </span>{' '}
            /{' '}
            <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
              SleepGuard2026
            </span>
          </p>
        </div>
      </main>
    </div>
  );
}
