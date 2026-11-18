/** Ordbygge: dela upp ett ord i bokstäver och blanda dem. */

const ZWNJ = '‌';

/** Bokstäverna i ett ord (kodpunkter), utan osynliga skiljetecken. */
export function splitLetters(word: string): string[] {
  return Array.from(word.normalize('NFC')).filter((c) => c !== ZWNJ && c.trim() !== '');
}

/** Deterministisk blandning (för testbarhet) som aldrig ger samma ordning som ordet om det går att undvika. */
export function shuffle<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let s = seed || 1;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  const same = out.every((v, i) => v === items[i]);
  const allEqual = items.every((v) => v === items[0]);
  if (same && !allEqual && out.length > 1) out.push(out.shift()!);
  return out;
}
