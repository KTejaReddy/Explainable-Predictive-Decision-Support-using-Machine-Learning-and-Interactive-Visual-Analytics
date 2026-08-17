import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { useAuth } from "./lib/auth";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Datasets from "./pages/Datasets";
import DatasetDetail from "./pages/DatasetDetail";
import Features from "./pages/Features";
import Training from "./pages/Training";
import Registry from "./pages/Registry";
import ModelDetail from "./pages/ModelDetail";
import Predict from "./pages/Predict";
import Explain from "./pages/Explain";
import Scenario from "./pages/Scenario";
import Analytics from "./pages/Analytics";
import Reports from "./pages/Reports";
import Assistant from "./pages/Assistant";
import Integrations from "./pages/Integrations";
import Admin from "./pages/Admin";
import Settings from "./pages/Settings";

function Protected({ children, permission }: { children: React.ReactNode; permission?: string }) {
  const { user, permissions, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-base-950">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-base-600 border-t-accent" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (permission && !permissions.includes(permission)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-base-950">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-base-600 border-t-accent" />
      </div>
    );
  }
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/datasets" element={<Protected permission="datasets.view"><Datasets /></Protected>} />
        <Route path="/datasets/:id" element={<Protected permission="datasets.view"><DatasetDetail /></Protected>} />
        <Route path="/features" element={<Protected permission="features.run"><Features /></Protected>} />
        <Route path="/training" element={<Protected permission="models.train"><Training /></Protected>} />
        <Route path="/registry" element={<Protected permission="models.view"><Registry /></Protected>} />
        <Route path="/registry/:id" element={<Protected permission="models.view"><ModelDetail /></Protected>} />
        <Route path="/predict" element={<Protected permission="predict.run"><Predict /></Protected>} />
        <Route path="/explain" element={<Protected permission="explain.view"><Explain /></Protected>} />
        <Route path="/scenarios" element={<Protected permission="scenarios.run"><Scenario /></Protected>} />
        <Route path="/analytics" element={<Protected permission="analytics.view"><Analytics /></Protected>} />
        <Route path="/reports" element={<Protected permission="reports.run"><Reports /></Protected>} />
        <Route path="/assistant" element={<Protected permission="ai.chat"><Assistant /></Protected>} />
        <Route path="/integrations" element={<Protected permission="ai.manage"><Integrations /></Protected>} />
        <Route path="/admin" element={<Protected permission="admin.users"><Admin /></Protected>} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
