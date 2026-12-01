import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Bell, ChevronRight, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings, Sun, X } from 'lucide-react';
import { Logo, LogoMark } from './Logo';
import { CommandPalette } from './CommandPalette';
import { NAV, pageFor } from '../lib/nav';
import { useSettings } from '../lib/settings';
import { useHealth } from '../hooks/useHealth';
import { useApi } from '../hooks/useApi';
import { api } from '../services/tripApi';

const SECTIONS = Array.from(new Set(NAV.map((n) => n.section)));

export function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [cmdk, setCmdk] = useState(false);
  const [bell, setBell] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  const settings = useSettings();
  const { health, error: healthErr, checkedAt } = useHealth();
  const opts = useApi(() => api.options(), []);
  const page = pageFor(loc.pathname);
  const collapsed = settings.sidebarCollapsed;

  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { document.title = page ? `${page.title} · TRIP.AI` : 'TRIP.AI'; }, [page]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? '');
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setCmdk(true); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => {
    if (!bell) return;
    const h = (e: MouseEvent) => { if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBell(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [bell]);

  const mlOk = health?.ml_service?.status === 'healthy';
  const graphOk = !!health?.road_graph?.available;
  const issues = healthErr || (health && (!mlOk || !graphOk));
  const statuses = [
    { k: 'Backend API', cls: healthErr ? 'bad' : health ? 'ok' : '', d: healthErr ? 'Not reachable. Check the API address in Settings.' : health ? 'Connected' : 'Checking…' },
    { k: 'ML service', cls: !health ? '' : mlOk ? 'ok' : 'warn', d: !health ? '—' : mlOk ? `Models loaded${health.ml_service?.trained_at ? ` · trained ${health.ml_service.trained_at.slice(0, 10)}` : ''}` : 'Offline: routes fall back to historical averages' },
    { k: 'Road graph', cls: !health ? '' : graphOk ? 'ok' : 'warn', d: !health ? '—' : graphOk ? `${health.road_graph?.nodes?.toLocaleString('en-IN')} OSM nodes` : 'Not built: routing shows a straight-line fallback' },
  ];

  return (
    <div className={`app ${collapsed ? 'collapsed' : ''}`}>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Sidebar">
        <div className="sb-head">
          <Link to="/" aria-label="TRIP.AI home" className="mark-only"><LogoMark /></Link>
          <div className="brand-wrap"><Logo /></div>
          <button className="sb-collapse desktop" onClick={() => settings.set('sidebarCollapsed', !collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <button className="sb-collapse menu-btn" onClick={() => setOpen(false)} aria-label="Close menu"><X size={16} /></button>
        </div>
        <nav className="nav" aria-label="Main">
          {SECTIONS.map((s) => (
            <div key={s} style={{ display: 'contents' }}>
              <div className="nav-label">{s}</div>
              {NAV.filter((n) => n.section === s).map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)} title={collapsed ? label : undefined} className={({ isActive }) => (isActive ? 'active' : '')}>
                  <Icon size={17} strokeWidth={1.8} /><span className="nav-text">{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sb-foot" aria-label="System status">
          <div className="sb-title">System status</div>
          {statuses.map((s) => (
            <div key={s.k} className="sb-status" title={`${s.k}: ${s.d}`}><span className={`status-dot ${s.cls}`} /><span className="sb-text">{s.k}</span></div>
          ))}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={17} /></button>
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link to="/" className="root" style={{ color: 'inherit' }}>TRIP.AI</Link>
            <ChevronRight size={13} className="sep root" />
            <span className="root">{page?.section ?? 'Overview'}</span>
            <ChevronRight size={13} className="sep root" />
            <span className="here" aria-current="page">{page?.title ?? 'Not found'}</span>
          </nav>
          <div className="spacer" />
          <div className="tb-actions">
            <button className="search-btn" onClick={() => setCmdk(true)} aria-label="Search pages, areas and roads">
              <Search size={15} /><span className="grow">Search areas, roads, pages…</span><kbd>⌘K</kbd>
            </button>
            <div style={{ position: 'relative' }} ref={bellRef}>
              <button className="icon-btn" aria-label="System notifications" aria-expanded={bell} onClick={() => setBell((b) => !b)}>
                <Bell size={16} />{issues && <span className="pip" />}
              </button>
              {bell && (
                <div className="popover" role="dialog" aria-label="System notifications">
                  <h4>System status</h4>
                  {statuses.map((s) => (
                    <div key={s.k} className="pop-item"><span className={`status-dot ${s.cls}`} style={{ marginTop: 6 }} /><div><div className="t">{s.k}</div><div className="d">{s.d}</div></div></div>
                  ))}
                  <div className="pop-item"><span className="status-dot" style={{ marginTop: 6 }} /><div><div className="t">Data freshness</div><div className="d">Historical Bengaluru dataset{opts.data ? ` (${opts.data.date_range[0]} → ${opts.data.date_range[1]})` : ''}. TRIP.AI has no live traffic feed.</div></div></div>
                  <div className="help" style={{ padding: '6px 10px 4px' }}>Checked {checkedAt ? checkedAt.toLocaleTimeString() : '…'} · refreshes every minute</div>
                </div>
              )}
            </div>
            <button className="icon-btn hide-sm" aria-label={`Switch to ${settings.resolvedTheme === 'dark' ? 'light' : 'dark'} theme`} title="Toggle theme"
              onClick={() => settings.set('theme', settings.resolvedTheme === 'dark' ? 'light' : 'dark')}>
              {settings.resolvedTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link to="/settings" className="icon-btn" aria-label="Settings" title="Settings"><Settings size={16} /></Link>
          </div>
        </header>
        <main className={`content page-enter ${loc.pathname === '/routes' ? 'bleed' : ''}`} key={loc.pathname}>{children}</main>
        <footer className="footer">
          <span><strong style={{ color: 'var(--text)' }}>TRIP.AI</strong> · Navigate smarter. Move better.</span>
          <span>Historical dataset, not live traffic · Map data © OpenStreetMap contributors · <Link to="/about">About</Link></span>
        </footer>
      </div>
      <CommandPalette open={cmdk} onClose={() => setCmdk(false)} options={opts.data} />
    </div>
  );
}
