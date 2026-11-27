/**
 * Huvudtrådens sida av taligenkänningen: startar arbetstråden när den behövs,
 * gör om inspelningen till 16 kHz mono och frågar vad som sades.
 */
import { matchesWord, type SpeechChecker } from './speech-check';
import type { WorkerResponse } from './speech.worker';

export type ModelState = { status: 'idle' | 'loading' | 'ready' | 'unavailable'; progress: number };

let worker: Worker | null = null;
let state: ModelState = { status: 'idle', progress: 0 };
const listeners = new Set<(s: ModelState) => void>();
const pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
let nextId = 1;
const fileProgress = new Map<string, number>();

function setState(s: ModelState) {
  state = s;
  listeners.forEach((l) => l(s));
}

export function modelState(): ModelState {
  return state;
}

export function onModelState(l: (s: ModelState) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

function getWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined') return null;
  worker = new Worker(new URL('./speech.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    const m = e.data;
    if (m.type === 'progress') {
      fileProgress.set(m.file ?? '', m.progress);
      const values = [...fileProgress.values()];
      setState({ status: 'loading', progress: Math.round(values.reduce((a, b) => a + b, 0) / values.length) });
    } else if (m.type === 'ready') {
      setState({ status: 'ready', progress: 100 });
    } else if (m.type === 'text') {
      if (state.status !== 'ready') setState({ status: 'ready', progress: 100 });
      pending.get(m.id)?.resolve(m.text);
      pending.delete(m.id);
    } else if (m.type === 'error') {
      if (m.id === undefined || state.status !== 'ready') setState({ status: 'unavailable', progress: 0 });
      if (m.id !== undefined) {
        pending.get(m.id)?.reject(new Error(m.message));
        pending.delete(m.id);
      }
    }
  };
  worker.onerror = () => setState({ status: 'unavailable', progress: 0 });
  return worker;
}

/** Börjar ladda modellen i bakgrunden (första gången hämtas den, sedan ligger den i webbläsarens cache). */
export function preloadSpeechModel() {
  if (state.status !== 'idle') return;
  const w = getWorker();
  if (!w) {
    setState({ status: 'unavailable', progress: 0 });
    return;
  }
  setState({ status: 'loading', progress: 0 });
  w.postMessage({ type: 'load' });
}

/** Avkodar inspelningen och samplar om den till 16 kHz mono, som Whisper vill ha. */
export async function toMono16k(audio: Blob): Promise<Float32Array> {
  const data = await audio.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(data);
    const length = Math.ceil(decoded.duration * 16000);
    const offline = new OfflineAudioContext(1, Math.max(1, length), 16000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    void ctx.close();
  }
}

export async function transcribe(audio: Blob): Promise<string> {
  const w = getWorker();
  if (!w) throw new Error('Inga arbetstrådar');
  if (state.status === 'idle') setState({ status: 'loading', progress: 0 });
  const samples = await toMono16k(audio);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ type: 'transcribe', id, audio: samples }, [samples.buffer]);
  });
}

/** Whisper på enheten: rätt om det som hördes är ordet, annars fel; utan modell inget omdöme. */
export const whisperChecker: SpeechChecker = async (audio, word) => {
  if (state.status === 'unavailable') return 'unknown';
  try {
    const heard = await transcribe(audio);
    return matchesWord(heard, word.word) ? 'right' : 'wrong';
  } catch {
    return 'unknown';
  }
};
