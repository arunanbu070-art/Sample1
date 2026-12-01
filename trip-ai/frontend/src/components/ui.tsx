import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { useSettings } from '../lib/settings';
import { AlertTriangle, Info, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';

export function Card({ title, icon, sub, right, children, className = '', bodyClass = 'card-b' }: {
  title?: ReactNode; icon?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string;
}) {
  return (
    <section className={`card fade-in ${className}`}>
      {(title || right) && (
        <header className="card-h">
          {title && <h3>{icon}{title}</h3>}
          {sub && <span className="sub">{sub}</span>}
          {right && <div className="right">{right}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, unit, hint, icon, accent }: {
  label: string; value: ReactNode; unit?: string; hint?: ReactNode; icon?: ReactNode; accent?: boolean;
}) {
  return (
    <div className={`stat ${accent ? 'accent' : ''}`}>
      <div className="lbl">{icon}{label}</div>
      <div className="val">{value}{unit && <small>{unit}</small>}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="loading" role="status"><span className="spinner" />{label}</div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="notice danger" role="alert">
      <XCircle size={16} />
      <div style={{ flex: 1 }}>{message}</div>
      {onRetry && <button className="btn sm" onClick={onRetry}><RefreshCw size={13} />Retry</button>}
    </div>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'danger' | 'ok'; children: ReactNode }) {
  const Icon = kind === 'warn' ? AlertTriangle : kind === 'danger' ? XCircle : kind === 'ok' ? CheckCircle2 : Info;
  return <div className={`notice ${kind === 'info' ? '' : kind}`}><Icon size={16} /><div>{children}</div></div>;
}

/** Congestion category badge (Low ≤ 40, Moderate ≤ 70, High > 70 on the 0–100 Congestion Level). */
export function CatBadge({ c }: { c?: string | null }) {
  if (!c) return <span className="badge muted">—</span>;
  return <span className={`badge cat-${c}`} style={{ color: `var(--${c === 'Low' ? 'success' : c === 'Moderate' ? 'warning' : 'danger'})` }}><span className="dot" />{c}</span>;
}
export const CongestionBadge = CatBadge;

/** Counts up to a number (skipped when reduced motion is on). */
export function AnimatedNumber({ value, format }: { value: number; format: (v: number) => string }) {
  const { reducedMotion } = useSettings();
  const [shown, setShown] = useState(0);
  const cur = useRef(0);
  const still = reducedMotion || !Number.isFinite(value);
  useEffect(() => {
    if (still) return;
    const start = performance.now(), a = cur.current, dur = 700;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / dur);
      cur.current = a + (value - a) * (1 - Math.pow(1 - k, 3));
      setShown(cur.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, still]);
  return <>{format(still ? value : shown)}</>;
}

/** Tiny area chart of a real series (no axes). */
export function Sparkline({ data, dataKey, color = 'var(--accent)', label, format }: {
  data: Record<string, unknown>[]; dataKey: string; color?: string; label?: string; format?: (v: number) => string;
}) {
  const id = `sp-${dataKey}-${color.replace(/[^a-z0-9]/gi, '')}`;
  const { reducedMotion } = useSettings();
  return (
    <ResponsiveContainer>
      <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.28} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient>
        </defs>
        <YAxis hide domain={['dataMin', 'dataMax']} />
        <Tooltip cursor={{ stroke: 'var(--border-strong)' }} contentStyle={{ background: 'var(--surface-pop)', border: '1px solid var(--border-strong)', borderRadius: 8, fontSize: 11.5, padding: '4px 8px' }}
          labelFormatter={(_l, p) => String(p?.[0]?.payload?.period ?? '')} formatter={(v) => [format ? format(Number(v)) : String(v), label ?? dataKey]} />
        <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.6} fill={`url(#${id})`} isAnimationActive={!reducedMotion} dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Dashboard KPI card: name, large value with unit, description, optional sparkline of a real series, source line. */
export function MetricCard({ name, icon, value, unit, desc, spark, source, violet }: {
  name: string; icon: ReactNode; value: ReactNode; unit?: string; desc?: ReactNode; spark?: ReactNode; source: ReactNode; violet?: boolean;
}) {
  return (
    <section className="card hoverable kpi">
      <div className="kpi-top">
        <div className="kpi-name"><span className={`kpi-icon ${violet ? 'violet' : ''}`}>{icon}</span>{name}</div>
      </div>
      <div className="kpi-val">{value}{unit && <small>{unit}</small>}</div>
      {desc && <div className="kpi-desc">{desc}</div>}
      {spark && <div className="kpi-spark">{spark}</div>}
      <div className="kpi-src">{source}</div>
    </section>
  );
}

export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card empty-state fade-in">
      <div className="ei">{icon}</div>
      <h4>{title}</h4>
      {children && <p>{children}</p>}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function SectionHeader({ title, desc, right }: { title: ReactNode; desc?: ReactNode; right?: ReactNode }) {
  return (
    <div className="section-h">
      <div><h2>{title}</h2>{desc && <p>{desc}</p>}</div>
      {right}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value}
          className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Bar({ value, max, color }: { value: number; max: number; color?: string }) {
  return <div className="bar"><i style={{ width: `${Math.max(0, Math.min(100, (value / (max || 1)) * 100))}%`, background: color }} /></div>;
}
