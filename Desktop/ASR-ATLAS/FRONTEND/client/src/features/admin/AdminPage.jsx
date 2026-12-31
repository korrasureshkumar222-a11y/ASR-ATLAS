import { useState } from 'react';
import {
  useAdminImports,
  useAiUsage,
  useAssignments,
  useAuditLog,
  useBackups,
  useCorrections,
  useCreateAssignment,
  useDataQuality,
  useEndAssignment,
  useHealth,
  useReconciliation,
  useResolveDataQuality,
  useSaveUser,
  useStartBackup,
  useStartImport,
  useUsers
} from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateView';
import PageHeader from '../../components/PageHeader';

const emptyUser = { name: '', username: '', password: '', role: 'ENGINEER', mandals: [], department: '', phone: '' };

export default function AdminPage() {
  const [filters, setFilters] = useState({ role: '', q: '' });
  const users = useUsers(filters);
  const health = useHealth();
  const aiUsage = useAiUsage();
  const assignments = useAssignments({});
  const imports = useAdminImports();
  const reconciliation = useReconciliation();
  const dataQuality = useDataQuality({});
  const corrections = useCorrections({});
  const audit = useAuditLog({});
  const backups = useBackups();
  const startImport = useStartImport();
  const resolveIssue = useResolveDataQuality();
  const startBackup = useStartBackup();
  const createAssignment = useCreateAssignment();
  const endAssignment = useEndAssignment();
  const saveUser = useSaveUser();
  const [form, setForm] = useState(emptyUser);
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState('');
  const [release, setRelease] = useState('');
  const [cutoffDate, setCutoffDate] = useState('');
  const [assignment, setAssignment] = useState({ workAppId: '', engineerId: '', from: '' });

  function update(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.name === 'mandals' ? event.target.value.split(',').map((value) => value.trim()).filter(Boolean) : event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setMessage('');
    try {
      const values = editingId
        ? { name: form.name, role: form.role, mandals: form.mandals, department: form.department, phone: form.phone, active: form.active, ...(form.password ? { password: form.password } : {}) }
        : form;
      await saveUser.mutateAsync({ id: editingId, values });
      setForm(emptyUser);
      setEditingId(null);
      setMessage('User saved.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  return (
    <>
      <PageHeader title="Administration" subtitle="Manage users and role-based access" />
      <section className="health-card">
        {health.isPending && <LoadingState label="Checking backend health..." />}
        {health.isError && <ErrorState error={health.error} retry={health.refetch} />}
        {health.data?.data && (
          <div className="notice">
            API: {health.data.data.ok ? 'Available' : 'Unavailable'} · Database: {health.data.data.db ?? 'Not recorded'} · Storage: {health.data.data.storage ?? 'Not recorded'} · Queue: {health.data.data.queue ?? 'Not recorded'}
          </div>
        )}
      </section>
      <section className="filter-panel">
        <label>Role filter<select value={filters.role} onChange={(event) => setFilters((current) => ({ ...current, role: event.target.value }))}><option value="">All roles</option>{['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER'].map((role) => <option key={role}>{role}</option>)}</select></label>
        <label>Search users<input value={filters.q} onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))} placeholder="Name or username" /></label>
      </section>
      <form className="admin-form" onSubmit={submit}>
        {message && <div className="notice">{message}</div>}
        {Object.entries({ name: 'Name', username: 'Username', password: 'Password', department: 'Department', phone: 'Phone' }).map(([key, label]) => <label key={key}>{label}<input type={key === 'password' ? 'password' : 'text'} name={key} value={form[key]} onChange={update} required={['name', 'username', 'password'].includes(key)} /></label>)}
        <label>Role<select name="role" value={form.role} onChange={update}>{['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER'].map((role) => <option key={role}>{role}</option>)}</select></label>
        <label>Mandals (comma separated)<input name="mandals" value={form.mandals.join(',')} onChange={update} /></label>
        {editingId && <label><input type="checkbox" checked={form.active !== false} onChange={(event) => setForm((current) => ({ ...current, active: event.target.checked }))} /> Active</label>}
        <div className="button-row">
          <button className="button primary" disabled={saveUser.isPending}>{saveUser.isPending ? 'Saving...' : editingId ? 'Save changes' : 'Create user'}</button>
          {editingId && <button type="button" className="button secondary" onClick={() => { setEditingId(null); setForm(emptyUser); }}>Cancel edit</button>}
        </div>
      </form>
      <h2>Users</h2>
      {users.isPending && <LoadingState />}
      {users.isError && <ErrorState error={users.error} retry={users.refetch} />}
      {users.data?.data?.length === 0 && <EmptyState />}
      <div className="record-list">
        {users.data?.data?.map((user) => (
          <article className="record-row" key={user.id}>
            <strong>{user.name}</strong>
            <span>{user.username} · {user.role} · {(user.mandals || []).join(', ') || 'All mandals'} · {user.active === false ? 'Inactive' : 'Active'}</span>
            <button type="button" className="button secondary" onClick={() => { setEditingId(user.id); setForm({ name: user.name || '', username: user.username || '', password: '', role: user.role || 'ENGINEER', mandals: user.mandals || [], department: user.department || '', phone: user.phone || '', active: user.active !== false }); }}>Edit user</button>
          </article>
        ))}
      </div>
      <h2>Imports</h2>
      <form className="admin-form" onSubmit={async (event) => { event.preventDefault(); setMessage(''); try { await startImport.mutateAsync({ release, cutoffDate }); setMessage('Import started.'); } catch (error) { setMessage(error.message); } }}>
        <label>Release<input value={release} onChange={(event) => setRelease(event.target.value)} required /></label>
        <label>Cutoff date<input type="date" value={cutoffDate} onChange={(event) => setCutoffDate(event.target.value)} required /></label>
        <button className="button secondary" disabled={startImport.isPending}>Run import</button>
      </form>
      {imports.isPending && <LoadingState />}
      {imports.isError && <ErrorState error={imports.error} retry={imports.refetch} />}
      {imports.data?.data?.length ? imports.data.data.map((item) => <div className="record-row" key={item.id}><strong>{item.release}</strong><span>{item.at || 'Not recorded'} · {JSON.stringify(item.counts || {})}</span></div>) : <EmptyState label="No imports recorded." />}
      <h2>Reconciliation</h2>
      {reconciliation.isPending && <LoadingState />}
      {reconciliation.isError && <ErrorState error={reconciliation.error} retry={reconciliation.refetch} />}
      {reconciliation.data?.data?.rows?.map((item) => <div className="record-row" key={`${item.mandal}-${item.metric}`}><strong>{item.mandal} · {item.metric}</strong><span>Expected {item.expected ?? 'Not recorded'} · Actual {item.actual ?? 'Not recorded'} · {item.match ? 'Match' : 'Mismatch'}</span></div>)}
      <h2>Data quality</h2>
      {dataQuality.isPending && <LoadingState />}
      {dataQuality.isError && <ErrorState error={dataQuality.error} retry={dataQuality.refetch} />}
      {dataQuality.data?.data?.length ? dataQuality.data.data.map((item) => <article className="record-row" key={item.id}><strong>{item.type}</strong><span>{item.appId || 'Not recorded'} · {item.detail || 'Not recorded'}</span>{item.status !== 'RESOLVED' && <button className="button secondary" onClick={async () => { try { await resolveIssue.mutateAsync({ id: item.id, values: { action: 'CONFIRM', note: 'Confirmed by admin' } }); setMessage('Issue resolved.'); } catch (error) { setMessage(error.message); } }}>Confirm issue</button>}</article>) : <EmptyState label="No data-quality issues." />}
      <h2>Corrections</h2>
      {corrections.isPending && <LoadingState />}
      {corrections.isError && <ErrorState error={corrections.error} retry={corrections.refetch} />}
      {corrections.data?.data?.length ? corrections.data.data.map((item, index) => <div className="record-row" key={`${item.field}-${index}`}><strong>{item.field}</strong><span>{item.oldValue ?? 'Not recorded'} → {item.newValue ?? 'Not recorded'} · {item.by || 'Not recorded'} · {item.at || 'Not recorded'}</span></div>) : <EmptyState label="No corrections." />}
      <h2>Audit log</h2>
      {audit.isPending && <LoadingState />}
      {audit.isError && <ErrorState error={audit.error} retry={audit.refetch} />}
      {audit.data?.data?.length ? audit.data.data.map((item, index) => <div className="record-row" key={`${item.entity}-${index}`}><strong>{item.entity || 'Not recorded'}</strong><span>{item.action || 'Not recorded'} · {item.by || 'Not recorded'} · {item.at || 'Not recorded'}</span></div>) : <EmptyState label="No audit entries." />}
      <h2>Assignments</h2>
      <form className="admin-form" onSubmit={async (event) => { event.preventDefault(); setMessage(''); try { await createAssignment.mutateAsync(assignment); setAssignment({ workAppId: '', engineerId: '', from: '' }); setMessage('Assignment created.'); } catch (error) { setMessage(error.message); } }}>
        <label>Work appId<input value={assignment.workAppId} onChange={(event) => setAssignment((current) => ({ ...current, workAppId: event.target.value }))} required /></label>
        <label>Engineer user ID<input value={assignment.engineerId} onChange={(event) => setAssignment((current) => ({ ...current, engineerId: event.target.value }))} required /></label>
        <label>From date<input type="date" value={assignment.from} onChange={(event) => setAssignment((current) => ({ ...current, from: event.target.value }))} required /></label>
        <button className="button secondary" disabled={createAssignment.isPending}>Create assignment</button>
      </form>
      {assignments.isPending && <LoadingState />}
      {assignments.isError && <ErrorState error={assignments.error} retry={assignments.refetch} />}
      {assignments.data?.data?.length ? assignments.data.data.map((item) => <div className="record-row" key={item.id}><strong>{item.workAppId || item.work?.appId}</strong><span>{item.engineerId || 'Not recorded'} · {item.from || 'Not recorded'} · {item.to || 'Active'}</span>{!item.to && <button className="button secondary" onClick={async () => { try { await endAssignment.mutateAsync({ id: item.id, to: new Date().toISOString().slice(0, 10) }); setMessage('Assignment ended.'); } catch (error) { setMessage(error.message); } }}>End assignment</button>}</div>) : <EmptyState label="No assignments." />}
      <h2>AI usage</h2>
      {aiUsage.isPending && <LoadingState />}
      {aiUsage.isError && <ErrorState error={aiUsage.error} retry={aiUsage.refetch} />}
      {aiUsage.data?.data?.length ? aiUsage.data.data.map((item, index) => <div className="record-row" key={`${item.provider}-${index}`}><strong>{item.provider || 'Not recorded'} · {item.model || 'Not recorded'}</strong><span>Calls {item.calls ?? 'Not recorded'} · Failures {item.failures ?? 'Not recorded'} · Estimated cost {item.estimatedCost ?? 'Not recorded'}</span></div>) : <EmptyState label="No AI usage." />}
      <h2>Backups</h2>
      <button className="button secondary" onClick={() => startBackup.mutate()} disabled={startBackup.isPending}>Start backup</button>
      {backups.isPending && <LoadingState />}
      {backups.isError && <ErrorState error={backups.error} retry={backups.refetch} />}
      {backups.data?.data?.length ? backups.data.data.map((item) => <div className="record-row" key={item.id}><strong>{item.id}</strong><span>{item.at || 'Not recorded'} · {item.status || 'Not recorded'} · {JSON.stringify(item.counts || {})}</span></div>) : <EmptyState label="No backups." />}
    </>
  );
}
