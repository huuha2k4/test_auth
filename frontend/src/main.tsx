import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage, RegisterPage } from './auth-pages';
import { Dashboard } from './dashboard';
import { SessionProvider, useSession } from './session';
import './styles.css';

function ProtectedDashboard() {
  const { session } = useSession();
  return session ? <Dashboard session={session} /> : <Navigate to="/login" replace />;
}

function App() {
  return <BrowserRouter><SessionProvider>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/dashboard" element={<ProtectedDashboard />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  </SessionProvider></BrowserRouter>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
