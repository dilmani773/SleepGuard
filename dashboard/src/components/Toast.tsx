export function Toast({ message, onClose }: { message: string | null; onClose: () => void }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="no-print rounded-md bg-light-primary text-light-on-primary px-4 py-3 flex items-center justify-between gap-3 shadow-md"
    >
      <div className="flex items-center gap-2">
        <span className="material-symbols-outlined text-title-md text-light-secondary-container" aria-hidden="true">
          check_circle
        </span>
        <span className="font-body text-body-md">{message}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="text-light-on-primary-container hover:text-light-on-primary"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          close
        </span>
      </button>
    </div>
  );
}
