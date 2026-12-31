import { useEffect, useRef, useState } from 'react';
import { useFieldAssignments, useMe } from '../../api/hooks';
import { db, requestPersistentStorage, saveOfflineReport } from '../../offline/db';
import { syncPendingReports } from '../../offline/sync';
import { EmptyState, ErrorState, LoadingState, OfflineState } from '../../components/StateView';
import PageHeader from '../../components/PageHeader';

export default function EngineerPage() {
  const me = useMe();
  const userId = me.data?.data?.id;
  const assignments = useFieldAssignments();
  const video = useRef(null);
  const canvas = useRef(null);
  const stream = useRef(null);
  const [selected, setSelected] = useState('');
  const [viewpoint, setViewpoint] = useState('');
  const [captured, setCaptured] = useState(null);
  const [capturedAt, setCapturedAt] = useState(null);
  const [gps, setGps] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [syncMessage, setSyncMessage] = useState('');
  const [cachedAssignments, setCachedAssignments] = useState([]);
  const [previousOpacity, setPreviousOpacity] = useState(35);
  const [unchanged, setUnchanged] = useState(false);
  const [form, setForm] = useState({ stage: '', progress: '', expenditure: '', workDone: '', bottleneck: '', nextAction: '', noChangeReason: '' });

  useEffect(() => {
    requestPersistentStorage();
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    const online = () => syncPendingReports(userId).then((result) => setSyncMessage(result.authRequired ? 'Login is required. Your report remains saved locally.' : `Synced ${result.synced} report(s).`));
    syncPendingReports(userId).then((result) => {
      if (result.synced || result.failed) setSyncMessage(result.authRequired ? 'Login is required. Your report remains saved locally.' : `Synced ${result.synced} report(s).`);
    });
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [userId]);

  useEffect(() => {
    const assignmentData = assignments.data?.data;
    if (assignmentData && userId) db.assignments.bulkPut(assignmentData.map((item) => ({ ...item, id: `${userId}:${item.work.appId}`, appId: item.work.appId, userId })));
  }, [assignments.data, userId]);

  useEffect(() => {
    if (userId) db.assignments.where('userId').equals(userId).toArray().then(setCachedAssignments);
  }, [userId]);

  useEffect(() => {
    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) return;
      try {
        stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (video.current) video.current.srcObject = stream.current;
      } catch (error) {
        setGpsError(error.message);
      }
    }
    startCamera();
    return () => stream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function requestGps() {
    setGpsError('');
    if (!navigator.geolocation) {
      setGpsError('GPS is not available on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => setGps({ lat: position.coords.latitude, lng: position.coords.longitude, accuracyM: position.coords.accuracy }),
      (error) => setGpsError(error.message),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function capturePhoto() {
    if (!canvas.current || !video.current) return;
    const context = canvas.current.getContext('2d');
    const width = video.current.videoWidth;
    const height = video.current.videoHeight;
    const scale = Math.min(1, 1600 / Math.max(width, height));
    canvas.current.width = width * scale;
    canvas.current.height = height * scale;
    context.drawImage(video.current, 0, 0, canvas.current.width, canvas.current.height);
    const blob = await new Promise((resolve) => canvas.current.toBlob(resolve, 'image/jpeg', 0.85));
    setCaptured(blob);
    setCapturedAt(new Date().toISOString());
  }

  async function saveReport(event) {
    event.preventDefault();
    if (!captured || !selected || !viewpoint || !gps) {
      setSyncMessage('Select a work and viewpoint, capture a photo and record GPS before saving.');
      return;
    }
    if (unchanged && !form.noChangeReason.trim()) {
      setSyncMessage('A reason is required when no change is reported.');
      return;
    }
    const clientReportId = crypto.randomUUID();
    const clientPhotoId = crypto.randomUUID();
    const report = {
      clientReportId,
      userId,
      workAppId: selected,
      capturedAt: capturedAt || new Date().toISOString(),
      status: 'PENDING_SYNC',
      stage: form.stage || null,
      progress: form.progress === '' ? null : Number(form.progress),
      expenditure: form.expenditure === '' ? null : Number(form.expenditure),
      workDone: form.workDone || null,
      bottleneck: form.bottleneck || null,
      nextAction: form.nextAction || null,
      noChangeReason: form.noChangeReason || null,
      photos: [{ clientPhotoId, viewpoint, capturedAt: capturedAt || new Date().toISOString(), gps }]
    };
    await saveOfflineReport(report, [{ clientPhotoId, blob: captured }]);
    setSyncMessage('Report saved for offline sync.');
    if (navigator.onLine) {
      const result = await syncPendingReports(userId);
      setSyncMessage(`Saved locally. Synced ${result.synced} report(s).`);
    }
  }

  const assignmentList = assignments.data?.data || cachedAssignments;
  const chosen = assignmentList.find((item) => item.work.appId === selected);

  return (
    <>
      <PageHeader title="Field reporting" subtitle="Capture, save and sync weekly progress" />
      {!navigator.onLine && <OfflineState />}
      {syncMessage && <div className="notice">{syncMessage}</div>}
      {assignments.isPending && <LoadingState />}
      {assignments.isError && <ErrorState error={assignments.error} retry={assignments.refetch} />}
      {assignmentList.length === 0 && !assignments.isPending && <EmptyState label="No assigned works are available." />}
      {assignmentList.length > 0 && (
        <form className="field-form" onSubmit={saveReport}>
          <label>Assigned work
            <select value={selected} onChange={(event) => { setSelected(event.target.value); setViewpoint(''); }} required>
              <option value="">Select work</option>
              {assignmentList.map((item) => <option key={item.work.appId} value={item.work.appId}>{item.work.name || item.work.appId}</option>)}
            </select>
          </label>
          <label>Viewpoint
            <select value={viewpoint} onChange={(event) => setViewpoint(event.target.value)} required>
              <option value="">Select viewpoint</option>
              {(chosen?.viewpoints || []).map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
          </label>
          <div className="camera-panel">
            <video ref={video} autoPlay playsInline muted />
            {chosen?.viewpoints?.find((item) => item.key === viewpoint)?.previousPhoto?.url && (
              <img className="previous-photo" style={{ opacity: previousOpacity / 100 }} src={chosen.viewpoints.find((item) => item.key === viewpoint).previousPhoto.url} alt="Previous week's photo" />
            )}
            <canvas ref={canvas} hidden />
          </div>
          {chosen?.viewpoints?.find((item) => item.key === viewpoint)?.previousPhoto?.url && (
            <label>Previous photo opacity<input type="range" min="10" max="70" value={previousOpacity} onChange={(event) => setPreviousOpacity(Number(event.target.value))} /></label>
          )}
          <div className="button-row">
            <button type="button" className="button primary" onClick={capturePhoto}>Capture live photo</button>
            <button type="button" className="button secondary" onClick={requestGps}>Record GPS</button>
          </div>
          {gps && <p>GPS: {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)} · accuracy {gps.accuracyM}m</p>}
          {gps && gps.accuracyM > 50 && <p className="text-danger">GPS accuracy is poor. Retry GPS before submitting.</p>}
          <label><input type="checkbox" checked={unchanged} onChange={(event) => setUnchanged(event.target.checked)} /> Nothing changed this week</label>
          {gpsError && <p className="text-danger">{gpsError}</p>}
          {captured && <p>Photo captured and ready.</p>}
          <div className="form-grid">
            {Object.entries({ stage: 'Stage', progress: 'Progress (%)', expenditure: 'Expenditure', workDone: 'Work done', bottleneck: 'Bottleneck', nextAction: 'Next action', noChangeReason: 'Reason for no change' }).map(([key, label]) => (
              <label key={key}>{label}{key === 'workDone' || key === 'bottleneck' || key === 'nextAction' || key === 'noChangeReason'
                ? <textarea name={key} value={form[key]} onChange={updateField} />
                : <input name={key} value={form[key]} onChange={updateField} type={['progress', 'expenditure'].includes(key) ? 'number' : 'text'} />}
              </label>
            ))}
          </div>
          <button className="button primary" type="submit">Save report</button>
          <button className="button secondary" type="button" onClick={async () => setSyncMessage(`Synced ${(await syncPendingReports(userId)).synced} report(s).`)}>Sync pending</button>
        </form>
      )}
    </>
  );
}
