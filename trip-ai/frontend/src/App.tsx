import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Loading } from './components/ui';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Explore = lazy(() => import('./pages/Explore'));
const RoutePlanner = lazy(() => import('./pages/RoutePlanner'));
const Predictions = lazy(() => import('./pages/Predictions'));
const Congestion = lazy(() => import('./pages/Congestion'));
const ModelAnalytics = lazy(() => import('./pages/ModelAnalytics'));
const DatasetExplorer = lazy(() => import('./pages/DatasetExplorer'));
const About = lazy(() => import('./pages/About'));

function NotFound() {
  return <div className="card card-b"><h3>Page not found</h3><p>That page doesn't exist. <Link to="/">Back to the dashboard</Link>.</p></div>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Suspense fallback={<Loading label="Loading TRIP.AI…" />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/routes" element={<RoutePlanner />} />
            <Route path="/predict" element={<Predictions />} />
            <Route path="/congestion" element={<Congestion />} />
            <Route path="/models" element={<ModelAnalytics />} />
            <Route path="/dataset" element={<DatasetExplorer />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </Layout>
    </BrowserRouter>
  );
}
