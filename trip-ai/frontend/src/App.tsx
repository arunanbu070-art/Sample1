import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Layout } from './components/Layout';
import { EmptyState, Loading } from './components/ui';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Explore = lazy(() => import('./pages/Explore'));
const RoutePlanner = lazy(() => import('./pages/RoutePlanner'));
const Predictions = lazy(() => import('./pages/Predictions'));
const Congestion = lazy(() => import('./pages/Congestion'));
const ModelAnalytics = lazy(() => import('./pages/ModelAnalytics'));
const DatasetExplorer = lazy(() => import('./pages/DatasetExplorer'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const About = lazy(() => import('./pages/About'));

function NotFound() {
  return <EmptyState icon={<Compass size={20} />} title="Page not found" action={<Link className="btn sm" to="/">Back to the dashboard</Link>}>That page doesn't exist in TRIP.AI.</EmptyState>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Suspense fallback={<Loading label="Loading…" />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/routes" element={<RoutePlanner />} />
            <Route path="/predict" element={<Predictions />} />
            <Route path="/congestion" element={<Congestion />} />
            <Route path="/models" element={<ModelAnalytics />} />
            <Route path="/dataset" element={<DatasetExplorer />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </Layout>
    </BrowserRouter>
  );
}
