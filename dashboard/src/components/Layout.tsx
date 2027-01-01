import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { SleepGuardLogo } from './Logo';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: 'dashboard', end: true },
  { to: '/patients', label: 'Patients', icon: 'group' },
  { to: '/night-analysis', label: 'Night Analyses', icon: 'bedtime' },
  { to: '/alerts', label: 'Alerts', icon: 'notifications_active', showBadge: true },
  { to: '/reports', label: 'Reports', icon: 'description' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

function getInitials(name: string) {
  const cleaned = name.replace(/^Dr\.\s*/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ER';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Layout() {
  const { patients, alerts, unreadCount, settings, updateSettings, signOut } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sleepguard_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('sleepguard_sidebar_collapsed', String(sidebarCollapsed));
    } catch {
      // ignore storage errors
    }
  }, [sidebarCollapsed]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setSidebarOpen(false);
    setNotifOpen(false);
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const searchMatches = searchQuery.trim()
    ? patients
        .filter(
          (p) =>
            p.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
            p.id.toLowerCase().includes(searchQuery.trim().toLowerCase()),
        )
        .slice(0, 6)
    : [];

  const handleSignOut = () => {
    signOut();
    navigate('/login');
  };

  const unreadAlerts = alerts.filter((a) => !a.read).slice(0, 3);

  return (
    <div className="min-h-screen flex text-light-on-surface dark:text-dark-on-surface">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/45 backdrop-blur-sm z-30 lg:hidden"
        />
      )}

      {/* Floating Glass Navigation Sidebar */}
      <aside
        aria-hidden={sidebarCollapsed ? true : undefined}
        className={`fixed lg:sticky top-0 lg:top-3 left-0 z-40 h-screen lg:h-[calc(100vh-1.5rem)] lg:my-3 lg:rounded-[22px] sg-glass-sidebar text-light-on-primary flex flex-col justify-between shrink-0 transition-all duration-300 ease-surface-enter overflow-hidden ${
          sidebarOpen ? 'translate-x-0 w-64' : '-translate-x-full w-64 lg:translate-x-0'
        } ${
          sidebarCollapsed
            ? 'lg:w-0 lg:ml-0 lg:opacity-0 lg:border-0 lg:pointer-events-none'
            : 'lg:w-64 lg:ml-3 lg:opacity-100'
        }`}
      >
        <div className="flex flex-col gap-6 p-5 w-64">
          {/* Brand */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Hide navigation menu"
                title="Hide menu"
                className="hidden lg:inline-flex w-8 h-8 rounded-full items-center justify-center text-light-on-primary-container hover:bg-white/15 hover:text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  menu
                </span>
              </button>
              <Link
                to="/"
                className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container rounded"
              >
                <SleepGuardLogo />
                <div>
                  <span className="font-headline text-headline-sm text-light-on-primary block leading-tight">
                    SleepGuard
                  </span>
                  <span className="font-body text-body-sm text-light-on-primary-container block">
                    Clinical Portal
                  </span>
                </div>
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden w-8 h-8 rounded-full inline-flex items-center justify-center text-light-on-primary-container hover:bg-white/15"
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                close
              </span>
            </button>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Primary clinical navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-full font-label text-label-lg transition-all duration-state-change ${
                    isActive
                      ? 'bg-white/20 dark:bg-info/85 text-white border border-white/25 dark:border-sky-300/35 shadow-[0_6px_18px_rgba(14,165,233,0.28)]'
                      : 'text-light-on-primary-container dark:text-dark-on-surface-variant border border-transparent hover:bg-white/10 dark:hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {item.showBadge && unreadCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-light-error text-light-on-error font-label text-label-sm tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="p-5 w-64 border-t border-white/15 flex flex-col gap-3">
          <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 flex items-center gap-2.5 backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-light-secondary-container dark:bg-dark-secondary shrink-0" aria-hidden="true" />
            <span className="font-body text-body-sm text-light-on-primary-container">
              Synthetic demo data
            </span>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-full text-light-on-primary-container hover:bg-white/10 hover:text-white font-label text-label-md transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              logout
            </span>
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Floating Glass Top Utility Bar */}
        <header className="sticky top-3 z-20 mx-3 sm:mx-5 lg:mx-6 mt-3 h-16 sg-glass-panel rounded-full px-4 sm:px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 1024) {
                  setSidebarCollapsed(false);
                } else {
                  setSidebarOpen(true);
                }
              }}
              aria-label="Show navigation menu"
              title="Show menu"
              className={`${
                sidebarCollapsed ? 'inline-flex' : 'inline-flex lg:hidden'
              } w-9 h-9 rounded-full items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:bg-white/50 dark:hover:bg-white/10 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary dark:focus-visible:ring-dark-primary`}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                menu
              </span>
            </button>

            <div ref={searchRef} className="relative flex-1">
              <span
                className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                placeholder="Jump to patient name or SG-ID..."
                aria-label="Jump to patient"
                className="w-full rounded-full border pl-10 pr-4 py-1.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/70 dark:placeholder:text-dark-on-surface-variant/70 focus:outline-none"
              />
              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-2 sg-glass-strong rounded-2xl py-1.5 z-30 overflow-hidden">
                  {searchMatches.length > 0 ? (
                    searchMatches.map((p) => (
                      <Link
                        key={p.id}
                        to={`/patients/${p.id}`}
                        className="flex items-center justify-between px-3.5 py-2 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high font-body text-body-md"
                      >
                        <span>{p.name}</span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {p.id}
                        </span>
                      </Link>
                    ))
                  ) : (
                    <div className="px-3.5 py-2 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      No matching patients
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-secondary-container/60 dark:bg-dark-secondary-container/80 text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm">
              Demo Workspace
            </span>

            {/* Notifications Popover */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={`Notifications, ${unreadCount} unread`}
                aria-expanded={notifOpen}
                className="relative w-9 h-9 rounded inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  notifications
                </span>
                {unreadCount > 0 && (
                  <span
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-light-error"
                    aria-hidden="true"
                  />
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-3 w-80 sg-glass-strong rounded-2xl p-4 z-30 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="font-title text-title-md">Clinical notifications</span>
                    <Link
                      to="/alerts"
                      className="font-label text-label-sm text-light-secondary dark:text-dark-secondary hover:underline"
                    >
                      View all
                    </Link>
                  </div>
                  <div className="flex flex-col gap-2.5 divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant">
                    {unreadAlerts.length > 0 ? (
                      unreadAlerts.map((a, idx) => (
                        <Link
                          key={a.id}
                          to={`/night-analysis?id=${a.patientId}`}
                          className={`${idx === 0 ? 'pt-1' : 'pt-2'} flex flex-col gap-0.5 hover:opacity-80`}
                        >
                          <span
                            className={`font-label text-label-md ${
                              a.level === 'Critical' ? 'text-light-error dark:text-dark-error' : 'text-warning'
                            }`}
                          >
                            {a.title}
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {a.patientName} ({a.patientId}) • {a.timestamp}
                          </span>
                        </Link>
                      ))
                    ) : (
                      <p className="pt-1 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        All alerts have been reviewed.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Clinician Profile */}
            <Link
              to="/settings"
              className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full hover:bg-white/45 dark:hover:bg-white/10 transition-colors duration-state-change"
            >
              <div className="w-8 h-8 rounded-full bg-light-primary dark:bg-info text-light-on-primary dark:text-white font-label text-label-md flex items-center justify-center shrink-0 shadow-sm">
                {getInitials(settings.clinicianName)}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="font-label text-label-md leading-tight">{settings.clinicianName}</span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-tight">
                  {settings.department}
                </span>
              </div>
            </Link>

            {/* Day / Night Mode Toggle */}
            <button
              type="button"
              onClick={() => updateSettings({ darkMode: !settings.darkMode })}
              aria-label={settings.darkMode ? 'Switch to day mode' : 'Switch to night mode'}
              title={settings.darkMode ? 'Switch to day mode' : 'Switch to night mode'}
              aria-pressed={settings.darkMode}
              className={`relative w-14 h-8 rounded-full p-1 inline-flex items-center shrink-0 border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary dark:focus-visible:ring-dark-primary ${
                settings.darkMode
                  ? 'bg-dark-surface-container-highest border-dark-outline'
                  : 'bg-light-surface-container border-light-outline-variant'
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
                  settings.darkMode
                    ? 'translate-x-6 bg-info text-white'
                    : 'translate-x-0 bg-white text-warning'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {settings.darkMode ? 'dark_mode' : 'light_mode'}
                </span>
              </span>
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 px-4 sm:px-6 lg:px-7 py-5 sm:py-6 max-w-[1440px] w-full mx-auto flex flex-col gap-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
