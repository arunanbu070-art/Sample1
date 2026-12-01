import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, MapPin, Search } from 'lucide-react';

export interface SelectOption { value: string; label: string; group?: string; meta?: string }

/** Searchable, keyboard-friendly dropdown grouped by area. */
export function SearchSelect({ value, onChange, options, placeholder = 'Search…', tag, id, allowEmpty }: {
  value: string; onChange: (v: string) => void; options: SelectOption[]; placeholder?: string; tag?: string; id?: string;
  allowEmpty?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hl, setHl] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const all = useMemo(() => (allowEmpty ? [{ value: '', label: allowEmpty }, ...options] : options), [options, allowEmpty]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? all.filter((o) => `${o.label} ${o.group ?? ''} ${o.meta ?? ''}`.toLowerCase().includes(s)) : all;
  }, [q, all]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 0); }, [open]);
  const sel = all.find((o) => o.value === value);
  const pick = (v: string) => { onChange(v); setOpen(false); setQ(''); };
  return (
    <div className="ss" ref={ref}>
      <button type="button" id={id} className="input ss-trigger" onClick={() => { setHl(0); setOpen((o) => !o); }} aria-haspopup="listbox" aria-expanded={open}>
        {tag && <span className="tag">{tag}</span>}
        <MapPin size={14} color="var(--teal-2)" />
        <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {sel ? sel.label : <span style={{ color: 'var(--muted)' }}>{placeholder}</span>}
        </span>
        {sel?.group && <small style={{ color: 'var(--muted)' }}>{sel.group}</small>}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="ss-pop" role="listbox">
          <div style={{ position: 'relative', marginBottom: 6 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 12, color: 'var(--muted)' }} />
            <input ref={inputRef} className="input" style={{ paddingLeft: 30 }} placeholder={placeholder} value={q}
              onChange={(e) => { setQ(e.target.value); setHl(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setHl((h) => Math.min(h + 1, filtered.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
                if (e.key === 'Enter' && filtered[hl]) pick(filtered[hl].value);
                if (e.key === 'Escape') setOpen(false);
              }} />
          </div>
          {filtered.length === 0 && <div className="empty">No matching locations in the dataset</div>}
          {filtered.map((o, i) => {
            const header = o.group && o.group !== filtered[i - 1]?.group ? <div className="ss-group" key={`g-${o.group}`}>{o.group}</div> : null;
            return [header,
              <div key={o.value || '__all'} role="option" aria-selected={o.value === value}
                className={`ss-item ${o.value === value ? 'sel' : ''} ${i === hl ? 'hl' : ''}`}
                onMouseEnter={() => setHl(i)} onMouseDown={(e) => { e.preventDefault(); pick(o.value); }}>
                <span>{o.label}</span>{o.meta && <small>{o.meta}</small>}
              </div>];
          })}
        </div>
      )}
    </div>
  );
}
