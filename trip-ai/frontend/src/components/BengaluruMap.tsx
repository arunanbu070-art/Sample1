import { useEffect, type ReactNode } from 'react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { catColor } from '../lib/format';
import { BENGALURU_CENTER } from '../lib/mapUtils';


export interface MapPoint {
  id: string; lat: number; lon: number; title: string; subtitle?: string; category?: string | null;
  radius?: number; stats?: [string, string][]; highlight?: 'origin' | 'dest' | 'selected';
}
export interface MapLine { id: string; points: [number, number][]; color: string; weight?: number; dashed?: boolean; glow?: boolean; label?: ReactNode; opacity?: number }

function FitBounds({ points, lines, padding = 40 }: { points: MapPoint[]; lines: MapLine[]; padding?: number }) {
  const map = useMap();
  const key = JSON.stringify([points.map((p) => p.id), lines.map((l) => [l.id, l.points.length])]);
  useEffect(() => {
    const all: [number, number][] = [...points.map((p) => [p.lat, p.lon] as [number, number]), ...lines.flatMap((l) => l.points)];
    if (all.length > 1) map.fitBounds(L.latLngBounds(all), { padding: [padding, padding], maxZoom: 15 });
    else if (all.length === 1) map.setView(all[0], 14);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

/** Dark Leaflet map of Bengaluru (OpenStreetMap data, CARTO dark basemap). */
export function BengaluruMap({ points = [], lines = [], onSelect, tall, fit = true }: {
  points?: MapPoint[]; lines?: MapLine[]; onSelect?: (id: string) => void; tall?: boolean; fit?: boolean;
}) {
  return (
    <div className={`map ${tall ? 'tall' : ''}`}>
      <MapContainer center={BENGALURU_CENTER} zoom={12} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />
        {lines.map((l) => (
          <span key={l.id}>
            {l.glow && <Polyline positions={l.points} pathOptions={{ color: l.color, weight: (l.weight ?? 5) + 10, opacity: 0.18 }} />}
            <Polyline positions={l.points} pathOptions={{ color: l.color, weight: l.weight ?? 5, opacity: l.opacity ?? 0.95, dashArray: l.dashed ? '6 8' : undefined, lineCap: 'round' }}>
              {l.label && <Tooltip sticky>{l.label}</Tooltip>}
            </Polyline>
          </span>
        ))}
        {points.map((p) => {
          const col = p.highlight === 'origin' ? '#10b981' : p.highlight === 'dest' ? '#22d3ee' : catColor(p.category);
          return (
            <CircleMarker key={p.id} center={[p.lat, p.lon]} radius={p.radius ?? (p.highlight ? 11 : 8)}
              pathOptions={{ color: p.highlight ? '#ffffff' : col, weight: p.highlight ? 3 : 2, fillColor: col, fillOpacity: 0.85 }}
              eventHandlers={onSelect ? { click: () => onSelect(p.id) } : undefined}>
              <Tooltip direction="top" offset={[0, -8]}>{p.title}</Tooltip>
              <Popup>
                <div className="pop-title">{p.title}</div>
                {p.subtitle && <div style={{ color: 'var(--muted)', marginBottom: 6 }}>{p.subtitle}</div>}
                {p.stats && <div className="pop-grid">{p.stats.map(([k, v]) => [<span key={k}>{k}</span>, <span key={k + 'v'}>{v}</span>])}</div>}
                <div style={{ marginTop: 6, fontSize: 10.5, color: 'var(--muted)' }}>Marker position is approximate (OSM geocode).</div>
              </Popup>
            </CircleMarker>
          );
        })}
        {fit && <FitBounds points={points} lines={lines} />}
      </MapContainer>
    </div>
  );
}
