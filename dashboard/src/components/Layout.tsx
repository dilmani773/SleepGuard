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
  const { patients, alerts, unreadCount, settings, signOut } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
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
    <div className="min-h-screen flex bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-light-on-surface/40 z-30 lg:hidden"
        />
      )}

      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 w-64 h-screen bg-light-primary text-light-on-primary flex flex-col justify-between shrink-0 transition-transform duration-surface-enter ease-surface-enter ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col gap-6 p-5">
          {/* Brand */}
          <div className="flex items-center justify-between gap-3 px-1">
            <Link
              to="/"
              className="flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container rounded"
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
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden w-8 h-8 rounded inline-flex items-center justify-center text-light-on-primary-container hover:bg-light-primary-container"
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
                  `flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-label-lg transition-colors duration-state-change ${
                    isActive
                      ? 'bg-light-secondary text-light-on-secondary'
                      : 'text-light-on-primary-container hover:bg-light-primary-container hover:text-light-on-primary'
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
        <div className="p-5 border-t border-light-on-primary/15 flex flex-col gap-3">
          <div className="rounded bg-light-primary-container/80 px-3 py-2.5 flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-light-secondary-container shrink-0" aria-hidden="true" />
            <span className="font-body text-body-sm text-light-on-primary-container">
              Synthetic demo data
            </span>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded text-light-on-primary-container hover:bg-light-primary-container hover:text-light-on-primary font-label text-label-md transition-colors duration-state-change"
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
        {/* Top Utility Bar */}
        <header className="no-print sticky top-0 z-20 h-16 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-b border-light-outline-variant/60 dark:border-dark-outline-variant px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-9 h-9 rounded inline-flex items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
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
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container pl-10 pr-3.5 py-1.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/70 dark:placeholder:text-dark-on-surface-variant/70 focus:bg-light-surface-container-lowest dark:focus:bg-dark-surface-container-high focus:border-light-secondary focus:ring-2 focus:ring-light-secondary/20 focus:outline-none"
              />
              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md shadow-lg py-1 z-30">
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
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-secondary-container/60 text-light-on-secondary-container font-label text-label-sm">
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
                <div className="absolute right-0 mt-2 w-80 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md shadow-lg p-4 z-30 flex flex-col gap-3">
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
              className="flex items-center gap-2.5 pl-2 pr-1 py-1 rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors duration-state-change"
            >
              <div className="w-8 h-8 rounded-full bg-light-primary text-light-on-primary font-label text-label-md flex items-center justify-center shrink-0">
                {getInitials(settings.clinicianName)}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="font-label text-label-md leading-tight">{settings.clinicianName}</span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-tight">
                  {settings.department}
                </span>
              </div>
            </Link>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto flex flex-col gap-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
