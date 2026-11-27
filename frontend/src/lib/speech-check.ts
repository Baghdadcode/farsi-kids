/**
 * Kontroll av ett sagt ord. Barnets inspelning stannar på enheten.
 *
 * `checkSpoken` ger `right`, `wrong` eller `unknown` (när ingen taligenkänning finns
 * på enheten). Själva igenkänningen kopplas in här.
 */
import type { Word } from './api';

export type SpeechVerdict = 'right' | 'wrong' | 'unknown';

export type SpeechChecker = (audio: Blob, word: Word) => Promise<SpeechVerdict>;

/** Tills en igenkänning finns: inget omdöme. */
export const noChecker: SpeechChecker = async () => 'unknown';

let current: SpeechChecker = noChecker;

export function setSpeechChecker(checker: SpeechChecker) {
  current = checker;
}

export function checkSpoken(audio: Blob, word: Word): Promise<SpeechVerdict> {
  return current(audio, word);
}

/** Tar bort vokaltecken, osynliga tecken och skiljetecken och gör bokstavsvarianter lika. */
export function normalizePersian(text: string): string {
  const variants: Record<string, string> = { 'آ': 'ا', 'أ': 'ا', 'إ': 'ا', 'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه' };
  return Array.from(text.normalize('NFC'))
    .filter((c) => !/[\u064B-\u0652\u0670\u0640\u200C\u200D.,!?،؟؛:"'«»\s]/.test(c))
    .map((c) => variants[c] ?? c)
    .join('');
}

function editDistance(a: string[], b: string[]): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/**
 * Stämmer det som hördes med ordet? Igenkänningen stavar inte alltid exakt (t.ex. ه/ح),
 * så en bokstav fel tillåts i ord med fyra eller fler bokstäver. Ordet får också
 * finnas inne i en längre igenkänd fras ("سلام سلام").
 */
export function matchesWord(heard: string, target: string): boolean {
  const t = Array.from(normalizePersian(target));
  const words = heard.split(/\s+/).map((w) => Array.from(normalizePersian(w))).filter((w) => w.length > 0);
  const whole = Array.from(normalizePersian(heard));
  const allowed = t.length >= 4 ? 1 : 0;
  return [whole, ...words].some((h) => h.length > 0 && editDistance(h, t) <= allowed);
}
