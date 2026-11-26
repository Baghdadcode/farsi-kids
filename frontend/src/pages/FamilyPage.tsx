import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import type { Letter, Recording, Word } from '../lib/api';
import { Label, Sv, TopBar } from '../components/common';
import { FONT_FAMILY } from '../components/TraceCanvas';
import { ParentGate } from './ParentPage';
import { playUrl } from '../lib/audio';
import { pickMime, recordingSupported } from '../lib/voice';

const SPEAKER_KEY = 'farsi.speaker';
const MAX_SECONDS = 8;

export { recordingSupported };

/** Släktläge: släktingar spelar in ord på förälderns enhet. */
export function FamilyPage() {
  const { token, parentUnlocked, words, alphabet, recordings, reloadRecordings, api, tr } = useApp();
  const [tab, setTab] = useState<'words' | 'letters'>('words');
  const [speaker, setSpeaker] = useState(() => {
    try {
      return localStorage.getItem(SPEAKER_KEY) ?? '';
    } catch {
      return '';
    }
  });

  if (!token) return <main className="page center"><Link to="/parent"><Sv as="span">{tr("Logga in först", "Sign in first")}</Sv></Link></main>;
  if (!parentUnlocked) return <ParentGate />;
  if (!words || !alphabet) return <main className="page center">…</main>;

  const saveSpeaker = (s: string) => {
    setSpeaker(s);
    try {
      localStorage.setItem(SPEAKER_KEY, s);
    } catch {
      /* ignorera */
    }
  };

  return (
    <main className="page">
      <TopBar title={<Label k="family" />} />
      <Sv>{tr("Mormor, faster, morbror … spela in hur ni säger orden hemma. Barnet hör sedan er röst när det trycker på ordet.", "Grandma, aunt, uncle … record how you say the words at home. The learner then hears your voice when they tap the word.")}</Sv>
      {!recordingSupported() && (
        <Sv className="notice">{tr("Inspelning kräver mikrofon och en säker anslutning (https eller localhost).", "Recording needs a microphone and a secure connection (https or localhost).")}</Sv>
      )}
      <Sv as="label">{tr("Vem spelar in?", "Who is recording?")}
        <input dir="auto" maxLength={40} placeholder={tr("t.ex. Khale Mina", "e.g. Khale Mina")} value={speaker} onChange={(e) => saveSpeaker(e.target.value)} />
      </Sv>
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={tab === 'words'} className={tab === 'words' ? 'active' : ''} onClick={() => setTab('words')}>
          <Sv as="span">{tr("Ord", "Words")}</Sv>
        </button>
        <button role="tab" aria-selected={tab === 'letters'} className={tab === 'letters' ? 'active' : ''} onClick={() => setTab('letters')}>
          <Sv as="span">{tr("Bokstävernas ljud", "Letter sounds")}</Sv>
        </button>
      </div>
      {tab === 'letters' && (
        <Sv className="muted">{tr("Säg bokstavens namn och ljud, t.ex. \"be – b\". Då kan barnet öva på att höra bokstaven och välja rätt.", "Say the letter's name and sound, e.g. \"be – b\". The learner can then practise hearing the letter and picking it.")}</Sv>
      )}
      <ul className="record-list">
        {tab === 'words'
          ? words.words.map((w) => (
            <RecordRow key={w.id} item={wordItem(w)} speaker={speaker} existing={recordings.filter((r) => r.item_id === `word:${w.id}`)}
              onSaved={reloadRecordings}
              onDelete={async (id) => { await api.deleteRecording(id); await reloadRecordings(); }} />
          ))
          : alphabet.letters.map((l) => (
            <RecordRow key={l.id} item={letterItem(l)} speaker={speaker} existing={recordings.filter((r) => r.item_id === `letter:${l.id}`)}
              onSaved={reloadRecordings}
              onDelete={async (id) => { await api.deleteRecording(id); await reloadRecordings(); }} />
          ))}
      </ul>
    </main>
  );
}

interface RecordItem { id: string; emoji: string; text: string; translit: string }
const wordItem = (w: Word): RecordItem => ({ id: `word:${w.id}`, emoji: w.emoji, text: w.word, translit: w.translit });
const letterItem = (l: Letter): RecordItem => ({ id: `letter:${l.id}`, emoji: l.example.emoji, text: l.char, translit: l.name_translit });

function RecordRow({ item, speaker, existing, onSaved, onDelete }: {
  item: RecordItem; speaker: string; existing: Recording[]; onSaved: () => Promise<void>; onDelete: (id: string) => Promise<void>;
}) {
  const { api, tr } = useApp();
  const [state, setState] = useState<'idle' | 'recording' | 'saving'>('idle');
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const start = async () => {
    setError(null);
    if (!speaker.trim()) {
      setError(tr("Skriv först vem som spelar in.", "First write who is recording."));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setState('saving');
        const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
        const form = new FormData();
        form.append('speaker_label', speaker.trim());
        form.append('item_id', item.id);
        form.append('audio', blob, 'inspelning');
        try {
          await api.uploadRecording(form);
          await onSaved();
        } catch (e) {
          setError(e instanceof Error ? e.message : tr("Kunde inte spara", "Could not save"));
        }
        setState('idle');
      };
      recorder.current = rec;
      rec.start();
      setState('recording');
      timer.current = window.setTimeout(() => rec.state === 'recording' && rec.stop(), MAX_SECONDS * 1000);
    } catch {
      setError(tr("Fick inte tillgång till mikrofonen.", "Could not access the microphone."));
    }
  };

  const stop = () => {
    window.clearTimeout(timer.current);
    recorder.current?.stop();
  };

  const playRec = async (id: string) => {
    const blob = await api.recordingBlob(id);
    await playUrl(URL.createObjectURL(blob));
  };

  return (
    <li className="record-row">
      <span className="word-emoji small" aria-hidden="true">{item.emoji}</span>
      <div className="record-word">
        <span className="word-fa" style={{ fontFamily: FONT_FAMILY }}>{item.text}</span>
        <span className="translit" dir="ltr">{item.translit}</span>
      </div>
      {state === 'recording' ? (
        <button className="btn danger" onClick={stop}><Sv as="span">⏹ {tr("Stoppa", "Stop")}</Sv></button>
      ) : (
        <button className="btn" disabled={state === 'saving' || !recordingSupported()} onClick={start}><Sv as="span">🎙️ {tr("Spela in", "Record")}</Sv></button>
      )}
      {existing.length > 0 && (
        <ul className="existing">
          {existing.map((r) => (
            <li key={r.id}>
              <button className="link" onClick={() => playRec(r.id)}>▶ <span dir="auto">{r.speaker_label}</span></button>
              <button className="link danger" aria-label={tr("Radera inspelning", "Delete recording")} onClick={() => onDelete(r.id)}>🗑</button>
            </li>
          ))}
        </ul>
      )}
      {error && <Sv className="error">{error}</Sv>}
    </li>
  );
}
