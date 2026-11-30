import { useId } from 'react';

/** The Kriko lockup: the blue bag with a white K, then KRIKO. */
export function BrandMark({ size = 26, word = true, className = '' }: { size?: number; word?: boolean; className?: string }) {
  const gradient = useId();
  return (
    <span className={`brand-lockup ${className}`} style={{ gap: Math.round(size * 0.22) }}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="brand-mark">
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#9AAEEF" />
            <stop offset="1" stopColor="#4F68C0" />
          </linearGradient>
        </defs>
        <path d="M10 12 V8.5 a6 6 0 0 1 12 0 V12" fill="none" stroke={`url(#${gradient})`} strokeWidth="3" strokeLinecap="round" />
        <rect x="2" y="10" width="28" height="20" rx="5" fill={`url(#${gradient})`} />
        <g stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M12 15 V25" />
          <path d="M21 15 L13.5 20.5" />
          <path d="M16 19 L21.5 25" />
        </g>
      </svg>
      {word && <span className="brand-word">KRIKO</span>}
    </span>
  );
}
