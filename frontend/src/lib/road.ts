/**
 * Bokstavsvägen: ett stopp per bokstav (i lärordningen från content/<språk>/path.json)
 * och tre små stopp för de korta vokaltecknen direkt efter de fyra första bokstäverna.
 * Varje stopp har några lektioner (7 frågor) och ett sluttest (20 frågor, 18 rätt krävs).
 * Klarat sluttest ger stoppets klistermärke i albumet och öppnar nästa stopp.
 */
import type { Alphabet, ChildSummary, HelpLanguage, LearningPath, Letter, Word } from './api';
import { lettersOfWord } from './path';

export type Stage = 'A' | 'M' | 'B' | 'C' | 'D';

export interface Mark {
  id: 'zebar' | 'zir' | 'pish';
  /** Själva tecknet (kombinerande). */
  char: string;
  latin: string;
}

/** Korta vokaltecken: zebar (a), zir (e), pish (o). */
export const MARKS: Mark[] = [
  { id: 'zebar', char: 'َ', latin: 'a' },
  { id: 'zir', char: 'ِ', latin: 'e' },
  { id: 'pish', char: 'ُ', latin: 'o' },
];

export type Stop =
  | { kind: 'letter'; id: string; index: number; stage: Stage; lessons: number; letter: Letter }
  | { kind: 'mark'; id: string; index: number; stage: Stage; lessons: number; mark: Mark };

export const LESSON_LENGTH = 7;
export const TEST_LENGTH = 20;
export const TEST_PASS = 18;
/** Frågor om tidigare stopp: i varje lektion (efter de första stoppen) och i sluttestet. */
export const LESSON_REVIEW = 1;
export const TEST_REVIEW = 4;

const LESSONS: Record<Stage, number> = { A: 3, M: 3, B: 4, C: 5, D: 5 };

/** Steg efter bokstavens plats (1-baserad) på vägen. */
function stageOf(position: number): Stage {
  if (position <= 4) return 'A';
  if (position <= 12) return 'B';
  if (position <= 22) return 'C';
  return 'D';
}

export function buildRoad(path: LearningPath, alphabet: Alphabet): Stop[] {
  const byId = new Map(alphabet.letters.map((l) => [l.id, l]));
  const letters = path.units.flatMap((u) => u.letters).map((id) => byId.get(id)).filter((l): l is Letter => Boolean(l));
  const stops: Stop[] = [];
  letters.forEach((letter, i) => {
    const stage = stageOf(i + 1);
    stops.push({ kind: 'letter', id: letter.id, index: stops.length, stage, lessons: LESSONS[stage], letter });
    if (i === 3) {
      for (const mark of MARKS) stops.push({ kind: 'mark', id: mark.id, index: stops.length, stage: 'M', lessons: LESSONS.M, mark });
    }
  });
  return stops;
}

/** Hur bokstaven skrivs med latinska bokstäver, eller null om ingen enkel motsvarighet finns. */
const LATIN: Record<string, string | { en: string; sv: string } | null> = {
  alef: 'a', be: 'b', dal: 'd', mim: 'm', nun: 'n', re: 'r', sin: 's', ye: { en: 'y', sv: 'j' }, te: 't', ze: 'z',
  shin: { en: 'sh', sv: 'sj' }, vav: 'v', pe: 'p', gaf: 'g', kaf: 'k', lam: 'l', khe: null, he: 'h', fe: 'f',
  jim: { en: 'j', sv: 'dj' }, che: { en: 'ch', sv: 'tj' }, ghaf: null, eyn: null, gheyn: null, 'he-jimi': 'h',
  sad: 's', ta: 't', zhe: null, se: 's', zal: 'z', zad: 'z', za: 'z',
};

/** Ljudet närmast bokstaven för en bokstav utan latinsk motsvarighet (när ljud saknas). */
const SOUND_SPELLING: Record<string, string> = { khe: 'kh', ghaf: 'gh', gheyn: 'gh', eyn: "'", zhe: 'zh' };

export function latinOf(letterId: string, lang: HelpLanguage): string | null {
  const v = LATIN[letterId];
  if (v === undefined || v === null) return null;
  return typeof v === 'string' ? v : v[lang];
}

export function soundSpelling(letterId: string): string {
  return SOUND_SPELLING[letterId] ?? letterId;
}

/** Alla latinska svar som finns, för felaktiga alternativ. */
export function allLatin(lang: HelpLanguage): string[] {
  const out = new Set<string>();
  for (const id of Object.keys(LATIN)) {
    const l = latinOf(id, lang);
    if (l) out.add(l);
  }
  return [...out];
}

/** Bokstäverna man kan på stoppet (det och alla före). */
export function lettersUpTo(road: Stop[], index: number): Letter[] {
  return road.slice(0, index + 1).flatMap((s) => (s.kind === 'letter' ? [s.letter] : []));
}

/** Ord som går att läsa med bokstäverna fram till stoppet och som innehåller stoppets bokstav. */
export function stopWords(road: Stop[], stop: Stop, alphabet: Alphabet, words: Word[]): Word[] {
  if (stop.kind !== 'letter') return [];
  const known = new Set(lettersUpTo(road, stop.index).map((l) => l.id));
  return words.filter((w) => {
    const ls = lettersOfWord(w.word, alphabet);
    return ls !== null && ls.includes(stop.id) && ls.every((l) => known.has(l));
  });
}

/** Ord man kan läsa med bokstäverna fram till stoppet. */
export function readableWords(road: Stop[], index: number, alphabet: Alphabet, words: Word[]): Word[] {
  const known = new Set(lettersUpTo(road, index).map((l) => l.id));
  return words.filter((w) => {
    const ls = lettersOfWord(w.word, alphabet);
    return ls !== null && ls.every((l) => known.has(l));
  });
}

/** Saken som minnesövningarna sparar för stoppet. */
export function stopItem(stop: Stop): string {
  return stop.kind === 'letter' ? `letter:${stop.id}` : `mark:${stop.id}`;
}

export type StopState = 'locked' | 'open' | 'passed';

export interface StopProgress {
  state: StopState;
  /** Klara lektioner (1-baserade nummer). */
  lessonsDone: Set<number>;
  /** Bästa resultat på sluttestet i procent, eller null. */
  best: number | null;
}

export function roadProgress(road: Stop[], summary: Pick<ChildSummary, 'lessons_done' | 'tests'> | null): StopProgress[] {
  const done = new Set(summary?.lessons_done ?? []);
  const tests = new Map((summary?.tests ?? []).map((t) => [t.stop, t]));
  let open = true;
  return road.map((stop) => {
    const test = tests.get(stop.id);
    const lessonsDone = new Set<number>();
    for (let n = 1; n <= stop.lessons; n++) if (done.has(`${stop.id}:${n}`)) lessonsDone.add(n);
    let state: StopState;
    if (test?.passed) state = 'passed';
    else if (open) {
      state = 'open';
      open = false;
    } else state = 'locked';
    return { state, lessonsDone, best: test?.best ?? null };
  });
}

/** Stoppet barnet är på: det första som inte är klarat (eller det sista). */
export function currentStop(progress: StopProgress[]): number {
  const i = progress.findIndex((p) => p.state === 'open');
  return i === -1 ? progress.length - 1 : i;
}

/** En lektion är öppen när stoppet är öppet (eller klarat) och lektionen före är klar. */
export function lessonOpen(p: StopProgress, n: number): boolean {
  if (p.state === 'locked') return false;
  return n === 1 || p.lessonsDone.has(n - 1) || p.state === 'passed';
}

export function testOpen(stop: Stop, p: StopProgress): boolean {
  if (p.state === 'locked') return false;
  return p.state === 'passed' || p.lessonsDone.size >= stop.lessons;
}

/** Stavelse med vokaltecken för ett vokalstopp: bärande bokstav + tecken (t.ex. بَ). */
export function syllable(carrier: Letter, mark: Mark): string {
  return carrier.char + mark.char;
}
