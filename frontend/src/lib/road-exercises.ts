/**
 * Frågorna på bokstavsvägen. En lektion har 7 frågor. Alfabetsstoppet går igenom fyra
 * nya bokstäver per lektion, och dess sluttest (20 frågor) tar bokstäver från hela
 * alfabetet. Övriga stopp har ett kort sluttest (10 frågor). Frågor som inte går att
 * göra (inget ljud, för få ord) byts mot en bokstavsfråga.
 */
import type { HelpLanguage, Letter } from './api';
import { makeExercise, pickOptions, rng, shuffled, type ChoiceOption, type Exercise, type ExerciseKind, type Pools } from './exercises';
import {
  allLatin, alphabetGroup, LESSON_LENGTH, LESSON_REVIEW, latinOf, MARKS, soundSpelling, stopItem, stopWords, syllable,
  type Mark, type Stage, type Stop,
} from './road';
import type { Alphabet, Word } from './api';

type Q =
  | 'latin' | 'to_letter' | 'listen' | 'match' | 'name' | 'trace' | 'form' | 'find'
  | 'word_read' | 'word_pick' | 'word_listen' | 'word_spell' | 'word_say'
  | 'mark_latin' | 'mark_pick';

/** Alfabetsstoppet: frågorna i en lektion, en bokstav i taget ur lektionens fyra. */
const ALPHABET: Q[] = ['latin', 'to_letter', 'name', 'latin', 'match', 'to_letter', 'latin'];
const FORMS: Q[] = ['form', 'find', 'form', 'latin', 'find', 'form', 'name'];
const WORDS: Q[] = ['word_read', 'word_pick', 'word_listen', 'word_read', 'word_pick', 'latin', 'word_read'];
const READ_SAY: Q[] = ['word_spell', 'word_read', 'word_say', 'find', 'word_spell', 'word_say', 'word_pick'];
const TWINS: Q[] = ['latin', 'match', 'form', 'name', 'form', 'find', 'match'];
const MARK: Q[] = ['mark_latin', 'mark_pick', 'mark_latin', 'mark_pick', 'mark_latin', 'mark_pick', 'mark_latin'];

/** Lektionerna per steg: vilka sorters frågor som kommer i vilken ordning. */
export const LESSON_PLANS: Record<Stage, Q[][]> = {
  X: [ALPHABET],
  M: [MARK, ['mark_pick', 'mark_latin', 'mark_pick', 'mark_latin', 'mark_pick', 'mark_latin', 'mark_pick']],
  B: [FORMS, WORDS],
  C: [FORMS, WORDS, READ_SAY],
  D: [TWINS, WORDS, READ_SAY],
};

/** Frågor om tidigare stopp i sluttestet (alfabetet har inga stopp före sig). */
const TEST_REVIEW = 3;

const FALLBACK: Q[] = ['latin', 'to_letter', 'name', 'form', 'match'];

export interface RoadContext {
  road: Stop[];
  alphabet: Alphabet;
  words: Word[];
  pools: Pools;
  lang: HelpLanguage;
}

interface Gen {
  ctx: RoadContext;
  rand: () => number;
  /** Ordet som tur är på (så att orden i ett stopp roterar). */
  wordTurn: number;
}

function letterChoice(g: Gen, q: Q, letter: Letter): Exercise | null {
  const { ctx, rand } = g;
  const n = ctx.pools.optionCount;
  const item = `letter:${letter.id}`;
  const known = ctx.pools.known.letters;
  const all = ctx.alphabet.letters;
  const play = (l: Letter) => ({ item: `letter:${l.id}`, text: l.char, audio: l.audio });
  const latin = latinOf(letter.id, ctx.lang);
  switch (q) {
    case 'latin': {
      if (latin) {
        const options = pickOptions(latin, [], allLatin(ctx.lang), n, (s) => s, () => true, rand);
        return { kind: 'choice', item, question: 'which_sound', prompt: { text: letter.char, persian: true }, options: options.map((s) => ({ id: s, label: s, persian: false })), answer: latin };
      }
      // Ingen latinsk bokstav: välj ljudet (om det finns), annars en ljudstavning som "kh".
      if (ctx.pools.hasAudio(item)) {
        const options = pickOptions(letter, known, all, n, (l) => l.id, (l) => ctx.pools.hasAudio(`letter:${l.id}`), rand);
        if (options.length >= 2) {
          return { kind: 'choice', item, question: 'which_sound', prompt: { text: letter.char, persian: true }, options: options.map((l): ChoiceOption => ({ id: l.id, label: '', persian: false, play: play(l) })), answer: letter.id };
        }
      }
      const spelled = soundSpelling(letter.id);
      const options = pickOptions(spelled, ['kh', 'gh', 'zh', 'sh', 'ch'], allLatin(ctx.lang), n, (s) => s, () => true, rand);
      return { kind: 'choice', item, question: 'which_sound', prompt: { text: letter.char, persian: true }, options: options.map((s) => ({ id: s, label: s, persian: false })), answer: spelled };
    }
    case 'to_letter': {
      if (!latin) return ctx.pools.hasAudio(item) ? makeExercise('letter_listen', item, ctx.pools, rand) : null;
      // Bokstäver med samma latinska bokstav (s: س ص ث) får inte vara felaktiga alternativ.
      const options = pickOptions(letter, known, all, n, (l) => l.id, (l) => latinOf(l.id, ctx.lang) !== latin, rand);
      return { kind: 'choice', item, question: 'which_letter', prompt: { text: latin, persian: false }, options: options.map((l) => ({ id: l.id, label: l.char, persian: true })), answer: letter.id };
    }
    case 'match': {
      const options = pickOptions(letter, known, all, n, (l) => l.id, () => true, rand);
      return { kind: 'choice', item, question: 'same_letter', prompt: { text: letter.char, persian: true }, options: options.map((l) => ({ id: l.id, label: l.char, persian: true })), answer: letter.id };
    }
    case 'name': {
      const options = pickOptions(letter, known, all, n, (l) => l.name_translit, () => true, rand);
      return { kind: 'choice', item, question: 'letter_name', prompt: { text: letter.char, persian: true }, options: options.map((l) => ({ id: l.id, label: l.name_translit, persian: false })), answer: letter.id };
    }
    case 'listen': return makeExercise('letter_listen', item, ctx.pools, rand);
    case 'form': return makeExercise('letter_form', item, ctx.pools, rand);
    case 'find': return makeExercise('letter_find', item, ctx.pools, rand);
    case 'trace': return { kind: 'letter_trace', item, letter };
    default: return null;
  }
}

/** Bokstäver som bär vokaltecknen i övningarna (be, dâl, mim). */
function carriers(ctx: RoadContext): Letter[] {
  const ids = ['be', 'dal', 'mim'];
  return ctx.alphabet.letters.filter((l) => ids.includes(l.id));
}

function markChoice(g: Gen, q: Q, mark: Mark): Exercise | null {
  const { ctx, rand } = g;
  const cs = carriers(ctx);
  if (cs.length === 0) return null;
  const carrier = cs[Math.floor(rand() * cs.length)];
  const base = latinOf(carrier.id, ctx.lang) ?? '';
  const item = `mark:${mark.id}`;
  const marks = shuffled(MARKS, rand);
  if (q === 'mark_latin') {
    return { kind: 'choice', item, question: 'which_sound', prompt: { text: syllable(carrier, mark), persian: true },
      options: marks.map((m) => ({ id: m.id, label: base + m.latin, persian: false })), answer: mark.id };
  }
  if (q === 'mark_pick') {
    return { kind: 'choice', item, question: 'which_syllable', prompt: { text: base + mark.latin, persian: false },
      options: marks.map((m) => ({ id: m.id, label: syllable(carrier, m), persian: true })), answer: mark.id };
  }
  return null;
}

function wordQuestion(g: Gen, q: Q, words: Word[]): Exercise | null {
  if (words.length === 0) return null;
  if (q === 'word_spell' && !g.ctx.pools.spelling) return null;
  for (let tries = 0; tries < words.length; tries++) {
    const w = words[(g.wordTurn + tries) % words.length];
    const ex = makeExercise(q as ExerciseKind, `word:${w.id}`, g.ctx.pools, g.rand);
    if (ex) {
      g.wordTurn += tries + 1;
      return ex;
    }
  }
  return null;
}

function question(g: Gen, stop: Stop, q: Q): Exercise | null {
  if (stop.kind === 'mark') return markChoice(g, q, stop.mark);
  if (stop.kind === 'alphabet') return letterChoice(g, q, stop.letters[Math.floor(g.rand() * stop.letters.length)]);
  if (q.startsWith('word_')) return wordQuestion(g, q, stopWords(g.ctx.road, stop, g.ctx.alphabet, g.ctx.words));
  return letterChoice(g, q, stop.letter);
}

/** En fråga av sorten `q`, eller en annan fråga om samma stopp om den inte går. */
function questionOrFallback(g: Gen, stop: Stop, q: Q, i: number): Exercise | null {
  const first = question(g, stop, q);
  if (first) return first;
  const fallback = stop.kind === 'mark' ? ['mark_latin', 'mark_pick'] as Q[] : FALLBACK;
  for (let k = 0; k < fallback.length; k++) {
    const ex = question(g, stop, fallback[(i + k) % fallback.length]);
    if (ex) return ex;
  }
  return null;
}

/** En fråga om ett tidigare stopp (repetition blandad in i lektioner och test). */
function reviewQuestion(g: Gen, stop: Stop): Exercise | null {
  const earlier = g.ctx.road.slice(0, stop.index);
  if (earlier.length === 0) return null;
  const s = earlier[Math.floor(g.rand() * earlier.length)];
  const kinds: Q[] = s.kind === 'mark' ? ['mark_latin', 'mark_pick'] : ['latin', 'to_letter', 'name'];
  return questionOrFallback(g, s, kinds[Math.floor(g.rand() * kinds.length)], 0);
}

/** En lektion i alfabetsstoppet: lektionens fyra bokstäver, och från lektion 2 en fråga om en tidigare. */
function alphabetLesson(g: Gen, stop: Extract<Stop, { kind: 'alphabet' }>, n: number): Exercise[] {
  const group = alphabetGroup(stop, n);
  const earlier = stop.letters.slice(0, (n - 1) * group.length);
  const out: Exercise[] = [];
  ALPHABET.forEach((q, i) => {
    const review = n > 1 && i === ALPHABET.length - 1;
    const letter = review ? earlier[Math.floor(g.rand() * earlier.length)] : group[i % group.length];
    const ex = letterChoice(g, q, letter) ?? FALLBACK.map((f) => letterChoice(g, f, letter)).find(Boolean) ?? null;
    if (ex) out.push(ex);
  });
  return out;
}

export function roadLesson(ctx: RoadContext, stop: Stop, n: number, seed: number): Exercise[] {
  const g: Gen = { ctx, rand: rng(seed), wordTurn: 0 };
  if (stop.kind === 'alphabet') return alphabetLesson(g, stop, n);
  const plan = LESSON_PLANS[stop.stage][n - 1] ?? LESSON_PLANS[stop.stage][0];
  const reviews = stop.index > 0 ? LESSON_REVIEW : 0;
  const out: Exercise[] = [];
  plan.slice(0, LESSON_LENGTH - reviews).forEach((q, i) => {
    const ex = questionOrFallback(g, stop, q, i);
    if (ex) out.push(ex);
  });
  for (let i = 0; i < reviews; i++) {
    const ex = reviewQuestion(g, stop);
    if (ex) out.splice(1 + Math.floor(g.rand() * out.length), 0, ex);
  }
  return out;
}

/**
 * Sluttestet. Alfabetet: 20 olika bokstäver ur hela alfabetet. Övriga stopp: 7 frågor
 * om stoppet ur dess lektioner (utan säga) och 3 om tidigare stopp.
 */
export function roadTest(ctx: RoadContext, stop: Stop, seed: number): Exercise[] {
  const g: Gen = { ctx, rand: rng(seed), wordTurn: 0 };
  if (stop.kind === 'alphabet') {
    const kinds: Q[] = ['latin', 'to_letter', 'name'];
    return shuffled(stop.letters, g.rand).slice(0, stop.testLength).map((l, i) =>
      letterChoice(g, kinds[i % kinds.length], l) ?? letterChoice(g, 'match', l)).filter((e): e is Exercise => Boolean(e));
  }
  const kinds = shuffled(
    LESSON_PLANS[stop.stage].slice(0, stop.lessons).flat().filter((q) => q !== 'trace' && q !== 'word_say'),
    g.rand,
  );
  const reviews = TEST_REVIEW;
  const out: Exercise[] = [];
  for (let i = 0; out.length < stop.testLength - reviews && i < kinds.length * 2; i++) {
    const ex = questionOrFallback(g, stop, kinds[i % kinds.length], i);
    if (ex) out.push(ex);
  }
  for (let i = 0; i < reviews; i++) {
    const ex = reviewQuestion(g, stop) ?? questionOrFallback(g, stop, 'latin', i);
    if (ex) out.push(ex);
  }
  return shuffled(out, g.rand).slice(0, stop.testLength);
}

/** En repetitionsfråga om ett vokaltecken (för blekta klistermärken). */
export function markQuestion(ctx: RoadContext, markId: string, seed: number): Exercise | null {
  const mark = MARKS.find((m) => m.id === markId);
  if (!mark) return null;
  const g: Gen = { ctx, rand: rng(seed), wordTurn: 0 };
  return markChoice(g, g.rand() < 0.5 ? 'mark_latin' : 'mark_pick', mark);
}

export { stopItem };
