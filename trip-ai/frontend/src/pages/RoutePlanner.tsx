import { useMemo, useState } from 'react';
import { ArrowRight, ArrowRightLeft, Clock, GitBranch, Info, Navigation, Route as RouteIcon, Sparkles, Zap } from 'lucide-react';
import { api } from '../services/tripApi';
import { errorMessage } from '../api/client';
import { useApi } from '../hooks/useApi';
import type { RoutePlan, RouteResult } from '../api/types';
import { Card, CatBadge, ErrorState, Loading, Notice, Seg } from '../components/ui';
import { SearchSelect } from '../components/SearchSelect';
import { BengaluruMap, type MapLine, type MapPoint } from '../components/BengaluruMap';
import { useRoadOptions } from '../lib/useLocationOptions';

/** Road names in travel order, without connector/link pieces or repeats of the same road. */
function mainRoads(seq: string[]): string[] {
  const out: string[] = [];
  for (const r of seq) if (r !== '(connector)' && r !== '(approximate link)' && out[out.length - 1] !== r) out.push(r);
  return out;
}
import { catColor, fmt } from '../lib/format';

type Strategy = 'fastest' | 'shortest' | 'least_traffic';
const STRAT: { value: Strategy; label: React.ReactNode }[] = [
  { value: 'fastest', label: <><Zap size={13} />Fastest</> },
  { value: 'shortest', label: <><RouteIcon size={13} />Shortest</> },
  { value: 'least_traffic', label: <><Sparkles size={13} />Lower congestion</> },
];
const ROUTE_COLORS = ['#2dd4bf', '#a78bfa', '#38bdf8', '#f59e0b', '#f472b6'];

function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371.0088, toR = Math.PI / 180;
  const dLat = (b[0] - a[0]) * toR, dLon = (b[1] - a[1]) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toR) * Math.cos(b[0] * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export default function RoutePlanner() {
  const opts = useApi(() => api.options(), []);
  const graph = useApi(() => api.graph(), []);
  const locs = useApi(() => api.locations(), []);
  const baseOpts = useRoadOptions(opts.data);
  const routable = useMemo(() => new Map((graph.data?.locations ?? []).map((l) => [l.road, l.routable])), [graph.data]);
  const roadOpts = useMemo(() => baseOpts.map((o) => ({ ...o, meta: graph.data?.available && !routable.get(o.value) ? 'not on road graph' : undefined })), [baseOpts, routable, graph.data]);
  const [start, setStart] = useState('ITPL Main Road');
  const [end, setEnd] = useState('Silk Board Junction');
  const [dateInput, setDate] = useState('');
  const date = dateInput || opts.data?.date_range[1] || '';
  const [time, setTime] = useState('09:00');
  const [weather, setWeather] = useState('Clear');
  const [strategy, setStrategy] = useState<Strategy>('fastest');
  const [plan, setPlan] = useState<RoutePlan | null>(null);
  const [cmp, setCmp] = useState<RoutePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [selIdx, setSelIdx] = useState(0);


  const run = async () => {
    if (!start || !end) { setErr('Choose a start and a destination.'); return; }
    if (start === end) { setErr('Start and destination must be different.'); return; }
    setBusy(true); setErr(null);
    try {
      const [p, c] = await Promise.all([
        api.optimize({ start, end, date, strategy, weather, time, alternatives: 2 }),
        api.compare({ start, end, date, weather }),
      ]);
      setPlan(p); setCmp(c); setSelIdx(0);
    } catch (e) { setErr(errorMessage(e)); setPlan(null); setCmp(null); }
    finally { setBusy(false); }
  };

  const options: RouteResult[] = useMemo(() => (plan ? [...plan.routes, ...plan.alternatives] : []), [plan]);
  const selected = options[selIdx];
  const lines: MapLine[] = options.map((r, i) => ({
    id: `${r.label}-${i}`, points: r.geometry, color: i === selIdx ? '#2dd4bf' : ROUTE_COLORS[(i % 4) + 1],
    weight: i === selIdx ? 6 : 4, dashed: i !== selIdx, glow: i === selIdx, opacity: i === selIdx ? 1 : 0.7,
    label: `${r.label}: ${r.distance_km} km · ~${Math.round(r.est_duration_min)} min (estimate)`,
  })).sort((a) => (a.glow ? 1 : -1));
  const points: MapPoint[] = (plan?.location_conditions ?? []).map((c) => ({
    id: c.road, lat: c.lat, lon: c.lon, title: c.road, subtitle: `${c.area} · ${plan?.conditions_source === 'ml_prediction' ? 'predicted' : 'historical'} for ${plan?.date}`,
    category: c.category, radius: 6,
    highlight: c.road === plan?.start.road ? 'origin' : c.road === plan?.end.road ? 'dest' : undefined,
    stats: [['Volume', `${fmt(c.volume)} /day`], ['Speed', `${fmt(c.speed, 1)} km/h`], ['Congestion', `${fmt(c.congestion, 1)} (${c.category})`]],
  }));
  const fallbackPts: MapPoint[] = (locs.data?.roads ?? []).filter((r) => r.lat !== null && (r.road === start || r.road === end)).map((r) => ({
    id: r.road, lat: r.lat!, lon: r.lon!, title: r.road, subtitle: r.area, category: r.category_by_mean, highlight: r.road === start ? 'origin' : 'dest',
  }));
  const graphDown = graph.data && !graph.data.available;
  const sPt = locs.data?.roads.find((r) => r.road === start);
  const ePt = locs.data?.roads.find((r) => r.road === end);
  const crow = sPt?.lat != null && ePt?.lat != null ? haversineKm([sPt.lat!, sPt.lon!], [ePt.lat!, ePt.lon!]) : null;

  return (
    <>
      <Card className="glow" title="Route optimisation engine" icon={<GitBranch size={15} />}
        sub="Dijkstra over real OpenStreetMap roads, costed with TRIP.AI's predicted conditions"
        right={graph.data?.available ? <span className="badge mono">{fmt(graph.data.nodes)} nodes · {fmt(graph.data.edges)} edges</span> : null}>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', alignItems: 'end' }}>
          <div className="field"><label htmlFor="from">From</label><SearchSelect id="from" tag="FROM" value={start} onChange={setStart} options={roadOpts} placeholder="Search start location" /></div>
          <div className="field"><label htmlFor="to">To</label><SearchSelect id="to" tag="TO" value={end} onChange={setEnd} options={roadOpts} placeholder="Search destination" /></div>
          <div className="field"><label htmlFor="rdate">Departure date</label>
            <input id="rdate" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="rtime">Departure time</label>
            <input id="rtime" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></div>
          <div className="field"><label htmlFor="rweather">Expected weather</label>
            <select id="rweather" className="input" value={weather} onChange={(e) => setWeather(e.target.value)}>
              {(opts.data?.weather ?? ['Clear']).map((w) => <option key={w}>{w}</option>)}
            </select></div>
        </div>
        <div className="row" style={{ marginTop: 14, justifyContent: 'space-between' }}>
          <div className="row">
            <span className="help">Strategy</span>
            <Seg value={strategy} onChange={setStrategy} options={STRAT} />
            <button className="btn sm ghost" onClick={() => { setStart(end); setEnd(start); }} title="Swap start and destination"><ArrowRightLeft size={13} />Swap</button>
          </div>
          <button className="btn primary" onClick={run} disabled={busy || !opts.data}><Navigation size={15} />{busy ? 'Optimising…' : 'Find routes'}</button>
        </div>
        <div className="help" style={{ marginTop: 10 }}>
          <Clock size={11} /> The dataset is daily, so departure time is recorded but does not change estimates. Dates up to one year after the dataset ends ({opts.data?.date_range[1]}) are supported.
        </div>
      </Card>

      {err && <ErrorState message={err} />}
      {graphDown && (
        <Card title="Road routing unavailable – location fallback" icon={<Info size={15} />}>
          <Notice kind="warn">{graph.data?.reason}</Notice>
          <div className="grid g-2-1" style={{ marginTop: 12 }}>
            <BengaluruMap points={fallbackPts} lines={fallbackPts.length === 2 ? [{ id: 'crow', points: fallbackPts.map((p) => [p.lat, p.lon]) as [number, number][], color: '#71829b', dashed: true, weight: 2 }] : []} />
            <div className="stack">
              <div className="metric"><div className="k">Straight-line distance (not a road route)</div><div className="v">{crow ? fmt(crow, 2) : '—'}<small>km</small></div></div>
              <Notice>No road distance or travel time is shown because no road network is loaded. Build it with the scripts in <span className="mono">scripts/</span>.</Notice>
            </div>
          </div>
        </Card>
      )}
      {busy && <Loading label="Predicting conditions and running Dijkstra…" />}

      {plan && selected && (
        <>
          {plan.conditions_source !== 'ml_prediction' && <Notice kind="warn">The ML service is offline, so segment conditions use the dataset's historical weekday averages instead of model predictions.</Notice>}
          <div className="grid g-3-2">
            <Card title="Bengaluru corridor map" icon={<RouteIcon size={15} />} sub="Click a route option to highlight it"
              right={<div className="map-legend"><span><span className="ln" style={{ background: '#2dd4bf' }} />Selected route</span><span><span className="ln" style={{ background: '#a78bfa' }} />Other options</span><span><i style={{ background: '#10b981' }} />Low</span><span><i style={{ background: '#f59e0b' }} />Med</span><span><i style={{ background: '#f43f5e' }} />High</span></div>}>
              <BengaluruMap points={points} lines={lines} tall />
            </Card>
            <div className="stack">
              <Card title="Your route directive" icon={<Navigation size={15} />} right={<span className="badge">{selected.label}</span>}>
                <div className="row" style={{ justifyContent: 'space-between', padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--bg-2)', marginBottom: 12 }}>
                  <strong style={{ color: '#6ee7b7' }}>{plan.start.road}</strong><ArrowRight size={16} color="var(--muted)" /><strong style={{ color: 'var(--cyan)' }}>{plan.end.road}</strong>
                </div>
                <div className="metric-row">
                  <div className="metric"><div className="k">Road distance</div><div className="v">{fmt(selected.distance_km, 1)}<small>km</small></div></div>
                  <div className="metric"><div className="k">Est. duration</div><div className="v">{fmt(selected.est_duration_min)}<small>min</small></div></div>
                  <div className="metric"><div className="k">Est. congestion</div><div className="v" style={{ color: catColor(selected.congestion_category) }}>{fmt(selected.est_avg_congestion)}<small>/100</small></div></div>
                </div>
                <div className="help" style={{ margin: '12px 0 6px', letterSpacing: '.08em', textTransform: 'uppercase', fontWeight: 600 }}>Road sequence ({mainRoads(selected.road_sequence).length})</div>
                <div className="seq">
                  {mainRoads(selected.road_sequence).map((r, i, arr) => (
                    <span key={i} style={{ display: 'contents' }}>
                      {i > 0 && <ArrowRight size={12} className="arrow" />}
                      <span className={`chip ${i === arr.length - 1 ? 'cyan' : i === 0 ? '' : 'dim'}`}>{i + 1}. {r}</span>
                    </span>
                  ))}
                </div>
                {selected.dataset_locations_on_route.length > 0 && (
                  <div className="help" style={{ marginTop: 10 }}>Passes dataset locations: {selected.dataset_locations_on_route.map((l) => l.road).join(' → ')}</div>
                )}
                <div className="help" style={{ marginTop: 6 }}>Straight-line distance {plan.straight_line_km} km · {Math.round(selected.share_near_dataset_locations * 100)}% of the route is within 1.5 km of a dataset location.</div>
              </Card>
              <Card title="Route options" icon={<GitBranch size={15} />} bodyClass="card-b tight">
                <div className="stack" style={{ gap: 8 }}>
                  {options.map((r, i) => (
                    <button key={i} className={`route-card ${i === selIdx ? 'on' : ''}`} onClick={() => setSelIdx(i)}>
                      <div className="rc-top"><strong>{r.label}</strong><CatBadge c={r.congestion_category} /></div>
                      <div className="row mono" style={{ fontSize: 12.5, color: 'var(--text-2)', gap: 14 }}>
                        <span>{fmt(r.distance_km, 1)} km</span><span>~{fmt(r.est_duration_min)} min</span><span>{fmt(r.est_avg_speed_kmh, 1)} km/h</span>
                      </div>
                    </button>
                  ))}
                </div>
              </Card>
            </div>
          </div>

          {cmp && (
            <Card title="Strategy comparison" icon={<ArrowRightLeft size={15} />} sub={`${plan.start.road} → ${plan.end.road} on ${plan.date}`}>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Strategy</th><th className="num">Distance</th><th className="num">Est. duration</th><th className="num">Est. speed</th><th className="num">Est. congestion</th><th>Category</th><th>Main roads</th></tr></thead>
                  <tbody>{cmp.routes.map((r) => (
                    <tr key={r.strategy}><td><strong>{r.label}</strong></td><td className="num">{fmt(r.distance_km, 2)} km</td><td className="num">{fmt(r.est_duration_min, 1)} min</td>
                      <td className="num">{fmt(r.est_avg_speed_kmh, 1)} km/h</td><td className="num">{fmt(r.est_avg_congestion, 1)}</td><td><CatBadge c={r.congestion_category} /></td>
                      <td style={{ whiteSpace: 'normal', minWidth: 220 }}>{mainRoads(r.road_sequence).slice(0, 5).join(' → ')}{mainRoads(r.road_sequence).length > 5 ? ' …' : ''}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          )}

          <Card title="Route segments" icon={<RouteIcon size={15} />} sub={selected.label}>
            <div className="table-wrap" style={{ maxHeight: 380 }}>
              <table className="tbl">
                <thead><tr><th>#</th><th>Road</th><th>Type</th><th className="num">Distance</th><th className="num">Est. speed</th><th className="num">Est. time</th><th className="num">Est. congestion</th><th>Basis</th></tr></thead>
                <tbody>{selected.segments.map((s, i) => (
                  <tr key={i}><td className="mono">{i + 1}</td><td>{s.road}</td><td><span className="badge muted">{s.highway}</span></td>
                    <td className="num">{fmt(s.distance_km, 2)} km</td><td className="num">{fmt(s.est_speed_kmh, 1)}</td><td className="num">{fmt(s.est_minutes, 1)} min</td>
                    <td className="num"><span className={`cat-${s.congestion_category}`}>{fmt(s.est_congestion, 1)}</span></td>
                    <td className="help">{s.near_dataset_location ? 'near dataset location' : 'citywide mean'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>

          <Card title="How these numbers are made" icon={<Info size={15} />}>
            <dl className="kv">{Object.entries(plan.method).map(([k, v]) => [<dt key={k}>{k.replace(/_/g, ' ')}</dt>, <dd key={k + 'd'} style={{ fontFamily: 'var(--sans)', color: 'var(--text-2)' }}>{v}</dd>])}</dl>
            {plan.time_note && <div className="help" style={{ marginTop: 8 }}>{plan.time_note}</div>}
            {selected.connector_length_m > 0 && <div className="help" style={{ marginTop: 6 }}>Includes {fmt(selected.connector_length_m)} m of short gap connectors added where downloaded roads almost meet.</div>}
            {(selected.approximate_link_length_m ?? 0) > 0 && <div className="help" style={{ marginTop: 6, color: 'var(--warning, #f5b041)' }}>Includes {fmt(selected.approximate_link_length_m ?? 0)} m of approximate links: straight-line joins (costed ×1.3) between road pieces whose connecting streets were not downloaded from OpenStreetMap. Real driving distance may differ.</div>}
          </Card>
        </>
      )}
      {!plan && !busy && !graphDown && !err && <div className="card empty">Choose two dataset locations and press <strong>Find routes</strong>.</div>}
    </>
  );
}
