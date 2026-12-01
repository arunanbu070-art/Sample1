import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownUp, ArrowRight, ArrowRightLeft, Clock, GitBranch, Info, Navigation, Route as RouteIcon, Sparkles, Zap } from 'lucide-react';
import { api } from '../services/tripApi';
import { errorMessage } from '../api/client';
import { useApi } from '../hooks/useApi';
import type { RoutePlan, RouteResult } from '../api/types';
import { Card, CatBadge, ErrorState, Notice, Seg } from '../components/ui';
import { SearchSelect } from '../components/SearchSelect';
import { BengaluruMap, type MapLine, type MapPoint } from '../components/BengaluruMap';
import { useRoadOptions } from '../lib/useLocationOptions';
import { catColor, fmt } from '../lib/format';
import { useSettings } from '../lib/settings';

/** Road names in travel order, without connector/link pieces or repeats of the same road. */
function mainRoads(seq: string[]): string[] {
  const out: string[] = [];
  for (const r of seq) if (r !== '(connector)' && r !== '(approximate link)' && out[out.length - 1] !== r) out.push(r);
  return out;
}

type Strategy = 'fastest' | 'shortest' | 'least_traffic';
const STRAT: { value: Strategy; label: React.ReactNode }[] = [
  { value: 'fastest', label: <><Zap size={13} />Fastest</> },
  { value: 'shortest', label: <><RouteIcon size={13} />Shortest</> },
  { value: 'least_traffic', label: <><Sparkles size={13} />Lower congestion</> },
];
const ROUTE_COLORS = ['#22d3ee', '#a78bfa', '#60a5fa', '#f472b6', '#fbbf24'];

function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371.0088, toR = Math.PI / 180;
  const dLat = (b[0] - a[0]) * toR, dLon = (b[1] - a[1]) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toR) * Math.cos(b[0] * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export default function RoutePlanner() {
  const [params] = useSearchParams();
  const { resolvedTheme } = useSettings();
  const opts = useApi(() => api.options(), []);
  const graph = useApi(() => api.graph(), []);
  const locs = useApi(() => api.locations(), []);
  const baseOpts = useRoadOptions(opts.data);
  const routable = useMemo(() => new Map((graph.data?.locations ?? []).map((l) => [l.road, l.routable])), [graph.data]);
  const roadOpts = useMemo(() => baseOpts.map((o) => ({ ...o, meta: graph.data?.available && !routable.get(o.value) ? 'not on road graph' : undefined })), [baseOpts, routable, graph.data]);
  const [start, setStart] = useState(params.get('start') ?? 'ITPL Main Road');
  const [end, setEnd] = useState(params.get('end') ?? 'Silk Board Junction');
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
  const selColor = resolvedTheme === 'dark' ? ROUTE_COLORS[0] : '#0891b2';
  const lines: MapLine[] = options.map((r, i) => ({
    id: `${r.label}-${i}`, points: r.geometry, color: i === selIdx ? selColor : ROUTE_COLORS[(i % 4) + 1],
    weight: i === selIdx ? 6 : 4, dashed: i !== selIdx, glow: i === selIdx, opacity: i === selIdx ? 1 : 0.75, onClick: () => setSelIdx(i),
    label: `${r.label}: ${r.distance_km} km · ~${Math.round(r.est_duration_min)} min (estimate)`,
  })).sort((a) => (a.glow ? 1 : -1));
  const points: MapPoint[] = (plan?.location_conditions ?? []).map((c) => ({
    id: c.road, lat: c.lat, lon: c.lon, title: c.road, subtitle: `${c.area} · ${plan?.conditions_source === 'ml_prediction' ? 'predicted' : 'historical'} for ${plan?.date}`,
    category: c.category, radius: 6,
    highlight: c.road === plan?.start.road ? 'origin' : c.road === plan?.end.road ? 'dest' : undefined,
    stats: [['Volume', `${fmt(c.volume)} /day`], ['Speed', `${fmt(c.speed, 1)} km/h`], ['Congestion', `${fmt(c.congestion, 1)} (${c.category})`]],
  }));
  const pickPts: MapPoint[] = (locs.data?.roads ?? []).filter((r) => r.lat !== null && (r.road === start || r.road === end)).map((r) => ({
    id: r.road, lat: r.lat!, lon: r.lon!, title: r.road, subtitle: r.area, category: r.category_by_mean, highlight: r.road === start ? 'origin' : 'dest', stats: [],
  }));
  const graphDown = graph.data && !graph.data.available;
  const sPt = locs.data?.roads.find((r) => r.road === start);
  const ePt = locs.data?.roads.find((r) => r.road === end);
  const crow = sPt?.lat != null && ePt?.lat != null ? haversineKm([sPt.lat!, sPt.lon!], [ePt.lat!, ePt.lon!]) : null;
  const mapPoints = plan ? points : pickPts;
  const mapLines: MapLine[] = plan ? lines : (graphDown && pickPts.length === 2
    ? [{ id: 'crow', points: pickPts.map((p) => [p.lat, p.lon]) as [number, number][], color: '#8391a7', dashed: true, weight: 2 }] : []);
  const wide = typeof window !== 'undefined' && window.innerWidth > 960;

  return (
    <>
      <div className="planner fade-in">
        <BengaluruMap className="fill" points={mapPoints} lines={mapLines} fitPadding={wide ? { tl: [420, 40], br: [60, 40] } : 30}>
          <div className="map-overlay bl" style={wide ? { left: 412 } : undefined}>
            <div className="map-legend">
              {plan ? <>
                <span><span className="ln" style={{ background: selColor }} />Selected route</span>
                <span><span className="ln" style={{ background: '#a78bfa' }} />Alternatives</span>
                <span><i style={{ background: catColor('Low') }} />Low</span><span><i style={{ background: catColor('Moderate') }} />Moderate</span><span><i style={{ background: catColor('High') }} />High</span>
              </> : <>
                <span><i style={{ background: '#34d399' }} />Start</span><span><i style={{ background: selColor }} />Destination</span>
                <span className="help">OpenStreetMap road graph · estimates from historical data</span>
              </>}
            </div>
          </div>
        </BengaluruMap>

        <aside className="planner-panel" aria-label="Route planner">
          <div className="pp-scroll">
            <div className="pp-head">
              <div>
                <h3>Plan a route</h3>
                <div className="help">Dijkstra over real OpenStreetMap roads, costed with TRIP.AI estimates</div>
              </div>
              {graph.data?.available && <span className="badge mono" title={`${fmt(graph.data.edges)} edges`}>{fmt(graph.data.nodes)} nodes</span>}
            </div>

            <div className="od">
              <SearchSelect id="from" tag="FROM" value={start} onChange={setStart} options={roadOpts} placeholder="Search start location" />
              <SearchSelect id="to" tag="TO" value={end} onChange={setEnd} options={roadOpts} placeholder="Search destination" />
              <button className="btn sm od-swap" onClick={() => { setStart(end); setEnd(start); }} title="Swap start and destination" aria-label="Swap start and destination"><ArrowDownUp size={13} /></button>
            </div>

            <div className="field">
              <label>Route strategy</label>
              <Seg value={strategy} onChange={setStrategy} options={STRAT} />
            </div>

            <div className="grid g2" style={{ gap: 10 }}>
              <div className="field"><label htmlFor="rdate">Departure date</label><input id="rdate" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="field"><label htmlFor="rtime">Departure time</label><input id="rtime" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></div>
            </div>
            <div className="field"><label htmlFor="rweather">Expected weather</label>
              <select id="rweather" className="input" value={weather} onChange={(e) => setWeather(e.target.value)}>
                {(opts.data?.weather ?? ['Clear']).map((w) => <option key={w}>{w}</option>)}
              </select></div>

            <button className="btn primary lg block" onClick={run} disabled={busy || !opts.data || !!graphDown}>
              {busy ? <><span className="spinner" style={{ borderTopColor: 'currentColor' }} />Optimising routes…</> : <><Navigation size={15} />Find routes</>}
            </button>
            <div className="help"><Clock size={11} /> The data is daily, so departure time is recorded but does not change estimates. Dates up to a year after {opts.data?.date_range[1] ?? 'the dataset end'} are supported.</div>

            {err && <ErrorState message={err} />}
            {graphDown && (
              <>
                <Notice kind="warn"><strong>Road routing is unavailable.</strong> {graph.data?.reason} No road distance or travel time is shown.</Notice>
                <div className="metric"><div className="k">Straight-line distance (not a road route)</div><div className="v">{crow ? fmt(crow, 2) : '—'}<small>km</small></div></div>
              </>
            )}

            {plan && selected && (
              <>
                <div className="pp-divider" />
                {plan.conditions_source !== 'ml_prediction' && <Notice kind="warn">The ML service is offline, so segment conditions use historical weekday averages instead of model predictions.</Notice>}
                <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                  <span className="help">{options.length} route option{options.length === 1 ? '' : 's'} · {plan.date}</span>
                  <span className="badge muted">{plan.conditions_source === 'ml_prediction' ? 'ML-estimated conditions' : 'Historical conditions'}</span>
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  {options.map((r, i) => (
                    <button key={i} className={`route-card ${i === selIdx ? 'on' : ''}`} onClick={() => setSelIdx(i)} aria-pressed={i === selIdx}>
                      <div className="rc-top">
                        <strong><span className="swatch" style={{ background: i === selIdx ? selColor : ROUTE_COLORS[(i % 4) + 1] }} />{r.label}</strong>
                        <CatBadge c={r.congestion_category} />
                      </div>
                      <div className="rc-metrics">
                        <span><b>{fmt(r.est_duration_min)}</b> min</span><span><b>{fmt(r.distance_km, 1)}</b> km</span><span><b>{fmt(r.est_avg_speed_kmh, 0)}</b> km/h</span>
                      </div>
                      {i === selIdx && (
                        <div className="help" style={{ marginTop: 8 }}>
                          via {mainRoads(r.road_sequence).slice(0, 4).join(' → ')}{mainRoads(r.road_sequence).length > 4 ? ' …' : ''}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                <div className="help">Durations and congestion are estimates from historical data and TRIP.AI models, not live traffic.</div>
              </>
            )}
          </div>
        </aside>
        {!plan && !busy && !graphDown && (
          <div className="map-overlay planner-empty" style={{ position: 'absolute' }}>
            <div className="ttl"><GitBranch size={12} style={{ verticalAlign: -2, marginRight: 6 }} />Ready to route</div>
            <div className="help">Pick two of the {opts.data?.roads.length ?? 16} dataset locations{crow ? ` (${fmt(crow, 1)} km apart in a straight line)` : ''} and press <strong>Find routes</strong>.</div>
          </div>
        )}
      </div>

      {plan && selected && (
        <>
          <div className="grid g-2-1">
            <Card title="Route details" icon={<Navigation size={15} />} right={<span className="badge">{selected.label}</span>}>
              <div className="row" style={{ justifyContent: 'space-between', padding: '9px 12px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg-2)', marginBottom: 12 }}>
                <strong style={{ color: 'var(--success)' }}>{plan.start.road}</strong><ArrowRight size={15} color="var(--text-3)" /><strong style={{ color: 'var(--accent)' }}>{plan.end.road}</strong>
              </div>
              <div className="metric-row">
                <div className="metric"><div className="k">Road distance</div><div className="v">{fmt(selected.distance_km, 1)}<small>km</small></div></div>
                <div className="metric"><div className="k">Est. duration</div><div className="v">{fmt(selected.est_duration_min)}<small>min</small></div></div>
                <div className="metric"><div className="k">Est. congestion</div><div className="v" style={{ color: catColor(selected.congestion_category) }}>{fmt(selected.est_avg_congestion)}<small>/100</small></div></div>
              </div>
              <div className="help" style={{ margin: '14px 0 6px' }}>Road sequence ({mainRoads(selected.road_sequence).length} roads)</div>
              <div className="seq">
                {mainRoads(selected.road_sequence).map((r, i, arr) => (
                  <span key={i} style={{ display: 'contents' }}>
                    {i > 0 && <ArrowRight size={12} className="arrow" />}
                    <span className={`chip ${i === arr.length - 1 ? 'cyan' : i === 0 ? '' : 'dim'}`}>{r}</span>
                  </span>
                ))}
              </div>
              {selected.dataset_locations_on_route.length > 0 && (
                <div className="help" style={{ marginTop: 10 }}>Passes dataset locations: {selected.dataset_locations_on_route.map((l) => l.road).join(' → ')}</div>
              )}
              <div className="help" style={{ marginTop: 6 }}>Straight-line distance {plan.straight_line_km} km · {Math.round(selected.share_near_dataset_locations * 100)}% of the route is within 1.5 km of a dataset location.</div>
            </Card>
            <Card title="How these numbers are made" icon={<Info size={15} />}>
              <dl className="kv" style={{ gridTemplateColumns: '1fr' }}>{Object.entries(plan.method).map(([k, v]) => [<dt key={k}>{k.replace(/_/g, ' ')}</dt>, <dd key={k + 'd'} style={{ marginBottom: 6 }}>{v}</dd>])}</dl>
              {plan.time_note && <div className="help" style={{ marginTop: 8 }}>{plan.time_note}</div>}
              {selected.connector_length_m > 0 && <div className="help" style={{ marginTop: 6 }}>Includes {fmt(selected.connector_length_m)} m of short gap connectors added where downloaded roads almost meet.</div>}
              {(selected.approximate_link_length_m ?? 0) > 0 && <Notice kind="warn">Includes {fmt(selected.approximate_link_length_m ?? 0)} m of approximate links: straight-line joins (costed ×1.3) between road pieces whose connecting streets were not downloaded from OpenStreetMap. Real driving distance may differ.</Notice>}
            </Card>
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

          <Card title="Route segments" icon={<RouteIcon size={15} />} sub={`${selected.label} · ${selected.segments.length} segments`}>
            <div className="table-wrap" style={{ maxHeight: 380 }}>
              <table className="tbl">
                <thead><tr><th>#</th><th>Road</th><th>Type</th><th className="num">Distance</th><th className="num">Est. speed</th><th className="num">Est. time</th><th className="num">Est. congestion</th><th>Basis</th></tr></thead>
                <tbody>{selected.segments.map((s, i) => (
                  <tr key={i}><td className="num-tab">{i + 1}</td><td><strong>{s.road}</strong></td><td><span className="badge muted">{s.highway}</span></td>
                    <td className="num">{fmt(s.distance_km, 2)} km</td><td className="num">{fmt(s.est_speed_kmh, 1)}</td><td className="num">{fmt(s.est_minutes, 1)} min</td>
                    <td className="num"><span className={`cat-${s.congestion_category}`}>{fmt(s.est_congestion, 1)}</span></td>
                    <td className="help">{s.near_dataset_location ? 'near dataset location' : 'citywide mean'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
