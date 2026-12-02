import { useEffect, type ReactNode } from 'react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { catColor } from '../lib/format';
import { BENGALURU_CENTER } from '../lib/mapUtils';
import { useSettings } from '../lib/settings';

export interface MapPoint {
  id: string; lat: number; lon: number; title: string; subtitle?: string; category?: string | null;
  radius?: number; stats?: [string, string][]; highlight?: 'origin' | 'dest' | 'selected';
}
export interface MapLine { id: string; points: [number, number][]; color: string; weight?: number; dashed?: boolean; glow?: boolean; label?: ReactNode; opacity?: number; onClick?: () => void }

const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
/**
 * Standard OpenStreetMap tiles: free and key-less (CARTO's basemaps now need an
 * API key). The dark and light looks are CSS filters on the tile layer, see
 * `.tiles-dark` / `.tiles-light` in global.css. A custom tile URL from Settings
 * overrides this.
 */
const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function hostOf(url: string): string {
  try { return new URL(url.replace(/\{s\}\./, '').replace(/\{[^}]*\}/g, '0')).host; } catch { return 'custom tile server'; }
}

function FitBounds({ points, lines, padding }: { points: MapPoint[]; lines: MapLine[]; padding: number | { tl: [number, number]; br: [number, number] } }) {
  const map = useMap();
  const key = JSON.stringify([points.map((p) => p.id), lines.map((l) => [l.id, l.points.length])]);
  useEffect(() => {
    const all: [number, number][] = [...points.map((p) => [p.lat, p.lon] as [number, number]), ...lines.flatMap((l) => l.points)];
    const opts: L.FitBoundsOptions = typeof padding === 'number'
      ? { padding: [padding, padding], maxZoom: 15 }
      : { paddingTopLeft: padding.tl, paddingBottomRight: padding.br, maxZoom: 15 };
    if (all.length > 1) map.fitBounds(L.latLngBounds(all), opts);
    else if (all.length === 1) map.setView(all[0], 14);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

function FlyTo({ target }: { target?: [number, number] | null }) {
  const map = useMap();
  useEffect(() => { if (target) map.flyTo(target, Math.max(map.getZoom(), 13), { duration: 0.6 }); }, [target, map]);
  return null;
}

function InvalidateOnResize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

/**
 * Leaflet map of Bengaluru. OpenStreetMap tiles styled to follow the theme
 * (or the style chosen in Settings). Overlays (legend, labels) are passed as children.
 */
export function BengaluruMap({ points = [], lines = [], onSelect, tall, fit = true, className = '', children, fitPadding = 40, flyTo, positionNote = true }: {
  points?: MapPoint[]; lines?: MapLine[]; onSelect?: (id: string) => void; tall?: boolean; fit?: boolean; className?: string;
  children?: ReactNode; fitPadding?: number | { tl: [number, number]; br: [number, number] }; flyTo?: [number, number] | null; positionNote?: boolean;
}) {
  const { mapStyle, resolvedTheme, tileUrl } = useSettings();
  const style = mapStyle === 'auto' ? resolvedTheme : mapStyle;
  const custom = tileUrl.trim();
  const tileClass = custom || style === 'streets' ? 'tiles-plain' : `tiles-${style}`;
  const attribution = custom ? `${OSM_ATTR} · Tiles: ${hostOf(custom)}` : OSM_ATTR;
  const accent = resolvedTheme === 'dark' ? '#22d3ee' : '#0891b2';
  const ring = resolvedTheme === 'dark' ? '#0d1119' : '#ffffff';
  return (
    <div className={`map ${tall ? 'tall' : ''} ${className}`}>
      <MapContainer center={BENGALURU_CENTER} zoom={12} style={{ height: '100%', width: '100%' }} scrollWheelZoom zoomControl={false}>
        <TileLayer key={`${tileClass}|${custom}`} attribution={attribution} url={custom || OSM_TILES} maxZoom={19} className={tileClass} />
        <ZoomControl position="topright" />
        <InvalidateOnResize />
        {lines.map((l) => (
          <span key={l.id}>
            {l.glow && <Polyline positions={l.points} pathOptions={{ color: l.color, weight: (l.weight ?? 5) + 12, opacity: 0.16, lineCap: 'round', lineJoin: 'round' }} />}
            <Polyline positions={l.points} eventHandlers={l.onClick ? { click: l.onClick } : undefined}
              pathOptions={{ color: l.color, weight: l.weight ?? 5, opacity: l.opacity ?? 0.95, dashArray: l.dashed ? '2 9' : undefined, lineCap: 'round', lineJoin: 'round' }}>
              {l.label && <Tooltip sticky>{l.label}</Tooltip>}
            </Polyline>
          </span>
        ))}
        {points.map((p) => {
          const col = p.highlight === 'origin' ? '#34d399' : p.highlight === 'dest' ? accent : catColor(p.category);
          const sel = p.highlight === 'selected';
          const r = p.radius ?? (p.highlight ? 9 : 7);
          return (
            <span key={p.id}>
              {(sel || p.highlight === 'origin' || p.highlight === 'dest') && (
                <CircleMarker center={[p.lat, p.lon]} radius={r + 9} interactive={false}
                  pathOptions={{ color: col, weight: 1.5, fillColor: col, fillOpacity: 0.12, opacity: 0.6, className: 'pulse-ring' }} />
              )}
              <CircleMarker center={[p.lat, p.lon]} radius={r}
                pathOptions={{ color: p.highlight ? ring : col, weight: p.highlight ? 3 : 1.5, fillColor: col, fillOpacity: p.highlight ? 1 : 0.75, opacity: 1 }}
                eventHandlers={onSelect ? { click: () => onSelect(p.id) } : undefined}>
                <Tooltip direction="top" offset={[0, -r]}>{p.title}</Tooltip>
                <Popup>
                  <div className="pop-title">{p.title}</div>
                  {p.subtitle && <div style={{ color: 'var(--text-3)', marginBottom: 8, fontSize: 12 }}>{p.subtitle}</div>}
                  {p.stats && <div className="pop-grid">{p.stats.map(([k, v]) => [<span key={k}>{k}</span>, <span key={k + 'v'}>{v}</span>])}</div>}
                  {positionNote && <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-3)' }}>Approximate position (OpenStreetMap geocode of the dataset name).</div>}
                </Popup>
              </CircleMarker>
            </span>
          );
        })}
        {fit && <FitBounds points={points} lines={lines} padding={fitPadding} />}
        <FlyTo target={flyTo} />
      </MapContainer>
      {children}
    </div>
  );
}

/** Standard congestion legend overlay. */
export function CongestionLegend({ title = 'Mean congestion', extra, position = 'bl' }: { title?: string; extra?: ReactNode; position?: 'bl' | 'tl' | 'tr' }) {
  return (
    <div className={`map-overlay ${position}`}>
      <div className="ttl">{title}</div>
      <div className="map-legend">
        <span><i style={{ background: catColor('Low') }} />Low ≤ 40</span>
        <span><i style={{ background: catColor('Moderate') }} />Moderate ≤ 70</span>
        <span><i style={{ background: catColor('High') }} />High &gt; 70</span>
      </div>
      {extra && <div className="map-legend" style={{ marginTop: 5 }}>{extra}</div>}
    </div>
  );
}
