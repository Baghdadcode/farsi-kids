import { describe, expect, it } from 'vitest';
import { matchesWord, normalizePersian } from './speech-check';

describe('kontroll av sagt ord', () => {
  it('bortser från vokaltecken och bokstavsvarianter', () => {
    expect(normalizePersian('سَلام!')).toBe('سلام');
    expect(normalizePersian('آب')).toBe('اب');
    expect(normalizePersian('ي')).toBe('ی');
  });

  it('godkänner ordet, även inne i en längre fras', () => {
    expect(matchesWord('سلام', 'سَلام')).toBe(true);
    expect(matchesWord('سلام سلام', 'سلام')).toBe(true);
    expect(matchesWord('آب', 'آب')).toBe(true);
  });

  it('tillåter en bokstav fel i längre ord, men inte i korta', () => {
    expect(matchesWord('برادار', 'برادر')).toBe(true);
    expect(matchesWord('نون', 'نان')).toBe(false);
    expect(matchesWord('بابا', 'مامان')).toBe(false);
    expect(matchesWord('', 'نان')).toBe(false);
  });
});
