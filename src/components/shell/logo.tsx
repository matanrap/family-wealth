export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-label="FAMILY WEALTH">
      <defs>
        <linearGradient id="fwg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="55%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="14" fill="url(#fwg)" />
      <path d="M12 32 L20 23 L26 28 L36 15" fill="none" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="36" cy="15" r="3" fill="white" />
      <path d="M12 37 H36" stroke="white" strokeOpacity=".45" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
