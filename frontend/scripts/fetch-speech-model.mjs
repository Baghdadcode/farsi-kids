#!/usr/bin/env node
/**
 * Hämtar taligenkänningsmodellen (Whisper, flerspråkig, kvantiserad) och
 * onnxruntime-filerna till public/, så att appen själv serverar dem. Webbläsaren
 * hämtar då ingenting från andra webbplatser, och barnets röst lämnar aldrig enheten.
 *
 *   npm run speech-model                                            # whisper-base (cirka 80 MB)
 *   SPEECH_MODEL=onnx-community/whisper-tiny npm run speech-model   # mindre men sämre
 *
 * Filerna checkas inte in (se .gitignore). Utan dem fungerar appen ändå, men
 * "säg ordet" kan inte avgöra rätt eller fel.
 */
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, '..', 'public');
const model = process.env.SPEECH_MODEL ?? 'onnx-community/whisper-base';
const files = [
  'config.json',
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
];

let ok = true;
try {
for (const f of files) {
  const out = join(pub, 'models', model, f);
  if (existsSync(out) && statSync(out).size > 0) continue;
  mkdirSync(dirname(out), { recursive: true });
  const url = `https://huggingface.co/${model}/resolve/main/${f}`;
  process.stdout.write(`hämtar ${url}\n`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
}
} catch (e) {
  // Bygget ska inte stoppas: utan modell räknas ett sagt ord bara som "sagt".
  ok = false;
  process.stderr.write(`VARNING: kunde inte hämta taligenkänningsmodellen (${e.message ?? e})\n`);
}

// onnxruntime (WebAssembly) från node_modules, i samma version som transformers använder.
const ort = join(here, '..', 'node_modules', 'onnxruntime-web', 'dist');
mkdirSync(join(pub, 'ort'), { recursive: true });
for (const f of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  if (existsSync(join(ort, f))) copyFileSync(join(ort, f), join(pub, 'ort', f));
}
process.stdout.write(ok ? `klart: public/models/${model} och public/ort/\n` : 'bara public/ort/ kopierades\n');
