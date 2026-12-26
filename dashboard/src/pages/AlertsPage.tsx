import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertLevelBadge } from '../components/Badges';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import type { AlertLevel } from '../types';

export function AlertsPage() {
  const { alerts, unreadCount, markAlertRead, markAllAlertsRead } = useApp();
  const [levelFilter, setLevelFilter] = useState<'All' | AlertLevel>('All');
  const [readFilter, setReadFilter] = useState<'All' | 'Unread' | 'Read'>('All');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const criticalCount = alerts.filter((a) => a.level === 'Critical').length;
  const warningCount = alerts.filter((a) => a.level === 'Warning').length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.filter(
      (a) =>
        (levelFilter === 'All' || a.level === levelFilter) &&
        (readFilter === 'All' || (readFilter === 'Unread' ? !a.read : a.read)) &&
        (!q ||
          a.patientName.toLowerCase().includes(q) ||
          a.patientId.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q)),
    );
  }, [alerts, levelFilter, readFilter, search]);

  const handleMarkAll = () => {
    markAllAlertsRead();
    setToast('All clinical alerts marked as read.');
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg">Clinical Alerts &amp; Escalations</h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Triage overnight desaturations, AHI threshold crossings, and sensor sync events.
          </p>
        </div>
        <button
          type="button"
          onClick={handleMarkAll}
          disabled={unreadCount === 0}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-state-change self-start sm:self-auto"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            done_all
          </span>
          <span>Mark all as read</span>
        </button>
      </div>

      <Toast message={toast} onClose={() => setToast(null)} />

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
            Total alerts
          </span>
          <span className="font-headline text-headline-lg tabular-nums">{alerts.length}</span>
        </article>
        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
            Unread
          </span>
          <span className="font-headline text-headline-lg text-light-primary dark:text-dark-primary tabular-nums">
            {unreadCount}
          </span>
        </article>
        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
            Critical
          </span>
          <span className="font-headline text-headline-lg text-light-error dark:text-dark-error tabular-nums">
            {criticalCount}
          </span>
        </article>
        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
            Warnings
          </span>
          <span className="font-headline text-headline-lg text-warning tabular-nums">{warningCount}</span>
        </article>
      </section>

      {/* Filter Toolbar */}
      <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['All', 'Critical', 'Warning', 'Info'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevelFilter(lvl)}
              className={`px-3 py-1.5 rounded font-label text-label-sm transition-colors ${
                levelFilter === lvl
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <span
              className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by patient or alert..."
              className="w-full sm:w-60 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container pl-10 pr-3 py-1.5 font-body text-body-md focus:border-light-secondary focus:outline-none"
            />
          </div>
          <select
            value={readFilter}
            onChange={(e) => setReadFilter(e.target.value as 'All' | 'Unread' | 'Read')}
            aria-label="Filter by read status"
            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-1.5 font-body text-body-md"
          >
            <option value="All">All statuses</option>
            <option value="Unread">Unread only</option>
            <option value="Read">Read only</option>
          </select>
        </div>
      </section>

      {/* Alert List */}
      <section className="flex flex-col gap-3">
        {filtered.length === 0 ? (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-10 text-center">
            <p className="font-headline text-headline-sm">No alerts match your current filters</p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Try switching severity or status back to All.
            </p>
          </div>
        ) : (
          filtered.map((a) => (
            <article
              key={a.id}
              className={`bg-light-surface-container-lowest dark:bg-dark-surface-container-low border rounded-md p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                a.read
                  ? 'border-light-outline-variant/50 dark:border-dark-outline-variant opacity-80'
                  : a.level === 'Critical'
                    ? 'border-light-error/60'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <AlertLevelBadge level={a.level} />
                  {!a.read && (
                    <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-secondary dark:text-dark-secondary">
                      <span className="w-1.5 h-1.5 rounded-full bg-light-secondary dark:bg-dark-secondary" />
                      Unread
                    </span>
                  )}
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {a.date} • {a.timestamp}
                  </span>
                </div>
                <h2 className="font-title text-title-md">{a.title}</h2>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <Link
                    to={`/patients/${a.patientId}`}
                    className="font-bold text-light-on-surface dark:text-dark-on-surface hover:text-light-secondary dark:hover:text-dark-secondary"
                  >
                    {a.patientName}
                  </Link>{' '}
                  <span className="font-mono text-mono-sm">({a.patientId})</span> — {a.message}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Link
                  to={`/night-analysis?id=${a.patientId}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    analytics
                  </span>
                  <span>Open analysis</span>
                </Link>
                <button
                  type="button"
                  disabled={a.read}
                  onClick={() => markAlertRead(a.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:bg-light-surface-container dark:disabled:bg-dark-surface-container disabled:text-light-on-surface-variant disabled:cursor-default transition-colors"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {a.read ? 'check' : 'mark_email_read'}
                  </span>
                  <span>{a.read ? 'Acknowledged' : 'Mark as read'}</span>
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </>
  );
}
