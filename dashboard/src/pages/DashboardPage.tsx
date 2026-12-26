import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertLevelBadge, RiskBadge } from '../components/Badges';
import { useApp } from '../context/AppContext';
import { TREND_SETS } from '../mock/mockData';
import type { TrendPoint } from '../types';

type RangeKey = '7d' | '14d' | '30d';

export function DashboardPage() {
  const { patients, alerts, unreadCount, markAlertRead } = useApp();
  const [range, setRange] = useState<RangeKey>('7d');
  const [hovered, setHovered] = useState<TrendPoint | null>(null);

  const trendData = TREND_SETS[range];
  const xStart = 55;
  const xEnd = 645;
  const step = (xEnd - xStart) / (trendData.length - 1);
  const yFor = (score: number) => 170 - ((score - 60) / 30) * 150;
  const pts = trendData.map((d, i) => ({ x: xStart + i * step, y: yFor(d.score), ...d }));
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} 170 L ${pts[0].x.toFixed(1)} 170 Z`;

  const recentAlerts = alerts.slice(0, 3);
  const recentPatients = patients.slice(0, 5);

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg">Clinical overview</h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Morning summary for Dec 25, 2026 • Overnight studies synchronized at 06:15 AM
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/night-analysis"
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              analytics
            </span>
            <span>Open Night Analysis</span>
          </Link>
          <Link
            to="/patients"
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              group
            </span>
            <span>View All Patients</span>
          </Link>
        </div>
      </div>

      {/* 4 Summary KPI Cards */}
      <section aria-label="Key clinical metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-5 shadow-sm flex flex-col justify-between gap-3 h-full">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Total patients
            </span>
            <span className="w-9 h-9 rounded-full bg-info-container text-on-info-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                group
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-display-md tabular-nums">148</span>
            <span className="font-label text-label-sm text-success">+6 this month</span>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-5 shadow-sm flex flex-col justify-between gap-3 h-full">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Active monitoring
            </span>
            <span className="w-9 h-9 rounded-full bg-success-container text-on-success-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                sensors
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-display-md tabular-nums">112</span>
            <span className="font-label text-label-sm text-light-secondary dark:text-dark-secondary">
              75.7% adherence
            </span>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-5 shadow-sm flex flex-col justify-between gap-3 h-full">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              High-risk alerts
            </span>
            <span className="w-9 h-9 rounded-full bg-light-error-container text-light-on-error-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                warning
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-display-md text-light-error dark:text-dark-error tabular-nums">
              {alerts.length + 1}
            </span>
            <Link
              to="/alerts"
              className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline"
            >
              {unreadCount} unread
            </Link>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-5 shadow-sm flex flex-col justify-between gap-3 h-full">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Average sleep score
            </span>
            <span className="w-9 h-9 rounded-full bg-light-secondary-container text-light-on-secondary-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                bedtime
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-display-md tabular-nums">76.4</span>
            <span className="font-label text-label-sm text-success">+2.1 vs last wk</span>
          </div>
        </article>
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Sleep Trend Chart */}
        <article className="lg:col-span-8 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-headline-sm">Cohort sleep score &amp; SpO₂ trend</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Nightly mean sleep quality index across active patients
              </p>
            </div>
            <div
              className="inline-flex rounded bg-light-surface-container-low dark:bg-dark-surface-container p-1 gap-1 self-start"
              role="group"
              aria-label="Trend timeframe"
            >
              {(['7d', '14d', '30d'] as RangeKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setRange(key);
                    setHovered(null);
                  }}
                  className={`px-3 py-1 rounded font-label text-label-sm transition-colors ${
                    range === key
                      ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  {key.toUpperCase()}
                </button>
              ))}
            </div>
          </header>

          <div className="relative w-full pt-2">
            <svg
              viewBox="0 0 680 220"
              className="w-full h-56 overflow-visible"
              role="img"
              aria-label="Cohort sleep score trend chart"
            >
              <defs>
                <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00696D" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#00696D" stopOpacity="0" />
                </linearGradient>
              </defs>
              <g stroke="#DFE2EC" strokeWidth="1" strokeDasharray="3 3" className="dark:opacity-25">
                <line x1="40" y1="20" x2="660" y2="20" />
                <line x1="40" y1="70" x2="660" y2="70" />
                <line x1="40" y1="120" x2="660" y2="120" />
                <line x1="40" y1="170" x2="660" y2="170" />
              </g>
              <g fill="#42474E" fontFamily="Source Code Pro, monospace" fontSize="11" className="dark:fill-dark-on-surface-variant">
                <text x="6" y="24">90</text>
                <text x="6" y="74">80</text>
                <text x="6" y="124">70</text>
                <text x="6" y="174">60</text>
              </g>
              <path d={areaD} fill="url(#scoreGrad)" />
              <path d={lineD} fill="none" stroke="#00696D" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              <g>
                {pts.map((p) => (
                  <circle
                    key={p.label}
                    cx={p.x}
                    cy={p.y}
                    r="5"
                    fill="#FFFFFF"
                    stroke="#00696D"
                    strokeWidth="2.5"
                    tabIndex={0}
                    className="cursor-pointer"
                    aria-label={`${p.label}: score ${p.score}, SpO2 ${p.spo2}%`}
                    onMouseEnter={() => setHovered(p)}
                    onFocus={() => setHovered(p)}
                  />
                ))}
              </g>
              <g
                fill="#42474E"
                fontFamily="PT Sans, sans-serif"
                fontSize="11"
                textAnchor="middle"
                className="dark:fill-dark-on-surface-variant"
              >
                {pts.map((p) => (
                  <text key={p.label} x={p.x} y="196">
                    {p.label}
                  </text>
                ))}
              </g>
            </svg>
            {hovered && (
              <div className="mt-2 px-3 py-1.5 rounded bg-light-inverse-surface text-light-inverse-on-surface font-mono text-mono-sm inline-flex items-center gap-3">
                {hovered.label} • Avg Sleep Score: {hovered.score} • Mean SpO₂: {hovered.spo2}%
              </div>
            )}
          </div>
        </article>

        {/* Severity Distribution Chart */}
        <article className="lg:col-span-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col justify-between gap-4">
          <header>
            <h2 className="font-headline text-headline-sm">SGR severity distribution</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Current classification of 148 patients
            </p>
          </header>

          <div className="flex items-center justify-center py-2">
            <svg viewBox="0 0 180 180" className="w-44 h-44" role="img" aria-label="Severity distribution donut chart">
              <circle cx="90" cy="90" r="64" fill="none" stroke="#EBEEF1" strokeWidth="22" className="dark:opacity-20" />
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                stroke="#0F766E"
                strokeWidth="22"
                strokeDasharray="152.8 402.1"
                strokeDashoffset="0"
                transform="rotate(-90 90 90)"
              />
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                stroke="#1D4ED8"
                strokeWidth="22"
                strokeDasharray="116.6 402.1"
                strokeDashoffset="-152.8"
                transform="rotate(-90 90 90)"
              />
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                stroke="#B45309"
                strokeWidth="22"
                strokeDasharray="80.4 402.1"
                strokeDashoffset="-269.4"
                transform="rotate(-90 90 90)"
              />
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                stroke="#BA1A1A"
                strokeWidth="22"
                strokeDasharray="52.3 402.1"
                strokeDashoffset="-349.8"
                transform="rotate(-90 90 90)"
              />
              <text
                x="90"
                y="86"
                textAnchor="middle"
                fontFamily="Poppins, sans-serif"
                fontSize="22"
                fontWeight="600"
                className="fill-light-on-surface dark:fill-dark-on-surface"
              >
                148
              </text>
              <text
                x="90"
                y="104"
                textAnchor="middle"
                fontFamily="PT Sans, sans-serif"
                fontSize="11"
                className="fill-light-on-surface-variant dark:fill-dark-on-surface-variant"
              >
                Patients
              </text>
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {[
              { risk: 'Normal', pct: '38%', dot: 'bg-success', hover: 'hover:bg-success-container/50' },
              { risk: 'Mild', pct: '29%', dot: 'bg-info', hover: 'hover:bg-info-container/50' },
              { risk: 'Moderate', pct: '20%', dot: 'bg-warning', hover: 'hover:bg-warning-container/50' },
              { risk: 'Severe', pct: '13%', dot: 'bg-light-error', hover: 'hover:bg-light-error-container/50' },
            ].map((item) => (
              <Link
                key={item.risk}
                to={`/patients?risk=${item.risk}`}
                className={`flex items-center justify-between p-2 rounded bg-light-surface-container-low dark:bg-dark-surface-container ${item.hover} transition-colors duration-state-change`}
              >
                <span className="flex items-center gap-2 font-label text-label-sm">
                  <span className={`w-2.5 h-2.5 rounded-full ${item.dot}`} />
                  {item.risk}
                </span>
                <span className="font-mono text-mono-sm tabular-nums">{item.pct}</span>
              </Link>
            ))}
          </div>
        </article>
      </section>

      {/* Bottom Row: Recent Alerts & Recent Patient Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <article className="lg:col-span-5 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm">Recent alerts</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Priority overnight events requiring review
              </p>
            </div>
            <Link to="/alerts" className="font-label text-label-md text-light-secondary dark:text-dark-secondary hover:underline">
              All alerts
            </Link>
          </header>

          <div className="flex flex-col gap-3">
            {recentAlerts.map((a) => (
              <div
                key={a.id}
                className={`p-3.5 rounded border border-light-outline-variant/60 dark:border-dark-outline-variant flex flex-col gap-2 ${
                  a.read
                    ? 'bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 opacity-75'
                    : 'bg-light-surface-container-lowest dark:bg-dark-surface-container'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <AlertLevelBadge level={a.level} />
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {a.timestamp}
                  </span>
                </div>
                <div>
                  <p className="font-title text-title-md">
                    {a.patientName}{' '}
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      ({a.patientId})
                    </span>
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {a.message}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <Link
                    to={`/night-analysis?id=${a.patientId}`}
                    className="font-label text-label-md text-light-secondary dark:text-dark-secondary hover:underline"
                  >
                    Open analysis
                  </Link>
                  <button
                    type="button"
                    onClick={() => markAlertRead(a.id)}
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary"
                  >
                    {a.read ? 'Marked read' : 'Mark as read'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="lg:col-span-7 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-6 shadow-sm flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm">Recent patient activity</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Latest nocturnal studies uploaded Dec 25, 2026
              </p>
            </div>
            <Link to="/patients" className="font-label text-label-md text-light-secondary dark:text-dark-secondary hover:underline">
              Directory
            </Link>
          </header>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="border-b border-light-outline-variant/60 dark:border-dark-outline-variant">
                <tr>
                  <th scope="col" className="py-2.5 pr-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Patient
                  </th>
                  <th scope="col" className="py-2.5 px-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Sleep score
                  </th>
                  <th scope="col" className="py-2.5 px-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Avg SpO₂
                  </th>
                  <th scope="col" className="py-2.5 px-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    SGR severity
                  </th>
                  <th scope="col" className="py-2.5 pl-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant">
                {recentPatients.map((p) => (
                  <tr key={p.id} className="hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container transition-colors duration-state-change">
                    <td className="py-3 pr-3">
                      <Link
                        to={`/patients/${p.id}`}
                        className="font-title text-title-md hover:text-light-secondary dark:hover:text-dark-secondary block"
                      >
                        {p.name}
                      </Link>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {p.id} • {p.lastNightTime}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-md tabular-nums">{p.score}</td>
                    <td
                      className={`py-3 px-3 font-mono text-mono-md tabular-nums ${
                        p.avgSpo2 < 90
                          ? 'text-light-error dark:text-dark-error'
                          : p.avgSpo2 >= 97
                            ? 'text-success'
                            : ''
                      }`}
                    >
                      {p.avgSpo2.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3">
                      <RiskBadge risk={p.risk} />
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <Link
                        to={`/night-analysis?id=${p.id}`}
                        className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline"
                      >
                        Analyze
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </section>
    </>
  );
}
