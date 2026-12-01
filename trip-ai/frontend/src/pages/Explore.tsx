import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BrainCircuit, History, MapPinned, MousePointerClick, Navigation, Search } from 'lucide-react';
import { api } from '../services/tripApi';
import { useApi } from '../hooks/useApi';
import { Card, CatBadge, EmptyState, ErrorState, Loading, Notice, Seg, Stat } from '../components/ui';
import { BengaluruMap, CongestionLegend, type MapPoint } from '../components/BengaluruMap';
import { useSettings } from '../lib/settings';
import { statsFor } from '../lib/mapUtils';
import { axis, grid, tooltip } from '../lib/chart';
import { compact, fmt } from '../lib/format';

type Rec = { date: string; traffic_volume: number; average_speed: number; congestion_level: number };

function rolling(rows: Rec[], key: keyof Rec, n: number) {
  return rows.map((_, i) => {
    const s = rows.slice(Math.max(0, i - n + 1), i + 1);
    return s.reduce((a, r) => a + (r[key] as number), 0) / s.length;
  });
}

export default function Explore() {
  const { data, loading, error, reload } = useApi(() => api.locations(), []);
  const [params, setParams] = useSearchParams();
  const area = params.get('area') ?? '';
  const sel = params.get('road') ?? '';
  const [q, setQ] = useState('');
  const { reducedMotion } = useSettings();
  const update = (k: 'area' | 'road', v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };
  const setArea = (v: string) => update('area', v);
  const setSel = (v: string) => update('road', v);
  const [range, setRange] = useState<'90' | '365' | 'all'>('365');
  const hist = useApi(() => (sel ? api.roadHistory(sel) : Promise.resolve(null)), [sel]);

  const roads = useMemo(() => (data?.roads ?? []).filter((r) =>
    (!area || r.area === area) && (!q || `${r.road} ${r.area}`.toLowerCase().includes(q.toLowerCase()))), [data, area, q]);
  const points: MapPoint[] = roads.filter((r) => r.lat !== null && r.lon !== null).map((r) => ({
    id: r.road, lat: r.lat!, lon: r.lon!, title: r.road, subtitle: `${r.area} · mean congestion ${r.category_by_mean}`,
    category: r.category_by_mean, stats: statsFor(r), highlight: r.road === sel ? 'selected' : undefined, radius: 5 + Math.sqrt(r.traffic_volume) / 36,
  }));
  const selRow = data?.roads.find((r) => r.road === sel);
  const flyTo = useMemo<[number, number] | null>(() => (selRow?.lat != null && selRow?.lon != null ? [selRow.lat, selRow.lon] : null), [selRow]);
  const series = useMemo(() => {
    const recs: Rec[] = hist.data?.records ?? [];
    const cut = range === 'all' ? recs : recs.slice(-Number(range));
    const rv = rolling(cut, 'traffic_volume', 7);
    const rc = rolling(cut, 'congestion_level', 7);
    return cut.map((r, i) => ({ ...r, vol7: rv[i], cong7: rc[i] }));
  }, [hist.data, range]);

  if (loading) return <Loading label="Loading Bengaluru locations…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  return (
    <>
      <div className="grid g-2-1">
        <Card title="Bengaluru traffic map" icon={<MapPinned size={15} />} sub={`${points.length} dataset locations${area ? ` in ${area}` : ''} · historical dataset means, not live traffic`}
          right={<span className="badge muted">Approximate positions · OSM Nominatim {data.coordinates.geocoded_at?.slice(0, 10) ?? ''}</span>}>
          {data.coordinates.available ? (
            <BengaluruMap points={points} onSelect={setSel} tall flyTo={reducedMotion ? null : flyTo}>
              <CongestionLegend extra={<span className="help">size = avg daily volume</span>} />
              {selRow && (
                <div className="map-overlay tl" style={{ maxWidth: 260 }}>
                  <div className="ttl">{selRow.road}</div>
                  <div className="help" style={{ marginBottom: 6 }}>{selRow.area}</div>
                  <div className="pop-grid"><span>Avg volume</span><span>{fmt(selRow.traffic_volume)} /day</span><span>Avg speed</span><span>{fmt(selRow.average_speed, 1)} km/h</span><span>Congestion</span><span>{fmt(selRow.congestion_level, 1)} / 100</span></div>
                </div>
              )}
            </BengaluruMap>
          ) : <Notice kind="warn">The dataset has no coordinates and they have not been geocoded yet (run scripts/geocode_locations.py). Use the location explorer instead.</Notice>}
        </Card>
        <Card title="Location explorer" icon={<Search size={15} />} sub="Values from the dataset">
          <div className="stack" style={{ gap: 10 }}>
            <input className="input" placeholder="Search roads or areas…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search locations" />
            <select className="input" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Filter by area">
              <option value="">All areas ({data.areas.length})</option>
              {data.areas.map((a) => <option key={a.area}>{a.area}</option>)}
            </select>
            <div className="table-wrap" style={{ maxHeight: 468 }}>
              <table className="tbl">
                <thead><tr><th>Road / intersection</th><th className="num">Avg vol</th><th>Level</th></tr></thead>
                <tbody>
                  {roads.map((r) => (
                    <tr key={r.road} onClick={() => setSel(r.road)} className={`clickable ${r.road === sel ? 'sel' : ''}`}>
                      <td><strong>{r.road}</strong><div className="help">{r.area}{r.lat === null && ' · no coordinates'}</div></td>
                      <td className="num">{compact(r.traffic_volume)}</td><td><CatBadge c={r.category_by_mean} /></td>
                    </tr>
                  ))}
                  {roads.length === 0 && <tr><td colSpan={3} className="empty">No locations match.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      </div>

      {!sel && <EmptyState icon={<MousePointerClick size={20} />} title="Select a location">Click a marker on the map or a row in the explorer to see its traffic history from the dataset.</EmptyState>}
      {sel && selRow && (
        <Card title={`${selRow.road}`} icon={<History size={15} />} sub={selRow.area}
          right={<>
            <Seg value={range} onChange={setRange} options={[{ value: '90', label: 'Last 90 rec.' }, { value: '365', label: 'Last 365' }, { value: 'all', label: 'All' }]} />
            <Link className="btn sm" to={`/routes?end=${encodeURIComponent(selRow.road)}`}><Navigation size={13} />Route here</Link>
            <Link className="btn sm ai" to={`/predict?road=${encodeURIComponent(selRow.road)}`}><BrainCircuit size={13} />Predict</Link>
          </>}>
          <div className="grid g4" style={{ marginBottom: 14 }}>
            <Stat label="Avg daily volume" value={fmt(selRow.traffic_volume)} unit="veh" accent />
            <Stat label="Avg speed" value={fmt(selRow.average_speed, 1)} unit="km/h" />
            <Stat label="Avg congestion" value={fmt(selRow.congestion_level, 1)} hint={<>High on {selRow.share.High}% of days</>} />
            <Stat label="Records" value={fmt(selRow.records)} hint={`${fmt(selRow.incident_reports)} incidents recorded`} />
          </div>
          {hist.loading && <Loading />}
          {hist.error && <ErrorState message={hist.error} onRetry={hist.reload} />}
          {series.length > 0 && (
            <div className="chart lg">
              <ResponsiveContainer>
                <ComposedChart data={series}>
                  <CartesianGrid {...grid} vertical={false} />
                  <XAxis dataKey="date" {...axis} minTickGap={40} />
                  <YAxis yAxisId="v" {...axis} tickFormatter={compact} />
                  <YAxis yAxisId="c" orientation="right" {...axis} domain={[0, 100]} />
                  <Tooltip {...tooltip} formatter={(v, n) => [fmt(Number(v), String(n).includes('ongestion') ? 1 : 0), n]} />
                  <Legend />
                  <Area yAxisId="v" dataKey="traffic_volume" name="Daily volume" stroke="#22d3ee" strokeOpacity={0.4} fill="rgba(34,211,238,.08)" strokeWidth={1} dot={false} isAnimationActive={!reducedMotion} />
                  <Line yAxisId="v" dataKey="vol7" name="7-record avg volume" stroke="#22d3ee" dot={false} strokeWidth={2} isAnimationActive={!reducedMotion} />
                  <Line yAxisId="c" dataKey="cong7" name="7-record avg congestion" stroke="#a78bfa" dot={false} strokeWidth={2} isAnimationActive={!reducedMotion} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
          {selRow.geocode && <div className="help" style={{ marginTop: 8 }}>Geocoded via “{selRow.geocode.query}” → {selRow.geocode.display_name} ({selRow.geocode.osm})</div>}
        </Card>
      )}
    </>
  );
}
