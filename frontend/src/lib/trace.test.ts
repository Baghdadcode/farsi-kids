import { describe, expect, it } from 'vitest';
import { dilate, downsample, maskFromRgba, scoreTrace, TOLERANCE, type Mask } from './trace';

function mask(rows: string[]): Mask {
  const height = rows.length;
  const width = rows[0].length;
  const data = new Uint8Array(width * height);
  rows.forEach((r, y) => [...r].forEach((c, x) => (data[y * width + x] = c === '#' ? 1 : 0)));
  return { width, height, data };
}

// En lodrät stapel (som alef) i ett 10x10-rutnät.
const alef = mask([
  '..........',
  '....##....',
  '....##....',
  '....##....',
  '....##....',
  '....##....',
  '....##....',
  '....##....',
  '....##....',
  '..........',
]);

describe('scoreTrace', () => {
  it('godkänner ett streck som följer bokstaven', () => {
    const r = scoreTrace(alef, alef, TOLERANCE['6-9'], 1);
    expect(r.coverage).toBe(1);
    expect(r.precision).toBe(1);
    expect(r.passed).toBe(true);
    expect(r.score).toBe(100);
  });

  it('underkänner ett tomt försök', () => {
    const empty = mask(Array(10).fill('..........'));
    const r = scoreTrace(alef, empty, TOLERANCE['6-9'], 1);
    expect(r.passed).toBe(false);
    expect(r.score).toBe(0);
  });

  it('underkänner klotter över hela rutan', () => {
    const all = mask(Array(10).fill('##########'));
    const r = scoreTrace(alef, all, TOLERANCE['6-9'], 1);
    expect(r.coverage).toBe(1);
    expect(r.precision).toBeLessThan(0.55);
    expect(r.passed).toBe(false);
  });

  it('halvt spårat räcker för 6–9 men inte för 10–15', () => {
    const half = mask([
      '..........',
      '....##....',
      '....##....',
      '....##....',
      '....##....',
      '....#.....',
      '..........',
      '..........',
      '..........',
      '..........',
    ]);
    // 9 av 16 pixlar = 0,5625
    expect(scoreTrace(alef, half, TOLERANCE['6-9'], 1).passed).toBe(true);
    expect(scoreTrace(alef, half, TOLERANCE['10-15'], 1).passed).toBe(false);
  });

  it('kräver lika stora masker', () => {
    expect(() => scoreTrace(alef, mask(['#']), TOLERANCE['6-9'])).toThrow();
  });
});

describe('maskhjälp', () => {
  it('läser alfakanalen', () => {
    const rgba = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 10]);
    expect(Array.from(maskFromRgba(rgba, 2, 1).data)).toEqual([1, 0]);
  });
  it('dilate växer med radien', () => {
    const dot = mask(['...', '.#.', '...']);
    expect(Array.from(dilate(dot, 1).data)).toEqual(Array(9).fill(1));
  });
  it('downsample bevarar ifyllda celler', () => {
    const m = mask(['#...', '....', '....', '...#']);
    expect(Array.from(downsample(m, 2).data)).toEqual([1, 0, 0, 1]);
  });
});
