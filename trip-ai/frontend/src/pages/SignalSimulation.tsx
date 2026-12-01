import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, Clock, Cpu, PlayCircle, TrafficCone, Zap } from 'lucide-react';
import { api } from '../services/tripApi';
import { errorMessage } from '../api/client';
import { useApi } from '../hooks/useApi';
import type { SignalSim } from '../api/types';
import { Card, CatBadge, ErrorState, Loading, Notice, Stat } from '../components/ui';
import { SearchSelect } from '../components/SearchSelect';
import { useRoadOptions } from '../lib/useLocationOptions';
import { axis, grid, tooltip } from '../lib/chart';
import { fmt } from '../lib/format';

const APPS = ['North', 'South', 'East', 'West'] as const;

/** Schematic 4-way junction showing the recommended green time per approach. */
function Junction({ sim }: { sim: SignalSim }) {
  const g = sim.adaptive_webster.greens_s;
  const ns = g['North–South'], ew = g['East–West'];
  const flows = sim.approach_flows_veh_h;
  const lbl = (x: number, y: number, a: string, green: number, anchor: 'start' | 'middle' | 'end' = 'middle') => (
    <g>
      <text x={x} y={y} fill="#e6edf6" fontSize="12" fontWeight="700" textAnchor={anchor}>{a}</text>
      <text x={x} y={y + 15} fill="#2dd4bf" fontSize="11" fontFamily="JetBrains Mono" textAnchor={anchor}>G {green.toFixed(0)}s</text>
      <text x={x} y={y + 29} fill="#71829b" fontSize="10.5" fontFamily="JetBrains Mono" textAnchor={anchor}>{fmt(flows[a])} veh/h</text>
    </g>
  );
  return (
    <svg viewBox="0 0 360 300" width="100%" style={{ maxHeight: 320 }} role="img" aria-label="Junction schematic">
      <rect x="0" y="0" width="360" height="300" rx="12" fill="#0a121e" />
      <rect x="150" y="0" width="60" height="300" fill="#1a2536" />
      <rect x="0" y="120" width="360" height="60" fill="#1a2536" />
      <line x1="180" y1="0" x2="180" y2="120" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="6 6" />
      <line x1="180" y1="180" x2="180" y2="300" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="6 6" />
      <line x1="0" y1="150" x2="150" y2="150" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="6 6" />
      <line x1="210" y1="150" x2="360" y2="150" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="6 6" />
      <rect x="150" y="120" width="60" height="60" fill="#121c2b" stroke="#2a3a52" />
      {[[140, 96], [214, 186]].map(([x, y], i) => <g key={i}><rect x={x} y={y} width="12" height="22" rx="3" fill="#0b0f16" stroke="#2a3a52" /><circle cx={x + 6} cy={y + 6} r="3.5" fill={i === 0 ? '#10b981' : '#10b981'} /><circle cx={x + 6} cy={y + 16} r="3.5" fill="#3a1820" /></g>)}
      {[[214, 96], [140, 186]].map(([x, y], i) => <g key={'r' + i}><rect x={x} y={y} width="12" height="22" rx="3" fill="#0b0f16" stroke="#2a3a52" /><circle cx={x + 6} cy={y + 6} r="3.5" fill="#0d3326" /><circle cx={x + 6} cy={y + 16} r="3.5" fill="#f43f5e" /></g>)}
      {lbl(250, 30, 'North', ns, 'start')}
      {lbl(110, 230, 'South', ns, 'end')}
      {lbl(290, 205, 'East', ew)}
      {lbl(70, 80, 'West', ew)}
      <text x="180" y="290" fill="#71829b" fontSize="10" textAnchor="middle">Cycle {sim.adaptive_webster.cycle_s.toFixed(0)} s · schematic, not a real junction layout</text>
    </svg>
  );
}

export default function SignalSimulation() {
  const opts = useApi(() => api.options(), []);
  const roadOpts = useRoadOptions(opts.data);
  const [road, setRoad] = useState('Silk Board Junction');
  const [dateInput, setDate] = useState('');
  const date = dateInput || opts.data?.date_range[1] || '';
  const [weather, setWeather] = useState('Clear');
  const [useWhatIf, setUseWhatIf] = useState(false);
  const [vol, setVol] = useState(30000);
  const [phf, setPhf] = useState(0.09);
  const [shares, setShares] = useState<Record<string, number>>({ North: 30, South: 30, East: 20, West: 20 });
  const [lanes, setLanes] = useState(2);
  const [pre, setPre] = useState(120);
  const [sim, setSim] = useState<SignalSim | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setBusy(true); setErr(null);
    try {
      setSim(await api.simulateSignals({ road, date, weather, traffic_volume: useWhatIf ? vol : undefined, peak_hour_factor: phf, shares, lanes, pretimed_cycle: pre, sim_minutes: 15 }));
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const series = sim ? sim.adaptive_webster.simulation.series.map((p, i) => ({ t: p.t, adaptive: p.queue, pretimed: sim.pretimed_baseline.simulation.series[i]?.queue })) : [];
  const bench = sim ? [
    { k: 'Avg delay (s/veh, simulated)', Adaptive: sim.adaptive_webster.simulation.avg_delay_s, 'Pre-timed': sim.pretimed_baseline.simulation.avg_delay_s },
    { k: 'Max queue (veh)', Adaptive: sim.adaptive_webster.simulation.max_queue_veh, 'Pre-timed': sim.pretimed_baseline.simulation.max_queue_veh },
  ] : [];

  return (
    <>
      <Notice kind="warn"><strong>Simulation only.</strong> This module demonstrates how TRIP.AI predictions could inform signal timing. It is not connected to any signal hardware, is not validated for real Bengaluru junctions and must not be used for safety-critical control.</Notice>
      <Card className="glow" title="Signal timing simulator" icon={<TrafficCone size={15} />} sub="Webster's method vs. a fixed pre-timed plan">
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', alignItems: 'end' }}>
          <div className="field" style={{ gridColumn: 'span 2' }}><label htmlFor="sroad">Location</label><SearchSelect id="sroad" value={road} onChange={setRoad} options={roadOpts} /></div>
          <div className="field"><label htmlFor="sdate">Date</label><input id="sdate" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="sw">Weather</label><select id="sw" className="input" value={weather} onChange={(e) => setWeather(e.target.value)}>{(opts.data?.weather ?? ['Clear']).map((w) => <option key={w}>{w}</option>)}</select></div>
          <div className="field"><label htmlFor="slanes">Lanes / approach</label><input id="slanes" type="number" min={1} max={6} className="input" value={lanes} onChange={(e) => setLanes(Number(e.target.value))} /></div>
          <div className="field"><label htmlFor="spre">Pre-timed cycle (s)</label><input id="spre" type="number" min={40} max={180} className="input" value={pre} onChange={(e) => setPre(Number(e.target.value))} /></div>
        </div>
        <div className="grid g2" style={{ marginTop: 14 }}>
          <div className="stack" style={{ gap: 10 }}>
            <label className="row" style={{ gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={useWhatIf} onChange={(e) => setUseWhatIf(e.target.checked)} />Use a what-if daily volume instead of the TRIP.AI prediction</label>
            {useWhatIf && <div className="field"><label htmlFor="svol">Daily volume: <span className="mono">{fmt(vol)}</span></label><input id="svol" type="range" min={2000} max={75000} step={500} value={vol} onChange={(e) => setVol(Number(e.target.value))} /></div>}
            <div className="field"><label htmlFor="sphf">Peak-hour factor: <span className="mono">{(phf * 100).toFixed(0)}%</span> of daily traffic in the busiest hour</label>
              <input id="sphf" type="range" min={0.04} max={0.15} step={0.01} value={phf} onChange={(e) => setPhf(Number(e.target.value))} /></div>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <div className="help">Approach split (the dataset has no per-approach counts, so this is your assumption)</div>
            {APPS.map((a) => (
              <div key={a} className="row" style={{ gap: 10 }}>
                <span style={{ width: 46, fontSize: 12 }}>{a}</span>
                <input type="range" min={0} max={70} value={shares[a]} onChange={(e) => setShares({ ...shares, [a]: Number(e.target.value) })} style={{ flex: 1 }} aria-label={`${a} share`} />
                <span className="mono" style={{ width: 44, textAlign: 'right', fontSize: 12 }}>{shares[a]}%</span>
              </div>
            ))}
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn primary" onClick={run} disabled={busy}><PlayCircle size={15} />{busy ? 'Simulating…' : 'Run simulation'}</button>
        </div>
      </Card>
      {err && <ErrorState message={err} />}
      {busy && <Loading label="Computing Webster timings and simulating queues…" />}
      {sim && (
        <>
          {sim.notes.map((n) => <Notice key={n} kind="danger">{n}</Notice>)}
          <div className="grid g4">
            <Stat icon={<Activity size={13} />} label="Daily volume used" value={fmt(sim.daily_volume)} unit="veh" hint={sim.volume_source} accent />
            <Stat icon={<Clock size={13} />} label="Webster cycle" value={fmt(sim.adaptive_webster.cycle_s)} unit="s" hint={`Pre-timed: ${sim.pretimed_baseline.cycle_s} s`} />
            <Stat icon={<Zap size={13} />} label="Simulated avg delay" value={fmt(sim.adaptive_webster.simulation.avg_delay_s, 1)} unit="s/veh"
              hint={`Pre-timed ${fmt(sim.pretimed_baseline.simulation.avg_delay_s, 1)} s (${sim.estimated_impact.avg_delay_change_pct > 0 ? '+' : ''}${sim.estimated_impact.avg_delay_change_pct}%)`} />
            <Stat icon={<Cpu size={13} />} label="Critical flow ratio Y" value={sim.critical_flow_ratio_Y.toFixed(2)} hint={sim.congestion ? <>Predicted congestion <CatBadge c={sim.congestion.category} /></> : 'No congestion prediction (what-if without date)'} />
          </div>
          <div className="grid g2">
            <Card title="Recommended signal allocation" icon={<TrafficCone size={15} />} sub={`${sim.location.road} · ${sim.location.area}`}>
              <Junction sim={sim} />
              <p className="help" style={{ marginTop: 8 }}>{sim.explanation}</p>
            </Card>
            <div className="stack">
              <Card title="Queue length vs simulation time" icon={<Activity size={15} />} sub="Total vehicles waiting, 15-min Poisson simulation">
                <div className="chart sm">
                  <ResponsiveContainer>
                    <LineChart data={series}>
                      <CartesianGrid {...grid} vertical={false} />
                      <XAxis dataKey="t" {...axis} unit="s" minTickGap={30} />
                      <YAxis {...axis} />
                      <Tooltip {...tooltip} labelFormatter={(l) => `t = ${l}s`} formatter={(v, n) => [fmt(Number(v), 1), n]} />
                      <Legend />
                      <Line dataKey="adaptive" name="Adaptive (Webster)" stroke="#10b981" dot={false} strokeWidth={2} />
                      <Line dataKey="pretimed" name="Pre-timed" stroke="#f43f5e" dot={false} strokeWidth={2} strokeDasharray="5 4" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card title="Delay & queue benchmark" icon={<Zap size={15} />} sub={sim.estimated_impact.basis}>
                <div className="chart sm">
                  <ResponsiveContainer>
                    <BarChart data={bench}>
                      <CartesianGrid {...grid} vertical={false} />
                      <XAxis dataKey="k" {...axis} />
                      <YAxis {...axis} />
                      <Tooltip {...tooltip} />
                      <Legend />
                      <Bar dataKey="Pre-timed" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="Adaptive" fill="#10b981" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          </div>
          <Card title="Plan details" icon={<Cpu size={15} />}>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Plan</th><th className="num">Cycle</th><th className="num">N–S green</th><th className="num">E–W green</th><th className="num">Webster delay</th><th className="num">Capacity</th><th className="num">Sim. throughput</th><th className="num">End queue</th></tr></thead>
                <tbody>{[['Adaptive (Webster)', sim.adaptive_webster], ['Pre-timed baseline', sim.pretimed_baseline]].map(([n, p]) => {
                  const plan = p as SignalSim['adaptive_webster'];
                  return (<tr key={n as string}><td>{n as string}</td><td className="num">{plan.cycle_s} s</td><td className="num">{plan.greens_s['North–South']} s</td><td className="num">{plan.greens_s['East–West']} s</td>
                    <td className="num">{plan.webster_avg_delay_s === null ? 'oversaturated' : `${plan.webster_avg_delay_s} s`}</td><td className="num">{fmt(plan.capacity_veh_h)} veh/h</td>
                    <td className="num">{fmt(plan.simulation.throughput_veh_h)} veh/h</td><td className="num">{plan.simulation.end_queue_veh}</td></tr>);
                })}</tbody>
              </table>
            </div>
            <div className="help" style={{ marginTop: 8 }}>Assumptions: saturation flow {String(sim.assumptions.saturation_flow_veh_h_per_lane)} veh/h/lane, {String(sim.assumptions.lost_time_per_phase_s)} s lost time per phase, two phases (N–S, E–W), design-hour flow {fmt(sim.design_hour_flow_veh_h)} veh/h.</div>
          </Card>
        </>
      )}
    </>
  );
}
