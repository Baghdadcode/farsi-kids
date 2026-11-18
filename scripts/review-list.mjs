// Genererar docs/CONTENT_REVIEW.md: allt persiskt innehåll som väntar på granskning.
// Kör: node scripts/review-list.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const alphabet = read('content/fa-IR/alphabet.json');
const words = read('content/fa-IR/words.json');
const ui = read('content/ui.json');

const lines = [
  '# Innehåll som behöver granskas (fa-IR)',
  '',
  'Genererad av `node scripts/review-list.mjs`. Allt nedan är utkast och ska kontrolleras av en modersmålstalare:',
  'stavning, att ordet är vanligt för barn, translitteration och betydelse. Sätt `"review": "ok"` i innehållsfilen när det är klart',
  'och lägg ljudfilen i `content/fa-IR/audio/` (fältet `audio`).',
  '',
  '## Bokstäver och exempelord',
  '',
  '| # | Bokstav | Namn | Exempelord | Translitteration | Betydelse | Ljud |',
  '|---|---|---|---|---|---|---|',
  ...alphabet.letters.filter((l) => l.review !== 'ok').map((l) =>
    `| ${l.order} | ${l.char} | ${l.name_translit} | ${l.example.word} ${l.example.emoji} | ${l.example.translit} | ${l.example.meaning.sv} | ${l.audio ? '✓' : '–'} |`),
  '',
  '## Ord från hemmet',
  '',
  '| id | Ord | Translitteration | Betydelse | Källa | Ljud |',
  '|---|---|---|---|---|---|',
  ...words.words.filter((w) => w.review !== 'ok').map((w) =>
    `| ${w.id} | ${w.word} ${w.emoji} | ${w.translit} | ${w.meaning.sv} | ${w.source === 'brief' ? 'projektbeskrivning' : 'utkast'} | ${w.audio ? '✓' : '–'} |`),
  '',
  '## Gränssnittstexter (persiska)',
  '',
  '| Nyckel | Persiska | Svenska |',
  '|---|---|---|',
  ...Object.entries(ui.strings).map(([k, v]) => `| ${k} | ${v.fa} | ${v.sv} |`),
  '',
];
writeFileSync(join(root, 'docs/CONTENT_REVIEW.md'), lines.join('\n'));
console.log('Skrev docs/CONTENT_REVIEW.md');
