/** The P.D.C.C. mark: a P whose bowl holds a gauge needle. Drawn in the surrounding text colour. */
export function Logo({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="6 2 56 60" fill="none" stroke="currentColor" strokeWidth="7"
      strokeLinecap="round" strokeLinejoin="round">
      <path className="logo-p" pathLength={1} d="M18 56V8H35A17 17 0 0 1 35 42H18" /><path className="logo-needle" d="M35 25L41 19" /><circle cx="35" cy="25" r="4.5" fill="currentColor" stroke="none" />
    </svg>
  );
}
