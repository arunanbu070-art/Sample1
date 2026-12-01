import { apiClient, getApiBaseUrl } from '../api/client';
import type {
  DashboardData, DatasetInfo, GraphStatus, LocationsResponse, ModelReport, Options, Prediction, RecordsPage,
  RoutePlan, SignalSim,
} from '../api/types';

export type Filters = Partial<Record<'area' | 'road' | 'weather' | 'roadwork' | 'congestion' | 'start' | 'end' | 'q', string>>;

const clean = (f: Filters = {}) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== ''));

export const api = {
  health: () => apiClient.get('/health').then((r) => r.data),
  options: () => apiClient.get<Options>('/dataset/options').then((r) => r.data),
  datasetInfo: () => apiClient.get<DatasetInfo>('/dataset/info').then((r) => r.data),
  records: (f: Filters & { page?: number; page_size?: number; sort?: string; order?: string }) =>
    apiClient.get<RecordsPage>('/dataset/records', { params: clean(f as Filters) }).then((r) => r.data),
  distribution: (column: string, f: Filters = {}) =>
    apiClient.get<{ column: string; label: string; count: number; bins: { from: number; to: number; count: number }[] }>(
      '/dataset/distribution', { params: { column, ...clean(f) } }).then((r) => r.data),
  downloadUrl: (f: Filters) => `${getApiBaseUrl()}/dataset/download?${new URLSearchParams(clean(f) as Record<string, string>)}`,
  dashboard: (f: Filters = {}) => apiClient.get<DashboardData>('/analytics/dashboard', { params: clean(f) }).then((r) => r.data),
  congestion: (f: Filters = {}) => apiClient.get('/analytics/congestion', { params: clean(f) }).then((r) => r.data),
  trends: (granularity: string, f: Filters = {}) =>
    apiClient.get('/analytics/trends', { params: { granularity, ...clean(f) } }).then((r) => r.data),
  locations: () => apiClient.get<LocationsResponse>('/locations').then((r) => r.data),
  roadHistory: (road: string) =>
    apiClient.get(`/locations/roads/${encodeURIComponent(road)}/history`).then((r) => r.data),
  predict: (body: { road: string; date: string; weather: string; roadwork: string; area?: string; time?: string }) =>
    apiClient.post<Prediction>('/predict', body).then((r) => r.data),
  whatIf: (body: { road: string; date: string; traffic_volume: number; weather: string; roadwork: string }) =>
    apiClient.post<Prediction>('/predict/what-if', body).then((r) => r.data),
  modelMetrics: () => apiClient.get<ModelReport>('/model/metrics').then((r) => r.data),
  modelInfo: () => apiClient.get('/model/info').then((r) => r.data),
  train: () => apiClient.post('/model/train').then((r) => r.data),
  graph: () => apiClient.get<GraphStatus>('/traffic/graph').then((r) => r.data),
  optimize: (body: { start: string; end: string; date: string; strategy: string; weather: string; time?: string; alternatives?: number }) =>
    apiClient.post<RoutePlan>('/traffic/routes/optimize', body).then((r) => r.data),
  compare: (body: { start: string; end: string; date: string; weather: string }) =>
    apiClient.post<RoutePlan>('/traffic/routes/compare', body).then((r) => r.data),
  simulateSignals: (body: Record<string, unknown>) => apiClient.post<SignalSim>('/signals/simulate', body).then((r) => r.data),
};
