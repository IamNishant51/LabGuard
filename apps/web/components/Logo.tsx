/** The LabGuard mark: a lab monitor whose screen comes to a shield point.
 *  app/icon.svg holds the same drawing for the browser tab. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="shrink-0" aria-hidden="true">
      <path
        fill="var(--brand)"
        d="M5.5 1.5h21A3.5 3.5 0 0 1 30 5v11.600a3.5 3.5 0 0 1-1.9 3.100l-10.5 5.500a3.5 3.5 0 0 1-3.2 0L3.9 19.700A3.5 3.5 0 0 1 2 16.600V5a3.5 3.5 0 0 1 3.5-3.500Z"
      />
      <path
        fill="none"
        stroke="#fff"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m10 12 4.3 4.3 7.9-7.9"
      />
      <rect x="8" y="27.4" width="16" height="3.2" rx="1.6" fill="var(--brand)" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-[21px] leading-none font-semibold tracking-[-0.03em]">
      <LogoMark />
      LabGuard
    </span>
  );
}
