/// <reference lib="webworker" />
/**
 * Taligenkänning i en egen tråd (Whisper via transformers.js och onnxruntime-web).
 * Modellen och WebAssembly-filerna serveras av appen själv (/models, /ort):
 * inget hämtas från andra webbplatser och inget ljud lämnar enheten.
 */
import { env, pipeline } from '@huggingface/transformers';

export const SPEECH_MODEL = 'onnx-community/whisper-base';

env.allowRemoteModels = false;
env.allowLocalModels = true;
// BASE_URL: appen kan ligga i en undermapp (demon på GitHub Pages).
env.localModelPath = `${import.meta.env.BASE_URL}models/`;
// transformers pekar onnxruntime-filerna mot ett CDN; vi byter till appens egna kopior.
const onnx = env.backends.onnx as { wasm?: { wasmPaths?: string | Record<string, string> } };
if (onnx.wasm) {
  const paths = onnx.wasm.wasmPaths;
  const local = (url: string) => `${import.meta.env.BASE_URL}ort/${url.split('/').pop()}`;
  onnx.wasm.wasmPaths = paths && typeof paths === 'object'
    ? Object.fromEntries(Object.entries(paths).map(([k, v]) => [k, local(v)]))
    : `${import.meta.env.BASE_URL}ort/`;
}

type Transcriber = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;

let loading: Promise<Transcriber> | null = null;

function load(): Promise<Transcriber> {
  loading ??= (pipeline('automatic-speech-recognition', SPEECH_MODEL, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p: { status: string; progress?: number; file?: string }) => {
      if (p.status === 'progress' && typeof p.progress === 'number') postMessage({ type: 'progress', file: p.file, progress: p.progress });
    },
  }) as unknown as Promise<Transcriber>).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

export type WorkerRequest = { type: 'load' } | { type: 'transcribe'; id: number; audio: Float32Array };
export type WorkerResponse =
  | { type: 'progress'; file?: string; progress: number }
  | { type: 'ready' }
  | { type: 'error'; id?: number; message: string }
  | { type: 'text'; id: number; text: string };

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  try {
    const asr = await load();
    if (msg.type === 'load') {
      postMessage({ type: 'ready' } satisfies WorkerResponse);
      return;
    }
    const out = await asr(msg.audio, { language: 'persian', task: 'transcribe' });
    const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text;
    postMessage({ type: 'text', id: msg.id, text } satisfies WorkerResponse);
  } catch (err) {
    postMessage({ type: 'error', id: msg.type === 'transcribe' ? msg.id : undefined, message: String(err) } satisfies WorkerResponse);
  }
};
