import { describe, expect, it } from 'vitest';
import alphabet from '../../../content/fa-IR/alphabet.json';
import words from '../../../content/fa-IR/words.json';
import path from '../../../content/fa-IR/path.json';
import type { Alphabet, LearningPath, Word } from './api';
import { buildRoad, currentStop, latinOf, lessonOpen, lettersUpTo, roadProgress, stopWords, testOpen } from './road';
import { roadLesson, roadTest, type RoadContext } from './road-exercises';

const a = alphabet as Alphabet;
const road = buildRoad(path as LearningPath, a);
const ctx = (spelling: boolean, index: number): RoadContext => ({
  road, alphabet: a, words: words.words as Word[], lang: 'sv',
  pools: {
    alphabet: a, words: words.words as Word[], known: { letters: lettersUpTo(road, index), words: [] },
    hasAudio: () => false, optionCount: 4, spelling, speaking: true,
  },
});

describe('bokstavsvägen', () => {
  it('börjar med hela alfabetet, sedan vokaltecknen och en bokstav i taget', () => {
    expect(road).toHaveLength(35);
    expect(road.slice(0, 5).map((s) => s.id)).toEqual(['alef', 'zebar', 'zir', 'pish', 'be']);
    expect(road.map((s) => s.stage).join('')).toBe('XMMM' + 'B'.repeat(11) + 'C'.repeat(10) + 'D'.repeat(10));
    expect(road[0]).toMatchObject({ kind: 'alphabet', lessons: 8, testLength: 20 });
    expect(road.find((s) => s.id === 'gaf')).toMatchObject({ lessons: 3, testLength: 10 });
  });

  it('alfabetets lektioner går igenom fyra nya bokstäver var, och testet hela alfabetet', () => {
    const alpha = road[0];
    const lesson2 = roadLesson(ctx(false, 0), alpha, 2, 5).map((e) => e.item);
    expect(new Set(lesson2.slice(0, 6))).toEqual(new Set(['letter:nun', 'letter:re', 'letter:sin', 'letter:ye']));
    const test = roadTest(ctx(false, 0), alpha, 3).map((e) => e.item);
    expect(new Set(test).size).toBe(20);
  });

  it('öppnar ett stopp i taget och testet när lektionerna är klara', () => {
    const p = roadProgress(road, { lessons_done: ['zebar:1'], tests: [{ stop: 'alef', best: 90, passed: true }] });
    expect(p.slice(0, 3).map((x) => x.state)).toEqual(['passed', 'open', 'locked']);
    expect(currentStop(p)).toBe(1);
    expect(lessonOpen(p[1], 2)).toBe(true);
    expect(testOpen(road[1], p[1])).toBe(false);
    expect(testOpen(road[0], p[0])).toBe(true);
  });

  it('varje lektion har 7 frågor och varje sluttest sin längd, för alla stopp', () => {
    for (const spelling of [false, true]) {
      for (const stop of road) {
        for (let n = 1; n <= stop.lessons; n++) expect(roadLesson(ctx(spelling, stop.index), stop, n, 3 + n).length, `${stop.id} ${n}`).toBe(7);
        expect(roadTest(ctx(spelling, stop.index), stop, 9).length, stop.id).toBe(stop.testLength);
      }
    }
  });

  it('frågar bara om stoppet, plus några frågor om tidigare stopp', () => {
    const stop = road.find((s) => s.id === 'nun')!;
    const ex = roadTest(ctx(true, stop.index), stop, 1);
    const own = ex.filter((e) => e.item === 'letter:nun' || stopWords(road, stop, a, words.words as Word[]).some((w) => e.item === `word:${w.id}`));
    expect(own.length).toBe(7);
  });

  it('bokstäver med samma latinska bokstav är aldrig felaktiga alternativ till varandra', () => {
    const sad = road.find((s) => s.id === 'sad')!;
    for (let seed = 1; seed < 30; seed++) {
      for (const e of roadTest(ctx(false, sad.index), sad, seed)) {
        if (e.kind !== 'choice' || e.question !== 'which_letter') continue;
        const twins = e.options.filter((o) => latinOf(o.id, 'sv') === e.prompt.text);
        expect(twins).toHaveLength(1);
      }
    }
  });
});
