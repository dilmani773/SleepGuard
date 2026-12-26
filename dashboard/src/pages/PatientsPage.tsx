import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RiskBadge, StatusBadge } from '../components/Badges';
import { Toast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import type { Patient, RiskLevel } from '../types';

type SortKey = 'name' | 'age' | 'ahi';

const PAGE_SIZE = 8;

export function PatientsPage() {
  const { patients, addPatient } = useApp();
  const [searchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<string>(searchParams.get('risk') || 'All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [dateFilter, setDateFilter] = useState<string>('All');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState<string | null>(null);

  // Add patient modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAge, setNewAge] = useState('');
  const [newRisk, setNewRisk] = useState<RiskLevel>('Moderate');
  const [newSensor, setNewSensor] = useState('');
  const [errors, setErrors] = useState<{ name?: string; age?: string; sensor?: string }>({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = patients.filter(
      (p) =>
        (!q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)) &&
        (riskFilter === 'All' || p.risk === riskFilter) &&
        (statusFilter === 'All' || p.status === statusFilter) &&
        (dateFilter === 'All' || p.lastNight === dateFilter),
    );
    return [...list].sort((a: Patient, b: Patient) => {
      if (typeof a[sortKey] === 'number' && typeof b[sortKey] === 'number') {
        return ((a[sortKey] as number) - (b[sortKey] as number)) * sortDir;
      }
      return String(a[sortKey]).localeCompare(String(b[sortKey])) * sortDir;
    });
  }, [patients, search, riskFilter, statusFilter, dateFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const slice = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(1);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setRiskFilter('All');
    setStatusFilter('All');
    setDateFilter('All');
    setPage(1);
  };

  const closeModal = () => {
    setModalOpen(false);
    setNewName('');
    setNewAge('');
    setNewRisk('Moderate');
    setNewSensor('');
    setErrors({});
  };

  const handleEnroll = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: typeof errors = {};
    if (newName.trim().length < 2) nextErrors.name = 'Enter the patient full name.';
    const ageVal = Number(newAge);
    if (!ageVal || ageVal < 18 || ageVal > 110) nextErrors.age = 'Enter an age between 18 and 110.';
    if (newSensor.trim().length < 4) nextErrors.sensor = 'Enter a valid sensor serial.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const created = addPatient({
      name: newName,
      age: ageVal,
      risk: newRisk,
      sensorSerial: newSensor,
    });
    closeModal();
    setPage(1);
    setToast(`Enrolled ${created.name} (${created.id}) into the SleepGuard cohort.`);
  };

  return (
    <>
      <Toast message={toast} onClose={() => setToast(null)} />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg">Patients</h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Search, filter, and review enrolled sleep apnea monitoring patients ({patients.length} active records).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary transition-colors duration-state-change self-start sm:self-auto"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            person_add
          </span>
          <span>Add patient</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <label className="lg:col-span-5 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Search cohort
          </span>
          <div className="relative flex items-center">
            <span
              className="material-symbols-outlined absolute left-3 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Name or patient ID (e.g., SG-1042)..."
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container pl-10 pr-3 py-2 font-body text-body-md focus:border-light-secondary focus:ring-2 focus:ring-light-secondary/20 focus:outline-none"
            />
          </div>
        </label>

        <label className="lg:col-span-2 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Predicted severity
          </span>
          <select
            value={riskFilter}
            onChange={(e) => {
              setRiskFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
          >
            <option value="All">All severities</option>
            <option value="Normal">Normal</option>
            <option value="Mild">Mild</option>
            <option value="Moderate">Moderate</option>
            <option value="Severe">Severe</option>
            <option value="Insufficient data">Insufficient data</option>
          </select>
        </label>

        <label className="lg:col-span-2 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Status
          </span>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
          >
            <option value="All">All statuses</option>
            <option value="Active">Active</option>
            <option value="Review Needed">Review Needed</option>
            <option value="Paused">Paused</option>
          </select>
        </label>

        <label className="lg:col-span-2 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Last night
          </span>
          <select
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
          >
            <option value="All">All dates</option>
            <option value="Dec 25, 2026">Dec 25, 2026</option>
            <option value="Dec 24, 2026">Dec 24, 2026</option>
            <option value="Dec 23, 2026">Dec 23, 2026</option>
          </select>
        </label>

        <div className="lg:col-span-1 flex justify-end">
          <button
            type="button"
            onClick={resetFilters}
            className="w-full lg:w-auto px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-md hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors duration-state-change"
          >
            Reset
          </button>
        </div>
      </section>

      {filtered.length === 0 ? (
        <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
          <span className="w-12 h-12 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant inline-flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              person_search
            </span>
          </span>
          <h2 className="font-headline text-headline-sm">No patients match your filters</h2>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            Try clearing the severity or date filter, or add a new patient to the SleepGuard cohort.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-1 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
          >
            Clear all filters
          </button>
        </section>
      ) : (
        <>
          {/* Desktop / Tablet Table */}
          <section className="hidden md:block bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant/60 dark:border-dark-outline-variant">
                <tr>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-light-primary dark:hover:text-dark-primary"
                    >
                      <span>Patient</span>
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        unfold_more
                      </span>
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <button
                      type="button"
                      onClick={() => toggleSort('age')}
                      className="inline-flex items-center gap-1 hover:text-light-primary dark:hover:text-dark-primary"
                    >
                      <span>Age</span>
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        unfold_more
                      </span>
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Patient ID
                  </th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <button
                      type="button"
                      onClick={() => toggleSort('ahi')}
                      className="inline-flex items-center gap-1 hover:text-light-primary dark:hover:text-dark-primary"
                    >
                      <span>Predicted AHI</span>
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        unfold_more
                      </span>
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Predicted severity
                  </th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Last night
                  </th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant">
                {slice.map((p) => (
                  <tr key={p.id} className="hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container transition-colors duration-state-change">
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/patients/${p.id}`}
                        className="font-title text-title-md hover:text-light-secondary dark:hover:text-dark-secondary"
                      >
                        {p.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {p.age}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {p.id}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-mono-md tabular-nums">{p.risk === 'Insufficient data' ? '-' : p.ahi.toFixed(1)}</td>
                    <td className="px-4 py-3.5">
                      <RiskBadge risk={p.risk} />
                    </td>
                    <td className="px-4 py-3.5 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {p.lastNight}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        to={`/patients/${p.id}`}
                        className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Mobile Card List */}
          <section className="md:hidden grid grid-cols-1 gap-3">
            {slice.map((p) => (
              <Link
                key={p.id}
                to={`/patients/${p.id}`}
                className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-4 shadow-sm flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-title text-title-md">{p.name}</span>
                  <RiskBadge risk={p.risk} />
                </div>
                <div className="flex items-center justify-between text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="font-mono text-mono-sm">
                    {p.id} • Age {p.age}
                  </span>
                  <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface">
                    AHI {p.risk === 'Insufficient data' ? '-' : p.ahi.toFixed(1)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-light-outline-variant/40 dark:border-dark-outline-variant">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {p.lastNight}
                  </span>
                  <StatusBadge status={p.status} />
                </div>
              </Link>
            ))}
          </section>

          {/* Pagination */}
          <footer className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, filtered.length)} of {filtered.length} patients
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <span className="font-mono text-mono-sm px-2">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </footer>
        </>
      )}

      {/* Add Patient Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-light-on-surface/50"
        >
          <div className="w-full max-w-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low rounded-lg border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-6 flex flex-col gap-5">
            <header className="flex items-center justify-between gap-3 border-b border-light-outline-variant/50 dark:border-dark-outline-variant pb-3">
              <h2 id="add-modal-title" className="font-headline text-headline-md">
                Enroll new patient
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close dialog"
                className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <form onSubmit={handleEnroll} noValidate className="flex flex-col gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Full name</span>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Catherine Reynolds"
                  className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
                />
                {errors.name && (
                  <span role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
                    {errors.name}
                  </span>
                )}
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md">Age</span>
                  <input
                    type="number"
                    min={18}
                    max={110}
                    value={newAge}
                    onChange={(e) => setNewAge(e.target.value)}
                    placeholder="54"
                    className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
                  />
                  {errors.age && (
                    <span role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
                      {errors.age}
                    </span>
                  )}
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md">Initial severity (demo)</span>
                  <select
                    value={newRisk}
                    onChange={(e) => setNewRisk(e.target.value as RiskLevel)}
                    className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-body text-body-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Mild">Mild</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Severe">Severe</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">SleepGuard Sensor Serial</span>
                <input
                  type="text"
                  value={newSensor}
                  onChange={(e) => setNewSensor(e.target.value)}
                  placeholder="SG-FT-8842"
                  className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3.5 py-2 font-mono text-mono-md focus:border-light-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
                />
                {errors.sensor && (
                  <span role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
                    {errors.sensor}
                  </span>
                )}
              </label>

              <footer className="flex items-center justify-end gap-3 pt-3 border-t border-light-outline-variant/50 dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container"
                >
                  Enroll patient
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
