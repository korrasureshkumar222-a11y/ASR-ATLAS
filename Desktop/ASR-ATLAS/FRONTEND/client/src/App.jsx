import { useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useMe } from './api/hooks';
import Shell from './components/Shell';
import { ErrorState, LoadingState } from './components/StateView';
import LoginPage from './features/auth/LoginPage';
import ChangePasswordPage from './features/auth/ChangePasswordPage';
import DashboardPage from './features/dashboard/DashboardPage';
import QueuePage from './features/dashboard/QueuePage';
import AtlasPage from './features/atlas/AtlasPage';
import VillagePage from './features/village/VillagePage';
import WorkPage from './features/work/WorkPage';
import EngineerPage from './features/field/EngineerPage';
import ReviewPage from './features/review/ReviewPage';
import ReportPage from './features/review/ReportPage';
import AdminPage from './features/admin/AdminPage';
import ExtrasPage from './features/extras/ExtrasPage';

const roles = {
  dashboard: ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER'],
  atlas: ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER'],
  village: ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER'],
  work: ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER'],
  engineer: ['ENGINEER'],
  review: ['REVIEWER', 'ADMIN', 'ENGINEER'],
  admin: ['ADMIN'],
  extras: ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER']
};

function ProtectedLayout() {
  const me = useMe();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!me.data?.data) return undefined;
    const socket = io({ withCredentials: true });
    const invalidate = () => {
      queryClient.invalidateQueries();
    };
    socket.on('report:created', invalidate);
    socket.on('report:reviewed', invalidate);
    socket.on('ai:completed', invalidate);
    socket.on('notification:new', invalidate);
    return () => socket.disconnect();
  }, [me.data?.data, queryClient]);

  if (me.isPending) return <LoadingState label="Checking your session..." />;
  if (me.isError && me.error?.status === 401) return <Navigate to="/login" replace />;
  if (me.isError) return <ErrorState error={me.error} retry={me.refetch} />;
  if (!me.data?.data) return <Navigate to="/login" replace />;
  return <Shell user={me.data.data}><Outlet /></Shell>;
}

function RoleRoute({ allowed, children }) {
  const me = useMe();
  if (!allowed.includes(me.data?.data?.role)) return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  const location = useLocation();
  useEffect(() => {
    document.title = `${location.pathname === '/login' ? 'Sign in' : 'ASR Atlas'} | ASR Atlas`;
  }, [location.pathname]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<RoleRoute allowed={roles.dashboard}><DashboardPage /></RoleRoute>} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="/dashboard/queue/:key" element={<RoleRoute allowed={roles.dashboard}><QueuePage /></RoleRoute>} />
        <Route path="/atlas" element={<RoleRoute allowed={roles.atlas}><AtlasPage /></RoleRoute>} />
        <Route path="/villages/:appId" element={<RoleRoute allowed={roles.village}><VillagePage /></RoleRoute>} />
        <Route path="/works/:appId" element={<RoleRoute allowed={roles.work}><WorkPage /></RoleRoute>} />
        <Route path="/engineer" element={<RoleRoute allowed={roles.engineer}><EngineerPage /></RoleRoute>} />
        <Route path="/review" element={<RoleRoute allowed={roles.review}><ReviewPage /></RoleRoute>} />
        <Route path="/reports/:id" element={<RoleRoute allowed={roles.review}><ReportPage /></RoleRoute>} />
        <Route path="/admin" element={<RoleRoute allowed={roles.admin}><AdminPage /></RoleRoute>} />
        <Route path="/extras" element={<RoleRoute allowed={roles.extras}><ExtrasPage /></RoleRoute>} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
