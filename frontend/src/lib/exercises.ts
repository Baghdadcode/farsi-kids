/**
 * Minnesövningar. Varje övning ber barnet *ta fram* något ur minnet (välja, läsa,
 * stava) i stället för att bara titta eller lyssna, eftersom det är det som får
 * saker att fastna. Svaren sparas som `recall`-händelser och styr repetitionen.
 */
import type { Alphabet, Letter, Word } from './api';
import { splitLetters } from './build';
import { lettersOfWord } from './path';
import type { FormName } from './persian';

export type Exercise =
  /** Hör ordet → välj rätt bild. */
  | { kind: 'word_listen'; item: string; word: Word; options: Word[] }
  /** Läs ordet (utan ljud) → välj rätt bild. */
  | { kind: 'word_read'; item: string; word: Word; options: Word[] }
  /** Se bilden → välj rätt skrivet ord. */
  | { kind: 'word_pick'; item: string; word: Word; options: Word[] }
  /** Hör ordet och se bilden → tryck på bokstäverna i rätt ordning. */
  | { kind: 'word_spell'; item: string; word: Word; tiles: string[] }
  /** Hör ordet, säg det själv och jämför (rösten stannar på enheten). */
  | { kind: 'word_say'; item: string; word: Word }
  /** Hör bokstavens ljud → välj bokstaven (bara när det finns ljud). */
  | { kind: 'letter_listen'; item: string; letter: Letter; options: Letter[] }
  /** Se ett ord med bilden → vilken av bokstäverna finns i ordet? */
  | { kind: 'letter_find'; item: string; letter: Letter; options: Letter[] }
  /** Se bokstaven i en sammanbunden form → välj samma bokstav fristående. */
  | { kind: 'letter_form'; item: string; letter: Letter; form: FormName; options: Letter[] }
  /** Allmän flervalsfråga på bokstavsvägen (latinsk bokstav, namn, ljud, vokaltecken). */
  | { kind: 'choice'; item: string; question: string; prompt: ChoicePrompt; options: ChoiceOption[]; answer: string }
  /** Spåra bokstaven på tavlan. */
  | { kind: 'letter_trace'; item: string; letter: Letter };

/** Något som kan spelas upp (inspelning, innehållsljud eller talsyntes). */
export interface Playable { item: string; text: string; audio: string | null }

export interface ChoicePrompt {
  /** Det som visas; tomt när frågan bara är ett ljud. */
  text: string;
  /** Persisk text (stort, persiskt typsnitt) eller latinsk. */
  persian: boolean;
  play?: Playable;
}

export interface ChoiceOption {
  id: string;
  /** Tomt när alternativet är ett ljud. */
  label: string;
  persian: boolean;
  play?: Playable;
}

export type ExerciseKind = Exercise['kind'];

export interface Pools {
  alphabet: Alphabet;
  /** Alla ord (svarsalternativ tas helst från ord barnet redan mött). */
  words: Word[];
  /** Bokstäver och ord barnet har mött på stigen (föredras som felaktiga alternativ). */
  known: { letters: Letter[]; words: Word[] };
  /** Finns det ljud (inspelning, innehåll) för saken? */
  hasAudio: (itemId: string) => boolean;
  /** Antal svarsalternativ (3 för de yngsta, annars 4). */
  optionCount: number;
  /** Stavning bara för de äldre (10–15 och vuxna). */
  spelling: boolean;
  /** Säg och jämför: kräver mikrofon i webbläsaren. */
  speaking?: boolean;
}

/** Hur ordet visas: med vokaltecken tills barnet läst det rätt på två olika dagar (låda 2). */
export function readingForm(word: Word, level: number): string {
  return level < 2 && word.vowelled ? word.vowelled : word.word;
}

/** Enkel deterministisk slump (samma frö ger samma övningar, bra för tester). */
export function rng(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function shuffled<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Svarsalternativ: rätt svar + felaktiga, helst från det barnet mött, aldrig dubbletter. */
export function pickOptions<T>(target: T, preferred: T[], fallback: T[], count: number, key: (t: T) => string, allowed: (t: T) => boolean, rand: () => number): T[] {
  const seen = new Set([key(target)]);
  const wrong: T[] = [];
  for (const pool of [shuffled(preferred, rand), shuffled(fallback, rand)]) {
    for (const t of pool) {
      if (wrong.length >= count - 1) break;
      if (seen.has(key(t)) || !allowed(t)) continue;
      seen.add(key(t));
      wrong.push(t);
    }
  }
  return shuffled([target, ...wrong], rand);
}

const wordKey = (w: Word) => w.id;
const letterKey = (l: Letter) => l.id;

/** Ett ord som är kort nog att stava med bokstavsbrickor. */
export function spellable(word: Word): boolean {
  const n = splitLetters(word.word).length;
  return n >= 2 && n <= 6;
}

export function makeExercise(kind: ExerciseKind, item: string, pools: Pools, rand: () => number): Exercise | null {
  const [type, id] = item.split(':');
  const n = pools.optionCount;
  if (type === 'word') {
    const word = pools.words.find((w) => w.id === id);
    if (!word) return null;
    // Bilder får inte vara förväxlingsbara (samma emoji).
    const differentPicture = (w: Word) => w.emoji !== word.emoji;
    const options = () => pickOptions(word, pools.known.words, pools.words, n, wordKey, differentPicture, rand);
    switch (kind) {
      case 'word_listen':
        return pools.hasAudio(item) ? { kind, item, word, options: options() } : null;
      case 'word_read':
        return { kind, item, word, options: options() };
      case 'word_pick':
        return { kind, item, word, options: pickOptions(word, pools.known.words, pools.words, n, wordKey, (w) => w.word !== word.word, rand) };
      case 'word_spell':
        return spellable(word) ? { kind, item, word, tiles: shuffled(splitLetters(word.word), rand) } : null;
      case 'word_say':
        return pools.speaking && pools.hasAudio(item) ? { kind, item, word } : null;
      default:
        return null;
    }
  }
  if (type === 'letter') {
    const letter = pools.alphabet.letters.find((l) => l.id === id);
    if (!letter) return null;
    const all = pools.alphabet.letters;
    switch (kind) {
      case 'letter_listen':
        return pools.hasAudio(item) ? { kind, item, letter, options: pickOptions(letter, pools.known.letters, all, n, letterKey, () => true, rand) } : null;
      case 'letter_find': {
        const inWord = new Set(lettersOfWord(letter.example.word, pools.alphabet) ?? []);
        if (!inWord.has(letter.id)) return null;
        return { kind, item, letter, options: pickOptions(letter, pools.known.letters, all, n, letterKey, (l) => !inWord.has(l.id), rand) };
      }
      case 'letter_form': {
        const forms: FormName[] = letter.joining === 'dual' ? ['initial', 'medial', 'final'] : ['final'];
        const form = forms[Math.floor(rand() * forms.length)];
        return { kind, item, letter, form, options: pickOptions(letter, pools.known.letters, all, n, letterKey, () => true, rand) };
      }
      default:
        return null;
    }
  }
  return null;
}

/** Lättare övningar först (känna igen), svårare sedan (läsa själv, stava). */
const WORD_EASY: ExerciseKind[] = ['word_listen', 'word_pick'];
const WORD_HARD: ExerciseKind[] = ['word_read', 'word_spell', 'word_pick'];
const LETTER_EASY: ExerciseKind[] = ['letter_listen', 'letter_find'];
const LETTER_HARD: ExerciseKind[] = ['letter_form', 'letter_find'];

function firstPossible(kinds: ExerciseKind[], item: string, pools: Pools, rand: () => number, skip?: ExerciseKind): Exercise | null {
  for (const k of kinds) {
    if (k === skip) continue;
    if (k === 'word_spell' && !pools.spelling) continue;
    const ex = makeExercise(k, item, pools, rand);
    if (ex) return ex;
  }
  return null;
}

/** Sprider ut övningarna så att samma sak inte kommer två gånger i rad. */
function spreadOut(list: Exercise[]): Exercise[] {
  const out = [...list];
  for (let i = 1; i < out.length; i++) {
    if (out[i].item !== out[i - 1].item) continue;
    const j = out.findIndex((e, k) => k > i && e.item !== out[i - 1].item);
    if (j !== -1) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * En lektion för en enhet på stigen: varje ny sak två gånger, först en lättare
 * övning för alla, sedan en svårare för alla (det glesar ut repetitionerna).
 */
export function lessonExercises(items: string[], pools: Pools, seed: number): Exercise[] {
  const rand = rng(seed);
  const easy: Exercise[] = [];
  const hard: Exercise[] = [];
  for (const item of items) {
    const isWord = item.startsWith('word:');
    const first = firstPossible(isWord ? WORD_EASY : LETTER_EASY, item, pools, rand);
    const second = firstPossible(isWord ? rotate(WORD_HARD, rand) : LETTER_HARD, item, pools, rand, first?.kind);
    if (first) easy.push(first);
    if (second) hard.push(second);
  }
  // Till sist säger barnet de nya orden högt (om det finns förebild och mikrofon).
  const say = items.map((item) => (item.startsWith('word:') ? makeExercise('word_say', item, pools, rand) : null)).filter((e): e is Exercise => Boolean(e));
  return spreadOut([...shuffled(easy, rand), ...shuffled(hard, rand), ...say]);
}

/** Dagens repetition: en övning per sak, svårare ju bättre barnet kan den. */
export function reviewExercises(items: { item_id: string; level: number }[], pools: Pools, seed: number): Exercise[] {
  const rand = rng(seed);
  const out: Exercise[] = [];
  for (const m of items) {
    const isWord = m.item_id.startsWith('word:');
    const kinds = m.level >= 2 ? (isWord ? rotate(WORD_HARD, rand) : LETTER_HARD) : (isWord ? [...WORD_EASY, ...WORD_HARD] : [...LETTER_EASY, ...LETTER_HARD]);
    const ex = firstPossible(kinds, m.item_id, pools, rand);
    if (ex) out.push(ex);
  }
  return shuffled(out, rand);
}

function rotate<T>(list: T[], rand: () => number): T[] {
  const k = Math.floor(rand() * list.length);
  return [...list.slice(k), ...list.slice(0, k)];
}
