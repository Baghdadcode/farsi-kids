import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import type { Recording, Word } from '../lib/api';
import { Label, Sv, TopBar } from '../components/common';
import { FONT_FAMILY } from '../components/TraceCanvas';
import { ParentGate } from './ParentPage';
import { playUrl } from '../lib/audio';

const SPEAKER_KEY = 'farsi.speaker';
const MAX_SECONDS = 8;

function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m));
}

export function recordingSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

/** Släktläge: släktingar spelar in ord på förälderns enhet. */
export function FamilyPage() {
  const { token, parentUnlocked, words, recordings, reloadRecordings, api } = useApp();
  const [speaker, setSpeaker] = useState(() => {
    try {
      return localStorage.getItem(SPEAKER_KEY) ?? '';
    } catch {
      return '';
    }
  });

  if (!token) return <main className="page center"><Link to="/parent"><Sv as="span">Logga in först</Sv></Link></main>;
  if (!parentUnlocked) return <ParentGate />;
  if (!words) return <main className="page center">…</main>;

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
      <Sv>Mormor, faster, morbror … spela in hur ni säger orden hemma. Barnet hör sedan er röst när det trycker på ordet.</Sv>
      {!recordingSupported() && (
        <Sv className="notice">Inspelning kräver mikrofon och en säker anslutning (https eller localhost).</Sv>
      )}
      <Sv as="label">Vem spelar in?
        <input dir="auto" maxLength={40} placeholder="t.ex. Khale Mina" value={speaker} onChange={(e) => saveSpeaker(e.target.value)} />
      </Sv>
      <ul className="record-list">
        {words.words.map((w) => (
          <RecordRow key={w.id} word={w} speaker={speaker} existing={recordings.filter((r) => r.item_id === `word:${w.id}`)}
            onSaved={reloadRecordings}
            onDelete={async (id) => { await api.deleteRecording(id); await reloadRecordings(); }} />
        ))}
      </ul>
    </main>
  );
}

function RecordRow({ word, speaker, existing, onSaved, onDelete }: {
  word: Word; speaker: string; existing: Recording[]; onSaved: () => Promise<void>; onDelete: (id: string) => Promise<void>;
}) {
  const { api } = useApp();
  const [state, setState] = useState<'idle' | 'recording' | 'saving'>('idle');
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const start = async () => {
    setError(null);
    if (!speaker.trim()) {
      setError('Skriv först vem som spelar in.');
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
        form.append('item_id', `word:${word.id}`);
        form.append('audio', blob, 'inspelning');
        try {
          await api.uploadRecording(form);
          await onSaved();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Kunde inte spara');
        }
        setState('idle');
      };
      recorder.current = rec;
      rec.start();
      setState('recording');
      timer.current = window.setTimeout(() => rec.state === 'recording' && rec.stop(), MAX_SECONDS * 1000);
    } catch {
      setError('Fick inte tillgång till mikrofonen.');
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
      <span className="word-emoji small" aria-hidden="true">{word.emoji}</span>
      <div className="record-word">
        <span className="word-fa" style={{ fontFamily: FONT_FAMILY }}>{word.word}</span>
        <span className="translit" dir="ltr">{word.translit}</span>
      </div>
      {state === 'recording' ? (
        <button className="btn danger" onClick={stop}><Sv as="span">⏹ Stoppa</Sv></button>
      ) : (
        <button className="btn" disabled={state === 'saving' || !recordingSupported()} onClick={start}><Sv as="span">🎙️ Spela in</Sv></button>
      )}
      {existing.length > 0 && (
        <ul className="existing">
          {existing.map((r) => (
            <li key={r.id}>
              <button className="link" onClick={() => playRec(r.id)}>▶ <span dir="auto">{r.speaker_label}</span></button>
              <button className="link danger" aria-label="Radera inspelning" onClick={() => onDelete(r.id)}>🗑</button>
            </li>
          ))}
        </ul>
      )}
      {error && <Sv className="error">{error}</Sv>}
    </li>
  );
}
