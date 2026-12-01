import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CloudRain, Construction, Gauge as GaugeIcon, Grid3x3, Layers, TrafficCone, TrendingUp } from 'lucide-react';
import { api, type Filters } from '../services/tripApi';
import { useApi } from '../hooks/useApi';
import type { Category, LocationRow } from '../api/types';
import { Card, ErrorState, Loading, Stat } from '../components/ui';
import { FilterBar } from '../components/FilterBar';
import { axis, grid, tooltip } from '../lib/chart';
import { catColor, congestionColor, fmt } from '../lib/format';
import SignalSimulation from './SignalSimulation';

interface CongestionData {
  rule: string;
  overview: { records: number; avg_congestion: number; avg_capacity_utilization: number; avg_speed: number; congestion_distribution: Record<Category, number> };
  by_area: LocationRow[]; by_road: LocationRow[]; tiers: Record<Category, LocationRow[]>;
  monthly_category_share: ({ period: string; records: number } & Record<Category, number>)[];
  road_month_heatmap: { months: string[]; rows: { road: string; values: (number | null)[] }[] };
  by_weather: (LocationRow & { weather: string; high_share: number })[];
  by_roadwork: (LocationRow & { roadwork: string; high_share: number })[];
  peaks: { busiest_days: { date: string; mean_volume: number; mean_congestion: number; roads_reporting: number }[]; note: string };
}

function Analysis() {
  const [filters, setFilters] = useState<Filters>({});
  const opts = useApi(() => api.options(), []);
  const { data, loading, error, reload } = useApi<CongestionData>(() => api.congestion(filters), [JSON.stringify(filters)]);
  const o = data?.overview;
  const tot = o ? o.congestion_distribution.Low + o.congestion_distribution.Moderate + o.congestion_distribution.High : 1;
  return (
    <>
      <FilterBar options={opts.data} value={filters} onChange={setFilters} />
      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Analysing congestion…" />}
      {data && o && (
        <>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="help">{data.rule}. Historical analysis only: TRIP.AI does not detect live congestion.</div>
            <span className="badge muted">{fmt(o.records)} records analysed</span>
          </div>
          <div className="grid g4">
            <Stat label="Avg speed" value={fmt(o.avg_speed, 1)} unit="km/h" />
            <Stat label="Avg congestion level" value={fmt(o.avg_congestion, 1)} unit="/100" accent />
            <Stat label="Avg capacity utilisation" value={fmt(o.avg_capacity_utilization, 1)} unit="%" />
            <Stat label="High-congestion days" value={`${((o.congestion_distribution.High / tot) * 100).toFixed(1)}%`} hint={`${fmt(o.congestion_distribution.High)} of ${fmt(tot)} records`} />
          </div>
          <div className="grid g2">
            <Card title="Congestion by area" icon={<Layers size={15} />} sub="Share of days in each category">
              <div className="chart">
                <ResponsiveContainer>
                  <BarChart data={data.by_area.map((a) => ({ area: a.area, ...a.share }))} layout="vertical" margin={{ left: 10 }}>
                    <CartesianGrid {...grid} horizontal={false} />
                    <XAxis type="number" {...axis} domain={[0, 100]} unit="%" />
                    <YAxis type="category" dataKey="area" {...axis} width={110} />
                    <Tooltip {...tooltip} formatter={(v, n) => [`${v}%`, n]} />
                    <Legend />
                    {(['Low', 'Moderate', 'High'] as const).map((c) => <Bar key={c} dataKey={c} stackId="a" fill={catColor(c)} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Congestion & capacity by road" icon={<GaugeIcon size={15} />} sub="Mean values per road / intersection">
              <div className="chart" style={{ height: Math.max(280, data.by_road.length * 22) }}>
                <ResponsiveContainer>
                  <BarChart data={[...data.by_road].sort((a, b) => b.congestion_level - a.congestion_level)} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid {...grid} horizontal={false} />
                    <XAxis type="number" {...axis} domain={[0, 100]} />
                    <YAxis type="category" dataKey="road" {...axis} width={130} interval={0} />
                    <Tooltip {...tooltip} formatter={(v, n) => [fmt(Number(v), 1), n]} />
                    <Legend />
                    <Bar dataKey="congestion_level" name="Congestion level" radius={[0, 4, 4, 0]}>
                      {[...data.by_road].sort((a, b) => b.congestion_level - a.congestion_level).map((r) => <Cell key={r.road} fill={congestionColor(r.congestion_level)} />)}
                    </Bar>
                    <Bar dataKey="capacity_utilization" name="Capacity utilisation %" fill="rgba(167,139,250,.55)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid g3">
            {(['High', 'Moderate', 'Low'] as const).map((c) => (
              <Card key={c} title={`${c} congestion locations`} icon={<AlertTriangle size={15} color={catColor(c)} />} sub="By mean congestion level">
                {data.tiers[c].length === 0 ? <div className="empty">None with these filters.</div> : (
                  <div className="stack" style={{ gap: 8 }}>
                    {data.tiers[c].map((r) => (
                      <div key={r.road} className="row" style={{ justifyContent: 'space-between', padding: '9px 11px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)', flexWrap: 'nowrap' }}>
                        <div><strong>{r.road}</strong><div className="help">{r.area} · {fmt(r.records)} records</div></div>
                        <div style={{ textAlign: 'right' }}><div className="num-tab" style={{ color: catColor(c), fontWeight: 600, fontSize: 15 }}>{fmt(r.congestion_level, 1)}</div><div className="help">{fmt(r.capacity_utilization, 0)}% cap.</div></div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>

          <div className="grid g-2-1">
            <Card title="Historical congestion pattern" icon={<TrendingUp size={15} />} sub="Monthly share of records per category">
              <div className="chart lg">
                <ResponsiveContainer>
                  <AreaChart data={data.monthly_category_share}>
                    <CartesianGrid {...grid} vertical={false} />
                    <XAxis dataKey="period" {...axis} minTickGap={24} />
                    <YAxis {...axis} unit="%" domain={[0, 100]} />
                    <Tooltip {...tooltip} formatter={(v, n) => [`${v}%`, n]} />
                    <Legend />
                    {(['High', 'Moderate', 'Low'] as const).map((c) => <Area key={c} dataKey={c} stackId="1" stroke={catColor(c)} fill={catColor(c)} fillOpacity={0.35} type="monotone" />)}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Peak congestion days" icon={<TrendingUp size={15} />} sub="Highest mean volume across reporting roads">
              <div className="table-wrap" style={{ maxHeight: 340 }}>
                <table className="tbl">
                  <thead><tr><th>Date</th><th className="num">Mean vol</th><th className="num">Cong.</th><th className="num">Roads</th></tr></thead>
                  <tbody>{data.peaks.busiest_days.map((d) => (
                    <tr key={d.date}><td className="mono">{d.date}</td><td className="num">{fmt(d.mean_volume)}</td><td className="num" style={{ color: congestionColor(d.mean_congestion) }}>{fmt(d.mean_congestion, 1)}</td><td className="num">{d.roads_reporting}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card title="Road × month congestion heatmap" icon={<Grid3x3 size={15} />} sub="Mean congestion level (all years)">
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Road</th>{data.road_month_heatmap.months.map((m) => <th key={m} className="num">{m}</th>)}</tr></thead>
                <tbody>{data.road_month_heatmap.rows.map((r) => (
                  <tr key={r.road}><td>{r.road}</td>{r.values.map((v, i) => (
                    <td key={i} className="num" style={{ background: v === null ? undefined : `${congestionColor(v)}${Math.round(20 + (v / 100) * 50).toString(16)}`, color: 'var(--text)' }}>{v === null ? '—' : v.toFixed(0)}</td>
                  ))}</tr>
                ))}</tbody>
              </table>
            </div>
          </Card>

          <div className="grid g2">
            <Card title="Weather effect" icon={<CloudRain size={15} />}>
              <EffectTable rows={data.by_weather.map((r) => ({ key: r.weather, ...r }))} label="Weather" />
            </Card>
            <Card title="Roadwork effect" icon={<Construction size={15} />}>
              <EffectTable rows={data.by_roadwork.map((r) => ({ key: r.roadwork, ...r }))} label="Roadwork" />
            </Card>
          </div>
        </>
      )}
    </>
  );
}

function EffectTable({ rows, label }: { rows: (LocationRow & { key: string; high_share: number })[]; label: string }) {
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead><tr><th>{label}</th><th className="num">Records</th><th className="num">Avg volume</th><th className="num">Avg speed</th><th className="num">Congestion</th><th className="num">High share</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.key}><td>{r.key}</td><td className="num">{fmt(r.records)}</td><td className="num">{fmt(r.traffic_volume)}</td><td className="num">{fmt(r.average_speed, 1)}</td>
            <td className="num">{fmt(r.congestion_level, 1)}</td><td className="num">{fmt(r.high_share, 1)}%</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function Congestion() {
  const [tab, setTab] = useState<'analysis' | 'signals'>('analysis');
  return (
    <>
      <div className="tabs" role="tablist">
        <button className={tab === 'analysis' ? 'on' : ''} onClick={() => setTab('analysis')} role="tab"><GaugeIcon size={15} />Congestion analysis</button>
        <button className={tab === 'signals' ? 'on' : ''} onClick={() => setTab('signals')} role="tab"><TrafficCone size={15} />Signal simulation <span className="badge warn">simulation</span></button>
      </div>
      {tab === 'analysis' ? <Analysis /> : <SignalSimulation />}
    </>
  );
}
