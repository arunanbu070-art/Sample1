import type { Category } from '../api/types';

/** Number formatting with a dash for missing values. */
export function fmt(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v) || !Number.isFinite(v)) return '—';
  return v.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Compact axis labels: 41,200 → 41.2k. */
export function compact(v: number): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(v * 100) / 100}`;
}

export const CAT_COLORS: Record<Category, string> = { Low: '#34d399', Moderate: '#fbbf24', High: '#f87171' };

export function catColor(c?: string | null): string {
  return (c && CAT_COLORS[c as Category]) || '#64748b';
}

/** Colour for a 0–100 congestion level using the documented thresholds (Low ≤ 40, Moderate ≤ 70, High > 70). Always a 6-digit hex. */
export function congestionColor(v: number): string {
  if (v > 70) return CAT_COLORS.High;
  if (v > 40) return CAT_COLORS.Moderate;
  return CAT_COLORS.Low;
}

export function categoryOf(v: number): Category {
  return v > 70 ? 'High' : v > 40 ? 'Moderate' : 'Low';
}

/** Categorical series palette: cyan, violet, blue, teal, pink, amber, indigo, lime. */
export const PALETTE = ['#22d3ee', '#a78bfa', '#60a5fa', '#2dd4bf', '#f472b6', '#fbbf24', '#818cf8', '#a3e635'];

/** Monday-first weekday names (index = (Date.getDay() + 6) % 7). */
export const DOW = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
