import { describe, expect, it } from 'vitest';
import { daysToNextStage, pishiJoy, pishiStage } from './pishi';

describe('Pishi växer', () => {
  it('börjar som kattunge och blir vuxen efter en vecka i rad', () => {
    expect([0, 1, 2, 3, 4, 6, 7, 30].map(pishiStage)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });
  it('säger hur många dagar som är kvar till nästa steg', () => {
    expect(daysToNextStage(0)).toBe(2);
    expect(daysToNextStage(3)).toBe(1);
    expect(daysToNextStage(5)).toBe(2);
    expect(daysToNextStage(7)).toBeNull();
  });
  it('blir gladare ju längre serien är', () => {
    expect(pishiJoy(0, false)).toBe(0);
    expect(pishiJoy(0, true)).toBe(1);
    expect(pishiJoy(2, true)).toBe(1);
    expect(pishiJoy(5, true)).toBe(2);
  });
});
