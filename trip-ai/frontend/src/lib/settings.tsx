import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemePref = 'dark' | 'light' | 'system';
export type MapStyle = 'auto' | 'dark' | 'light' | 'streets';
export type MotionPref = 'system' | 'reduced' | 'full';

export interface Settings {
  theme: ThemePref;
  mapStyle: MapStyle;
  motion: MotionPref;
  sidebarCollapsed: boolean;
  /** Optional XYZ tile URL template that replaces the default OpenStreetMap tiles. Empty = default. */
  tileUrl: string;
}

const DEFAULTS: Settings = { theme: 'dark', mapStyle: 'auto', motion: 'system', sidebarCollapsed: false, tileUrl: '' };
const KEY = 'tripai.settings';

function load(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULTS; }
}

interface Ctx extends Settings {
  resolvedTheme: 'dark' | 'light';
  reducedMotion: boolean;
  set: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  reset: () => void;
}

const SettingsContext = createContext<Ctx | null>(null);

function useMedia(q: string) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const h = () => setM(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [q]);
  return m;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Settings>(load);
  const prefersLight = useMedia('(prefers-color-scheme: light)');
  const prefersReduced = useMedia('(prefers-reduced-motion: reduce)');
  const resolvedTheme = s.theme === 'system' ? (prefersLight ? 'light' : 'dark') : s.theme;
  const reducedMotion = s.motion === 'reduced' || (s.motion === 'system' && prefersReduced);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
  }, [s]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.motion = reducedMotion ? 'reduced' : 'full';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolvedTheme === 'dark' ? '#07090e' : '#f6f7fb');
  }, [resolvedTheme, reducedMotion]);

  const set = useCallback(<K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v })), []);
  const reset = useCallback(() => setS(DEFAULTS), []);
  const value = useMemo(() => ({ ...s, resolvedTheme, reducedMotion, set, reset }), [s, resolvedTheme, reducedMotion, set, reset]) as Ctx;
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSettings(): Ctx {
  const c = useContext(SettingsContext);
  if (!c) throw new Error('useSettings must be used inside SettingsProvider');
  return c;
}
