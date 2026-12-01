import { useMemo } from 'react';
import type { Options } from '../api/types';
import type { SelectOption } from '../components/SearchSelect';

/** Dataset roads as searchable options, grouped by area. */
export function useRoadOptions(opts: Options | null): SelectOption[] {
  return useMemo(() => (opts?.roads ?? [])
    .map((r) => ({ value: r.road, label: r.road, group: r.area }))
    .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label)), [opts]);
}
