import { describe, expect, it } from 'vitest';
import alphabetJson from '../../../content/fa-IR/alphabet.json';
import wordsJson from '../../../content/fa-IR/words.json';
import pathJson from '../../../content/fa-IR/path.json';
import type { Alphabet, LearningPath, WordList } from './api';
import { knownUpTo, planPath } from './path';
import { lessonExercises, makeExercise, reviewExercises, rng, type Pools } from './exercises';
import { splitLetters } from './build';

const alphabet = alphabetJson as Alphabet;
const words = (wordsJson as WordList).words;
const plans = planPath(pathJson as LearningPath, alphabet, words);

function pools(over: Partial<Pools> = {}): Pools {
  return { alphabet, words, known: knownUpTo(plans, 1), hasAudio: (i) => i.startsWith('word:'), optionCount: 3, spelling: false, ...over };
}

describe('minnesövningar', () => {
  it('ger tre alternativ med rätt svar och olika bilder', () => {
    for (let seed = 1; seed < 30; seed++) {
      const ex = makeExercise('word_read', 'word:maman', pools(), rng(seed));
      if (ex?.kind !== 'word_read') throw new Error('fel typ');
      expect(ex.options).toHaveLength(3);
      expect(ex.options.map((o) => o.id)).toContain('maman');
      expect(new Set(ex.options.map((o) => o.emoji)).size).toBe(3);
    }
  });

  it('väljer felaktiga bokstäver som inte finns i exempelordet', () => {
    for (let seed = 1; seed < 30; seed++) {
      const ex = makeExercise('letter_find', 'letter:be', pools({ optionCount: 4 }), rng(seed));
      if (ex?.kind !== 'letter_find') throw new Error('fel typ');
      const others = ex.options.filter((o) => o.id !== 'be');
      expect(others).toHaveLength(3);
      for (const o of others) expect(ex.letter.example.word).not.toContain(o.char);
    }
  });

  it('hoppar över lyssnaövningar utan ljud och stavning för de yngsta', () => {
    expect(makeExercise('letter_listen', 'letter:be', pools(), rng(1))).toBeNull();
    expect(makeExercise('word_listen', 'word:nan', pools({ hasAudio: () => false }), rng(1))).toBeNull();
    const lesson = lessonExercises(plans[1].items, pools(), 7);
    expect(lesson.some((e) => e.kind === 'word_spell')).toBe(false);
  });

  it('stavning blandar ordets egna bokstäver', () => {
    const ex = makeExercise('word_spell', 'word:nan', pools({ spelling: true }), rng(3));
    if (ex?.kind !== 'word_spell') throw new Error('fel typ');
    expect([...ex.tiles].sort()).toEqual(splitLetters('نان').sort());
  });

  it('en lektion övar varje ny sak två gånger på olika sätt, aldrig två i rad', () => {
    const items = plans[1].items;
    const lesson = lessonExercises(items, pools({ spelling: true }), 42);
    for (const item of items) {
      const forItem = lesson.filter((e) => e.item === item);
      expect(forItem, item).toHaveLength(2);
      expect(forItem[0].kind).not.toBe(forItem[1].kind);
    }
    for (let i = 1; i < lesson.length; i++) expect(lesson[i].item).not.toBe(lesson[i - 1].item);
  });

  it('samma frö ger samma lektion', () => {
    const a = lessonExercises(plans[0].items, pools(), 5).map((e) => `${e.kind}:${e.item}`);
    const b = lessonExercises(plans[0].items, pools(), 5).map((e) => `${e.kind}:${e.item}`);
    expect(a).toEqual(b);
  });

  it('repetitionen ger svårare övningar när saken sitter bättre', () => {
    const review = reviewExercises([{ item_id: 'word:nan', level: 3 }, { item_id: 'letter:be', level: 2 }], pools(), 9);
    expect(review).toHaveLength(2);
    expect(review.find((e) => e.item === 'word:nan')!.kind).not.toBe('word_listen');
    expect(review.find((e) => e.item === 'letter:be')!.kind).toMatch(/letter_form|letter_find/);
  });
});

describe('tala och vokaltecken', () => {
  it('lektionen slutar med att barnet säger de nya orden, om det finns mikrofon', () => {
    const items = plans[1].items;
    const without = lessonExercises(items, pools(), 42);
    expect(without.some((e) => e.kind === 'word_say')).toBe(false);
    const withMic = lessonExercises(items, pools({ speaking: true }), 42);
    const say = withMic.filter((e) => e.kind === 'word_say').map((e) => e.item).sort();
    expect(say).toEqual(plans[1].words.map((w) => `word:${w.id}`).sort());
    expect(makeExercise('word_say', 'word:nan', pools({ speaking: true, hasAudio: () => false }), rng(1))).toBeNull();
  });

  it('visar vokaltecken tills ordet lästs rätt på två dagar', async () => {
    const { readingForm } = await import('./exercises');
    const salam = words.find((w) => w.id === 'salam')!;
    expect(readingForm(salam, 0)).toBe('سَلام');
    expect(readingForm(salam, 1)).toBe('سَلام');
    expect(readingForm(salam, 2)).toBe('سلام');
    const baba = words.find((w) => w.id === 'baba')!;
    expect(readingForm(baba, 0)).toBe('بابا');
  });
});
