import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { Options } from '../api/types';
import type { Filters } from '../services/tripApi';

type Key = 'area' | 'road' | 'weather' | 'roadwork' | 'congestion' | 'dates' | 'q';

/** Reusable filter row bound to the dataset's actual values. */
export function FilterBar({ options, value, onChange, show = ['area', 'road', 'weather', 'roadwork', 'dates'] }: {
  options: Options | null; value: Filters; onChange: (f: Filters) => void; show?: Key[];
}) {
  const set = (k: keyof Filters, v: string) => {
    const next = { ...value, [k]: v };
    if (k === 'area' && v && value.road && options && !options.roads.some((r) => r.road === value.road && r.area === v)) next.road = '';
    onChange(next);
  };
  const roads = options?.roads.filter((r) => !value.area || r.area === value.area) ?? [];
  const nActive = Object.values(value).filter(Boolean).length;
  const active = nActive > 0;
  return (
    <div className="card filterbar fade-in" role="search" aria-label="Filters">
      <div className="fb-title">
        <SlidersHorizontal size={14} />Filters{nActive > 0 && <span className="badge fb-count">{nActive}</span>}
      </div>
      {show.includes('q') && (
        <div className="field" style={{ minWidth: 200, flex: 1 }}>
          <label htmlFor="f-q">Search</label>
          <input id="f-q" className="input" placeholder="Area, road, weather or date…" value={value.q ?? ''} onChange={(e) => set('q', e.target.value)} />
        </div>
      )}
      {show.includes('area') && (
        <div className="field" style={{ minWidth: 150 }}>
          <label htmlFor="f-area">Area</label>
          <select id="f-area" className="input" value={value.area ?? ''} onChange={(e) => set('area', e.target.value)}>
            <option value="">All areas</option>
            {options?.areas.map((a) => <option key={a}>{a}</option>)}
          </select>
        </div>
      )}
      {show.includes('road') && (
        <div className="field" style={{ minWidth: 180 }}>
          <label htmlFor="f-road">Road / intersection</label>
          <select id="f-road" className="input" value={value.road ?? ''} onChange={(e) => set('road', e.target.value)}>
            <option value="">All roads</option>
            {roads.map((r) => <option key={r.road} value={r.road}>{r.road}</option>)}
          </select>
        </div>
      )}
      {show.includes('weather') && (
        <div className="field" style={{ minWidth: 130 }}>
          <label htmlFor="f-weather">Weather</label>
          <select id="f-weather" className="input" value={value.weather ?? ''} onChange={(e) => set('weather', e.target.value)}>
            <option value="">Any weather</option>
            {options?.weather.map((w) => <option key={w}>{w}</option>)}
          </select>
        </div>
      )}
      {show.includes('roadwork') && (
        <div className="field" style={{ minWidth: 130 }}>
          <label htmlFor="f-rw">Roadwork</label>
          <select id="f-rw" className="input" value={value.roadwork ?? ''} onChange={(e) => set('roadwork', e.target.value)}>
            <option value="">Any</option>
            {options?.roadwork.map((w) => <option key={w}>{w}</option>)}
          </select>
        </div>
      )}
      {show.includes('congestion') && (
        <div className="field" style={{ minWidth: 130 }}>
          <label htmlFor="f-cg">Congestion</label>
          <select id="f-cg" className="input" value={value.congestion ?? ''} onChange={(e) => set('congestion', e.target.value)}>
            <option value="">Any level</option>
            {['Low', 'Moderate', 'High'].map((w) => <option key={w}>{w}</option>)}
          </select>
        </div>
      )}
      {show.includes('dates') && (
        <>
          <div className="field">
            <label htmlFor="f-start">From</label>
            <input id="f-start" type="date" className="input" min={options?.date_range[0]} max={options?.date_range[1]} value={value.start ?? ''} onChange={(e) => set('start', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="f-end">To</label>
            <input id="f-end" type="date" className="input" min={options?.date_range[0]} max={options?.date_range[1]} value={value.end ?? ''} onChange={(e) => set('end', e.target.value)} />
          </div>
        </>
      )}
      <button className="btn sm ghost" style={{ height: 32 }} disabled={!active} onClick={() => onChange({})}><RotateCcw size={13} />Reset</button>
    </div>
  );
}
