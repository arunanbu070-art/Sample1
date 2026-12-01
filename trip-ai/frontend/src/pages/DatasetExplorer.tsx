import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDown, ArrowUp, BarChart2, ChevronLeft, ChevronRight, Database, Download, FileText, Sigma, Table2 } from 'lucide-react';
import { api, type Filters } from '../services/tripApi';
import { useApi } from '../hooks/useApi';
import { Card, CatBadge, ErrorState, Loading, Stat } from '../components/ui';
import { FilterBar } from '../components/FilterBar';
import { axis, grid, tooltip } from '../lib/chart';
import { compact, fmt } from '../lib/format';

const COLS: { key: string; label: string; num?: boolean; d?: number }[] = [
  { key: 'date', label: 'Date' }, { key: 'area', label: 'Area' }, { key: 'road', label: 'Road / Intersection' },
  { key: 'traffic_volume', label: 'Volume', num: true }, { key: 'average_speed', label: 'Speed', num: true, d: 1 },
  { key: 'travel_time_index', label: 'TTI', num: true, d: 2 }, { key: 'congestion_level', label: 'Congestion', num: true, d: 1 },
  { key: 'capacity_utilization', label: 'Capacity %', num: true, d: 1 }, { key: 'incident_reports', label: 'Incidents', num: true },
  { key: 'environmental_impact', label: 'Env. impact', num: true, d: 1 }, { key: 'public_transport_usage', label: 'Public transport %', num: true, d: 1 },
  { key: 'signal_compliance', label: 'Signal compliance %', num: true, d: 1 }, { key: 'parking_usage', label: 'Parking %', num: true, d: 1 },
  { key: 'pedestrian_cyclist_count', label: 'Ped./cyclists', num: true }, { key: 'weather', label: 'Weather' }, { key: 'roadwork', label: 'Roadwork' },
  { key: 'congestion_category', label: 'Category' },
];
const DIST_COLS = ['traffic_volume', 'average_speed', 'congestion_level', 'capacity_utilization', 'incident_reports', 'travel_time_index', 'public_transport_usage', 'parking_usage', 'pedestrian_cyclist_count', 'signal_compliance', 'environmental_impact'];

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export default function DatasetExplorer() {
  const opts = useApi(() => api.options(), []);
  const info = useApi(() => api.datasetInfo(), []);
  const [filters, setFilters] = useState<Filters>({});
  const f = useDebounced(filters);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const [sort, setSort] = useState('date');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [distCol, setDistCol] = useState('traffic_volume');
  const recs = useApi(() => api.records({ ...f, page, page_size: size, sort, order }), [JSON.stringify(f), page, size, sort, order]);
  const dist = useApi(() => api.distribution(distCol, f), [distCol, JSON.stringify(f)]);
  const toggleSort = (k: string) => { if (sort === k) setOrder(order === 'asc' ? 'desc' : 'asc'); else { setSort(k); setOrder('desc'); } };
  const numeric = info.data?.columns.filter((c) => c.mean !== undefined) ?? [];

  return (
    <>
      {info.error && <ErrorState message={info.error} onRetry={info.reload} />}
      {info.data && (
        <div className="grid g4">
          <Stat icon={<Table2 size={13} />} label="Total rows" value={fmt(info.data.rows)} accent />
          <Stat icon={<FileText size={13} />} label="Columns" value={info.data.original_columns} hint={`+ ${info.data.total_columns_with_derived - info.data.original_columns} derived features`} />
          <Stat icon={<Database size={13} />} label="Date range" value={<span style={{ fontSize: 16 }}>{info.data.date_range[0]} → {info.data.date_range[1]}</span>} hint={`${fmt(info.data.unique_dates)} distinct days`} />
          <Stat icon={<Sigma size={13} />} label="Missing values" value={fmt(info.data.columns.reduce((a, c) => a + c.missing, 0))} hint={`Source: ${info.data.source.file ?? '—'} (${info.data.source.detected_format ?? '?'})`} />
        </div>
      )}
      <FilterBar options={opts.data} value={filters} onChange={(v) => { setFilters(v); setPage(1); }} show={['q', 'area', 'road', 'weather', 'roadwork', 'congestion', 'dates']} />
      <Card title="Records" icon={<Table2 size={15} />} sub={recs.data ? `${fmt(recs.data.total)} matching rows` : ''}
        right={<>
          <select className="input" style={{ width: 'auto', minHeight: 32, padding: '4px 30px 4px 10px' }} value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }} aria-label="Rows per page">
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
          </select>
          <a className="btn sm primary" href={api.downloadUrl(f)} download><Download size={13} />Download filtered CSV</a>
        </>}>
        {recs.error && <ErrorState message={recs.error} onRetry={recs.reload} />}
        <div className="table-wrap" style={{ maxHeight: 560, opacity: recs.loading ? 0.6 : 1 }}>
          <table className="tbl">
            <thead><tr>{COLS.map((c) => (
              <th key={c.key} className={`sortable ${c.num ? 'num' : ''}`} onClick={() => toggleSort(c.key)}>
                {c.label}{sort === c.key && (order === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
              </th>))}</tr></thead>
            <tbody>
              {recs.data?.records.map((r, i) => (
                <tr key={i}>{COLS.map((c) => (
                  <td key={c.key} className={c.num ? 'num' : ''} style={c.key === 'road' ? { color: 'var(--text)' } : undefined}>
                    {c.key === 'congestion_category' ? <CatBadge c={r[c.key] as string} /> : c.num ? fmt(r[c.key] as number, c.d ?? 0) : String(r[c.key] ?? '—')}
                  </td>))}</tr>
              ))}
              {recs.data && recs.data.records.length === 0 && <tr><td colSpan={COLS.length} className="empty">No records match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        {recs.loading && !recs.data && <Loading />}
        {recs.data && (
          <div className="pager">
            <span className="help">Page {recs.data.page} of {fmt(recs.data.pages)}</span>
            <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} />Prev</button>
            <button className="btn sm" disabled={page >= recs.data.pages} onClick={() => setPage(page + 1)}>Next<ChevronRight size={14} /></button>
          </div>
        )}
      </Card>

      <div className="grid g2">
        <Card title="Distribution" icon={<BarChart2 size={15} />} sub={dist.data ? `${fmt(dist.data.count)} values (filtered)` : ''}
          right={<select className="input" style={{ width: 'auto', minHeight: 32, padding: '4px 30px 4px 10px' }} value={distCol} onChange={(e) => setDistCol(e.target.value)} aria-label="Column">
            {DIST_COLS.map((c) => <option key={c} value={c}>{COLS.find((x) => x.key === c)?.label ?? c}</option>)}
          </select>}>
          {dist.error && <ErrorState message={dist.error} />}
          <div className="chart">
            <ResponsiveContainer>
              <BarChart data={(dist.data?.bins ?? []).map((b) => ({ ...b, mid: (b.from + b.to) / 2 }))}>
                <CartesianGrid {...grid} vertical={false} />
                <XAxis dataKey="mid" {...axis} tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? compact(v) : v.toFixed(1))} />
                <YAxis {...axis} />
                <Tooltip {...tooltip} labelFormatter={(_l, p) => { const b = p?.[0]?.payload; return b ? `${fmt(b.from, 2)} – ${fmt(b.to, 2)}` : ''; }} formatter={(v) => [fmt(Number(v)), 'Records']} />
                <Bar dataKey="count" fill="#22d3ee" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Summary statistics" icon={<Sigma size={15} />} sub="Whole dataset">
          <div className="table-wrap" style={{ maxHeight: 330 }}>
            <table className="tbl">
              <thead><tr><th>Column</th><th className="num">Min</th><th className="num">Mean</th><th className="num">Median</th><th className="num">Max</th><th className="num">Std</th></tr></thead>
              <tbody>{numeric.map((c) => (
                <tr key={c.name}><td>{c.label}</td><td className="num">{fmt(c.min, 2)}</td><td className="num">{fmt(c.mean, 2)}</td><td className="num">{fmt(c.median, 2)}</td><td className="num">{fmt(c.max, 2)}</td><td className="num">{fmt(c.std, 2)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
      </div>

      {info.data && (
        <div className="grid g-3-2">
          <Card title="Columns and missing values" icon={<Database size={15} />} sub={info.data.source.description}>
            <div className="table-wrap" style={{ maxHeight: 420 }}>
              <table className="tbl">
                <thead><tr><th>Column</th><th>Type</th><th className="num">Missing</th><th className="num">Unique</th><th>Origin</th></tr></thead>
                <tbody>{info.data.columns.map((c) => (
                  <tr key={c.name}><td>{c.label}<div className="help mono">{c.name}</div></td><td className="mono">{c.dtype}</td><td className="num" style={{ color: c.missing ? 'var(--warning)' : undefined }}>{c.missing}{c.missing ? ` (${((c.missing / info.data!.rows) * 100).toFixed(1)}%)` : ''}</td><td className="num">{fmt(c.unique)}</td>
                    <td>{c.derived ? <span className="badge info">derived</span> : <span className="badge muted">original</span>}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
          <Card title="Data preparation log" icon={<FileText size={15} />} sub="From the pipeline's quality report">
            <ul className="prose" style={{ margin: 0, paddingLeft: 18 }}>
              <li>File format detected by content: <strong>{info.data.source.detected_format}</strong> (the file name is not trusted).</li>
              {(info.data.quality_report.observations ?? []).map((o) => <li key={o}>{o}</li>)}
              {info.data.quality_report.cleaning && (() => {
                const c = info.data.quality_report.cleaning as Record<string, unknown>;
                return <>
                  <li>Exact duplicate rows removed: {String(c.exact_duplicates_removed)}</li>
                  <li>Unparseable dates dropped: {String(c.unparseable_dates_dropped)}</li>
                  <li>Outliers are flagged with the 1.5×IQR rule but kept: {Object.entries((c.outliers_iqr_flagged_not_removed ?? {}) as Record<string, { count: number }>).map(([k, v]) => `${k} ${v.count}`).join(', ')}</li>
                </>;
              })()}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}
