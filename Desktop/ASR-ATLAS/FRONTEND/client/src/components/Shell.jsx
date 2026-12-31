import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useLogout, useMarkNotificationRead, useNotifications } from '../api/hooks';
import { getPendingReportCount } from '../offline/db';

const links = [
  ['Dashboard', '/dashboard', ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER']],
  ['Atlas', '/atlas', ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER']],
  ['Engineer', '/engineer', ['ENGINEER']],
  ['Review', '/review', ['REVIEWER', 'ADMIN', 'ENGINEER']],
  ['Admin', '/admin', ['ADMIN']],
  ['Change password', '/change-password', ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER']],
  ['Extras', '/extras', ['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER']],
];

export default function Shell({ user }) {
  const [open, setOpen] = useState(false);
  const [pendingReports, setPendingReports] = useState(0);
  const navigate = useNavigate();
  const logout = useLogout();
  const notifications = useNotifications();
  const markRead = useMarkNotificationRead();

  useEffect(() => {
    getPendingReportCount(user.id).then(setPendingReports);
  }, [user.id]);

  useEffect(() => {
    if (!pendingReports) return undefined;
    const beforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [pendingReports]);

  async function handleLogout() {
    const unsynced = await getPendingReportCount(user.id);
    if (unsynced && !window.confirm(`${unsynced} field report(s) have not synced. Logout anyway? The drafts will remain on this device.`)) return;
    await logout.mutateAsync();
    navigate('/login');
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="menu-button" aria-label="Toggle menu" onClick={() => setOpen(!open)}>☰</button>
        <NavLink to="/dashboard" className="brand">ASR <strong>Atlas</strong></NavLink>
        <div className="topbar-actions">
          <select className="notification-select" aria-label="Notifications" value="" onChange={(event) => event.target.value && markRead.mutate(event.target.value)}>
            <option value="">Notifications ({notifications.data?.data?.filter((item) => !item.readAt).length ?? 0})</option>
            {notifications.data?.data?.map((item) => <option key={item.id} value={item.id}>{item.text}</option>)}
          </select>
          <span className="user-name">{user.name}</span>
          <button className="button subtle" onClick={handleLogout}>Logout</button>
        </div>
      </header>
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <nav>
          {links.filter(([, , roles]) => roles.includes(user.role)).map(([label, to]) => (
            <NavLink key={to} to={to} onClick={() => setOpen(false)}>{label}</NavLink>
          ))}
        </nav>
      </aside>
      <main><Outlet /></main>
    </div>
  );
}
