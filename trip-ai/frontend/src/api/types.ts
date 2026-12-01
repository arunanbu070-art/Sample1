export type Category = 'Low' | 'Moderate' | 'High';

export interface Overview {
  records: number; areas: number; roads: number; date_range: [string, string]; days: number;
  avg_traffic_volume: number; avg_speed: number; avg_congestion: number; avg_capacity_utilization: number;
  avg_travel_time_index: number; total_incidents: number; roadwork_days: number;
  congestion_distribution: Record<Category, number>;
}

export interface AggRow {
  traffic_volume: number; average_speed: number; congestion_level: number; capacity_utilization: number;
  travel_time_index: number; incident_reports: number; records: number;
  [k: string]: unknown;
}

export interface LocationRow extends AggRow {
  area: string; road?: string; category_by_mean: Category; share: Record<Category, number>;
}

export interface Peaks {
  note: string;
  busiest_days: { date: string; mean_volume: number; total_volume: number; roads_reporting: number; mean_congestion: number }[];
  highest_road_days: { date: string; area: string; road: string; traffic_volume: number; congestion_level: number }[];
  peak_weekday: string; quietest_weekday: string; peak_month: string; quietest_month: string;
}

export interface DashboardData {
  overview: Overview;
  monthly: (AggRow & { period: string; total_volume: number })[];
  weekly: (AggRow & { period: string; total_volume: number })[];
  by_area: LocationRow[]; by_road: LocationRow[];
  by_day_of_week: (AggRow & { label: string })[]; by_month: (AggRow & { label: string })[];
  by_weather: (AggRow & { weather: string; high_share: number })[];
  by_roadwork: (AggRow & { roadwork: string; high_share: number })[];
  peaks: Peaks;
}

export interface Options {
  areas: string[]; roads: { road: string; area: string }[]; weather: string[]; roadwork: string[];
  congestion_categories: Category[]; date_range: [string, string];
}

export interface MapLocation extends LocationRow {
  id: string; road: string; lat: number | null; lon: number | null;
  geocode: { query: string; osm: string; display_name: string } | null;
}
export interface LocationsResponse {
  roads: MapLocation[];
  areas: (LocationRow & { lat: number | null; lon: number | null })[];
  coordinates: { source: string; precision: string; geocoded_at: string; license: string; available: boolean };
}

export interface ValueWithInterval { value: number; unit: string; model: string; interval_80?: [number, number] }
export interface Prediction {
  area: string; road: string; date: string; weather: string; roadwork: string;
  range_status: 'within_dataset' | 'beyond_dataset'; warning?: string; time_note?: string;
  traffic_volume: ValueWithInterval; congestion_level: ValueWithInterval; capacity_utilization: ValueWithInterval;
  average_speed: ValueWithInterval;
  congestion_category: { value: Category; model: string; probabilities: Record<Category, number> };
  history_used?: { last_observation_date: string; records_before_date: number };
  inputs_used?: Record<string, number | string>;
}

export interface RouteSegment {
  road: string; highway: string; distance_km: number; est_minutes: number; est_speed_kmh: number;
  est_congestion: number; congestion_category: Category; near_dataset_location: boolean;
}
export interface RouteResult {
  strategy: string; label: string; distance_km: number; est_duration_min: number; est_avg_speed_kmh: number;
  est_avg_congestion: number; congestion_category: Category; share_near_dataset_locations: number;
  connector_length_m: number; approximate_link_length_m?: number; segments: RouteSegment[]; road_sequence: string[];
  dataset_locations_on_route: { road: string; area: string }[]; geometry: [number, number][];
  alternative_of?: string;
}
export interface RoutePlan {
  start: { road: string; area: string; lat: number; lon: number; snap_distance_m: number };
  end: { road: string; area: string; lat: number; lon: number; snap_distance_m: number };
  date: string; weather: string; straight_line_km: number; routes: RouteResult[]; alternatives: RouteResult[];
  conditions_source: 'ml_prediction' | 'historical_weekday_mean';
  location_conditions: { road: string; area: string; lat: number; lon: number; speed: number; congestion: number; category: Category; volume: number }[];
  method: Record<string, string>; time_note?: string;
}
export interface GraphStatus {
  available: boolean; reason?: string; nodes?: number; edges?: number;
  stats?: Record<string, number>; meta?: Record<string, string | number>;
  locations?: { road: string; area: string; lat: number; lon: number; snap_distance_m: number; routable: boolean }[];
}

export interface RegMetrics { mae: number; rmse: number; r2: number }
export interface RegModel extends RegMetrics {
  train: RegMetrics; residual_quantiles: { p10: number; p90: number };
  actual_vs_predicted: { date: string; road: string; actual: number; predicted: number }[];
  feature_importance?: { feature: string; importance: number; std: number; description: string }[];
}
export interface RegTask {
  stage: number; title: string; target: string; unit: string; features: string[];
  validation_rmse: Record<string, number>; selected_model: string; baseline_road_mean: RegMetrics;
  models: Record<string, RegModel>;
}
export interface ClfTask {
  stage: number; title: string; model: string; rule: string; labels: Category[]; features: string[];
  accuracy: number; precision_macro: number; recall_macro: number; f1_macro: number; f1_weighted: number;
  per_class: Record<Category, { precision: number; recall: number; f1: number; support: number }>;
  confusion_matrix: number[][];
  baseline_majority_class: { label: string; accuracy: number; f1_macro: number };
  feature_importance: { feature: string; importance: number; std: number; description: string }[];
}
export interface ModelReport {
  trained_at: string; dataset_rows: number; modelling_rows: number; rows_dropped_no_history: number;
  split: { method: string; test_cutoff_date: string; validation_cutoff_date: string; train_rows: number;
    validation_rows_within_train: number; test_rows: number; train_date_range: [string, string]; test_date_range: [string, string] };
  feature_descriptions: Record<string, string>; excluded_columns: Record<string, string>;
  regression: Record<string, RegTask>; classification: Record<string, ClfTask>;
  end_to_end_forecast: {
    description: string;
    congestion_category: { accuracy: number; f1_macro: number; confusion_matrix: number[][] };
    congestion_level: RegMetrics; capacity_utilization: RegMetrics; average_speed: RegMetrics;
  };
  deployment_note: string; training_seconds: number;
}

export interface DatasetInfo {
  source: { file: string | null; description: string; detected_format: string };
  rows: number; original_columns: number; total_columns_with_derived: number; date_range: [string, string];
  unique_dates: number;
  columns: { name: string; label: string; dtype: string; derived: boolean; missing: number; unique: number;
    min?: number; max?: number; mean?: number; median?: number; std?: number }[];
  quality_report: Record<string, unknown> & { observations?: string[]; cleaning?: Record<string, unknown> };
}
export type DataRecord = Record<string, string | number | null>;
export interface RecordsPage { total: number; page: number; page_size: number; pages: number; records: DataRecord[] }

export interface SignalSim {
  simulation_only: boolean; disclaimer: string; location: { road: string; area: string };
  daily_volume: number; volume_source: string; congestion: { level: number; category: Category } | null;
  assumptions: Record<string, unknown>; design_hour_flow_veh_h: number; approach_flows_veh_h: Record<string, number>;
  flow_ratios: Record<string, number>; critical_flow_ratio_Y: number;
  adaptive_webster: SignalPlan; pretimed_baseline: SignalPlan;
  estimated_impact: { avg_delay_change_pct: number; max_queue_change_pct: number; basis: string };
  explanation: string; notes: string[];
}
export interface SignalPlan {
  cycle_s: number; greens_s: Record<string, number>; webster_avg_delay_s: number | null;
  approach_delay_s: Record<string, number | null>; oversaturated: boolean; capacity_veh_h: number;
  simulation: { avg_delay_s: number; max_queue_veh: number; end_queue_veh: number; throughput_veh_h: number; arrivals: number;
    series: { t: number; queue: number }[] };
}
