import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Activity, Menu } from 'lucide-react';
import { Logo } from './Logo';
import { api } from '../services/tripApi';
import { NAV } from '../lib/nav';


type Health = { ml_service?: { status?: string }; road_graph?: { available?: boolean } };

export function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthErr, setHealthErr] = useState(false);
  const loc = useLocation();
  const page = NAV.find((n) => (n.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(n.to))) ?? NAV[0];
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { document.title = `${page.label} · TRIP.AI`; }, [page]);
  useEffect(() => {
    api.health().then((h) => { setHealth(h); setHealthErr(false); }).catch(() => setHealthErr(true));
  }, []);
  const mlOk = health?.ml_service?.status === 'healthy';
  const graphOk = !!health?.road_graph?.available;
  return (
    <div className="app">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <Logo />
        <nav className="nav" aria-label="Main">
          <div className="nav-label">Navigation</div>
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => (isActive ? 'active' : '')}>
              <Icon size={17} />{label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div style={{ marginBottom: 6, fontWeight: 600, color: 'var(--text-2)' }}>System status</div>
          <div><span className={`status-dot ${healthErr ? 'bad' : health ? 'ok' : ''}`} />Backend API</div>
          <div><span className={`status-dot ${!health ? '' : mlOk ? 'ok' : 'warn'}`} />ML service {health && !mlOk && '(offline)'}</div>
          <div><span className={`status-dot ${!health ? '' : graphOk ? 'ok' : 'warn'}`} />Road graph {health && !graphOk && '(not built)'}</div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="btn sm menu-btn" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={16} /></button>
          <div>
            <div className="crumb"><Activity size={12} color="var(--teal-2)" />TRIP.ai · Bengaluru Urban Mobility</div>
            <h1>{page.title}</h1>
          </div>
          <div className="spacer" />
          <span className="badge">Bengaluru dataset · historical</span>
        </header>
        <main className="content" key={loc.pathname}>{children}</main>
        <footer className="footer">
          <span><strong style={{ color: 'var(--text)' }}>TRIP<span style={{ color: 'var(--teal-2)' }}>.ai</span></strong> · AI-powered Bengaluru traffic prediction &amp; route optimisation</span>
          <span>Predictions come from historical daily data, not live traffic. Map data © OpenStreetMap contributors.</span>
        </footer>
      </div>
    </div>
  );
}
