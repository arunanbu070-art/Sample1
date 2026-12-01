import type { ReactNode } from 'react';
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

export function CatBadge({ c }: { c?: string | null }) {
  if (!c) return <span className="badge muted">—</span>;
  return <span className={`badge cat-${c}`}><span className={`cat-${c}`}>●</span>{c}</span>;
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
