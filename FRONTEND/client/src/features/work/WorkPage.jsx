import { useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  useActions,
  useAddAction,
  useAddBill,
  useAddClaim,
  useAddExtension,
  useAddOfficer,
  useAddPayment,
  useCloseAction,
  useContractors,
  useCreateContractor,
  useCreateDamage,
  useCreateViewpoint,
  useDamageRecords,
  useDocumentUrl,
  useMe,
  usePhotoCoverage,
  useSetAgreement,
  useSetSanction,
  useUpdateContractor,
  useUpdateBill,
  useUpdateDamage,
  useUpdateWork,
  useUploadHandover,
  useVerifyDamageRepair,
  useViewpoints,
  useWork,
  useWorkHistory
} from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState, NotRecorded } from '../../components/StateView';

const allowedFinancialRoles = ['ADMIN', 'DISTRICT_OFFICER', 'EE'];

export default function WorkPage() {
  const { appId } = useParams();
  const work = useWork(appId);
  const history = useWorkHistory(appId);
  const damage = useDamageRecords({ workAppId: appId });
  const coverage = usePhotoCoverage(appId);
  const actions = useActions({});
  const viewpoints = useViewpoints(appId);
  const contractors = useContractors();
  const me = useMe();
  const sanction = useSetSanction(appId);
  const agreement = useSetAgreement(appId);
  const addBill = useAddBill(appId);
  const addClaim = useAddClaim(appId);
  const addExtension = useAddExtension(appId);
  const createContractor = useCreateContractor();
  const updateContractor = useUpdateContractor();
  const updateBill = useUpdateBill();
  const updateWork = useUpdateWork(appId);
  const closeAction = useCloseAction();
  const createDamage = useCreateDamage();
  const updateDamage = useUpdateDamage();
  const verifyDamage = useVerifyDamageRepair();
  const createViewpoint = useCreateViewpoint(appId);
  const officer = useAddOfficer(appId);
  const payment = useAddPayment();
  const handover = useUploadHandover(appId);
  const action = useAddAction(appId);
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({});
  const [documentId, setDocumentId] = useState('');
  const documentUrl = useDocumentUrl(documentId);

  function field(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function submit(mutation, values, successMessage) {
    setMessage('');
    try {
      await mutation.mutateAsync(values);
      setMessage(successMessage);
      setForm({});
    } catch (error) {
      setMessage(error.message);
    }
  }

  if (work.isPending) return <LoadingState />;
  if (work.isError) return <ErrorState error={work.error} retry={work.refetch} />;
  if (!work.data?.data) return <EmptyState />;
  const data = work.data.data;
  const role = me.data?.data?.role;
  const canEditMoney = allowedFinancialRoles.includes(role);

  return (
    <>
      <h1>{data.name || 'Not recorded'} {data.needsCheck && <span className="badge-warning">Needs checking</span>}</h1>
      <p>{data.mandal || 'Not recorded'} · {data.gp || 'Not recorded'} · {data.department || 'Not recorded'} · {data.status || 'Not recorded'} · {data.sourceId || 'Not recorded'}</p>
      {message && <div className="notice">{message}</div>}
      <section className="metric-grid work-summary">
        <article className="metric-card"><span>What was promised</span><strong><NotRecorded value={data.grant} /></strong><p>Sanction <NotRecorded value={data.sanction?.amount} /></p></article>
        <article className="metric-card"><span>What is delivered</span><strong><NotRecorded value={data.progress == null ? null : `${data.progress}%`} /></strong><p>Expenditure <NotRecorded value={data.expenditure} /></p></article>
        <article className="metric-card"><span>What is holding it up</span><strong><NotRecorded value={data.bottleneck} /></strong></article>
        <article className="metric-card"><span>Who is responsible</span><strong>{data.officers?.[0]?.name || 'Not recorded'}</strong></article>
      </section>
      <section className="detail-grid">
        <article>
          <h2>Identity and location</h2>
          <p>Asset type: <NotRecorded value={data.assetType} /></p>
          <p>Work type: <NotRecorded value={data.type} /></p>
          <p>Habitation: <NotRecorded value={data.habitation} /></p>
          <p>Length: <NotRecorded value={data.lengthKm} /></p>
          <p>Field notes: <NotRecorded value={data.fieldNotes} /></p>
          {data.needsCheck && <p className="text-danger">Values extracted from field notes need checking.</p>}
        </article>
        <article>
          <h2>Sanction and agreement</h2>
          <p>Grant: <NotRecorded value={data.grant} /></p>
          <p>Sanction reference: <NotRecorded value={data.sanction?.reference} /></p>
          <p>Agreement: <NotRecorded value={data.agreement?.number} /></p>
          <p>Contractor: <NotRecorded value={data.contractor?.name} /></p>
          <p>Original target: <NotRecorded value={data.targetDate} /></p>
          <p>Approved extension: <NotRecorded value={data.extensionDate} /></p>
          {canEditMoney && <form className="inline-form" onSubmit={(event) => { event.preventDefault(); submit(sanction, form, 'Sanction saved.'); }}>
            <input aria-label="Sanction reference" placeholder="Sanction reference" value={form.reference || ''} onChange={(event) => field('reference', event.target.value)} />
            <input aria-label="Sanction amount" type="number" placeholder="Amount" value={form.amount || ''} onChange={(event) => field('amount', event.target.value)} />
            <input aria-label="Target date" type="date" value={form.targetDate || ''} onChange={(event) => field('targetDate', event.target.value)} />
            <button className="button secondary">Save sanction</button>
          </form>}
        </article>
        <article>
          <h2>Responsible officers</h2>
          {data.officers?.length ? data.officers.map((item) => <p key={`${item.name}-${item.from}`}><strong>{item.name || 'Not recorded'}</strong> · {item.designation || 'Not recorded'} · {item.from || 'Not recorded'} to {item.to || 'Present'}{item.phone && <> · <a href={`tel:${item.phone}`}>{item.phone}</a></>}</p>) : <p>Not recorded</p>}
          {['ADMIN', 'DISTRICT_OFFICER', 'EE'].includes(role) && <form className="inline-form" onSubmit={(event) => { event.preventDefault(); submit(officer, form, 'Officer added.'); }}>
            <input placeholder="Name" value={form.name || ''} onChange={(event) => field('name', event.target.value)} />
            <input placeholder="Designation" value={form.designation || ''} onChange={(event) => field('designation', event.target.value)} />
            <input placeholder="Phone" value={form.phone || ''} onChange={(event) => field('phone', event.target.value)} />
            <input type="date" value={form.from || ''} onChange={(event) => field('from', event.target.value)} />
            <button className="button secondary">Add officer</button>
          </form>}
        </article>
        <article>
          <h2>Bills and claims</h2>
          {data.bills?.length ? data.bills.map((item) => <div className="record-row" key={item.id}>
            <strong>Bill {item.billNo || item.id}</strong>
            <span>Passed <NotRecorded value={item.netPassed} /> · Pending certified <NotRecorded value={item.pendingCertified} /> · Desk <NotRecorded value={item.desk} /></span>
            {canEditMoney && <form className="inline-form" onSubmit={(event) => { event.preventDefault(); submit(payment, { billId: item.id, values: form }, 'Payment added.'); }}>
              <input type="number" placeholder="Payment amount" value={form.paymentAmount || ''} onChange={(event) => field('amount', event.target.value)} />
              <input type="date" value={form.paymentDate || ''} onChange={(event) => field('date', event.target.value)} />
              <button className="button secondary">Add payment</button>
            </form>}
          </div>) : <p>Not recorded</p>}
          {data.uncertifiedClaims?.length ? data.uncertifiedClaims.map((item) => <p key={item.id}>Uncertified claim: <NotRecorded value={item.amount} /> · <NotRecorded value={item.description} /></p>) : <p>Uncertified claims: Not recorded</p>}
        </article>
      </section>
      <h2>Actions and delays</h2>
      {actions.isPending && <LoadingState />}
      {actions.isError && <ErrorState error={actions.error} retry={actions.refetch} />}
      {data.actions?.length ? data.actions.map((item) => <article className="record-row" key={item.id}><strong>{item.bottleneck || 'Not recorded'}</strong><span>Owner <NotRecorded value={item.ownerId} /> · Due <NotRecorded value={item.dueDate} /> · <NotRecorded value={item.note} /></span></article>) : <EmptyState label="No actions recorded." />}
      {['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER'].includes(role) && <form className="admin-form" onSubmit={(event) => { event.preventDefault(); submit(action, form, 'Action added.'); }}>
        <h3>Add action</h3>
        <input placeholder="Bottleneck" value={form.bottleneck || ''} onChange={(event) => field('bottleneck', event.target.value)} />
        <input placeholder="Owner ID" value={form.ownerId || ''} onChange={(event) => field('ownerId', event.target.value)} />
        <input type="date" value={form.dueDate || ''} onChange={(event) => field('dueDate', event.target.value)} />
        <textarea placeholder="Note" value={form.note || ''} onChange={(event) => field('note', event.target.value)} />
        <button className="button secondary">Add action</button>
      </form>}
      <h2>Reports and photos</h2>
      <h3>Photo coverage</h3>
      {coverage.isPending && <LoadingState />}
      {coverage.isError && <ErrorState error={coverage.error} retry={coverage.refetch} />}
      {coverage.data?.data && <p>Done: {(coverage.data.data.done || []).join(', ') || 'Not recorded'} · Missing: {(coverage.data.data.missing || []).join(', ') || 'Not recorded'}</p>}
      {data.reports?.length ? data.reports.map((item) => <article className="record-row" key={item.id}><strong>{item.status || 'Not recorded'}</strong><span>{item.capturedAt || 'Not recorded'} · progress <NotRecorded value={item.progress} /></span>{item.photos?.map((photo) => photo.url && <img key={photo.id} src={photo.url} alt={photo.viewpoint || 'Work photo'} />)}</article>) : <EmptyState label="No reports recorded." />}
      <h2>Handover</h2>
      {data.handover ? <p>Taken over by <NotRecorded value={data.handover.takenOverBy} /> on <NotRecorded value={data.handover.date} /></p> : <p>Not recorded</p>}
      {canEditMoney && <form className="admin-form" onSubmit={(event) => { event.preventDefault(); submit(handover, { date: form.handoverDate, takenOverBy: form.takenOverBy, document: form.handoverDocument }, 'Handover submitted.'); }}>
        <input type="date" value={form.handoverDate || ''} onChange={(event) => field('handoverDate', event.target.value)} />
        <input placeholder="Taken over by" value={form.takenOverBy || ''} onChange={(event) => field('takenOverBy', event.target.value)} />
        <input type="file" accept="application/pdf,image/*" onChange={(event) => field('handoverDocument', event.target.files[0])} />
        <button className="button secondary">Submit handover</button>
      </form>}
      <h2>Damage records</h2>
      {damage.isPending && <LoadingState />}
      {damage.isError && <ErrorState error={damage.error} retry={damage.refetch} />}
      {damage.data?.data?.length ? damage.data.data.map((item) => <div className="record-row" key={item.id}><strong>{item.stretch || 'Not recorded'}</strong><span>{item.passability || 'Not recorded'} · deadline <NotRecorded value={item.deadline} /></span></div>) : <EmptyState label="No damage records." />}
      {['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER', 'ENGINEER'].includes(role) && (
        <section className="admin-form">
          <h2>Work administration actions</h2>
          <p>Contractors: {contractors.data?.data?.length ? contractors.data.data.map((item) => item.name).join(', ') : 'Not recorded'}</p>
          <p>Viewpoints: {viewpoints.data?.data?.length ? viewpoints.data.data.map((item) => item.label).join(', ') : 'Not recorded'}</p>
          <label>Agreement number<input value={form.agreementNumber || ''} onChange={(event) => field('agreementNumber', event.target.value)} /></label>
          <button className="button secondary" onClick={() => submit(agreement, { number: form.agreementNumber, value: form.agreementValue, date: form.agreementDate, contractorId: form.contractorId }, 'Agreement saved.')}>Save agreement</button>
          <label>Agreement value<input type="number" value={form.agreementValue || ''} onChange={(event) => field('agreementValue', event.target.value)} /></label>
          <label>Agreement date<input type="date" value={form.agreementDate || ''} onChange={(event) => field('agreementDate', event.target.value)} /></label>
          <label>Contractor ID<input value={form.contractorId || ''} onChange={(event) => field('contractorId', event.target.value)} /></label>
          <button className="button secondary" onClick={() => submit(createContractor, { name: form.contractorName, phone: form.contractorPhone }, 'Contractor created.')}>Create contractor</button>
          <input placeholder="Contractor name" value={form.contractorName || ''} onChange={(event) => field('contractorName', event.target.value)} />
          <input placeholder="Contractor phone" value={form.contractorPhone || ''} onChange={(event) => field('contractorPhone', event.target.value)} />
          <label>Contractor to update<input value={form.existingContractorId || ''} onChange={(event) => field('existingContractorId', event.target.value)} /></label>
          <button className="button secondary" onClick={() => submit(updateContractor, { id: form.existingContractorId, values: { name: form.contractorName, phone: form.contractorPhone } }, 'Contractor updated.')}>Update contractor</button>
          <label>Bill number<input value={form.billNo || ''} onChange={(event) => field('billNo', event.target.value)} /></label>
          <label>Net passed<input type="number" value={form.netPassed || ''} onChange={(event) => field('netPassed', event.target.value)} /></label>
          <label>Bill desk<input value={form.desk || ''} onChange={(event) => field('desk', event.target.value)} /></label>
          <button className="button secondary" onClick={() => submit(addBill, { billNo: form.billNo, netPassed: form.netPassed, desk: form.desk, date: form.billDate }, 'Bill added.')}>Add bill</button>
          <label>Bill ID to update<input value={form.billId || ''} onChange={(event) => field('billId', event.target.value)} /></label>
          <button className="button secondary" onClick={() => submit(updateBill, { billId: form.billId, values: { desk: form.desk, note: form.billNote } }, 'Bill updated.')}>Update bill</button>
          <label>Claim amount<input type="number" value={form.claimAmount || ''} onChange={(event) => field('claimAmount', event.target.value)} /></label>
          <label>Claim description<textarea value={form.claimDescription || ''} onChange={(event) => field('claimDescription', event.target.value)} /></label>
          <button className="button secondary" onClick={() => submit(addClaim, { amount: form.claimAmount, description: form.claimDescription, date: form.claimDate }, 'Claim added.')}>Add claim</button>
          <label>Extension date<input type="date" value={form.extensionDate || ''} onChange={(event) => field('extensionDate', event.target.value)} /></label>
          <button className="button secondary" onClick={() => submit(addExtension, { newDate: form.extensionDate, approvedBy: form.approvedBy, orderRef: form.orderRef, reason: form.extensionReason }, 'Extension added.')}>Add extension</button>
          <label>Action ID to close<input value={form.actionId || ''} onChange={(event) => field('actionId', event.target.value)} /></label>
          <input type="file" onChange={(event) => field('proofFile', event.target.files[0])} />
          <button className="button secondary" onClick={() => submit(closeAction, { id: form.actionId, note: form.closeNote, proof: form.proofFile }, 'Action closed.')}>Close action</button>
          <label>Document ID<input value={documentId} onChange={(event) => setDocumentId(event.target.value)} /></label>
          {documentUrl.data?.data?.url && <a href={documentUrl.data.data.url} target="_blank" rel="noreferrer">Open document</a>}
          <button className="button secondary" onClick={() => submit(createViewpoint, { key: form.viewpointKey, label: form.viewpointLabel, location: form.viewpointLocation }, 'Viewpoint added.')}>Add viewpoint</button>
          <input placeholder="Viewpoint key" value={form.viewpointKey || ''} onChange={(event) => field('viewpointKey', event.target.value)} />
          <input placeholder="Viewpoint label" value={form.viewpointLabel || ''} onChange={(event) => field('viewpointLabel', event.target.value)} />
          <button className="button secondary" onClick={() => submit(updateWork, { fieldChanges: { fieldNotes: form.fieldNotes }, reason: form.updateReason }, 'Work updated.')}>Update work</button>
          <textarea placeholder="Field notes" value={form.fieldNotes || ''} onChange={(event) => field('fieldNotes', event.target.value)} />
          <button className="button secondary" onClick={() => submit(createDamage, { workAppId: appId, stretch: form.stretch, passability: form.passability, ownerId: form.ownerId, deadline: form.damageDeadline, note: form.damageNote }, 'Damage record added.')}>Add damage record</button>
          <input placeholder="Stretch" value={form.stretch || ''} onChange={(event) => field('stretch', event.target.value)} />
          <input placeholder="Passability" value={form.passability || ''} onChange={(event) => field('passability', event.target.value)} />
          <input placeholder="Damage record ID" value={form.damageId || ''} onChange={(event) => field('damageId', event.target.value)} />
          <button className="button secondary" onClick={() => submit(updateDamage, { id: form.damageId, values: { passability: form.passability, reason: form.updateReason } }, 'Damage updated.')}>Update damage</button>
          <button className="button secondary" onClick={() => submit(verifyDamage, { id: form.damageId, values: { photoId: form.photoId, note: form.verifyNote } }, 'Repair verified.')}>Verify repair</button>
        </section>
      )}
      <h2>Timeline</h2>
      {history.isPending && <LoadingState />}
      {history.isError && <ErrorState error={history.error} retry={history.refetch} />}
      {history.data?.data?.length ? history.data.data.map((item, index) => <p key={`${item.at}-${index}`}>{item.at || 'Not recorded'} · {item.by || 'Not recorded'} · {item.summary || 'Not recorded'}</p>) : <EmptyState label="No history recorded." />}
    </>
  );
}
