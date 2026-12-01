import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrainCircuit, CornerDownLeft, Info, MapPin, Search, Waypoints } from 'lucide-react';
import type { Options } from '../api/types';
import { NAV } from '../lib/nav';

interface Item { id: string; group: string; label: string; meta?: string; icon: React.ReactNode; to: string }

/** ⌘K / Ctrl+K search across pages, dataset areas and roads. Results come from the dataset options API. */
export function CommandPalette({ open, onClose, options }: { open: boolean; onClose: () => void; options: Options | null }) {
  const [q, setQ] = useState('');
  const [hl, setHl] = useState(0);
  const nav = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo<Item[]>(() => {
    const pages: Item[] = NAV.map((n) => ({ id: `p${n.to}`, group: 'Pages', label: n.label, meta: n.description, icon: <n.icon size={15} />, to: n.to }));
    pages.push({ id: 'p/about', group: 'Pages', label: 'About TRIP.AI', meta: 'Architecture, data sources and limitations', icon: <Info size={15} />, to: '/about' });
    const areas: Item[] = (options?.areas ?? []).map((a) => ({ id: `a${a}`, group: 'Areas', label: a, meta: 'Explore on the map', icon: <MapPin size={15} />, to: `/explore?area=${encodeURIComponent(a)}` }));
    const roads: Item[] = (options?.roads ?? []).flatMap((r) => [
      { id: `r${r.road}`, group: 'Roads & junctions', label: r.road, meta: r.area, icon: <Waypoints size={15} />, to: `/explore?road=${encodeURIComponent(r.road)}` },
      { id: `f${r.road}`, group: 'Predict', label: `Predict traffic at ${r.road}`, meta: r.area, icon: <BrainCircuit size={15} />, to: `/predict?road=${encodeURIComponent(r.road)}` },
    ]);
    return [...pages, ...areas, ...roads];
  }, [options]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items.filter((i) => i.group !== 'Predict').slice(0, 40);
    return items.filter((i) => `${i.label} ${i.meta ?? ''} ${i.group}`.toLowerCase().includes(s)).slice(0, 60);
  }, [q, items]);

  useEffect(() => {
    if (!open) return;
    // Reset the palette each time it opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQ(''); setHl(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);
  useEffect(() => { listRef.current?.querySelector('.hl')?.scrollIntoView({ block: 'nearest' }); }, [hl]);

  if (!open) return null;
  const go = (it?: Item) => { if (!it) return; nav(it.to); onClose(); };
  return (
    <div className="cmdk-scrim" onMouseDown={onClose} role="presentation">
      <div className="cmdk" role="dialog" aria-label="Search TRIP.AI" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cmdk-input">
          <Search size={17} color="var(--text-3)" />
          <input ref={inputRef} autoFocus value={q} placeholder="Search pages, areas and roads…" aria-label="Search"
            onChange={(e) => { setQ(e.target.value); setHl(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setHl((h) => Math.min(h + 1, filtered.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
              if (e.key === 'Enter') go(filtered[hl]);
              if (e.key === 'Escape') onClose();
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk-list" ref={listRef}>
          {filtered.length === 0 && <div className="empty">Nothing in TRIP.AI or the dataset matches “{q}”.</div>}
          {filtered.map((it, i) => (
            <div key={it.id} style={{ display: 'contents' }}>
              {(i === 0 || filtered[i - 1].group !== it.group) && <div className="cmdk-group">{it.group}</div>}
              <div className={`cmdk-item ${i === hl ? 'hl' : ''}`} onMouseEnter={() => setHl(i)} onClick={() => go(it)} role="option" aria-selected={i === hl}>
                {it.icon}<span className="grow">{it.label}</span>{it.meta && <small>{it.meta}</small>}
              </div>
            </div>
          ))}
        </div>
        <div className="cmdk-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> to move</span><span><kbd><CornerDownLeft size={9} /></kbd> to open</span><span>Searches dataset areas and roads</span></div>
      </div>
    </div>
  );
}
