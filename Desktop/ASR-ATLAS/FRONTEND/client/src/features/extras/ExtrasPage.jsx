import { useRef, useState } from 'react';
import {
  useAssistantQuery,
  useEscalations,
  useMe,
  usePriorityHabitations,
  usePriorityWeights,
  useVoiceTranscription,
  downloadMandalPdf
} from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateView';
import PageHeader from '../../components/PageHeader';

export default function ExtrasPage() {
  const me = useMe();
  const role = me.data?.data?.role;
  const [mandal, setMandal] = useState('');
  const priority = usePriorityHabitations(mandal);
  const escalations = useEscalations();
  const weights = usePriorityWeights();
  const voice = useVoiceTranscription();
  const assistant = useAssistantQuery();
  const recorder = useRef(null);
  const chunks = useRef([]);
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [message, setMessage] = useState('');
  const [language, setLanguage] = useState('en');
  const [weightForm, setWeightForm] = useState({ distance: '', doli: '', households: '', facilities: '' });

  async function startVoice() {
    setMessage('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recorder.current = new MediaRecorder(stream);
      chunks.current = [];
      recorder.current.ondataavailable = (event) => chunks.current.push(event.data);
      recorder.current.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks.current, { type: recorder.current.mimeType || 'audio/webm' });
        try {
          const result = await voice.mutateAsync({ audio: blob, lang: 'te' });
          setTranscript(result.data?.text || result.text || '');
        } catch (error) {
          setMessage(error.message);
        }
      };
      recorder.current.start();
      setRecording(true);
    } catch (error) {
      setMessage(error.message);
    }
  }

  function stopVoice() {
    recorder.current?.stop();
    setRecording(false);
  }

  async function askAssistant(event) {
    event.preventDefault();
    setMessage('');
    try {
      const result = await assistant.mutateAsync(question);
      setAnswer(result.data);
    } catch (error) {
      setMessage(error.message);
    }
  }

  return (
    <>
      <PageHeader title={language === 'te' ? 'అదనపు సేవలు' : 'Optional services'} subtitle={language === 'te' ? 'అదనపు సమాచారం మరియు సహాయం' : 'Priority, escalation, reports and assistance'} actions={
        <select aria-label="Language" value={language} onChange={(event) => setLanguage(event.target.value)}><option value="en">English</option><option value="te">తెలుగు</option></select>
      } />
      {message && <div className="notice">{message}</div>}
      {['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER'].includes(role) && (
        <section className="admin-form">
          <h2>Priority habitations</h2>
          <label>Mandal<input value={mandal} onChange={(event) => setMandal(event.target.value)} placeholder="Enter mandal" /></label>
          {priority.isPending && <LoadingState />}
          {priority.isError && <ErrorState error={priority.error} retry={priority.refetch} />}
          {mandal && priority.data?.data?.length === 0 && <EmptyState label="No priority habitations." />}
          {priority.data?.data?.map((item) => <div className="record-row" key={item.appId}><strong>{item.appId}</strong><span>Score {item.score ?? 'Not recorded'} · {(item.reasons || []).join(', ') || 'Not recorded'}</span></div>)}
          {['ADMIN', 'DISTRICT_OFFICER'].includes(role) && <form className="inline-form" onSubmit={async (event) => { event.preventDefault(); try { await weights.mutateAsync(Object.fromEntries(Object.entries(weightForm).map(([key, value]) => [key, Number(value)]))); setMessage('Priority weights saved.'); } catch (error) { setMessage(error.message); } }}>
            {Object.keys(weightForm).map((key) => <input key={key} type="number" step="any" placeholder={key} value={weightForm[key]} onChange={(event) => setWeightForm((current) => ({ ...current, [key]: event.target.value }))} />)}
            <button className="button secondary" disabled={weights.isPending}>Save weights</button>
          </form>}
        </section>
      )}
      {['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER'].includes(role) && (
        <section>
          <h2>Escalations</h2>
          {escalations.isPending && <LoadingState />}
          {escalations.isError && <ErrorState error={escalations.error} retry={escalations.refetch} />}
          {escalations.data?.data?.length ? escalations.data.data.map((item) => <div className="record-row" key={item.actionId}><strong>{item.actionId}</strong><span>{item.level || 'Not recorded'} · since {item.since || 'Not recorded'}</span></div>) : <EmptyState label="No escalations." />}
        </section>
      )}
      {['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER'].includes(role) && (
        <section className="admin-form">
          <h2>Mandal PDF</h2>
          <label>Mandal<input value={mandal} onChange={(event) => setMandal(event.target.value)} /></label>
          <button className="button secondary" disabled={!mandal} onClick={async () => { try { await downloadMandalPdf(mandal); } catch (error) { setMessage(error.message); } }}>Download PDF</button>
        </section>
      )}
      {role === 'ENGINEER' && (
        <section className="admin-form">
          <h2>Voice note</h2>
          <button type="button" className="button secondary" onClick={recording ? stopVoice : startVoice}>{recording ? 'Stop and transcribe' : 'Record Telugu voice note'}</button>
          {voice.isPending && <LoadingState label="Transcribing..." />}
          {transcript && <p>Transcript: {transcript}</p>}
          <p>Review the transcript before using it in a report.</p>
        </section>
      )}
      {['ADMIN', 'DISTRICT_OFFICER', 'EE', 'DEE', 'REVIEWER'].includes(role) && (
        <section className="admin-form">
          <h2>Assistant</h2>
          <form onSubmit={askAssistant}>
            <label>Question<textarea value={question} onChange={(event) => setQuestion(event.target.value)} required /></label>
            <button className="button secondary" disabled={assistant.isPending}>{assistant.isPending ? 'Asking...' : 'Ask assistant'}</button>
          </form>
          {assistant.isError && <ErrorState error={assistant.error} retry={() => assistant.mutate(question)} />}
          {answer && <><p>{answer.answer || 'Not recorded'}</p>{answer.records?.map((item) => <a key={item.appId} href={item.link}>{item.appId}</a>)}</>}
        </section>
      )}
    </>
  );
}
