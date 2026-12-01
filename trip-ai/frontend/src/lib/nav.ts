import { BarChart3, BrainCircuit, Database, Gauge, LayoutDashboard, Map as MapIcon, Navigation, Settings, type LucideIcon } from 'lucide-react';

export interface NavItem { to: string; label: string; title: string; icon: LucideIcon; section: string; description: string }

export const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', title: 'Dashboard', icon: LayoutDashboard, section: 'Overview', description: 'City traffic overview from the dataset' },
  { to: '/explore', label: 'Explore Traffic', title: 'Explore Traffic', icon: MapIcon, section: 'Overview', description: 'Map of every dataset location' },
  { to: '/routes', label: 'Route Planner', title: 'Route Planner', icon: Navigation, section: 'Overview', description: 'Fastest, shortest and lower-congestion routes' },
  { to: '/predict', label: 'AI Predictions', title: 'AI Predictions', icon: BrainCircuit, section: 'Intelligence', description: 'Forecast volume, speed and congestion' },
  { to: '/congestion', label: 'Congestion Analysis', title: 'Congestion Analysis', icon: Gauge, section: 'Intelligence', description: 'Congestion patterns and signal simulation' },
  { to: '/models', label: 'Model Analytics', title: 'Model Analytics', icon: BarChart3, section: 'Intelligence', description: 'Measured model performance' },
  { to: '/dataset', label: 'Dataset Explorer', title: 'Dataset Explorer', icon: Database, section: 'Data', description: 'Browse, filter and download records' },
  { to: '/settings', label: 'Settings', title: 'Settings', icon: Settings, section: 'System', description: 'Theme, map style, API connection and about' },
];

/** Pages reachable but not in the sidebar. */
export const EXTRA_PAGES: Pick<NavItem, 'to' | 'title' | 'section'>[] = [
  { to: '/about', title: 'About TRIP.AI', section: 'System' },
];

export function pageFor(pathname: string) {
  const all = [...NAV, ...EXTRA_PAGES];
  return all.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to))) ?? null;
}
