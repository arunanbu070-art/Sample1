import { congestionColor } from '../lib/format';

/** Semi-circular gauge for a 0–100 value (e.g. congestion level). */
export function Gauge({ value, label, size = 200 }: { value: number; label: string; size?: number }) {
  const v = Math.max(0, Math.min(100, value));
  const r = size / 2 - 14;
  const cx = size / 2;
  const cy = size / 2;
  const a = Math.PI * (1 - v / 100);
  const x = cx + r * Math.cos(a);
  const y = cy - r * Math.sin(a);
  const arc = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x} ${y}`;
  const id = `g${Math.round(v * 10)}`;
  return (
    <div className="gauge">
      <svg width={size} height={size / 2 + 12} viewBox={`0 0 ${size} ${size / 2 + 12}`} role="img" aria-label={`${label}: ${v.toFixed(0)} of 100`}>
        <defs>
          <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#34d399" /><stop offset=".5" stopColor="#fbbf24" /><stop offset="1" stopColor="#f87171" />
          </linearGradient>
        </defs>
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} stroke="var(--surface-3)" strokeWidth="12" fill="none" strokeLinecap="round" />
        {v > 0 && <path d={arc} stroke={`url(#${id})`} strokeWidth="12" fill="none" strokeLinecap="round" />}
        <circle cx={x} cy={y} r="6" fill={congestionColor(v)} stroke="var(--surface)" strokeWidth="2.5" />
        <text x={cx - r} y={cy + 12} fill="var(--text-3)" fontSize="10" textAnchor="middle">0</text>
        <text x={cx + r} y={cy + 12} fill="var(--text-3)" fontSize="10" textAnchor="middle">100</text>
      </svg>
      <div className="g-val" style={{ color: congestionColor(v) }}>{v.toFixed(0)}</div>
      <div className="g-lbl">{label}</div>
    </div>
  );
}
