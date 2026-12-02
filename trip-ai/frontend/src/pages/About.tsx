import { Link } from 'react-router-dom';
import { BrainCircuit, Database, GitBranch, Layers, Map as MapIcon, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '../services/tripApi';
import { useApi } from '../hooks/useApi';
import { Card } from '../components/ui';
import { LogoMark } from '../components/Logo';
import { fmt } from '../lib/format';

export default function About() {
  const graph = useApi(() => api.graph(), []);
  const info = useApi(() => api.datasetInfo(), []);
  return (
    <>
      <div className="hero fade-in" style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
        <LogoMark size={64} />
        <div>
          <h2>TRIP.AI · Traffic Route Intelligence Platform</h2>
          <p style={{ marginBottom: 6 }}><strong>Navigate smarter. Move better.</strong> AI-powered mobility intelligence for Bengaluru.</p>
          <p>An AI-powered website for exploring Bengaluru traffic, forecasting congestion and comparing routes, built on a real Bengaluru traffic dataset and OpenStreetMap roads.</p>
        </div>
      </div>
      <div className="grid g3">
        <Card title="What it does" icon={<Sparkles size={15} />}>
          <ul className="prose" style={{ margin: 0, paddingLeft: 18 }}>
            <li><Link to="/">Dashboard</Link> and <Link to="/congestion">congestion analysis</Link> from {info.data ? fmt(info.data.rows) : '…'} daily records.</li>
            <li><Link to="/predict">AI predictions</Link> of volume, congestion, capacity and speed.</li>
            <li><Link to="/routes">Route planner</Link> with fastest, shortest and lower-congestion strategies.</li>
            <li><Link to="/congestion">Signal-timing simulation</Link> (demonstration only).</li>
            <li><Link to="/dataset">Dataset explorer</Link> with filters and CSV download.</li>
          </ul>
        </Card>
        <Card title="Architecture" icon={<Layers size={15} />}>
          <ul className="prose" style={{ margin: 0, paddingLeft: 18 }}>
            <li><strong>Frontend:</strong> React + TypeScript (Vite), Recharts, Leaflet, Lucide icons.</li>
            <li><strong>Backend:</strong> Flask REST API – dataset, analytics, routing (Dijkstra), signal simulation.</li>
            <li><strong>ML service:</strong> FastAPI serving scikit-learn pipelines (Random Forest, Linear Regression).</li>
            <li><strong>Data:</strong> pandas pipeline with format detection, validation and feature engineering.</li>
          </ul>
        </Card>
        <Card title="Data sources" icon={<Database size={15} />}>
          <ul className="prose" style={{ margin: 0, paddingLeft: 18 }}>
            <li>Bengaluru traffic dataset ({info.data?.source.file ?? '…'}), {info.data?.date_range.join(' → ')}.</li>
            <li>Road network: OpenStreetMap{graph.data?.available ? ` (${fmt(graph.data.nodes)} nodes, ${fmt(graph.data.edges)} edges)` : ''}, © OpenStreetMap contributors (ODbL).</li>
            <li>Location coordinates: OSM Nominatim geocodes of dataset names (approximate).</li>
            <li>Basemap tiles: standard OpenStreetMap tiles (no API key), tinted with CSS for the dark and light themes. Another tile server can be set in Settings.</li>
          </ul>
        </Card>
      </div>
      <div className="grid g2">
        <Card title="How routing works" icon={<GitBranch size={15} />}>
          <p className="help" style={{ fontSize: 13 }}>Dataset locations are snapped to an OpenStreetMap road graph. Dijkstra's algorithm searches it with edge costs of real length (shortest),
            estimated time (fastest) or time weighted by estimated congestion (lower congestion). Segment speeds and congestion come from TRIP.AI predictions at nearby dataset
            locations; elsewhere the citywide mean is used. Alternatives are found with the penalty method.</p>
        </Card>
        <Card title="Limitations" icon={<ShieldAlert size={15} />}>
          <ul className="prose" style={{ margin: 0, paddingLeft: 18 }}>
            <li>No live traffic: everything is derived from historical daily data.</li>
            <li>No time-of-day information in the dataset, so departure time does not change predictions.</li>
            <li>Only 16 roads/intersections in 8 areas are covered; the road graph is a subset of major roads, and one-way rules are not enforced.</li>
            <li>Forecast accuracy is modest – see <Link to="/models">Model Analytics</Link> for the measured numbers.</li>
            <li>The signal module is a simulation and must not be used to control real signals.</li>
          </ul>
        </Card>
      </div>
      <Card title="Origins" icon={<MapIcon size={15} />}>
        <p className="help" style={{ fontSize: 13 }}>TRIP.AI was adapted from an earlier traffic prediction and route optimisation project. Its React/Flask/FastAPI architecture, Dijkstra routing engine and
          ML-service pattern were kept; its data, road network, models and interface were rebuilt for Bengaluru. <BrainCircuit size={12} /></p>
      </Card>
    </>
  );
}
