import React from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

interface Segment {
    from: string;
    to: string;
    distance: number;
    speed: number;
}

interface MapDisplayProps {
  path: string[];
  segments?: Segment[];
  coordinates?: Record<string, [number, number]>;
}

export const MapDisplay: React.FC<MapDisplayProps> = ({ path, segments, coordinates }) => {
  const getCoord = (nodeId: string): [number, number] => {
    if (coordinates && coordinates[nodeId]) {
      return coordinates[nodeId];
    }
    // Fallback logic
    let hash = 0;
    for (let i = 0; i < nodeId.length; i++) {
      hash = ((hash << 5) - hash + nodeId.charCodeAt(i)) | 0;
    }
    const latOffset = ((hash & 0xFFFF) / 0xFFFF) * 0.16 - 0.08;
    const lngOffset = (((hash >> 16) & 0xFFFF) / 0xFFFF) * 0.16 - 0.08;

    return [
      34.05 + latOffset,
      -118.25 + lngOffset,
    ];
  };

  const getSpeedColor = (speed: number) => {
      if (speed >= 45) return '#10b981'; // Green (Fast)
      if (speed >= 25) return '#f59e0b'; // Yellow (Moderate)
      return '#ef4444'; // Red (Slow/Congested)
  };

  const positions = path.map(getCoord);
  const center = positions.length > 0 ? positions[0] : [34.05, -118.25] as [number, number];

  // Calculate bounds to fit all markers
  const bounds = positions.length > 1 
    ? L.latLngBounds(positions.map(p => L.latLng(p[0], p[1])))
    : undefined;

  return (
    <div style={{ height: '450px', width: '100%', borderRadius: '12px', overflow: 'hidden', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}>
      <MapContainer 
        center={center as [number, number]} 
        zoom={13} 
        bounds={bounds}
        boundsOptions={{ padding: [40, 40] }}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
        />
        
        {segments && segments.length > 0 ? (
            segments.map((seg, idx) => {
                const posFrom = getCoord(seg.from);
                const posTo = getCoord(seg.to);
                return (
                    <Polyline 
                        key={idx}
                        positions={[posFrom, posTo]} 
                        color={getSpeedColor(seg.speed)} 
                        weight={8} 
                        opacity={0.9}
                    >
                        <Popup>
                            <strong>Route Segment</strong><br/>
                            {seg.from} → {seg.to}<br/>
                            Speed: {seg.speed} mph <br/>
                            Distance: {seg.distance} units
                        </Popup>
                    </Polyline>
                );
            })
        ) : (
            positions.length > 1 && (
                <Polyline 
                    positions={positions} 
                    color="#3b82f6" 
                    weight={6} 
                    opacity={0.8}
                />
            )
        )}

        {positions.map((pos, idx) => (
          <Marker key={idx} position={pos}>
            <Popup>
              <strong>Sensor Node:</strong> {path[idx]}
              {idx === 0 && <span style={{display: 'block', color: '#10b981', fontWeight: 600}}>📍 Start</span>}
              {idx === positions.length - 1 && <span style={{display: 'block', color: '#ef4444', fontWeight: 600}}>🏁 Destination</span>}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
};
