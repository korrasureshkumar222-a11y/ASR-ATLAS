import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAiDecision, useMe, usePhotoAi, usePhotoUrl, useReport, useRetryAi, useReviewReport } from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState, NotRecorded } from '../../components/StateView';

export default function ReportPage() {
  const { id } = useParams();
  const report = useReport(id);
  const review = useReviewReport();
  const me = useMe();
  const retryAi = useRetryAi();
  const aiDecision = useAiDecision();
  const [decision, setDecision] = useState('ACCEPT');
  const [reason, setReason] = useState('');
  const [deadline, setDeadline] = useState('');
  const [message, setMessage] = useState('');
  const [aiAgree, setAiAgree] = useState(true);
  const [aiNote, setAiNote] = useState('');
  const data = report.data?.data;
  const photoId = data?.photos?.[0]?.id;
  const previousPhotoId = data?.previousPhotoId;
  const photo = usePhotoUrl(photoId);
  const previousPhoto = usePhotoUrl(previousPhotoId);
  const ai = usePhotoAi(photoId);
  const role = me.data?.data?.role;

  async function submit(event) {
    event.preventDefault();
    setMessage('');
    try {
      await review.mutateAsync({ id, decision, reason: reason || null, deadline: deadline || null });
      setMessage('Review submitted.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function submitAiDecision(event) {
    event.preventDefault();
    setMessage('');
    try {
      await aiDecision.mutateAsync({ id: photoId, agree: aiAgree, note: aiNote });
      setMessage('AI decision recorded.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  if (report.isPending) return <LoadingState />;
  if (report.isError) return <ErrorState error={report.error} retry={report.refetch} />;
  if (!data) return <EmptyState />;

  return (
    <>
      <h1>Report review</h1>
      <p>{data.workAppId} · {data.capturedAt || 'Not recorded'} · progress {data.progress ?? 'Not recorded'}</p>
      {photo.isPending && <LoadingState />}
      <div className="photo-comparison">
        <figure>
          <figcaption>Previous photo</figcaption>
          {previousPhoto.isPending && <LoadingState />}
          {previousPhoto.data?.data?.url ? <img src={previousPhoto.data.data.url} alt="Previous field report" /> : <p>Not recorded</p>}
        </figure>
        <figure>
          <figcaption>Current photo</figcaption>
          {photo.data?.data?.url ? <img src={photo.data.data.url} alt="Submitted field report" /> : <p>Not recorded</p>}
        </figure>
      </div>
      {data.photos?.[0]?.gps && <p>GPS: {data.photos[0].gps.lat}, {data.photos[0].gps.lng} · accuracy {data.photos[0].gps.accuracyM ?? 'Not recorded'}m · distance <NotRecorded value={data.photos[0].distanceM} />m</p>}
      {data.photos?.[0]?.flags?.length ? <div className="badges">{data.photos[0].flags.map((flag) => <span key={flag}>{flag}</span>)}</div> : <p>No photo flags recorded.</p>}
      <dl className="details-list">
        <div><dt>Stage</dt><dd>{data.stage ?? 'Not recorded'}</dd></div>
        <div><dt>Work done</dt><dd>{data.workDone ?? 'Not recorded'}</dd></div>
        <div><dt>Bottleneck</dt><dd>{data.bottleneck ?? 'Not recorded'}</dd></div>
        <div><dt>Next action</dt><dd>{data.nextAction ?? 'Not recorded'}</dd></div>
      </dl>
      {data.review && (
        <section className="notice">
          <h2>Review decision</h2>
          <p>{data.review.decision || 'Not recorded'} · {data.review.at || 'Not recorded'}</p>
          <p>Reason: {data.review.reason ?? 'Not recorded'}</p>
          <p>Deadline: {data.review.deadline ?? 'Not recorded'}</p>
        </section>
      )}
      <section className="ai-panel">
        <h2>AI comparison</h2>
        <p className="notice"><strong>AI advises. The engineer decides.</strong></p>
        {ai.isPending && <LoadingState />}
        {ai.isError && <ErrorState error={ai.error} retry={ai.refetch} />}
        {ai.data?.data ? (
          <>
            <p>Status: {ai.data.data.status || 'Not recorded'} · Result: {['visible_progress', 'no_visible_change', 'possible_damage', 'cannot_compare'].includes(ai.data.data.result) ? ai.data.data.result : 'Not recorded'} · Gap: {ai.data.data.gapDays ?? 'Not recorded'} days</p>
            <p>Visible evidence: {ai.data.data.visibleEvidence?.join(', ') || 'Not recorded'}</p>
            <p>Not visible: {ai.data.data.notVisible?.join(', ') || 'Not recorded'}</p>
            <p>Uncertainty: {ai.data.data.uncertainty ?? 'Not recorded'}</p>
            <p>Reason: {ai.data.data.reason ?? 'Not recorded'}</p>
            {['ADMIN', 'REVIEWER'].includes(role) && ai.data.data.status === 'FAILED' && (
              <button className="button secondary" onClick={() => retryAi.mutate(photoId)} disabled={retryAi.isPending}>Retry AI</button>
            )}
            {['REVIEWER', 'DEE', 'EE'].includes(role) && (
              <form className="review-form" onSubmit={submitAiDecision}>
                <label>AI decision<select value={aiAgree ? 'AGREE' : 'DISAGREE'} onChange={(event) => setAiAgree(event.target.value === 'AGREE')}><option>AGREE</option><option>DISAGREE</option></select></label>
                <label>Note<textarea value={aiNote} onChange={(event) => setAiNote(event.target.value)} required /></label>
                <button className="button secondary" disabled={aiDecision.isPending}>Record AI decision</button>
              </form>
            )}
          </>
        ) : <p>AI pending or no AI result recorded.</p>}
      </section>
      {role === 'REVIEWER' && <form className="review-form" onSubmit={submit}>
        {message && <div className="notice">{message}</div>}
        <label>Decision<select value={decision} onChange={(event) => setDecision(event.target.value)}><option>ACCEPT</option><option>RETURN</option></select></label>
        {decision === 'RETURN' && <><label>Reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} required /></label><label>Deadline<input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} required /></label></>}
        <button className="button primary" disabled={review.isPending}>{review.isPending ? 'Submitting...' : 'Submit review'}</button>
      </form>}
    </>
  );
}
