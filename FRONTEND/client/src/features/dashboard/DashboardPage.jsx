import { Link } from 'react-router-dom';
import { useDashboardQueues, useSummary } from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState, NotRecorded } from '../../components/StateView';
import PageHeader from '../../components/PageHeader';

export default function DashboardPage() {
  const queues = useDashboardQueues();
  const summary = useSummary({});

  return (
    <>
      <PageHeader title="District dashboard" subtitle="Live work status from the ASR Atlas backend" />
      {summary.isPending && <LoadingState />}
      {summary.isError && <ErrorState error={summary.error} retry={summary.refetch} />}
      {summary.data?.data && (
        <section className="metric-grid">
          {[
            ['Total works', summary.data.data.total],
            ['Unmapped', summary.data.data.unmapped],
            ...Object.entries(summary.data.data.byStatus || {}).map(([key, value]) => [key.replaceAll('_', ' '), value])
          ].map(([label, value]) => (
            <article className="metric-card" key={label}>
              <span>{label}</span>
              <strong><NotRecorded value={value} /></strong>
            </article>
          ))}
        </section>
      )}
      <h2>Action queues</h2>
      {queues.isPending && <LoadingState />}
      {queues.isError && <ErrorState error={queues.error} retry={queues.refetch} />}
      {queues.data?.data?.length === 0 && <EmptyState label="No action queues are available." />}
      <section className="queue-grid">
        {queues.data?.data?.map((queue) => (
          <Link className="queue-card" key={queue.key} to={`/dashboard/queue/${queue.key}?${new URLSearchParams(queue.filter || {}).toString()}`}>
            <span>{queue.label}</span><strong>{queue.count ?? 'Not recorded'}</strong>
          </Link>
        ))}
      </section>
    </>
  );
}
