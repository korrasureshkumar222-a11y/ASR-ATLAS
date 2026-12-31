import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  useCreateHabitationProposal,
  useDecideHabitationProposal,
  useHabitation,
  useHabitationProposals,
  useMe,
  useUpdateHabitation
} from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState, NotRecorded } from '../../components/StateView';

export default function VillagePage() {
  const { appId } = useParams();
  const village = useHabitation(appId);
  const me = useMe();
  const updateHabitation = useUpdateHabitation(appId);
  const proposals = useHabitationProposals('');
  const createProposal = useCreateHabitationProposal();
  const decideProposal = useDecideHabitationProposal();
  const [access, setAccess] = useState('');
  const [doliStatus, setDoliStatus] = useState('');
  const [households, setHouseholds] = useState('');
  const [reason, setReason] = useState('');
  const [proposal, setProposal] = useState({ name: '', mandal: '', gp: '', longitude: '', latitude: '', note: '' });
  const [decisionReason, setDecisionReason] = useState('');
  const [message, setMessage] = useState('');
  const role = me.data?.data?.role;

  async function updateVillage(event) {
    event.preventDefault();
    setMessage('');
    try {
      await updateHabitation.mutateAsync({
        ...(access ? { access } : {}),
        ...(doliStatus ? { doliStatus } : {}),
        ...(households !== '' ? { households: Number(households) } : {}),
        reason
      });
      setMessage('Village information updated.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function submitProposal(event) {
    event.preventDefault();
    setMessage('');
    try {
      await createProposal.mutateAsync({
        name: proposal.name,
        mandal: proposal.mandal,
        gp: proposal.gp,
        location: [Number(proposal.longitude), Number(proposal.latitude)],
        note: proposal.note
      });
      setProposal({ name: '', mandal: '', gp: '', longitude: '', latitude: '', note: '' });
      setMessage('Habitation proposal submitted.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function decide(id, approve) {
    setMessage('');
    try {
      await decideProposal.mutateAsync({ id, approve, reason: decisionReason });
      setDecisionReason('');
      setMessage(approve ? 'Proposal approved.' : 'Proposal rejected.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  if (village.isPending) return <LoadingState />;
  if (village.isError) return <ErrorState error={village.error} retry={village.refetch} />;
  if (!village.data?.data) return <EmptyState />;
  const data = village.data.data;

  return (
    <>
      <h1>{data.name || 'Not recorded'}</h1>
      <p>{data.mandal || 'Not recorded'} · {data.gp || 'Not recorded'} · <NotRecorded value={data.access} /></p>
      <div className="badges">
        {data.noLinkedWork && <span>No linked work</span>}
        {data.noRoadWork && <span>No road work</span>}
      </div>
      {message && <div className="notice">{message}</div>}
      {['ADMIN', 'DISTRICT_OFFICER'].includes(role) && (
        <form className="admin-form" onSubmit={updateVillage}>
          <h2>Correct village record</h2>
          <label>Access<select value={access} onChange={(event) => setAccess(event.target.value)}><option value="">No change</option>{['connected', 'suspected_unconnected', 'confirmed_unconnected', 'unknown'].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Doli status<input value={doliStatus} onChange={(event) => setDoliStatus(event.target.value)} /></label>
          <label>Households<input type="number" min="0" value={households} onChange={(event) => setHouseholds(event.target.value)} /></label>
          <label>Reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} required /></label>
          <button className="button primary" disabled={updateHabitation.isPending}>Save corrections</button>
        </form>
      )}
      <section className="detail-grid">
        <article><h2>Road connectivity</h2><NotRecorded value={data.nearestRoad?.name} /><p><NotRecorded value={data.kmToRoad} /> km</p></article>
        <article><h2>Nearby facilities</h2><p>PHC: <NotRecorded value={data.nearestPhc?.name} /></p><p>School: <NotRecorded value={data.nearestSchool?.name} /></p></article>
      </section>
      <h2>Works</h2>
      {data.works?.length ? data.works.map((work) => <Link className="record-row" key={work.appId} to={`/works/${encodeURIComponent(work.appId)}`}><strong>{work.name || 'Not recorded'}</strong><span>{work.status || 'Not recorded'}</span></Link>) : <EmptyState label="No works recorded." />}
      <h2>Roads</h2>
      {data.roads?.length ? data.roads.map((road) => <div className="record-row" key={road.appId}><strong>{road.name || 'Not recorded'}</strong><span>{road.department || 'Not recorded'}</span></div>) : <EmptyState label="No roads recorded." />}
      <h2>Buildings</h2>
      {data.buildings?.length ? data.buildings.map((building) => <div className="record-row" key={building.appId}><strong>{building.name || 'Not recorded'}</strong><span>{building.type || 'Not recorded'}</span></div>) : <EmptyState label="No buildings recorded." />}
      {['ENGINEER', 'REVIEWER', 'DEE', 'EE'].includes(role) && (
        <form className="admin-form" onSubmit={submitProposal}>
          <h2>Propose missing habitation</h2>
          <label>Name<input value={proposal.name} onChange={(event) => setProposal((current) => ({ ...current, name: event.target.value }))} required /></label>
          <label>Mandal<input value={proposal.mandal} onChange={(event) => setProposal((current) => ({ ...current, mandal: event.target.value }))} required /></label>
          <label>Gram Panchayat<input value={proposal.gp} onChange={(event) => setProposal((current) => ({ ...current, gp: event.target.value }))} required /></label>
          <div className="form-grid">
            <label>Longitude<input type="number" step="any" value={proposal.longitude} onChange={(event) => setProposal((current) => ({ ...current, longitude: event.target.value }))} required /></label>
            <label>Latitude<input type="number" step="any" value={proposal.latitude} onChange={(event) => setProposal((current) => ({ ...current, latitude: event.target.value }))} required /></label>
          </div>
          <label>Note<textarea value={proposal.note} onChange={(event) => setProposal((current) => ({ ...current, note: event.target.value }))} /></label>
          <button className="button primary" disabled={createProposal.isPending}>Submit proposal</button>
        </form>
      )}
      {['ADMIN', 'DISTRICT_OFFICER'].includes(role) && (
        <section>
          <h2>Habitation proposals</h2>
          {proposals.isPending && <LoadingState />}
          {proposals.isError && <ErrorState error={proposals.error} retry={proposals.refetch} />}
          {proposals.data?.data?.length === 0 && <EmptyState label="No habitation proposals." />}
          {proposals.data?.data?.map((item) => (
            <article className="record-row" key={item.id}>
              <strong>{item.name || 'Not recorded'}</strong>
              <span>{item.mandal || 'Not recorded'} · {item.gp || 'Not recorded'} · {item.status || 'Not recorded'}</span>
              {item.possibleDuplicates?.length > 0 && <span>Possible duplicates: {item.possibleDuplicates.map((duplicate) => duplicate.name).join(', ')}</span>}
              {item.status !== 'APPROVED' && item.status !== 'REJECTED' && (
                <>
                  <label>Decision reason<textarea value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} required /></label>
                  <div className="button-row">
                    <button className="button primary" onClick={() => decide(item.id, true)} disabled={decideProposal.isPending}>Approve</button>
                    <button className="button secondary" onClick={() => decide(item.id, false)} disabled={decideProposal.isPending}>Reject</button>
                  </div>
                </>
              )}
            </article>
          ))}
        </section>
      )}
    </>
  );
}
