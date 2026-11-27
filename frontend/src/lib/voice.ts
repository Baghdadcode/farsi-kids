/**
 * Mikrofon: inspelning i webbläsaren. Används av släktläget (som laddar upp) och av
 * "säg och jämför", där barnets röst stannar på enheten och aldrig skickas någonstans.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m));
}

export function recordingSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

export type RecorderState = 'idle' | 'recording' | 'done' | 'denied';

/** Spelar in högst `maxSeconds` sekunder och ger en lokal adress (blob:) till ljudet. */
export function useLocalRecorder(maxSeconds = 4) {
  const [state, setState] = useState<RecorderState>('idle');
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const start = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const b = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
        setBlob(b);
        setUrl(URL.createObjectURL(b));
        setState('done');
      };
      recorder.current = rec;
      rec.start();
      setState('recording');
      timer.current = window.setTimeout(() => rec.state === 'recording' && rec.stop(), maxSeconds * 1000);
    } catch {
      setState('denied');
    }
  }, [maxSeconds]);

  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  return { state, url, blob, start, stop };
}
