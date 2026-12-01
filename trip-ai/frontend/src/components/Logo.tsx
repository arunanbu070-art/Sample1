import { useId } from 'react';
import { Link } from 'react-router-dom';

/**
 * TRIP.AI mark: a route that leaves an origin node, bends through the city and arrives
 * at a location pin, on a cyan → violet tile. Reads as "navigate from A to B, intelligently".
 */
export function LogoMark({ size = 30 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <defs>
        <linearGradient id={`lg${id}`} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#22d3ee" /><stop offset=".55" stopColor="#818cf8" /><stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
        <linearGradient id={`hl${id}`} x1="16" y1="0" x2="16" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#lg${id})`} />
      <rect x=".5" y=".5" width="31" height="31" rx="8.5" stroke={`url(#hl${id})`} />
      <path d="M8.6 23.4c0-5.2 14.6-1.6 14.6-8.2" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="0.1 4.2" opacity=".55" />
      <path d="M8.6 23.4c0-5.2 14.6-1.6 14.6-8.2" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="9 40" />
      <circle cx="8.6" cy="23.4" r="2.5" fill="#fff" />
      <path d="M23.2 4.6a4.3 4.3 0 0 0-4.3 4.3c0 3.2 4.3 6.9 4.3 6.9s4.3-3.7 4.3-6.9a4.3 4.3 0 0 0-4.3-4.3Z" fill="#fff" />
      <circle cx="23.2" cy="8.9" r="1.6" fill="#6d5ff0" />
    </svg>
  );
}

export function Logo({ sub = true }: { sub?: boolean }) {
  return (
    <Link to="/" className="brand" aria-label="TRIP.AI home">
      <LogoMark />
      <div className="brand-text">
        <div className="brand-name">TRIP<span>.AI</span></div>
        {sub && <div className="brand-sub">Bengaluru mobility AI</div>}
      </div>
    </Link>
  );
}
