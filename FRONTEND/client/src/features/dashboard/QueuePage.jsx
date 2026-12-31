import { useSearchParams, useParams } from 'react-router-dom';
import { useExportQueue, useQueueRecords } from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateView';

export default function QueuePage() {
  const { key } = useParams();
  const [searchParams] = useSearchParams();
  const params = Object.fromEntries(searchParams.entries());
  const query = useQueueRecords(key, params);
  const exportQueue = useExportQueue(key);

  return (
    <>
      <div className="page-header">
        <h1>{key.replaceAll('_', ' ')}</h1>
        <button className="button secondary" onClick={() => exportQueue.mutate(params)} disabled={exportQueue.isPending}>Export queue</button>
      </div>
      {query.isPending && <LoadingState />}
      {query.isError && <ErrorState error={query.error} retry={query.refetch} />}
      {query.data?.data?.length === 0 && <EmptyState />}
      <div className="record-list">
        {query.data?.data?.map((record) => <article key={record.appId || record.id}>{JSON.stringify(record)}</article>)}
      </div>
    </>
  );
}
