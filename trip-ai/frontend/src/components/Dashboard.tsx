import React, { useState, useEffect, useRef } from 'react';
import { getRouteOptimization, getAvailableNodes } from '../services/trafficService';
import { MapDisplay } from './MapDisplay';
import '../styles/global.css';

// Searchable dropdown component for selecting sensor node IDs
const NodeSelector: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  nodes: string[];
  hint: string;
}> = ({ id, label, value, onChange, nodes, hint }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  const filteredNodes = nodes.filter((n) =>
    n.toLowerCase().includes(filter.toLowerCase())
  );

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <div className="input-field" ref={wrapperRef}>
      <label className="field-label" htmlFor={id}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="#3b82f6">
          <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
        </svg>
        {label}
      </label>
      <div className="node-selector-wrapper">
        <input
          id={id}
          type="text"
          placeholder={`Search ${nodes.length} sensors...`}
          value={isOpen ? filter : value}
          onFocus={() => { setIsOpen(true); setFilter(''); }}
          onChange={(e) => { setFilter(e.target.value); setIsOpen(true); }}
          autoComplete="off"
        />
        {isOpen && (
          <div className="node-dropdown">
            {filteredNodes.length === 0 ? (
              <div className="node-dropdown-empty">No matching sensors</div>
            ) : (
              filteredNodes.slice(0, 50).map((n) => (
                <div
                  key={n}
                  className={`node-dropdown-item ${n === value ? 'selected' : ''}`}
                  onMouseDown={() => { onChange(n); setIsOpen(false); setFilter(''); }}
                >
                  {n}
                </div>
              ))
            )}
            {filteredNodes.length > 50 && (
              <div className="node-dropdown-empty">
                {filteredNodes.length - 50} more — type to narrow
              </div>
            )}
          </div>
        )}
      </div>
      <span className="field-hint">{hint}</span>
    </div>
  );
};

export const Dashboard: React.FC = () => {
  const [startNode, setStartNode] = useState('');
  const [endNode, setEndNode] = useState('');
  const [strategy, setStrategy] = useState('fastest');
  const [hour, setHour] = useState<number | ''>('');
  const [dayOfWeek, setDayOfWeek] = useState<number | ''>('');

  const [route, setRoute] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [availableNodes, setAvailableNodes] = useState<string[]>([]);
  const [nodesLoading, setNodesLoading] = useState(true);

  // Fetch available sensor IDs on mount
  useEffect(() => {
    getAvailableNodes()
      .then((nodes) => setAvailableNodes(nodes))
      .catch((err) => console.error('Failed to load sensor nodes:', err))
      .finally(() => setNodesLoading(false));
  }, []);

  const handleOptimize = async () => {
    if (!startNode || !endNode || hour === '' || dayOfWeek === '') return;
    setLoading(true);
    setError(null);
    try {
      const data = await getRouteOptimization(startNode, endNode, Number(hour), Number(dayOfWeek), strategy);
      setRoute(data);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to optimize route');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dashboard-grid">
      {/* ── Left: Route Details Card ── */}
      <div className="route-details-card">
        {/* Card Header */}
        <div className="card-header">
          <div className="card-header-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="#3b82f6"/>
            </svg>
          </div>
          <div className="card-header-text">
            <h2>Route Details</h2>
            <p>Enter your travel preferences</p>
          </div>
        </div>

        {/* Row 1: Source | Destination | Strategy */}
        <div className="controls-grid">
          <NodeSelector
            id="startNode"
            label="Source Node"
            value={startNode}
            onChange={setStartNode}
            nodes={availableNodes}
            hint={nodesLoading ? 'Loading sensors...' : `${availableNodes.length} sensors available`}
          />

          <NodeSelector
            id="endNode"
            label="Destination Node"
            value={endNode}
            onChange={setEndNode}
            nodes={availableNodes}
            hint={nodesLoading ? 'Loading sensors...' : `${availableNodes.length} sensors available`}
          />

          <div className="input-field">
            <label className="field-label" htmlFor="strategy">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="#3b82f6">
                <path d="M12 2a10 10 0 100 20A10 10 0 0012 2zm1 17.93V18a1 1 0 00-2 0v1.93A8.001 8.001 0 014.07 13H6a1 1 0 000-2H4.07A8.001 8.001 0 0111 4.07V6a1 1 0 002 0V4.07A8.001 8.001 0 0119.93 11H18a1 1 0 000 2h1.93A8.001 8.001 0 0113 19.93z"/>
              </svg>
              Strategy
            </label>
            <div className="select-wrapper">
              <select
                id="strategy"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
              >
                <option value="fastest">Fastest Time</option>
                <option value="shortest">Shortest Distance</option>
                <option value="least_traffic">Least Traffic</option>
              </select>
              <svg className="select-arrow" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M7 10l5 5 5-5z"/>
              </svg>
            </div>
            <span className="field-hint">Optimization strategy</span>
          </div>
        </div>

        {/* Row 2: Hour | Day of Week */}
        <div className="controls-row-2">
          <div className="input-field">
            <label className="field-label" htmlFor="hour">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="#3b82f6">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm.5 5v6.25l5.5 3.28-.82 1.37L11 14V7h1.5z"/>
              </svg>
              Departure Hour (0-23)
            </label>
            <div className="select-wrapper">
              <select
                id="hour"
                value={hour}
                onChange={(e) => setHour(e.target.value === '' ? '' : parseInt(e.target.value))}
              >
                <option value="">Select hour</option>
                {Array.from({ length: 24 }, (_, i) => (
                  <option key={i} value={i}>
                    {i.toString().padStart(2, '0')}:00 — {i < 12 ? 'AM' : 'PM'}
                  </option>
                ))}
              </select>
              <svg className="select-arrow" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M7 10l5 5 5-5z"/>
              </svg>
            </div>
            <span className="field-hint">24-hour format</span>
          </div>

          <div className="input-field">
            <label className="field-label" htmlFor="dayOfWeek">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="#3b82f6">
                <path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.1 0-2 .9-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2zm0 16H5V8h14v11z"/>
              </svg>
              Day of Week (0-6)
            </label>
            <div className="select-wrapper">
              <select
                id="dayOfWeek"
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value === '' ? '' : parseInt(e.target.value))}
              >
                <option value="">Select day</option>
                <option value={0}>0 — Sunday</option>
                <option value={1}>1 — Monday</option>
                <option value={2}>2 — Tuesday</option>
                <option value={3}>3 — Wednesday</option>
                <option value={4}>4 — Thursday</option>
                <option value={5}>5 — Friday</option>
                <option value={6}>6 — Saturday</option>
              </select>
              <svg className="select-arrow" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M7 10l5 5 5-5z"/>
              </svg>
            </div>
            <span className="field-hint">0 = Sunday, 6 = Saturday</span>
          </div>
        </div>

        {/* Find Best Route Button */}
        <button
          className="btn-optimize"
          onClick={handleOptimize}
          disabled={loading || !startNode || !endNode || hour === '' || dayOfWeek === ''}
        >
          {loading ? (
            <>
              <div className="spinner" />
              Calculating...
            </>
          ) : (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="white"/>
                <path d="M19 12l-3-3v2h-8v2h8v2l3-3z" fill="white"/>
              </svg>
              Find Best Route
            </>
          )}
        </button>

        <div className="btn-hint">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="#94a3b8">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
          </svg>
          Optimized for speed, efficiency, and real-time traffic conditions
        </div>

        {/* Error / Warning Alerts */}
        {error && <div className="alert error">⚠️ {error}</div>}

        {/* Results */}
        {route && route.path && route.path.length > 0 && (
          <div className="result-container">
            <div className="route-stats">
              <div className="stat-card">
                <h4>Estimated Travel Time</h4>
                <p className="highlight">
                  {(route.estimated_time_minutes || (route.total_time_hours * 60))?.toFixed(1)}{' '}
                  <span className="unit">mins</span>
                </p>
              </div>
              <div className="stat-card">
                <h4>Optimal Path ({route.strategy_used})</h4>
                <p className="path-text">{route.path.join(' → ')}</p>
              </div>
            </div>
            <MapDisplay path={route.path} segments={route.segments} coordinates={route.coordinates} />
          </div>
        )}

        {route && route.path && route.path.length === 0 && (
          <div className="alert warning">No valid route found between these nodes.</div>
        )}
      </div>

      {/* ── Right: Smart Optimization Panel ── */}
      <div className="smart-panel">
        <div className="smart-panel-illustration">
          <div className="illustration-badge">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="#10b981">
              <path d="M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z"/>
            </svg>
            +23%
          </div>

          {/* Inline SVG isometric city/route illustration */}
          <svg
            viewBox="0 0 280 180"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ width: '100%', height: '170px' }}
          >
            {/* Road base */}
            <ellipse cx="140" cy="130" rx="120" ry="30" fill="#dde8f8" opacity="0.5"/>
            
            {/* Buildings - left cluster */}
            <rect x="30" y="70" width="28" height="50" rx="3" fill="#c7d7f0"/>
            <rect x="28" y="65" width="32" height="8" rx="2" fill="#b0c6e8"/>
            <rect x="35" y="78" width="6" height="8" rx="1" fill="#93b3dc"/>
            <rect x="43" y="82" width="6" height="6" rx="1" fill="#93b3dc"/>
            <rect x="35" y="92" width="6" height="8" rx="1" fill="#93b3dc"/>
            
            <rect x="62" y="55" width="22" height="65" rx="3" fill="#bfd3ef"/>
            <rect x="60" y="50" width="26" height="7" rx="2" fill="#a8c4e6"/>
            <rect x="65" y="63" width="5" height="7" rx="1" fill="#88addb"/>
            <rect x="72" y="67" width="5" height="7" rx="1" fill="#88addb"/>
            <rect x="65" y="77" width="5" height="7" rx="1" fill="#88addb"/>
            <rect x="72" y="81" width="5" height="7" rx="1" fill="#88addb"/>

            {/* Trees - left */}
            <circle cx="52" cy="100" r="9" fill="#6ee7b7"/>
            <rect x="50" y="108" width="4" height="6" rx="1" fill="#a7f3d0"/>

            {/* Buildings - right cluster */}
            <rect x="175" y="60" width="30" height="58" rx="3" fill="#c7d7f0"/>
            <rect x="173" y="55" width="34" height="7" rx="2" fill="#b0c6e8"/>
            <rect x="178" y="68" width="6" height="8" rx="1" fill="#93b3dc"/>
            <rect x="188" y="72" width="6" height="8" rx="1" fill="#93b3dc"/>
            <rect x="178" y="82" width="6" height="8" rx="1" fill="#93b3dc"/>
            
            <rect x="207" y="75" width="26" height="43" rx="3" fill="#d0e0f5"/>
            <rect x="205" y="70" width="30" height="7" rx="2" fill="#b8ccec"/>
            <rect x="210" y="83" width="5" height="6" rx="1" fill="#9bbde4"/>
            <rect x="218" y="86" width="5" height="6" rx="1" fill="#9bbde4"/>

            {/* Trees - right */}
            <circle cx="168" cy="105" r="8" fill="#6ee7b7"/>
            <rect x="166" y="112" width="4" height="6" rx="1" fill="#a7f3d0"/>
            <circle cx="240" cy="98" r="7" fill="#6ee7b7"/>

            {/* Route path curve */}
            <path d="M70 130 Q100 110 130 105 Q160 100 180 110 Q200 118 220 115" 
                  stroke="#3b82f6" strokeWidth="4" strokeLinecap="round" 
                  fill="none" opacity="0.85"/>
            <path d="M70 130 Q100 110 130 105 Q160 100 180 110 Q200 118 220 115" 
                  stroke="white" strokeWidth="1.5" strokeLinecap="round" 
                  strokeDasharray="4 6" fill="none" opacity="0.6"/>

            {/* Source pin */}
            <circle cx="70" cy="130" r="8" fill="#3b82f6" opacity="0.15"/>
            <path d="M70 118 C67 118 64 121 64 124.5 C64 129 70 136 70 136 C70 136 76 129 76 124.5 C76 121 73 118 70 118Z" fill="#3b82f6"/>
            <circle cx="70" cy="124.5" r="2.5" fill="white"/>

            {/* Destination pin */}
            <circle cx="220" cy="115" r="8" fill="#10b981" opacity="0.15"/>
            <path d="M220 103 C217 103 214 106 214 109.5 C214 114 220 121 220 121 C220 121 226 114 226 109.5 C226 106 223 103 220 103Z" fill="#10b981"/>
            <circle cx="220" cy="109.5" r="2.5" fill="white"/>

            {/* Mini bar chart */}
            <rect x="240" y="55" width="30" height="50" rx="6" fill="white" opacity="0.9"/>
            <rect x="245" y="80" width="5" height="19" rx="2" fill="#bfdbfe"/>
            <rect x="252" y="72" width="5" height="27" rx="2" fill="#60a5fa"/>
            <rect x="259" y="65" width="5" height="34" rx="2" fill="#3b82f6"/>
          </svg>
        </div>

        <div className="smart-panel-content">
          <h3>Smart Optimization</h3>
          <div className="feature-list">
            <div className="feature-item">
              <div className="feature-icon green">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="#059669">
                  <path d="M7 2v11h3v9l7-12h-4l4-8z"/>
                </svg>
              </div>
              <div className="feature-text">
                <h4>Faster Routes</h4>
                <p>Find the quickest path based on real-time traffic data</p>
              </div>
            </div>

            <div className="feature-item">
              <div className="feature-icon blue">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="#2563eb">
                  <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 4l5 2.18V11c0 3.5-2.33 6.79-5 7.93-2.67-1.14-5-4.43-5-7.93V7.18L12 5z"/>
                </svg>
              </div>
              <div className="feature-text">
                <h4>Reliable Results</h4>
                <p>Advanced algorithms ensure accurate route recommendations</p>
              </div>
            </div>

            <div className="feature-item">
              <div className="feature-icon purple">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="#7c3aed">
                  <path d="M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z"/>
                </svg>
              </div>
              <div className="feature-text">
                <h4>Traffic Aware</h4>
                <p>Considers traffic patterns and historical data</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
