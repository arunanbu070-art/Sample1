/** Shared Recharts styling. Colours are CSS variables so charts follow the light/dark theme. */
export const axis = {
  stroke: 'var(--chart-axis)',
  tick: { fill: 'var(--text-3)', fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

export const grid = { stroke: 'var(--chart-grid)', strokeDasharray: '3 4' } as const;

export const tooltip = {
  contentStyle: {
    background: 'var(--surface-pop)', border: '1px solid var(--border-strong)', borderRadius: 10,
    boxShadow: 'var(--shadow-pop)', fontSize: 12, color: 'var(--text)', padding: '8px 10px',
  },
  labelStyle: { color: 'var(--text)', fontWeight: 600, marginBottom: 4 },
  itemStyle: { color: 'var(--text-2)', padding: 0 },
  cursor: { fill: 'var(--chart-cursor)', stroke: 'var(--border-strong)' },
} as const;
