import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Info, MonitorCog, Palette, PlugZap, RotateCcw, Server } from 'lucide-react';
import { DEFAULT_API_BASE_URL, getApiBaseUrl, setApiBaseUrl } from '../api/client';
import { Card, Notice, Seg } from '../components/ui';
import { LogoMark } from '../components/Logo';
import { useSettings, type MapStyle, type MotionPref, type ThemePref } from '../lib/settings';
import { useHealth } from '../hooks/useHealth';
import { useApi } from '../hooks/useApi';
import { api } from '../services/tripApi';
import { fmt } from '../lib/format';

type Test = { state: 'idle' | 'testing' | 'ok' | 'fail'; msg?: string };

export default function SettingsPage() {
  const s = useSettings();
  const { health, error: healthErr, refresh } = useHealth();
  const info = useApi(() => api.datasetInfo(), []);
  const [url, setUrl] = useState(getApiBaseUrl());
  const [test, setTest] = useState<Test>({ state: 'idle' });
  const [tileDraft, setTileDraft] = useState(s.tileUrl);
  const tileOk = !tileDraft.trim() || (/^https?:\/\//.test(tileDraft.trim()) && ['{z}', '{x}', '{y}'].every((t) => tileDraft.includes(t)));
  const dirty = url.trim().replace(/\/+$/, '') !== getApiBaseUrl();

  const testUrl = async () => {
    setTest({ state: 'testing' });
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(`${url.trim().replace(/\/+$/, '')}/health`, { signal: ctrl.signal });
      clearTimeout(t);
      const j = await r.json();
      if (!r.ok || j.status !== 'ok') throw new Error(`Responded with status ${r.status}`);
      setTest({ state: 'ok', msg: `Reached ${j.service ?? 'the backend'} · ML service ${j.ml_service?.status ?? 'unknown'} · road graph ${j.road_graph?.available ? 'available' : 'not built'}` });
    } catch (e) {
      setTest({ state: 'fail', msg: e instanceof Error && e.name !== 'AbortError' ? e.message : 'No response within 8 seconds.' });
    }
  };
  const save = () => { setApiBaseUrl(url); setUrl(getApiBaseUrl()); setTest({ state: 'idle' }); refresh(); };
  const resetUrl = () => { setApiBaseUrl(''); setUrl(getApiBaseUrl()); setTest({ state: 'idle' }); refresh(); };

  return (
    <>
      <div className="grid g-3-2">
        <div className="stack">
          <Card title="Appearance" icon={<Palette size={15} />} sub="Saved in this browser">
            <div className="set-row">
              <div className="sr-text"><b>Theme</b><span>Dark is the default. System follows your operating system.</span></div>
              <Seg<ThemePref> value={s.theme} onChange={(v) => s.set('theme', v)} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]} />
            </div>
            <div className="set-row">
              <div className="sr-text"><b>Map style</b><span>Free OpenStreetMap tiles, no API key needed. Dark and Light are tinted to match the app; Streets is the standard OpenStreetMap look.</span></div>
              <Seg<MapStyle> value={s.mapStyle} onChange={(v) => s.set('mapStyle', v)} options={[{ value: 'auto', label: 'Match theme' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'streets', label: 'Streets' }]} />
            </div>
            <div className="set-row">
              <div className="sr-text"><b>Motion</b><span>Reduced turns off chart, number and page animations.</span></div>
              <Seg<MotionPref> value={s.motion} onChange={(v) => s.set('motion', v)} options={[{ value: 'system', label: 'System' }, { value: 'reduced', label: 'Reduced' }, { value: 'full', label: 'Full' }]} />
            </div>
            <div className="set-row">
              <div className="sr-text"><b>Sidebar</b><span>Collapse to icons for more room (desktop).</span></div>
              <Seg value={s.sidebarCollapsed ? 'c' : 'e'} onChange={(v) => s.set('sidebarCollapsed', v === 'c')} options={[{ value: 'e', label: 'Expanded' }, { value: 'c', label: 'Collapsed' }]} />
            </div>
            <div className="field" style={{ marginTop: 14 }}>
              <label htmlFor="tile-url">Custom map tiles (optional)</label>
              <input id="tile-url" className="input mono" value={tileDraft} placeholder="https://tile.openstreetmap.org/{z}/{x}/{y}.png" onChange={(e) => setTileDraft(e.target.value)} spellCheck={false} />
              <div className="help">Leave empty to use OpenStreetMap. To use another provider, paste its XYZ tile URL with {'{z}'}, {'{x}'} and {'{y}'}; if it needs an API key, include the key in the URL as that provider describes.</div>
              {tileDraft.trim() && !tileOk && <div className="help" style={{ color: 'var(--danger)' }}>The URL must start with http(s):// and contain {'{z}'}, {'{x}'} and {'{y}'}.</div>}
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn sm primary" onClick={() => s.set('tileUrl', tileDraft.trim())} disabled={!tileOk || tileDraft.trim() === s.tileUrl}>Use these tiles</button>
                <button className="btn sm ghost" onClick={() => { setTileDraft(''); s.set('tileUrl', ''); }} disabled={!s.tileUrl && !tileDraft}><RotateCcw size={13} />Use OpenStreetMap</button>
              </div>
            </div>
          </Card>

          <Card title="API connection" icon={<PlugZap size={15} />} sub="Where this browser sends TRIP.AI requests">
            <div className="field">
              <label htmlFor="api-url">Backend API base URL</label>
              <input id="api-url" className="input mono" value={url} onChange={(e) => { setUrl(e.target.value); setTest({ state: 'idle' }); }} spellCheck={false} />
              <div className="help">Default for this build: <span className="mono">{DEFAULT_API_BASE_URL}</span> (set with VITE_API_BASE_URL). The ML service is reached through the backend.</div>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn sm" onClick={testUrl} disabled={test.state === 'testing' || !url.trim()}>{test.state === 'testing' ? <span className="spinner" /> : <Server size={13} />}Test connection</button>
              <button className="btn sm primary" onClick={save} disabled={!dirty}>Save</button>
              <button className="btn sm ghost" onClick={resetUrl} disabled={getApiBaseUrl() === DEFAULT_API_BASE_URL && !dirty}><RotateCcw size={13} />Use default</button>
            </div>
            {test.state === 'ok' && <div style={{ marginTop: 10 }}><Notice kind="ok">{test.msg}</Notice></div>}
            {test.state === 'fail' && <div style={{ marginTop: 10 }}><Notice kind="danger">Could not reach {url}/health. {test.msg}</Notice></div>}
          </Card>
        </div>

        <div className="stack">
          <Card title="System status" icon={<MonitorCog size={15} />} right={<button className="btn sm ghost" onClick={refresh}><RotateCcw size={13} />Refresh</button>}>
            <dl className="kv">
              <dt>Backend</dt><dd><span className={`status-dot ${healthErr ? 'bad' : health ? 'ok' : ''}`} style={{ marginRight: 8 }} />{healthErr ? 'Not reachable' : health ? 'Connected' : 'Checking…'}</dd>
              <dt>ML service</dt><dd><span className={`status-dot ${health?.ml_service?.status === 'healthy' ? 'ok' : health ? 'warn' : ''}`} style={{ marginRight: 8 }} />{health?.ml_service?.status ?? '—'}{health?.ml_service?.trained_at ? ` · trained ${health.ml_service.trained_at.slice(0, 10)}` : ''}</dd>
              <dt>Road graph</dt><dd><span className={`status-dot ${health?.road_graph?.available ? 'ok' : health ? 'warn' : ''}`} style={{ marginRight: 8 }} />{health?.road_graph?.available ? `${fmt(health.road_graph.nodes)} nodes · ${fmt(health.road_graph.edges)} edges` : health ? 'not built' : '—'}</dd>
              <dt>Dataset</dt><dd>{info.data ? `${fmt(info.data.rows)} rows · ${info.data.date_range[0]} → ${info.data.date_range[1]}` : '—'}</dd>
              <dt>Live traffic</dt><dd>Not connected. TRIP.AI uses historical data only.</dd>
            </dl>
          </Card>

          <Card title="About TRIP.AI" icon={<Info size={15} />}>
            <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
              <LogoMark size={44} />
              <div>
                <div style={{ fontWeight: 600 }}>Navigate smarter. Move better.</div>
                <p className="help" style={{ margin: '4px 0 10px', fontSize: 12.5 }}>AI-powered mobility intelligence for Bengaluru: traffic analytics, ML forecasts and route planning over OpenStreetMap roads, built on a historical Bengaluru traffic dataset.</p>
                <Link to="/about" className="btn sm">Architecture, data sources and limitations<ArrowUpRight size={13} /></Link>
              </div>
            </div>
          </Card>

          <Card title="Reset" icon={<RotateCcw size={15} />}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="help">Restore theme, map, motion, sidebar and map tile defaults.</span>
              <button className="btn sm" onClick={() => { s.reset(); setTileDraft(''); }}>Reset appearance</button>
            </div>
            <div className="help" style={{ marginTop: 10 }}>TRIP.AI has no user accounts; settings live only in this browser.</div>
          </Card>
        </div>
      </div>
    </>
  );
}
