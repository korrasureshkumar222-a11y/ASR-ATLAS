export function LoadingState({ label = 'Loading...' }) {
  return <div className="state-card" role="status">{label}</div>;
}

export function EmptyState({ label = 'No records found.' }) {
  return <div className="state-card">{label}</div>;
}

export function ErrorState({ error, retry }) {
  return (
    <div className="state-card error-state" role="alert">
      <p>{error?.message || 'The request failed.'}</p>
      {retry && <button className="button secondary" onClick={retry}>Retry</button>}
    </div>
  );
}

export function OfflineState() {
  return <div className="notice offline">You are offline. Saved data remains available.</div>;
}

export function NotRecorded({ value }) {
  return <span>{value ?? 'Not recorded'}</span>;
}
