import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowRight, BrainCircuit, CalendarDays, CarFront, CloudRain, Gauge as GaugeIcon, Layers, MapPin, Route as RouteIcon, Timer, TrendingUp, Waypoints } from 'lucide-react';
import { api, type Filters } from '../services/tripApi';
import { useApi } from '../hooks/useApi';
import { Card, CatBadge, ErrorState, Loading, Seg, Stat } from '../components/ui';
import { FilterBar } from '../components/FilterBar';
import { Gauge } from '../components/Gauge';
import { axis, grid, tooltip } from '../lib/chart';
import { catColor, compact, fmt, PALETTE } from '../lib/format';

export default function Dashboard() {
  const [filters, setFilters] = useState<Filters>({});
  const [gran, setGran] = useState<'monthly' | 'weekly'>('monthly');
  const [roadMetric, setRoadMetric] = useState<'traffic_volume' | 'average_speed' | 'capacity_utilization'>('traffic_volume');
  const opts = useApi(() => api.options(), []);
  const { data, loading, error, reload } = useApi(() => api.dashboard(filters), [JSON.stringify(filters)]);
  const o = data?.overview;
  const total = o ? o.congestion_distribution.Low + o.congestion_distribution.Moderate + o.congestion_distribution.High : 0;
  const pie = o ? (['Low', 'Moderate', 'High'] as const).map((k) => ({ name: k, value: o.congestion_distribution[k] })) : [];
  const roads = data ? [...data.by_road].sort((a, b) => (b[roadMetric] as number) - (a[roadMetric] as number)) : [];
  const metricLabel = { traffic_volume: 'Avg daily volume', average_speed: 'Avg speed (km/h)', capacity_utilization: 'Capacity used (%)' }[roadMetric];

  return (
    <>
      <div className="hero fade-in">
        <span className="badge" style={{ marginBottom: 10 }}>AI-powered smart traffic management · Bengaluru</span>
        <h2>Welcome to TRIP<span style={{ color: 'var(--teal-2)' }}>.ai</span></h2>
        <p>Explore {o ? fmt(o.records) : '…'} real traffic records from {o?.roads ?? '…'} Bengaluru roads and junctions, forecast congestion with trained models,
          and plan routes over real OpenStreetMap roads.</p>
        <div className="row" style={{ marginTop: 16 }}>
          <Link to="/routes" className="btn primary"><RouteIcon size={15} />Plan a route</Link>
          <Link to="/predict" className="btn"><BrainCircuit size={15} />Run a prediction</Link>
          <Link to="/explore" className="btn ghost">Explore the map<ArrowRight size={14} /></Link>
        </div>
        <svg className="hero-route" width="260" height="120" viewBox="0 0 260 120" aria-hidden>
          <path d="M10 100 C 70 100, 70 30, 130 40 S 200 90, 250 20" stroke="#2dd4bf" strokeWidth="3" fill="none" strokeDasharray="6 7" opacity=".7" />
          <circle cx="10" cy="100" r="7" fill="#10b981" /><circle cx="250" cy="20" r="7" fill="#22d3ee" />
          <circle cx="130" cy="40" r="4" fill="#a9b7cb" />
        </svg>
      </div>

      <FilterBar options={opts.data} value={filters} onChange={setFilters} show={['area', 'road', 'weather', 'roadwork', 'dates']} />
      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Computing dashboard metrics from the dataset…" />}

      {data && o && (
        <>
          {o.records === 0 ? <div className="card empty">No records match these filters.</div> : null}
          <div className="grid g4">
            <Stat icon={<Layers size={13} />} label="Dataset records" value={fmt(o.records)} hint={`${o.date_range[0]} → ${o.date_range[1]}`} />
            <Stat icon={<MapPin size={13} />} label="Areas" value={o.areas} hint="Distinct Area Name values" />
            <Stat icon={<Waypoints size={13} />} label="Roads / intersections" value={o.roads} hint="Distinct Road/Intersection Name values" />
            <Stat icon={<CarFront size={13} />} label="Avg traffic volume" value={fmt(o.avg_traffic_volume)} unit="veh/day" accent />
            <Stat icon={<Timer size={13} />} label="Avg speed" value={fmt(o.avg_speed, 1)} unit="km/h" />
            <Stat icon={<GaugeIcon size={13} />} label="Avg congestion level" value={fmt(o.avg_congestion, 1)} unit="/ 100" />
            <Stat icon={<TrendingUp size={13} />} label="Capacity utilisation" value={fmt(o.avg_capacity_utilization, 1)} unit="%" />
            <Stat icon={<AlertTriangle size={13} />} label="Recorded incidents" value={fmt(o.total_incidents)} hint="Sum of Incident Reports" />
          </div>

          <div className="grid g-2-1">
            <Card title="Traffic volume trend" icon={<TrendingUp size={15} />} sub="Mean daily volume per road, with congestion"
              right={<Seg value={gran} onChange={setGran} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'weekly', label: 'Weekly' }]} />}>
              <div className="chart lg">
                <ResponsiveContainer>
                  <ComposedChart data={gran === 'monthly' ? data.monthly : data.weekly}>
                    <defs>
                      <linearGradient id="vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2dd4bf" stopOpacity={0.45} /><stop offset="1" stopColor="#2dd4bf" stopOpacity={0} /></linearGradient>
                    </defs>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="period" {...axis} minTickGap={24} />
                    <YAxis yAxisId="v" {...axis} tickFormatter={compact} />
                    <YAxis yAxisId="c" orientation="right" {...axis} domain={[0, 100]} />
                    <Tooltip {...tooltip} formatter={(v, n) => [fmt(Number(v), n === 'Congestion level' ? 1 : 0), n]} />
                    <Legend />
                    <Area yAxisId="v" type="monotone" dataKey="traffic_volume" name="Traffic volume" stroke="#2dd4bf" strokeWidth={2} fill="url(#vol)" />
                    <Line yAxisId="c" type="monotone" dataKey="congestion_level" name="Congestion level" stroke="#f59e0b" dot={false} strokeWidth={1.6} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Congestion distribution" icon={<GaugeIcon size={15} />} sub="Low ≤ 40 · Moderate ≤ 70 · High > 70">
              <Gauge value={o.avg_congestion} label="Avg congestion index / 100" size={210} />
              <div className="chart sm" style={{ height: 170 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={pie} dataKey="value" nameKey="name" innerRadius={45} outerRadius={70} paddingAngle={3} stroke="none">
                      {pie.map((p) => <Cell key={p.name} fill={catColor(p.name)} />)}
                    </Pie>
                    <Tooltip {...tooltip} formatter={(v, n) => [`${fmt(Number(v))} records (${((Number(v) / total) * 100).toFixed(1)}%)`, n]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="row" style={{ justifyContent: 'center' }}>
                {pie.map((p) => <span key={p.name} className={`badge cat-${p.name}`}>{p.name}: {total ? ((p.value / total) * 100).toFixed(1) : 0}%</span>)}
              </div>
            </Card>
          </div>

          <div className="grid g2">
            <Card title="Traffic by area" icon={<MapPin size={15} />} sub="Mean daily volume">
              <div className="chart">
                <ResponsiveContainer>
                  <BarChart data={data.by_area}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="area" {...axis} interval={0} angle={-20} textAnchor="end" height={50} />
                    <YAxis {...axis} tickFormatter={compact} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v)), 'Avg volume']} />
                    <Bar dataKey="traffic_volume" radius={[6, 6, 0, 0]}>
                      {data.by_area.map((a, i) => <Cell key={a.area} fill={PALETTE[i % PALETTE.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="By road / intersection" icon={<Waypoints size={15} />}
              right={<Seg value={roadMetric} onChange={setRoadMetric} options={[
                { value: 'traffic_volume', label: 'Volume' }, { value: 'average_speed', label: 'Speed' }, { value: 'capacity_utilization', label: 'Capacity' }]} />}>
              <div className="chart" style={{ height: Math.max(280, roads.length * 22) }}>
                <ResponsiveContainer>
                  <BarChart data={roads} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid {...grid} horizontal={false} />
                    <XAxis type="number" {...axis} tickFormatter={compact} />
                    <YAxis type="category" dataKey="road" {...axis} width={130} interval={0} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v), roadMetric === 'traffic_volume' ? 0 : 1), metricLabel]}
                      labelFormatter={(l, p) => `${l} · ${p?.[0]?.payload?.area ?? ''}`} />
                    <Bar dataKey={roadMetric} radius={[0, 6, 6, 0]}>
                      {roads.map((r) => <Cell key={r.road} fill={roadMetric === 'traffic_volume' ? catColor(r.category_by_mean) : roadMetric === 'average_speed' ? '#22d3ee' : '#a78bfa'} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {roadMetric === 'traffic_volume' && <div className="help">Bars coloured by the road's mean congestion category.</div>}
            </Card>
          </div>

          <div className="grid g3">
            <Card title="Traffic by day" icon={<CalendarDays size={15} />} sub="Day of week">
              <div className="chart sm">
                <ResponsiveContainer>
                  <BarChart data={data.by_day_of_week}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="label" {...axis} tickFormatter={(s: string) => s.slice(0, 3)} />
                    <YAxis {...axis} tickFormatter={compact} domain={['dataMin - 1500', 'dataMax + 500']} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v)), 'Avg volume']} />
                    <Bar dataKey="traffic_volume" fill="#22d3ee" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="help">Y-axis is zoomed to show differences; weekday effects in this dataset are small.</div>
            </Card>
            <Card title="Traffic by month" icon={<CalendarDays size={15} />} sub="All years combined">
              <div className="chart sm">
                <ResponsiveContainer>
                  <BarChart data={data.by_month}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="label" {...axis} />
                    <YAxis {...axis} tickFormatter={compact} domain={['dataMin - 1500', 'dataMax + 500']} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v)), 'Avg volume']} />
                    <Bar dataKey="traffic_volume" fill="#a78bfa" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="help">Y-axis zoomed. Months with no records are left blank.</div>
            </Card>
            <Card title="Weather & traffic" icon={<CloudRain size={15} />} sub="Volume and share of High-congestion days">
              <div className="chart sm">
                <ResponsiveContainer>
                  <ComposedChart data={data.by_weather}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="weather" {...axis} />
                    <YAxis yAxisId="v" {...axis} tickFormatter={compact} />
                    <YAxis yAxisId="h" orientation="right" {...axis} unit="%" domain={[0, 100]} />
                    <Tooltip {...tooltip} formatter={(v, n) => [n === 'High-congestion share' ? `${v}%` : fmt(Number(v)), n]} />
                    <Bar yAxisId="v" dataKey="traffic_volume" name="Avg volume" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                    <Line yAxisId="h" dataKey="high_share" name="High-congestion share" stroke="#f43f5e" strokeWidth={2} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid g-1-2">
            <Card title="Peak traffic periods" icon={<TrendingUp size={15} />} sub={data.peaks.note}>
              <div className="grid g2" style={{ marginBottom: 12 }}>
                <Stat label="Busiest weekday" value={<span style={{ fontSize: 18 }}>{data.peaks.peak_weekday ?? '—'}</span>} hint={`Quietest: ${data.peaks.quietest_weekday ?? '—'}`} />
                <Stat label="Busiest month" value={<span style={{ fontSize: 18 }}>{data.peaks.peak_month ?? '—'}</span>} hint={`Quietest: ${data.peaks.quietest_month ?? '—'}`} />
              </div>
              <div className="table-wrap" style={{ maxHeight: 260 }}>
                <table className="tbl">
                  <thead><tr><th>Date</th><th>Road</th><th className="num">Volume</th></tr></thead>
                  <tbody>{data.peaks.highest_road_days.map((d) => (
                    <tr key={d.date + d.road}><td className="mono">{d.date}</td><td>{d.road}<div className="help">{d.area}</div></td><td className="num">{fmt(d.traffic_volume)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
            <Card title="Area overview" icon={<MapPin size={15} />} sub="Computed from the dataset">
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Area</th><th className="num">Avg volume</th><th className="num">Avg speed</th><th className="num">Congestion</th><th className="num">Capacity</th><th className="num">Incidents</th><th>Category</th></tr></thead>
                  <tbody>{data.by_area.map((a) => (
                    <tr key={a.area}><td>{a.area}</td><td className="num">{fmt(a.traffic_volume)}</td><td className="num">{fmt(a.average_speed, 1)}</td>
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
