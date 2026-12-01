import { useEffect, useState } from 'react';
import { api } from '../services/tripApi';

export interface Health {
  status?: string;
  ml_service?: { status?: string; model_loaded?: boolean; trained_at?: string; error?: string | null };
  road_graph?: { available?: boolean; nodes?: number; edges?: number; reason?: string };
}
export interface HealthState { health: Health | null; error: boolean; checkedAt: Date | null; refresh: () => void }

/** Polls the backend /health endpoint (every 60 s) so the shell can show real service status. */
export function useHealth(): HealthState {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const run = () => api.health()
      .then((h) => { if (alive) { setHealth(h); setError(false); } })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setCheckedAt(new Date()); });
    run();
    const t = setInterval(run, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [tick]);
  return { health, error, checkedAt, refresh: () => setTick((t) => t + 1) };
}
