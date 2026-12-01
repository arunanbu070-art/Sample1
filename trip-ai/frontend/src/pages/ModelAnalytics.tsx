import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ErrorBar, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { BarChart3, BrainCircuit, CheckCircle2, Database, FlaskConical, GitCompare, Grid2x2, RefreshCw, Sigma } from 'lucide-react';
import { api } from '../services/tripApi';
import { errorMessage } from '../api/client';
import { useApi } from '../hooks/useApi';
import type { ModelReport, RegTask } from '../api/types';
import { Card, ErrorState, Loading, Notice, Seg, Stat } from '../components/ui';
import { axis, grid, tooltip } from '../lib/chart';
import { compact, fmt } from '../lib/format';

const TASK_ORDER = ['volume_forecast', 'congestion_level', 'capacity_utilization', 'average_speed'];

function ConfusionMatrix({ labels, m }: { labels: string[]; m: number[][] }) {
  const max = Math.max(...m.flat(), 1);
  const rowsum = m.map((r) => r.reduce((a, b) => a + b, 0));
  return (
    <div className="cm" style={{ gridTemplateColumns: `90px repeat(${labels.length}, 1fr)` }}>
      <div className="h">actual ↓ / pred →</div>
      {labels.map((l) => <div key={l} className="h">{l}</div>)}
      {m.map((row, i) => [
        <div key={`h${i}`} className="h">{labels[i]}</div>,
        ...row.map((v, j) => (
          <div key={`${i}-${j}`} className="c" style={{ background: i === j ? `rgba(52,211,153,${0.12 + 0.6 * v / max})` : `rgba(248,113,113,${0.05 + 0.5 * v / max})` }}>
            <div style={{ fontWeight: 700 }}>{v}</div><div style={{ fontSize: 10, color: 'var(--text-2)' }}>{rowsum[i] ? ((v / rowsum[i]) * 100).toFixed(0) : 0}%</div>
          </div>
        )),
      ])}
    </div>
  );
}

function TaskPanel({ task, report }: { task: RegTask; report: ModelReport }) {
  const [model, setModel] = useState(task.selected_model);
  const m = task.models[model];
  const names = Object.keys(task.models);
  const cmp = [
    ...names.map((n) => ({ name: n, ...task.models[n] })),
    { name: 'Baseline: road mean', ...task.baseline_road_mean },
  ];
  const fi = task.models[task.selected_model].feature_importance ?? [];
  const lo = Math.min(...m.actual_vs_predicted.map((p) => Math.min(p.actual, p.predicted)));
  const hi = Math.max(...m.actual_vs_predicted.map((p) => Math.max(p.actual, p.predicted)));
  const dec = task.unit === 'vehicles/day' ? 0 : 2;
  return (
    <>
      <div className="grid g4">
        <Stat label="MAE (test)" value={fmt(m.mae, dec)} unit={task.unit} accent hint={`Train MAE ${fmt(m.train.mae, dec)}`} />
        <Stat label="RMSE (test)" value={fmt(m.rmse, dec)} unit={task.unit} hint={`Train RMSE ${fmt(m.train.rmse, dec)}`} />
        <Stat label="R² (test)" value={fmt(m.r2, 3)} hint={`Train R² ${fmt(m.train.r2, 3)}`} />
        <Stat label="Validation RMSE (selection)" value={fmt(task.validation_rmse[model], dec)} hint={model === task.selected_model ? 'Selected model' : `Selected: ${task.selected_model}`} />
      </div>
      <div className="grid g2">
        <Card title="Model comparison" icon={<GitCompare size={15} />} sub="Test-period metrics (lower MAE/RMSE is better)"
          right={<Seg value={model} onChange={setModel} options={names.map((n) => ({ value: n, label: n.replace(' Regressor', '') }))} />}>
          <div className="table-wrap" style={{ marginBottom: 12 }}>
            <table className="tbl">
              <thead><tr><th>Model</th><th className="num">MAE</th><th className="num">RMSE</th><th className="num">R²</th></tr></thead>
              <tbody>{cmp.map((r) => (
                <tr key={r.name} style={{ background: r.name === task.selected_model ? 'rgba(34,211,238,.06)' : undefined }}>
                  <td>{r.name}{r.name === task.selected_model && <span className="badge" style={{ marginLeft: 6 }}>selected</span>}</td>
                  <td className="num">{fmt(r.mae, dec)}</td><td className="num">{fmt(r.rmse, dec)}</td><td className="num">{fmt(r.r2, 3)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="chart sm">
            <ResponsiveContainer>
              <BarChart data={cmp}>
                <CartesianGrid {...grid} vertical={false} />
                <XAxis dataKey="name" {...axis} tickFormatter={(s: string) => s.replace(' Regressor', '').replace('Baseline: ', '')} />
                <YAxis {...axis} domain={[Math.min(0, ...cmp.map((c) => c.r2)), 1]} />
                <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v), 3), 'R²']} />
                <ReferenceLine y={0} stroke="var(--text-3)" />
                <Bar dataKey="r2" name="R²" radius={[6, 6, 0, 0]}>{cmp.map((c, i) => <Cell key={c.name} fill={c.name.startsWith('Baseline') ? '#8391a7' : ['#22d3ee', '#a78bfa'][i % 2]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Actual vs predicted" icon={<Sigma size={15} />} sub={`${m.actual_vs_predicted.length} sampled test rows · ${model}`}>
          <div className="chart lg">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 10, right: 10 }}>
                <CartesianGrid {...grid} />
                <XAxis type="number" dataKey="actual" name="Actual" {...axis} domain={[lo, hi]} tickFormatter={compact} />
                <YAxis type="number" dataKey="predicted" name="Predicted" {...axis} domain={[lo, hi]} tickFormatter={compact} />
                <ZAxis range={[18, 18]} />
                <Tooltip {...tooltip} formatter={(v) => fmt(Number(v), dec)} />
                <ReferenceLine segment={[{ x: lo, y: lo }, { x: hi, y: hi }]} stroke="#fbbf24" strokeDasharray="5 4" />
                <Scatter data={m.actual_vs_predicted} fill="#22d3ee" fillOpacity={0.55} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="help">Dashed line = perfect prediction.</div>
        </Card>
      </div>
      {fi.length > 0 && (
        <Card title="Feature importance" icon={<BarChart3 size={15} />} sub={`Permutation importance on the test period · ${task.selected_model} · increase in MAE when a feature is shuffled`}>
          <div className="chart" style={{ height: Math.max(240, fi.length * 24) }}>
            <ResponsiveContainer>
              <BarChart data={fi} layout="vertical" margin={{ left: 40 }}>
                <CartesianGrid {...grid} horizontal={false} />
                <XAxis type="number" {...axis} tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? compact(v) : v.toFixed(2))} />
                <YAxis type="category" dataKey="feature" {...axis} width={120} interval={0} />
                <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v), 3), 'Importance']} labelFormatter={(l) => `${l}: ${report.feature_descriptions[l as string] ?? ''}`} />
                <Bar dataKey="importance" fill="#22d3ee" radius={[0, 6, 6, 0]}><ErrorBar dataKey="std" width={4} stroke="#8391a7" direction="x" /></Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </>
  );
}

export default function ModelAnalytics() {
  const { data, loading, error, reload } = useApi(() => api.modelMetrics(), []);
  const [task, setTask] = useState('volume_forecast');
  const [trainMsg, setTrainMsg] = useState<string | null>(null);
  if (loading) return <Loading label="Loading evaluation report…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  const clf = data.classification.congestion_category;
  const e2e = data.end_to_end_forecast;
  const retrain = async () => {
    setTrainMsg('Starting training…');
    try { await api.train(); setTrainMsg('Training started on the ML service. It takes about a minute; reload this page afterwards.'); }
    catch (e) { setTrainMsg(errorMessage(e)); }
  };
  return (
    <>
      <div className="hero fade-in">
        <span className="eyebrow"><CheckCircle2 size={12} />Measured, not claimed · trained {data.trained_at.replace('T', ' ').replace('Z', ' UTC')}</span>
        <h2 style={{ marginTop: 8 }}>How well do TRIP.AI's models work?</h2>
        <p>Chronological evaluation: models were trained on {data.split.train_date_range[0]} → {data.split.train_date_range[1]} and tested on
          the unseen period {data.split.test_date_range[0]} → {data.split.test_date_range[1]}. Model choice used a validation window inside the training period only.</p>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn sm" onClick={retrain}><RefreshCw size={13} />Retrain models</button>
          <span className="help">All numbers come from ml_service/train_model.py.</span>
          {trainMsg && <span className="help">{trainMsg}</span>}
        </div>
      </div>
      <div className="grid g4">
        <Stat icon={<Database size={13} />} label="Dataset rows" value={fmt(data.dataset_rows)} hint={`${data.rows_dropped_no_history} first-records dropped (no history)`} />
        <Stat icon={<Database size={13} />} label="Training rows" value={fmt(data.split.train_rows)} hint={`incl. ${fmt(data.split.validation_rows_within_train)} validation rows`} accent />
        <Stat icon={<Database size={13} />} label="Test rows" value={fmt(data.split.test_rows)} hint={`from ${data.split.test_cutoff_date}`} />
        <Stat icon={<FlaskConical size={13} />} label="Training time" value={fmt(data.training_seconds, 1)} unit="s" />
      </div>
      <Card title="Model performance summary" icon={<CheckCircle2 size={15} />} sub="Held-out test period · every value read from evaluation_report.json">
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Stage</th><th>Task</th><th>Selected model</th><th className="num">MAE</th><th className="num">RMSE</th><th className="num">R²</th><th className="num">Baseline R²</th><th>Verdict</th></tr></thead>
            <tbody>
              {TASK_ORDER.filter((k) => data.regression[k]).map((k) => {
                const t = data.regression[k];
                const m = t.models[t.selected_model];
                const d = t.unit === 'vehicles/day' ? 0 : 2;
                const beats = m.r2 - t.baseline_road_mean.r2 > 0.02;
                return (
                  <tr key={k} className="clickable" onClick={() => setTask(k)}>
                    <td><span className="badge muted">{t.stage}</span></td><td><strong>{t.title}</strong><div className="help">{t.unit}</div></td><td>{t.selected_model}</td>
                    <td className="num">{fmt(m.mae, d)}</td><td className="num">{fmt(m.rmse, d)}</td><td className="num">{fmt(m.r2, 3)}</td><td className="num">{fmt(t.baseline_road_mean.r2, 3)}</td>
                    <td>{beats ? <span className="badge cat-Low" style={{ color: 'var(--success)' }}>beats road-mean baseline</span> : <span className="badge warn">no better than baseline</span>}</td>
                  </tr>
                );
              })}
              <tr className="clickable" onClick={() => setTask('clf')}>
                <td><span className="badge muted">2</span></td><td><strong>Congestion category</strong><div className="help">classification</div></td><td>{clf.model}</td>
                <td colSpan={2} className="num">accuracy {(clf.accuracy * 100).toFixed(1)}% · F1 {(clf.f1_macro * 100).toFixed(1)}%</td><td className="num">—</td>
                <td className="num">{(clf.baseline_majority_class.accuracy * 100).toFixed(1)}% acc.</td>
                <td>{clf.accuracy - clf.baseline_majority_class.accuracy > 0.02 ? <span className="badge cat-Low" style={{ color: 'var(--success)' }}>beats majority baseline</span> : <span className="badge warn">no better than baseline</span>}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="help" style={{ marginTop: 8 }}>Baseline = each road's historical mean (regression) or always predicting the most common class (classification). Click a row for details.</div>
      </Card>

      <Notice>
        <strong>Honest reading of the results.</strong> Forecasting a future day's volume from calendar, weather and history barely beats simply using each road's
        historical mean (R² {fmt(data.regression.volume_forecast.models[data.regression.volume_forecast.selected_model].r2, 2)} vs {fmt(data.regression.volume_forecast.baseline_road_mean.r2, 2)}):
        day-to-day variation in this dataset is mostly unexplained. Given a day's volume, however, congestion and capacity utilisation are highly predictable
        (R² {fmt(data.regression.congestion_level.models[data.regression.congestion_level.selected_model].r2, 2)} and {fmt(data.regression.capacity_utilization.models[data.regression.capacity_utilization.selected_model].r2, 2)}).
        Average speed is hard to predict either way. Chained end-to-end, the forecast's congestion category is {(e2e.congestion_category.accuracy * 100).toFixed(1)}% accurate, the same as always guessing "High".
      </Notice>

      <div className="tabs">
        {TASK_ORDER.filter((k) => data.regression[k]).map((k) => (
          <button key={k} className={task === k ? 'on' : ''} onClick={() => setTask(k)}><BrainCircuit size={14} />{data.regression[k].title}<span className="badge muted">stage {data.regression[k].stage}</span></button>
        ))}
        <button className={task === 'clf' ? 'on' : ''} onClick={() => setTask('clf')}><Grid2x2 size={14} />Congestion classifier<span className="badge muted">stage 2</span></button>
        <button className={task === 'e2e' ? 'on' : ''} onClick={() => setTask('e2e')}><GitCompare size={14} />End-to-end</button>
      </div>

      {data.regression[task] && <TaskPanel key={task} task={data.regression[task]} report={data} />}

      {task === 'clf' && (
        <>
          <div className="grid g4">
            <Stat label="Accuracy" value={`${(clf.accuracy * 100).toFixed(1)}%`} accent hint={`Majority baseline ${(clf.baseline_majority_class.accuracy * 100).toFixed(1)}%`} />
            <Stat label="Precision (macro)" value={`${(clf.precision_macro * 100).toFixed(1)}%`} />
            <Stat label="Recall (macro)" value={`${(clf.recall_macro * 100).toFixed(1)}%`} />
            <Stat label="F1 (macro)" value={`${(clf.f1_macro * 100).toFixed(1)}%`} hint={`Baseline F1 ${(clf.baseline_majority_class.f1_macro * 100).toFixed(1)}% · weighted F1 ${(clf.f1_weighted * 100).toFixed(1)}%`} />
          </div>
          <div className="grid g2">
            <Card title="Confusion matrix" icon={<Grid2x2 size={15} />} sub={`${clf.model} · given actual volume · ${clf.rule}`}>
              <ConfusionMatrix labels={clf.labels} m={clf.confusion_matrix} />
              <div className="table-wrap" style={{ marginTop: 14 }}>
                <table className="tbl">
                  <thead><tr><th>Class</th><th className="num">Precision</th><th className="num">Recall</th><th className="num">F1</th><th className="num">Support</th></tr></thead>
                  <tbody>{clf.labels.map((l) => (
                    <tr key={l}><td className={`cat-${l}`}>{l}</td><td className="num">{(clf.per_class[l].precision * 100).toFixed(1)}%</td><td className="num">{(clf.per_class[l].recall * 100).toFixed(1)}%</td><td className="num">{(clf.per_class[l].f1 * 100).toFixed(1)}%</td><td className="num">{clf.per_class[l].support}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
            <Card title="Classifier feature importance" icon={<BarChart3 size={15} />} sub="Drop in macro-F1 when a feature is shuffled">
              <div className="chart lg">
                <ResponsiveContainer>
                  <BarChart data={clf.feature_importance} layout="vertical" margin={{ left: 30 }}>
                    <CartesianGrid {...grid} horizontal={false} />
                    <XAxis type="number" {...axis} />
                    <YAxis type="category" dataKey="feature" {...axis} width={110} />
                    <Tooltip {...tooltip} formatter={(v) => [fmt(Number(v), 3), 'Importance']} />
                    <Bar dataKey="importance" fill="#a78bfa" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </>
      )}

      {task === 'e2e' && (
        <div className="grid g2">
          <Card title="Chained forecast accuracy" icon={<GitCompare size={15} />} sub={e2e.description}>
            <div className="grid g2" style={{ marginBottom: 12 }}>
              <Stat label="Category accuracy" value={`${(e2e.congestion_category.accuracy * 100).toFixed(1)}%`} accent hint={`Macro F1 ${(e2e.congestion_category.f1_macro * 100).toFixed(1)}%`} />
              <Stat label="Congestion level MAE" value={fmt(e2e.congestion_level.mae, 2)} hint={`R² ${fmt(e2e.congestion_level.r2, 3)}`} />
              <Stat label="Capacity utilisation MAE" value={fmt(e2e.capacity_utilization.mae, 2)} unit="%" hint={`R² ${fmt(e2e.capacity_utilization.r2, 3)}`} />
              <Stat label="Average speed MAE" value={fmt(e2e.average_speed.mae, 2)} unit="km/h" hint={`R² ${fmt(e2e.average_speed.r2, 3)}`} />
            </div>
          </Card>
          <Card title="Chained confusion matrix" icon={<Grid2x2 size={15} />}>
            <ConfusionMatrix labels={clf.labels} m={e2e.congestion_category.confusion_matrix} />
          </Card>
        </div>
      )}

      <div className="grid g2">
        <Card title="Features used" icon={<Database size={15} />}>
          <div className="table-wrap" style={{ maxHeight: 320 }}>
            <table className="tbl"><thead><tr><th>Feature</th><th>Description</th></tr></thead>
              <tbody>{Object.entries(data.feature_descriptions).map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td style={{ whiteSpace: 'normal' }}>{v}</td></tr>)}</tbody></table>
          </div>
        </Card>
        <Card title="Columns excluded to avoid leakage" icon={<FlaskConical size={15} />}>
          <dl className="kv">{Object.entries(data.excluded_columns).map(([k, v]) => [<dt key={k} style={{ maxWidth: 240, whiteSpace: 'normal' }}>{k}</dt>, <dd key={k + 'v'} style={{ fontFamily: 'var(--sans)', color: 'var(--text-2)' }}>{v}</dd>])}</dl>
          <p className="help" style={{ marginTop: 12 }}>{data.deployment_note} No LSTM is trained: the data is daily with gaps and weak autocorrelation (see ml_service/model/weights/LSTM_NOTES.md).</p>
        </Card>
      </div>
    </>
  );
}
