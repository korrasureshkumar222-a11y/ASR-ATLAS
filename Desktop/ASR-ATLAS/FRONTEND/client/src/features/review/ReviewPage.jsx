import { Link } from 'react-router-dom';
import { useMe, useReports } from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateView';
import PageHeader from '../../components/PageHeader';

export default function ReviewPage() {
  const me = useMe();
  const role = me.data?.data?.role;
  const reports = useReports({ status: role === 'ENGINEER' ? 'RETURNED' : 'SUBMITTED', page: 1, limit: 50 });
  return (
    <>
      <PageHeader title={role === 'ENGINEER' ? 'Returned reports' : 'Review reports'} subtitle={role === 'ENGINEER' ? 'Review reasons and required deadlines' : 'Approve or return engineer field reports'} />
      {reports.isPending && <LoadingState />}
      {reports.isError && <ErrorState error={reports.error} retry={reports.refetch} />}
      {reports.data?.data?.length === 0 && <EmptyState label="No reports are waiting for review." />}
      <div className="record-list">
        {reports.data?.data?.map((report) => (
          <Link className="record-row" key={report.id} to={`/reports/${encodeURIComponent(report.id)}`}>
            <strong>{report.workAppId}</strong>
            <span>{report.status} · {report.capturedAt || 'Not recorded'} · progress {report.progress ?? 'Not recorded'}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
