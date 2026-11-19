/** Text som följer med uppläsningen: vilket ord läses just nu? */

import type { Story, StoryWord } from './api';

export interface PlacedWord extends StoryWord {
  line: number;
  index: number;
}

export function flattenWords(story: Story): PlacedWord[] {
  return story.lines.flatMap((l, line) => l.words.map((w, index) => ({ ...w, line, index })));
}

/** Index (i flattenWords) för ordet som hörs vid `time` sekunder, eller -1. */
export function activeWordIndex(words: PlacedWord[], time: number): number {
  for (let i = 0; i < words.length; i++) {
    const { start, end } = words[i];
    if (start != null && end != null && time >= start && time < end) return i;
  }
  return -1;
}

export function hasTimings(story: Story): boolean {
  return story.audio != null && story.lines.some((l) => l.words.some((w) => w.start != null && w.end != null));
}
