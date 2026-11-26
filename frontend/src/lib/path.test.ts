import { describe, expect, it } from 'vitest';
import alphabetJson from '../../../content/fa-IR/alphabet.json';
import wordsJson from '../../../content/fa-IR/words.json';
import pathJson from '../../../content/fa-IR/path.json';
import type { Alphabet, LearningPath, MemoryItem, WordList } from './api';
import { currentUnitIndex, dueItems, lettersOfWord, planPath, unitProgress } from './path';

const alphabet = alphabetJson as Alphabet;
const words = (wordsJson as WordList).words;
const path = pathJson as LearningPath;
const plans = planPath(path, alphabet, words);

const mem = (item_id: string, level: number, due = '2026-11-27'): MemoryItem => ({ item_id, level, due, last_seen: '2026-11-26', correct: 1, wrong: 0 });

describe('lärstigen', () => {
  it('delar upp ord i bokstäver, med آ som alef', () => {
    expect(lettersOfWord('آب', alphabet)).toEqual(['alef', 'be']);
    expect(lettersOfWord('مامان', alphabet)).toEqual(['mim', 'alef', 'mim', 'alef', 'nun']);
    expect(lettersOfWord('abc', alphabet)).toBeNull();
  });

  it('varje bokstavs exempelord innehåller bokstaven', () => {
    for (const l of alphabet.letters) expect(lettersOfWord(l.example.word, alphabet), l.id).toContain(l.id);
  });

  it('lägger varje ord i den första enheten där alla bokstäver är kända', () => {
    expect(plans).toHaveLength(10);
    expect(plans[0].words.map((w) => w.id).sort()).toEqual(['ab', 'baba']);
    expect(plans[1].words.map((w) => w.id)).toContain('maman');
    expect(plans[1].words.map((w) => w.id)).toContain('nan');
    const all = plans.flatMap((p) => p.words.map((w) => w.id));
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(words.map((w) => w.id).sort());
    expect(plans[0].items.slice(0, 4)).toEqual(['letter:alef', 'letter:be', 'letter:dal', 'letter:mim']);
  });

  it('öppnar nästa enhet när allt i den förra är rätt besvarat', () => {
    let progress = unitProgress(plans, []);
    expect(progress.map((p) => p.state).slice(0, 3)).toEqual(['open', 'locked', 'locked']);
    expect(currentUnitIndex(progress)).toBe(0);

    const almost = plans[0].items.slice(1).map((i) => mem(i, 1));
    progress = unitProgress(plans, almost);
    expect(progress[0]).toMatchObject({ state: 'open', remembered: plans[0].items.length - 1 });

    progress = unitProgress(plans, plans[0].items.map((i) => mem(i, 1)));
    expect(progress.map((p) => p.state).slice(0, 3)).toEqual(['done', 'open', 'locked']);
    expect(currentUnitIndex(progress)).toBe(1);

    progress = unitProgress(plans, plans[0].items.map((i) => mem(i, 3)));
    expect(progress[0].state).toBe('mastered');
  });

  it('dagens repetition tar de mest försenade först', () => {
    const memory = [mem('word:nan', 2, '2026-11-26'), mem('word:ab', 1, '2026-11-20'), mem('word:baba', 1, '2026-12-01')];
    expect(dueItems(memory, '2026-11-26')).toEqual(['word:ab', 'word:nan']);
    expect(dueItems(memory, '2026-11-26', 1)).toEqual(['word:ab']);
  });
});
