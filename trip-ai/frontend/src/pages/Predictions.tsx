import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, ErrorBar, Legend, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, BrainCircuit, CarFront, Cpu, FlaskConical, Gauge as GaugeIcon, History, Layers, ListTree, Sparkles, Timer } from 'lucide-react';
import { api } from '../services/tripApi';
import { errorMessage } from '../api/client';
import { useApi } from '../hooks/useApi';
import type { Prediction } from '../api/types';
import { AnimatedNumber, Card, CatBadge, EmptyState, ErrorState, Loading, Notice, Stat } from '../components/ui';
import { useSettings } from '../lib/settings';
import { SearchSelect } from '../components/SearchSelect';
import { Gauge } from '../components/Gauge';
import { useRoadOptions } from '../lib/useLocationOptions';
import { axis, grid, tooltip } from '../lib/chart';
import { catColor, compact, DOW, fmt } from '../lib/format';

type Rec = { date: string; traffic_volume: number; congestion_level: number; average_speed: number };

export default function Predictions() {
  const [params] = useSearchParams();
  const opts = useApi(() => api.options(), []);
  const metrics = useApi(() => api.modelMetrics(), []);
  const roadOpts = useRoadOptions(opts.data);
  const [area, setArea] = useState('');
  const [road, setRoad] = useState(params.get('road') ?? 'Silk Board Junction');
  const [dateInput, setDate] = useState('');
  const date = dateInput || opts.data?.date_range[1] || '';
  const [time, setTime] = useState('08:30');
  const [weather, setWeather] = useState('Clear');
  const [roadwork, setRoadwork] = useState('No');
  const [pred, setPred] = useState<Prediction | null>(null);
  const [predAt, setPredAt] = useState<Date | null>(null);
  const { reducedMotion } = useSettings();
  const anim = !reducedMotion;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [wiVol, setWiVol] = useState(30000);
  const [wi, setWi] = useState<Prediction | null>(null);
  const [wiErr, setWiErr] = useState<string | null>(null);
  const hist = useApi(() => (pred ? api.roadHistory(pred.road) : Promise.resolve(null)), [pred?.road]);

  const filteredRoads = roadOpts.filter((o) => !area || o.group === area);
  const changeArea = (a: string) => {
    setArea(a);
    if (a && opts.data && !opts.data.roads.some((r) => r.road === road && r.area === a)) {
      const first = opts.data.roads.find((r) => r.area === a);
      if (first) setRoad(first.road);
    }
  };

  const run = async () => {
    setBusy(true); setErr(null);
    try {
      const p = await api.predict({ road, date, weather, roadwork, time });
      setPred(p);
      setPredAt(new Date());
      setWiVol(Math.round(p.traffic_volume.value / 1000) * 1000);
      setWi(null);
    } catch (e) { setErr(errorMessage(e)); setPred(null); }
    finally { setBusy(false); }
  };
  const runWhatIf = async () => {
    if (!pred) return;
    setWiErr(null);
    try { setWi(await api.whatIf({ road: pred.road, date: pred.date, traffic_volume: wiVol, weather: pred.weather, roadwork: pred.roadwork })); }
    catch (e) { setWiErr(errorMessage(e)); }
  };

  const history = useMemo(() => {
    const recs: Rec[] = hist.data?.records ?? [];
    if (!pred || !recs.length) return null;
    const before = recs.filter((r) => r.date < pred.date).slice(-60);
    const dow = new Date(pred.date + 'T00:00:00').getDay();
    const dowIdx = (dow + 6) % 7;
    const sameDow = recs.filter((r) => (new Date(r.date + 'T00:00:00').getDay() + 6) % 7 === dowIdx);
    const month = Number(pred.date.slice(5, 7));
    const sameMonth = recs.filter((r) => Number(r.date.slice(5, 7)) === month);
    const avg = (a: Rec[], k: keyof Rec) => (a.length ? a.reduce((s, r) => s + (r[k] as number), 0) / a.length : NaN);
    const series = [...before.map((r) => ({ date: r.date, actual: r.traffic_volume })), { date: pred.date, predicted: pred.traffic_volume.value, err: [pred.traffic_volume.value - (pred.traffic_volume.interval_80?.[0] ?? pred.traffic_volume.value), (pred.traffic_volume.interval_80?.[1] ?? pred.traffic_volume.value) - pred.traffic_volume.value] }];
    const actualOnDate = recs.find((r) => r.date === pred.date);
    return { series, dowName: DOW[dowIdx], dowAvg: avg(sameDow, 'traffic_volume'), monthAvg: avg(sameMonth, 'traffic_volume'), allAvg: avg(recs, 'traffic_volume'), actualOnDate, dowCong: avg(sameDow, 'congestion_level') };
  }, [hist.data, pred]);

  const e2e = metrics.data?.end_to_end_forecast;
  const volTask = metrics.data?.regression?.volume_forecast;
  const probs = pred ? (['Low', 'Moderate', 'High'] as const).map((c) => ({ c, p: pred.congestion_category.probabilities[c] ?? 0 })) : [];

  return (
    <>
      <Card className="glow predict-hero" title="AI traffic prediction" icon={<BrainCircuit size={15} />}
        sub="Two-stage model: volume forecast, then congestion, capacity and speed given that volume"
        right={metrics.data ? <span className="badge violet"><Cpu size={12} />Models trained {metrics.data.trained_at.slice(0, 10)}</span> : null}>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', alignItems: 'end', gap: 12 }}>
          <div className="field"><label htmlFor="parea">Area</label>
            <select id="parea" className="input" value={area} onChange={(e) => changeArea(e.target.value)}>
              <option value="">All areas</option>{opts.data?.areas.map((a) => <option key={a}>{a}</option>)}
            </select></div>
          <div className="field" style={{ gridColumn: 'span 2' }}><label htmlFor="proad">Road / intersection</label>
            <SearchSelect id="proad" value={road} onChange={setRoad} options={filteredRoads} placeholder="Search dataset roads" /></div>
          <div className="field"><label htmlFor="pdate">Date</label><input id="pdate" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="ptime">Time</label><input id="ptime" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></div>
          <div className="field"><label htmlFor="pw">Weather</label>
            <select id="pw" className="input" value={weather} onChange={(e) => setWeather(e.target.value)}>{(opts.data?.weather ?? ['Clear']).map((w) => <option key={w}>{w}</option>)}</select></div>
          <div className="field"><label htmlFor="prw">Roadwork</label>
            <select id="prw" className="input" value={roadwork} onChange={(e) => setRoadwork(e.target.value)}><option>No</option><option>Yes</option></select></div>
        </div>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
          <div className="help" style={{ maxWidth: 640 }}>
            Supported dates: after {opts.data?.date_range[0]} and up to one year after the dataset ends ({opts.data?.date_range[1]}). Records are daily, so the time is recorded but not used by the model.
          </div>
          <button className={`btn ai lg ${busy ? 'busy' : ''}`} onClick={run} disabled={busy || !road || !date}><Sparkles size={15} />{busy ? 'Running models…' : 'Generate prediction'}</button>
        </div>
      </Card>

      {err && <ErrorState message={err} />}
      {busy && <div className="card ai-loading fade-in"><div className="ai-orb" /><div>Running the trained models for {road}…</div></div>}

      {pred && (
        <>
          {pred.warning && <Notice kind="warn">{pred.warning}</Notice>}
          {pred.time_note && <Notice>{pred.time_note}</Notice>}
          <div className="grid g-2-1">
            <Card title={`${pred.road} · ${pred.area}`} icon={<Sparkles size={15} />} sub={`${pred.date} · ${pred.weather} · roadwork ${pred.roadwork}`}
              right={<span className={`badge ${pred.range_status === 'within_dataset' ? '' : 'warn'}`}>{pred.range_status === 'within_dataset' ? 'within dataset period' : 'extrapolated beyond dataset'}</span>}>
              <div className="result-big fade-in">
                <div>
                  <div className="k"><CarFront size={13} />Traffic volume</div>
                  <div className="v accent"><AnimatedNumber value={pred.traffic_volume.value} format={(v) => fmt(v)} /><small>veh/day</small></div>
                  <div className="r">80% range {fmt(pred.traffic_volume.interval_80?.[0])}–{fmt(pred.traffic_volume.interval_80?.[1])}</div>
                </div>
                <div>
                  <div className="k"><Timer size={13} />Average speed</div>
                  <div className="v"><AnimatedNumber value={pred.average_speed.value} format={(v) => fmt(v, 1)} /><small>km/h</small></div>
                  <div className="r">80% range {fmt(pred.average_speed.interval_80?.[0], 1)}–{fmt(pred.average_speed.interval_80?.[1], 1)}</div>
                </div>
                <div>
                  <div className="k"><GaugeIcon size={13} />Congestion level</div>
                  <div className="v" style={{ color: catColor(pred.congestion_category.value) }}><AnimatedNumber value={pred.congestion_level.value} format={(v) => fmt(v, 1)} /><small>/ 100</small></div>
                  <div className="r">80% range {fmt(pred.congestion_level.interval_80?.[0], 1)}–{fmt(pred.congestion_level.interval_80?.[1], 1)}</div>
                </div>
                <div>
                  <div className="k"><Layers size={13} />Capacity used</div>
                  <div className="v"><AnimatedNumber value={pred.capacity_utilization.value} format={(v) => fmt(v, 1)} /><small>%</small></div>
                  <div className="r">80% range {fmt(pred.capacity_utilization.interval_80?.[0], 1)}–{fmt(pred.capacity_utilization.interval_80?.[1], 1)}%</div>
                </div>
              </div>
              <dl className="kv" style={{ marginTop: 14 }}>
                <dt>Volume model</dt><dd>{pred.traffic_volume.model}</dd>
                <dt>Congestion / capacity / speed</dt><dd>{pred.congestion_level.model} · {pred.capacity_utilization.model} · {pred.average_speed.model}</dd>
                <dt>Category model</dt><dd>{pred.congestion_category.model}</dd>
                <dt>Generated</dt><dd>{predAt?.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} (your browser time){metrics.data ? ` · models trained ${metrics.data.trained_at.replace('T', ' ').replace('Z', ' UTC')}` : ''}</dd>
              </dl>
              <div style={{ height: 12 }} />
              <Notice>
                Ranges are the 10th–90th percentile of each model's errors on the held-out 2024 test period when the stages are chained
                (an empirical range, not a guarantee). On that test period the forecast's congestion category matched the actual one
                {e2e ? ` ${(e2e.congestion_category.accuracy * 100).toFixed(1)}%` : ''} of the time; always predicting "High" would score
                {metrics.data ? ` ${(metrics.data.classification.congestion_category.baseline_majority_class.accuracy * 100).toFixed(1)}%` : ''}.
              </Notice>
            </Card>
            <Card title="Congestion category" icon={<GaugeIcon size={15} />} sub={pred.congestion_category.model}>
              <Gauge value={pred.congestion_level.value} label="Predicted congestion" />
              <div style={{ textAlign: 'center', margin: '6px 0 14px' }}><CatBadge c={pred.congestion_category.value} /></div>
              {probs.map(({ c, p }) => (
                <div key={c} style={{ marginBottom: 8 }}>
                  <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}><span className={`cat-${c}`}>{c}</span><span className="mono">{(p * 100).toFixed(1)}%</span></div>
                  <div className="bar"><i style={{ width: `${p * 100}%`, background: catColor(c) }} /></div>
                </div>
              ))}
              <div className="help">Class probabilities from the Random Forest classifier (share of trees voting for each class).</div>
            </Card>
          </div>

          <div className="grid g-2-1">
            <Card title="Prediction vs recent history" icon={<History size={15} />} sub="Last 60 records before the date, and the forecast with its 80% range">
              {hist.loading && <Loading />}
              {history && (
                <div className="chart lg">
                  <ResponsiveContainer>
                    <ComposedChart data={history.series}>
                      <CartesianGrid {...grid} vertical={false} />
                      <XAxis dataKey="date" {...axis} minTickGap={30} />
                      <YAxis {...axis} tickFormatter={compact} />
                      <Tooltip {...tooltip} formatter={(v, n) => [fmt(Number(v)), n]} />
                      <Legend />
                      <ReferenceLine y={history.dowAvg} stroke="#a78bfa" strokeDasharray="4 4" label={{ value: `${history.dowName} avg`, fill: '#a78bfa', fontSize: 11, position: 'insideTopLeft' }} />
                      <Line dataKey="actual" name="Actual volume" stroke="#22d3ee" dot={false} strokeWidth={1.6} isAnimationActive={anim} />
                      <Scatter dataKey="predicted" name="Prediction (80% range)" fill="#f472b6" shape="star" isAnimationActive={anim}>
                        <ErrorBar dataKey="err" direction="y" width={8} stroke="#f472b6" strokeWidth={2} />
                      </Scatter>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card title="Historical patterns" icon={<History size={15} />} sub="Same road, from the dataset">
              {history && (
                <div className="stack" style={{ gap: 10 }}>
                  <Stat label={`Average on ${history.dowName}s`} value={fmt(history.dowAvg)} unit="veh/day" hint={`Avg congestion ${fmt(history.dowCong, 1)}`} />
                  <Stat label={`Average in ${pred.date.slice(5, 7) === '00' ? '' : new Date(pred.date + 'T00:00:00').toLocaleString('en', { month: 'long' })}`} value={fmt(history.monthAvg)} unit="veh/day" />
                  <Stat label="All-time average" value={fmt(history.allAvg)} unit="veh/day" />
                  {history.actualOnDate && <Stat accent label="Actual recorded on this date" value={fmt(history.actualOnDate.traffic_volume)} unit="veh/day"
                    hint={`Congestion ${fmt(history.actualOnDate.congestion_level, 1)} – compare with the prediction (the model may have seen this row during final refit).`} />}
                </div>
              )}
            </Card>
          </div>

          <div className="grid g2">
            <Card title="Input features used" icon={<ListTree size={15} />} sub="Exactly what the volume model received">
              <div className="table-wrap" style={{ maxHeight: 360 }}>
                <table className="tbl">
                  <thead><tr><th>Feature</th><th className="num">Value</th><th>Meaning</th></tr></thead>
                  <tbody>{Object.entries(pred.inputs_used ?? {}).map(([k, v]) => (
                    <tr key={k}><td className="mono">{k}</td><td className="num">{typeof v === 'number' ? fmt(v, Math.abs(v) < 10 ? 3 : 0) : v}</td>
                      <td style={{ whiteSpace: 'normal' }} className="help">{metrics.data?.feature_descriptions?.[k] ?? ''}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              {pred.history_used && <div className="help" style={{ marginTop: 8 }}>History features built from {pred.history_used.records_before_date} earlier records (last: {pred.history_used.last_observation_date}).</div>}
            </Card>
            <Card title="What-if scenario" icon={<FlaskConical size={15} />} sub="Set a volume; stage-2 models predict the effect">
              <div className="field">
                <label htmlFor="wi">Daily traffic volume: <span className="num-tab" style={{ color: 'var(--accent)' }}>{fmt(wiVol)}</span></label>
                <input id="wi" type="range" min={1000} max={75000} step={500} value={wiVol} onChange={(e) => setWiVol(Number(e.target.value))} />
              </div>
              <button className="btn sm" style={{ marginTop: 8 }} onClick={runWhatIf}><Sparkles size={13} />Evaluate scenario</button>
              {wiErr && <div style={{ marginTop: 8 }}><ErrorState message={wiErr} /></div>}
              {wi && (
                <div className="grid g2" style={{ marginTop: 12 }}>
                  <Stat label="Congestion level" value={fmt(wi.congestion_level.value, 1)} hint={<CatBadge c={wi.congestion_category.value} />} />
                  <Stat label="Capacity utilisation" value={fmt(wi.capacity_utilization.value, 1)} unit="%" />
                  <Stat label="Average speed" value={fmt(wi.average_speed.value, 1)} unit="km/h" hint="Speed is weakly predictable (see Model Analytics)" />
                  <Stat label="Model" value={<span style={{ fontSize: 13 }}>{wi.congestion_level.model}</span>} />
                </div>
              )}
              {wi?.warning && <Notice kind="warn">{wi.warning}</Notice>}
            </Card>
          </div>

          {volTask && (
            <Card title="Why this volume?" icon={<BarChart3 size={15} />} sub={`Permutation importance on the test period – ${volTask.selected_model}`}>
              <div className="chart sm">
                <ResponsiveContainer>
                  <BarChart data={(volTask.models[volTask.selected_model].feature_importance ?? []).slice(0, 10)} layout="vertical" margin={{ left: 30 }}>
                    <CartesianGrid {...grid} horizontal={false} />
                    <XAxis type="number" {...axis} tickFormatter={compact} />
                    <YAxis type="category" dataKey="feature" {...axis} width={110} interval={0} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v)), 'MAE increase when shuffled']} />
                    <Bar dataKey="importance" radius={[0, 5, 5, 0]} maxBarSize={16} isAnimationActive={anim}>{(volTask.models[volTask.selected_model].feature_importance ?? []).slice(0, 10).map((f, i) => <Cell key={f.feature} fill={i < 3 ? '#22d3ee' : '#a78bfa'} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </>
      )}
      {!pred && !busy && !err && <EmptyState icon={<BrainCircuit size={20} />} title="No prediction yet">Pick a road, date and conditions, then press <strong>Generate prediction</strong>. Results come from the trained models in the ML service; nothing is precomputed.</EmptyState>}
    </>
  );
}
