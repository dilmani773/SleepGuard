export function SleepGuardLogo({ size = 20, boxClass = 'w-9 h-9' }: { size?: number; boxClass?: string }) {
  return (
    <div className={`${boxClass} rounded-md bg-light-secondary flex items-center justify-center shrink-0`}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 2L4 5.5V11.5C4 16.8 7.4 21.6 12 23C16.6 21.6 20 16.8 20 11.5V5.5L12 2Z"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M7.5 12.5H9.8L11.2 9.5L13 15L14.5 12.5H16.5"
          stroke="#9DF0F4"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
