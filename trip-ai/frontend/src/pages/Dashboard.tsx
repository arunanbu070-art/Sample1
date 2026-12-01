import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity, ArrowRight, ArrowUpRight, BrainCircuit, CalendarDays, CarFront, CloudRain, Gauge as GaugeIcon, Layers, MapPin, MapPinned,
  Navigation, Timer, TrendingUp, Waypoints,
} from 'lucide-react';
import { api, type Filters } from '../services/tripApi';
import { useApi } from '../hooks/useApi';
import { AnimatedNumber, Card, CatBadge, ErrorState, Loading, MetricCard, SectionHeader, Seg, Sparkline, Stat } from '../components/ui';
import { FilterBar } from '../components/FilterBar';
import { Gauge } from '../components/Gauge';
import { BengaluruMap, CongestionLegend, type MapPoint } from '../components/BengaluruMap';
import { axis, grid, tooltip } from '../lib/chart';
import { catColor, compact, fmt, PALETTE } from '../lib/format';
import { statsFor } from '../lib/mapUtils';
import { useSettings } from '../lib/settings';

function greeting(d: Date) {
  const h = d.getHours();
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Decorative route network for the welcome panel (not data). */
function HeroArt() {
  return (
    <svg className="hero-art" width="300" height="150" viewBox="0 0 300 150" aria-hidden>
      <defs>
        <linearGradient id="hr" x1="0" x2="1"><stop offset="0" stopColor="#22d3ee" /><stop offset="1" stopColor="#a78bfa" /></linearGradient>
      </defs>
      <g stroke="var(--border-strong)" strokeWidth="1.2" fill="none">
        <path d="M20 120 L90 95 L150 110 L220 60 L280 40" /><path d="M90 95 L110 40 L190 30 L220 60" /><path d="M150 110 L200 130 L280 110 L280 40" />
      </g>
      <path d="M20 120 L90 95 L110 40 L190 30 L220 60 L280 40" stroke="url(#hr)" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="420" strokeDashoffset="420">
        <animate attributeName="stroke-dashoffset" from="420" to="0" dur="2.4s" fill="freeze" />
      </path>
      {[[90, 95], [150, 110], [110, 40], [190, 30], [220, 60], [200, 130], [280, 110]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3" fill="var(--surface-3)" stroke="var(--border-strong)" />)}
      <circle cx="20" cy="120" r="5" fill="#34d399" /><circle cx="280" cy="40" r="5.5" fill="#a78bfa" />
    </svg>
  );
}

export default function Dashboard() {
  const [filters, setFilters] = useState<Filters>({});
  const [gran, setGran] = useState<'monthly' | 'weekly'>('monthly');
  const [roadMetric, setRoadMetric] = useState<'traffic_volume' | 'average_speed' | 'capacity_utilization'>('traffic_volume');
  const navigate = useNavigate();
  const { reducedMotion } = useSettings();
  const anim = !reducedMotion;
  const opts = useApi(() => api.options(), []);
  const locs = useApi(() => api.locations(), []);
  const { data, loading, error, reload } = useApi(() => api.dashboard(filters), [JSON.stringify(filters)]);
  const o = data?.overview;
  const total = o ? o.congestion_distribution.Low + o.congestion_distribution.Moderate + o.congestion_distribution.High : 0;
  const pie = o ? (['Low', 'Moderate', 'High'] as const).map((k) => ({ name: k, value: o.congestion_distribution[k] })) : [];
  const roads = data ? [...data.by_road].sort((a, b) => (b[roadMetric] as number) - (a[roadMetric] as number)) : [];
  const metricLabel = { traffic_volume: 'Avg daily volume', average_speed: 'Avg speed (km/h)', capacity_utilization: 'Capacity used (%)' }[roadMetric];
  const now = new Date();
  const areas = useMemo(() => (data ? [...data.by_area].sort((a, b) => b.congestion_level - a.congestion_level) : []), [data]);
  const points: MapPoint[] = (locs.data?.roads ?? []).filter((r) => r.lat !== null && r.lon !== null && (!filters.area || r.area === filters.area)).map((r) => ({
    id: r.road, lat: r.lat!, lon: r.lon!, title: r.road, subtitle: `${r.area} · historical mean`, category: r.category_by_mean, stats: statsFor(r),
    radius: 5 + Math.sqrt(r.traffic_volume) / 40,
  }));
  const pct = (k: 'Low' | 'Moderate' | 'High') => (o && total ? (o.congestion_distribution[k] / total) * 100 : 0);
  const period = o ? `${o.date_range[0]} → ${o.date_range[1]}` : '';

  return (
    <>
      <section className="hero welcome fade-in">
        <span className="eyebrow"><Activity size={12} />Bengaluru · traffic intelligence</span>
        <h1>{greeting(now)}, <span className="grad">Bengaluru.</span></h1>
        <p>Your city's traffic intelligence overview, computed from {o ? fmt(o.records) : '…'} recorded days across {o?.roads ?? '…'} roads and junctions in {o?.areas ?? '…'} areas.</p>
        <div className="meta">
          <span className="badge muted"><CalendarDays size={12} />{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
          {opts.data && <span className="badge muted">Dataset {opts.data.date_range[0]} → {opts.data.date_range[1]}</span>}
          <span className="badge warn">Historical data · not live traffic</span>
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <Link to="/routes" className="btn primary"><Navigation size={15} />Plan a route</Link>
          <Link to="/predict" className="btn ai"><BrainCircuit size={15} />Run a prediction</Link>
          <Link to="/explore" className="btn ghost">Explore the map<ArrowRight size={14} /></Link>
        </div>
        <HeroArt />
      </section>

      <FilterBar options={opts.data} value={filters} onChange={setFilters} show={['area', 'road', 'weather', 'roadwork', 'dates']} />
      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Computing dashboard metrics from the dataset…" />}

      {data && o && (
        <>
          {o.records === 0 && <div className="card empty">No records match these filters.</div>}
          <div className="grid g4 stagger" style={{ opacity: loading ? 0.6 : 1, transition: 'opacity .2s' }}>
            <MetricCard name="Average traffic volume" icon={<CarFront size={14} />} unit="veh/day"
              value={<AnimatedNumber value={o.avg_traffic_volume} format={(v) => fmt(v)} />}
              desc="Mean vehicles per road per recorded day"
              spark={<Sparkline data={data.monthly} dataKey="traffic_volume" label="Volume" format={(v) => fmt(v)} />}
              source={<><span>{fmt(o.records)} records</span><span>monthly mean</span></>} />
            <MetricCard name="Average road speed" icon={<Timer size={14} />} unit="km/h" violet
              value={<AnimatedNumber value={o.avg_speed} format={(v) => fmt(v, 1)} />}
              desc={`Travel time index ${fmt(o.avg_travel_time_index, 2)} (1.0 = free flow)`}
              spark={<Sparkline data={data.monthly} dataKey="average_speed" color="var(--accent-2)" label="Speed" format={(v) => `${fmt(v, 1)} km/h`} />}
              source={<><span>Average Speed column</span><span>monthly mean</span></>} />
            <MetricCard name="Congestion index" icon={<GaugeIcon size={14} />} unit="/ 100"
              value={<AnimatedNumber value={o.avg_congestion} format={(v) => fmt(v, 1)} />}
              desc={<><span className="cat-High">{pct('High').toFixed(0)}%</span> of days rated High (&gt; 70)</>}
              spark={<Sparkline data={data.monthly} dataKey="congestion_level" color="#f87171" label="Congestion" format={(v) => fmt(v, 1)} />}
              source={<><span>Congestion Level column</span><span>monthly mean</span></>} />
            <MetricCard name="Road capacity utilisation" icon={<Layers size={14} />} unit="%" violet
              value={<AnimatedNumber value={o.avg_capacity_utilization} format={(v) => fmt(v, 1)} />}
              desc={`${fmt(o.total_incidents)} incidents recorded in this period`}
              spark={<Sparkline data={data.monthly} dataKey="capacity_utilization" color="#fbbf24" label="Capacity" format={(v) => `${fmt(v, 1)}%`} />}
              source={<><span>Road Capacity Utilization</span><span>monthly mean</span></>} />
          </div>
          <div className="help" style={{ marginTop: -6 }}>All four cards are means over the filtered dataset ({period}). Sparklines show the monthly mean; no change percentages are shown because the dataset has no comparable live period.</div>

          <SectionHeader title="Location analytics" desc="Every dataset location on the map, and each area's historical profile. Select an area to explore it." />
          <div className="grid g-3-2">
            <Card title="Bengaluru traffic map" icon={<MapPinned size={15} />} sub="Approximate OpenStreetMap positions · historical means, not live traffic"
              right={<Link to="/explore" className="btn sm ghost">Open explorer<ArrowUpRight size={13} /></Link>} bodyClass="card-b">
              {locs.error ? <ErrorState message={locs.error} onRetry={locs.reload} /> : (
                <BengaluruMap points={points} onSelect={(id) => navigate(`/explore?road=${encodeURIComponent(id)}`)}>
                  <CongestionLegend extra={<span className="help">size = avg volume · click a marker to explore</span>} />
                </BengaluruMap>
              )}
            </Card>
            <Card title="Areas" icon={<MapPin size={15} />} sub="Sorted by mean congestion · filtered dataset">
              <div className="loc-grid">
                {areas.map((a) => (
                  <button key={a.area} className="loc-tile" onClick={() => navigate(`/explore?area=${encodeURIComponent(a.area)}`)} aria-label={`Explore ${a.area}`}>
                    <div className="lt-top"><span className="lt-name">{a.area}</span><CatBadge c={a.category_by_mean} /></div>
                    <div className="dist" aria-label={`Low ${a.share.Low}%, Moderate ${a.share.Moderate}%, High ${a.share.High}%`}>
                      {(['Low', 'Moderate', 'High'] as const).map((c) => <i key={c} style={{ flexGrow: a.share[c], background: catColor(c) }} />)}
                    </div>
                    <div className="lt-stats">
                      <span><b>{compact(a.traffic_volume)}</b>veh/day</span>
                      <span><b>{fmt(a.average_speed, 1)}</b>km/h</span>
                      <span><b>{fmt(a.congestion_level, 0)}</b>congestion</span>
                    </div>
                  </button>
                ))}
              </div>
            </Card>
          </div>

          <SectionHeader title="Traffic analytics" desc="Trends, distributions and comparisons from the filtered records." />
          <div className="grid g-2-1">
            <Card title="Traffic volume trend" icon={<TrendingUp size={15} />} sub="Mean daily volume per road, with mean congestion level"
              right={<Seg value={gran} onChange={setGran} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'weekly', label: 'Weekly' }]} />}>
              <div className="chart lg">
                <ResponsiveContainer>
                  <ComposedChart data={gran === 'monthly' ? data.monthly : data.weekly} margin={{ top: 8, right: 4, left: -8 }}>
                    <defs>
                      <linearGradient id="vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#22d3ee" stopOpacity={0.3} /><stop offset="1" stopColor="#22d3ee" stopOpacity={0} /></linearGradient>
                    </defs>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="period" {...axis} minTickGap={28} />
                    <YAxis yAxisId="v" {...axis} tickFormatter={compact} />
                    <YAxis yAxisId="c" orientation="right" {...axis} domain={[0, 100]} />
                    <Tooltip {...tooltip} formatter={(v, n) => [fmt(Number(v), n === 'Congestion level' ? 1 : 0), n]} />
                    <Area yAxisId="v" type="monotone" dataKey="traffic_volume" name="Traffic volume" stroke="#22d3ee" strokeWidth={2} fill="url(#vol)" isAnimationActive={anim} />
                    <Line yAxisId="c" type="monotone" dataKey="congestion_level" name="Congestion level" stroke="#a78bfa" dot={false} strokeWidth={1.6} isAnimationActive={anim} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="legend-row"><span><i style={{ background: '#22d3ee' }} />Traffic volume (left axis)</span><span><i style={{ background: '#a78bfa' }} />Congestion level 0–100 (right axis)</span></div>
            </Card>
            <Card title="Congestion overview" icon={<GaugeIcon size={15} />} sub="Low ≤ 40 · Moderate 40–70 · High > 70 on the Congestion Level column">
              <Gauge value={o.avg_congestion} label="Mean congestion index" size={210} />
              <div className="chart sm" style={{ height: 150, marginTop: 4 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={pie} dataKey="value" nameKey="name" innerRadius={44} outerRadius={64} paddingAngle={3} stroke="none" isAnimationActive={anim}>
                      {pie.map((p) => <Cell key={p.name} fill={catColor(p.name)} />)}
                    </Pie>
                    <Tooltip {...tooltip} formatter={(v, n) => [`${fmt(Number(v))} records (${((Number(v) / total) * 100).toFixed(1)}%)`, n]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="stack" style={{ gap: 8 }}>
                {pie.map((p) => (
                  <div key={p.name}>
                    <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}><span className={`cat-${p.name}`}>{p.name}</span><span className="num-tab" style={{ color: 'var(--text-2)' }}>{fmt(p.value)} days · {pct(p.name as 'Low').toFixed(1)}%</span></div>
                    <div className="bar"><i style={{ width: `${pct(p.name as 'Low')}%`, background: catColor(p.name) }} /></div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid g2">
            <Card title="Traffic by area" icon={<MapPin size={15} />} sub="Mean daily volume">
              <div className="chart">
                <ResponsiveContainer>
                  <BarChart data={data.by_area} margin={{ left: -8 }}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="area" {...axis} interval={0} angle={-20} textAnchor="end" height={52} />
                    <YAxis {...axis} tickFormatter={compact} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v)), 'Avg volume']} />
                    <Bar dataKey="traffic_volume" radius={[5, 5, 0, 0]} isAnimationActive={anim} maxBarSize={44}>
                      {data.by_area.map((a, i) => <Cell key={a.area} fill={PALETTE[i % PALETTE.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Traffic by road" icon={<Waypoints size={15} />} sub={roadMetric === 'traffic_volume' ? 'Bars coloured by the road’s mean congestion category' : metricLabel}
              right={<Seg value={roadMetric} onChange={setRoadMetric} options={[
                { value: 'traffic_volume', label: 'Volume' }, { value: 'average_speed', label: 'Speed' }, { value: 'capacity_utilization', label: 'Capacity' }]} />}>
              <div className="chart" style={{ height: Math.max(280, roads.length * 22) }}>
                <ResponsiveContainer>
                  <BarChart data={roads} layout="vertical" margin={{ left: 10 }}>
                    <CartesianGrid {...grid} horizontal={false} />
                    <XAxis type="number" {...axis} tickFormatter={compact} />
                    <YAxis type="category" dataKey="road" {...axis} width={140} interval={0} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v), roadMetric === 'traffic_volume' ? 0 : 1), metricLabel]}
                      labelFormatter={(l, p) => `${l} · ${p?.[0]?.payload?.area ?? ''}`} />
                    <Bar dataKey={roadMetric} radius={[0, 5, 5, 0]} isAnimationActive={anim} maxBarSize={16}>
                      {roads.map((r) => <Cell key={r.road} fill={roadMetric === 'traffic_volume' ? catColor(r.category_by_mean) : roadMetric === 'average_speed' ? '#a78bfa' : '#22d3ee'} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid g-2-1">
            <Card title="Average speed analysis" icon={<Timer size={15} />} sub="Monthly mean speed against mean capacity utilisation">
              <div className="chart">
                <ResponsiveContainer>
                  <ComposedChart data={data.monthly} margin={{ top: 8, right: 4, left: -8 }}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="period" {...axis} minTickGap={28} />
                    <YAxis yAxisId="s" {...axis} unit="" domain={['dataMin - 2', 'dataMax + 2']} tickFormatter={(v: number) => v.toFixed(0)} />
                    <YAxis yAxisId="c" orientation="right" {...axis} domain={['dataMin - 2', 'dataMax + 2']} tickFormatter={(v: number) => `${v.toFixed(0)}%`} />
                    <Tooltip {...tooltip} formatter={(v, n) => [n === 'Average speed' ? `${fmt(Number(v), 1)} km/h` : `${fmt(Number(v), 1)}%`, n]} />
                    <Line yAxisId="s" type="monotone" dataKey="average_speed" name="Average speed" stroke="#a78bfa" strokeWidth={2} dot={false} isAnimationActive={anim} />
                    <Line yAxisId="c" type="monotone" dataKey="capacity_utilization" name="Capacity utilisation" stroke="#fbbf24" strokeWidth={1.4} strokeDasharray="4 4" dot={false} isAnimationActive={anim} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="legend-row"><span><i style={{ background: '#a78bfa' }} />Average speed, km/h (left)</span><span><i style={{ background: '#fbbf24' }} />Capacity utilisation, % (right)</span><span className="help">Axes are zoomed to show variation.</span></div>
            </Card>
            <Card title="Weather and traffic" icon={<CloudRain size={15} />} sub="Mean volume and share of High-congestion days">
              <div className="chart">
                <ResponsiveContainer>
                  <ComposedChart data={data.by_weather} margin={{ left: -8 }}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="weather" {...axis} />
                    <YAxis yAxisId="v" {...axis} tickFormatter={compact} />
                    <YAxis yAxisId="h" orientation="right" {...axis} unit="%" domain={[0, 100]} />
                    <Tooltip {...tooltip} formatter={(v, n) => [n === 'High-congestion share' ? `${v}%` : fmt(Number(v)), n]} />
                    <Bar yAxisId="v" dataKey="traffic_volume" name="Avg volume" fill="#60a5fa" radius={[5, 5, 0, 0]} maxBarSize={36} isAnimationActive={anim} />
                    <Line yAxisId="h" dataKey="high_share" name="High-congestion share" stroke="#f87171" strokeWidth={2} isAnimationActive={anim} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid g2">
            <Card title="Traffic by weekday" icon={<CalendarDays size={15} />} sub="Mean daily volume · y-axis zoomed, weekday effects are small">
              <div className="chart sm">
                <ResponsiveContainer>
                  <BarChart data={data.by_day_of_week} margin={{ left: -8 }}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="label" {...axis} tickFormatter={(s: string) => s.slice(0, 3)} />
                    <YAxis {...axis} tickFormatter={compact} domain={['dataMin - 1500', 'dataMax + 500']} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v)), 'Avg volume']} />
                    <Bar dataKey="traffic_volume" fill="#22d3ee" radius={[5, 5, 0, 0]} maxBarSize={40} isAnimationActive={anim} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Traffic by month" icon={<CalendarDays size={15} />} sub="All years combined · y-axis zoomed">
              <div className="chart sm">
                <ResponsiveContainer>
                  <BarChart data={data.by_month} margin={{ left: -8 }}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="label" {...axis} />
                    <YAxis {...axis} tickFormatter={compact} domain={['dataMin - 1500', 'dataMax + 500']} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v)), 'Avg volume']} />
                    <Bar dataKey="traffic_volume" fill="#a78bfa" radius={[5, 5, 0, 0]} maxBarSize={32} isAnimationActive={anim} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid g-1-2">
            <Card title="Peak traffic periods" icon={<TrendingUp size={15} />} sub={data.peaks.note}>
              <div className="grid g2" style={{ marginBottom: 12 }}>
                <Stat label="Busiest weekday" value={<span style={{ fontSize: 17 }}>{data.peaks.peak_weekday ?? '—'}</span>} hint={`Quietest: ${data.peaks.quietest_weekday ?? '—'}`} />
                <Stat label="Busiest month" value={<span style={{ fontSize: 17 }}>{data.peaks.peak_month ?? '—'}</span>} hint={`Quietest: ${data.peaks.quietest_month ?? '—'}`} />
              </div>
              <div className="table-wrap" style={{ maxHeight: 260 }}>
                <table className="tbl">
                  <thead><tr><th>Date</th><th>Road</th><th className="num">Volume</th></tr></thead>
                  <tbody>{data.peaks.highest_road_days.map((d) => (
                    <tr key={d.date + d.road}><td className="num-tab">{d.date}</td><td><strong>{d.road}</strong><div className="help">{d.area}</div></td><td className="num">{fmt(d.traffic_volume)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
            <Card title="Area overview" icon={<MapPin size={15} />} sub="Computed from the filtered dataset · click a row to explore">
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Area</th><th className="num">Avg volume</th><th className="num">Avg speed</th><th className="num">Congestion</th><th className="num">Capacity</th><th className="num">Incidents</th><th>Category</th></tr></thead>
                  <tbody>{data.by_area.map((a) => (
                    <tr key={a.area} className="clickable" onClick={() => navigate(`/explore?area=${encodeURIComponent(a.area)}`)}>
                      <td><strong>{a.area}</strong></td><td className="num">{fmt(a.traffic_volume)}</td><td className="num">{fmt(a.average_speed, 1)}</td>
                      <td className="num">{fmt(a.congestion_level, 1)}</td><td className="num">{fmt(a.capacity_utilization, 1)}%</td><td className="num">{fmt(a.incident_reports)}</td><td><CatBadge c={a.category_by_mean} /></td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
