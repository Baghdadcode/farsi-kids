/**
 * Lärstigen: bokstäverna lärs ut i enheter (content/<språk>/path.json), och varje
 * ord från ordlistan hamnar i den första enheten där barnet kan läsa alla dess
 * bokstäver. Nästa enhet öppnas när barnet svarat rätt på allt i den förra.
 */
import type { Alphabet, LearningPath, Letter, MemoryItem, Word } from './api';

export interface UnitPlan {
  id: string;
  emoji: string;
  /** 0-baserad plats på stigen. */
  index: number;
  letters: Letter[];
  words: Word[];
  /** Item-id:n (`letter:be`, `word:baba`) som övas i enheten. */
  items: string[];
}

/** Tecken som skrivs annorlunda men räknas som samma bokstav. */
const VARIANTS: Record<string, string> = { 'آ': 'ا', 'أ': 'ا', 'إ': 'ا', 'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه' };
/** Vokaltecken, tashdid, tatweel och osynliga skiljetecken räknas inte som bokstäver. */
const IGNORED = /[ً-ْٰـ‌‍\s]/;

/** Bokstavs-id:n i ett ord, eller null om ordet har ett tecken som inte finns i alfabetet. */
export function lettersOfWord(word: string, alphabet: Alphabet): string[] | null {
  const byChar = new Map(alphabet.letters.map((l) => [l.char, l.id]));
  const out: string[] = [];
  for (const raw of Array.from(word.normalize('NFC'))) {
    if (IGNORED.test(raw)) continue;
    const id = byChar.get(VARIANTS[raw] ?? raw);
    if (!id) return null;
    out.push(id);
  }
  return out;
}

export function planPath(path: LearningPath, alphabet: Alphabet, words: Word[]): UnitPlan[] {
  const byId = new Map(alphabet.letters.map((l) => [l.id, l]));
  const known = new Set<string>();
  const placed = new Set<string>();
  return path.units.map((u, index) => {
    u.letters.forEach((l) => known.add(l));
    const unitWords = words.filter((w) => {
      if (placed.has(w.id)) return false;
      const ls = lettersOfWord(w.word, alphabet);
      return ls !== null && ls.every((l) => known.has(l));
    });
    unitWords.forEach((w) => placed.add(w.id));
    const letters = u.letters.map((id) => byId.get(id)).filter((l): l is Letter => Boolean(l));
    return {
      id: u.id,
      emoji: u.emoji,
      index,
      letters,
      words: unitWords,
      items: [...letters.map((l) => `letter:${l.id}`), ...unitWords.map((w) => `word:${w.id}`)],
    };
  });
}

export type UnitState = 'locked' | 'open' | 'done' | 'mastered';

export interface UnitProgress {
  state: UnitState;
  /** Saker i enheten som barnet svarat rätt på minst en gång. */
  remembered: number;
  mastered: number;
  total: number;
}

export const MASTERED_LEVEL = 3;

export function unitProgress(plans: UnitPlan[], memory: MemoryItem[]): UnitProgress[] {
  const level = new Map(memory.map((m) => [m.item_id, m.level]));
  let previousDone = true;
  return plans.map((p) => {
    const remembered = p.items.filter((i) => (level.get(i) ?? 0) >= 1).length;
    const mastered = p.items.filter((i) => (level.get(i) ?? 0) >= MASTERED_LEVEL).length;
    const total = p.items.length;
    let state: UnitState;
    if (!previousDone) state = 'locked';
    else if (mastered === total) state = 'mastered';
    else if (remembered === total) state = 'done';
    else state = 'open';
    previousDone = state === 'done' || state === 'mastered';
    return { state, remembered, mastered, total };
  });
}

/** Enheten barnet är på: den första öppna som inte är klar (eller den sista). */
export function currentUnitIndex(progress: UnitProgress[]): number {
  const i = progress.findIndex((p) => p.state === 'open');
  return i === -1 ? Math.max(0, progress.length - 1) : i;
}

/** Bokstäver och ord från enheterna fram till och med `index` (det barnet "känner till"). */
export function knownUpTo(plans: UnitPlan[], index: number): { letters: Letter[]; words: Word[] } {
  const upTo = plans.slice(0, index + 1);
  return { letters: upTo.flatMap((p) => p.letters), words: upTo.flatMap((p) => p.words) };
}

/** Saker som ska repeteras i dag, de mest försenade först. */
export function dueItems(memory: MemoryItem[], today: string, limit = 12): string[] {
  return memory
    .filter((m) => m.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due) || a.level - b.level || a.item_id.localeCompare(b.item_id))
    .slice(0, limit)
    .map((m) => m.item_id);
}
