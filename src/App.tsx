/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AccountProvider } from './contexts/AccountContext';
import { StrategyProvider } from './contexts/StrategyContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { motion } from 'motion/react';
import './styles/ink.css';

// Lazy-loaded routes for performance & production code-splitting
const Dashboard = lazy(() => import('./pages/Overview').then(m => ({ default: m.Overview })));
const Accounts = lazy(() => import('./pages/Accounts').then(m => ({ default: m.Accounts })));
const Trades = lazy(() => import('./pages/Trades').then(m => ({ default: m.Trades })));
const Futures = lazy(() => import('./pages/Futures').then(m => ({ default: m.Futures })));
const AIEngine = lazy(() => import('./pages/Coach').then(m => ({ default: m.Coach })));
const Profile = lazy(() => import('./pages/Profile').then(m => ({ default: m.Profile })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const Goals = lazy(() => import('./pages/Goals').then(m => ({ default: m.Goals })));
const Calendar = lazy(() => import('./pages/Calendar').then(m => ({ default: m.Calendar })));
const Rules = lazy(() => import('./pages/Rules').then(m => ({ default: m.Rules })));
const Report = lazy(() => import('./pages/Report').then(m => ({ default: m.Report })));
const ResetPassword = lazy(() => import('./pages/ResetPassword').then(m => ({ default: m.ResetPassword })));
const Login = lazy(() => import('./pages/Login').then(m => ({ default: m.Login })));
const Onboarding = lazy(() => import('./pages/Onboarding').then(m => ({ default: m.Onboarding })));

/** Full-screen loading state, shown outside the app layout: a small breathing green orb on the ink background */
function LoadingScreen({ label }: { label: string }) {
  return (
    <div className="ink min-h-screen flex flex-col items-center justify-center gap-4" role="status" aria-live="polite">
      <span className="relative inline-flex w-7 h-7" aria-hidden>
        <motion.span className="absolute inset-0 rounded-full" style={{ background: 'var(--i-up)' }} animate={{ scale: [1, 1.7], opacity: [0.35, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }} />
        <span className="absolute inset-0 rounded-full" style={{ background: 'radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--i-up) 55%, white), var(--i-up) 55%, color-mix(in srgb, var(--i-up) 55%, black))', boxShadow: '0 0 18px color-mix(in srgb, var(--i-up) 35%, transparent), inset 0 1px 1px rgba(255,255,255,.35)' }} />
      </span>
      <span className="text-[12.5px] ink-t3">{label}</span>
    </div>
  );
}

function PageLoadingFallback() {
  return <LoadingScreen label="Loading" />;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, userProfile, loading, passwordRecovery } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen label="Loading your session" />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Arrived from a password reset email: set the new password before anything else
  if (passwordRecovery) {
    return <Navigate to="/reset-password" replace />;
  }

  if (userProfile && !userProfile.onboardingCompleted && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  if (userProfile && userProfile.onboardingCompleted && location.pathname === '/onboarding') {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AccountProvider>
          <StrategyProvider>
            <BrowserRouter>
              <Suspense fallback={<PageLoadingFallback />}>
                <Routes>
                  <Route path="/login" element={<Login />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
                  <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
                    <Route index element={<Navigate to="/dashboard" replace />} />
                    <Route path="dashboard" element={<Dashboard />} />
                    <Route path="goals" element={<Goals />} />
                    <Route path="accounts" element={<Accounts />} />
                    <Route path="trades" element={<Trades />} />
                    <Route path="ai-engine" element={<AIEngine />} />
                    <Route path="futures" element={<Futures />} />
                    <Route path="calendar" element={<Calendar />} />
                    <Route path="rules" element={<Rules />} />
                    <Route path="report" element={<Report />} />
                    <Route path="settings" element={<Settings />} />
                    <Route path="profile" element={<Profile />} />
                    <Route path="*" element={<Navigate to="/dashboard" replace />} />
                  </Route>
                </Routes>
              </Suspense>
            </BrowserRouter>
          </StrategyProvider>
        </AccountProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

