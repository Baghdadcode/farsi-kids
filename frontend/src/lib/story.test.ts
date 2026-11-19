import { describe, expect, it } from 'vitest';
import { activeWordIndex, flattenWords, hasTimings } from './story';
import type { Story } from './api';

// Testdata byggd av ord ur ordlistan (inget nytt persiskt innehåll).
const story: Story = {
  id: 't', kind: 'story', title: 'سلام', title_translation: { sv: 'hej', en: 'hi' }, level: '6-9', emoji: '📖',
  audio: 'story-t.mp3', review: 'needs_review',
  lines: [
    { translation: null, words: [
      { text: 'سلام', item_id: 'word:salam', start: 0, end: 0.6 },
      { text: 'مامان', item_id: 'word:maman', start: 0.6, end: 1.2 },
    ] },
    { translation: null, words: [{ text: 'بابا', item_id: 'word:baba', start: 1.5, end: 2 }] },
  ],
};

describe('text som följer ljudet', () => {
  it('plattar ut ord med rad och position', () => {
    const w = flattenWords(story);
    expect(w).toHaveLength(3);
    expect(w[2]).toMatchObject({ text: 'بابا', line: 1, index: 0 });
  });

  it('hittar ordet som läses', () => {
    const w = flattenWords(story);
    expect(activeWordIndex(w, 0.1)).toBe(0);
    expect(activeWordIndex(w, 0.6)).toBe(1);
    expect(activeWordIndex(w, 1.3)).toBe(-1); // paus mellan rader
    expect(activeWordIndex(w, 1.9)).toBe(2);
    expect(activeWordIndex(w, 5)).toBe(-1);
  });

  it('kräver ljud och tider för att följa med', () => {
    expect(hasTimings(story)).toBe(true);
    expect(hasTimings({ ...story, audio: null })).toBe(false);
  });
});
