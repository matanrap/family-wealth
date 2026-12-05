/** FAMILY WEALTH mark: two peaks (the two partners) rising above a horizon line. Original artwork. */
export function Logo({ size = 36 }: { size?: number }) {
  const id = `fw-${size}`;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-label="FAMILY WEALTH">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1b2a44" />
          <stop offset="100%" stopColor="#0c1526" />
        </linearGradient>
        <linearGradient id={`${id}-au`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f6dc9a" />
          <stop offset="55%" stopColor="#e3b55c" />
          <stop offset="100%" stopColor="#b8862f" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="14" fill={`url(#${id}-bg)`} />
      <rect x="2.5" y="2.5" width="43" height="43" rx="13.5" fill="none" stroke={`url(#${id}-au)`} strokeOpacity=".55" />
      <path d="M8 34 L19 17 L25 26 L29 21 L40 34 Z" fill={`url(#${id}-au)`} />
      <path d="M19 17 L22.2 21.9 L19.6 21 L17.4 22.6 Z M29 21 L31.6 24.6 L29.4 24 L27.9 25.1 Z" fill="#fff" fillOpacity=".85" />
      <path d="M10 38 H38" stroke={`url(#${id}-au)`} strokeOpacity=".6" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Layered mountain silhouette for the sidebar foot. Decorative only. */
export function MountainArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 264 120" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden>
      <defs>
        <linearGradient id="ma-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--gold)" stopOpacity="0" />
          <stop offset="100%" stopColor="var(--gold)" stopOpacity=".10" />
        </linearGradient>
        <linearGradient id="ma-back" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--primary)" stopOpacity=".28" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity=".04" />
        </linearGradient>
        <linearGradient id="ma-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--surface-3)" />
          <stop offset="100%" stopColor="var(--surface)" />
        </linearGradient>
      </defs>
      <rect width="264" height="120" fill="url(#ma-sky)" />
      <circle cx="196" cy="34" r="11" fill="var(--gold)" fillOpacity=".22" />
      <path d="M0 92 L38 58 L62 74 L104 30 L138 64 L162 50 L206 84 L236 62 L264 80 V120 H0 Z" fill="url(#ma-back)" />
      <path d="M104 30 L114 40 L108 39 L101 44 L98 37 Z" fill="var(--gold-2)" fillOpacity=".55" />
      <path d="M0 106 L30 86 L58 98 L92 70 L128 96 L170 74 L212 100 L246 84 L264 92 V120 H0 Z" fill="url(#ma-front)" />
      <path d="M0 106 L30 86 L58 98 L92 70 L128 96 L170 74 L212 100 L246 84 L264 92" fill="none" stroke="var(--gold)" strokeOpacity=".35" strokeWidth="1" />
    </svg>
  );
}
