import type { LocationRow } from '../api/types';
import { fmt } from './format';

/** Bengaluru city centre (Vidhana Soudha area), used only as the initial map view. */
export const BENGALURU_CENTER: [number, number] = [12.9716, 77.5946];

/** Popup statistics for a dataset location (historical means). */
export function statsFor(r: LocationRow): [string, string][] {
  return [
    ['Avg volume', `${fmt(r.traffic_volume)} /day`],
    ['Avg speed', `${fmt(r.average_speed, 1)} km/h`],
    ['Congestion', `${fmt(r.congestion_level, 1)} / 100`],
    ['Capacity used', `${fmt(r.capacity_utilization, 1)}%`],
    ['Records', fmt(r.records)],
  ];
}
