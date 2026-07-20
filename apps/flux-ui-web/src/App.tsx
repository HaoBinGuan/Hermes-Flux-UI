import { Routes, Route } from 'react-router-dom';
import { WebLayout } from './layout/WebLayout.js';
import { Landing } from './pages/Landing.js';
import { Marketplace } from './pages/Marketplace.js';
import { ComponentDetail } from './pages/ComponentDetail.js';
import { PluginDetail } from './pages/PluginDetail.js';
import { Docs } from './pages/Docs.js';

export default function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <WebLayout>
            <Landing />
          </WebLayout>
        }
      />
      <Route
        path="/marketplace"
        element={
          <WebLayout>
            <Marketplace />
          </WebLayout>
        }
      />
      <Route
        path="/components/:id"
        element={<ComponentDetail />}
      />
      <Route
        path="/plugins/:id"
        element={<PluginDetail />}
      />
      <Route
        path="/docs"
        element={<Docs />}
      />
      <Route
        path="/docs/:slug"
        element={<Docs />}
      />
    </Routes>
  );
}
