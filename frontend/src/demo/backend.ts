/**
 * Demoläge: en låtsasbackend i webbläsaren, så att appen kan visas som en statisk
 * sida (GitHub Pages) utan server och databas.
 *
 * Den fångar appens anrop till `/api/v1/...` och svarar som den riktiga backenden.
 * Läromedlet kommer från `content/` vid byggtid. Konton, profiler och framsteg
 * sparas bara i den här webbläsaren (localStorage); inget skickas någonstans.
 * Släktlägets inspelningar finns bara kvar tills sidan laddas om.
 *
 * Används bara när appen byggs med `VITE_DEMO=1` (se `npm run build:demo`).
 */

type Json = Record<string, unknown>;

// ---- Läromedel (läses in vid byggtid) -------------------------------------------------

const contentFiles = import.meta.glob('../../../content/fa-IR/*.json', { eager: true, import: 'default' }) as Record<string, Json>;
const uiFile = import.meta.glob('../../../content/ui.json', { eager: true, import: 'default' }) as Record<string, Json>;
const audioFiles = import.meta.glob('../../../content/fa-IR/audio/*.{mp3,m4a,ogg,webm,wav}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const LANG = 'fa-IR';
const file = (name: string) => contentFiles[`../../../content/${LANG}/${name}.json`] as Json | undefined;
const audioUrls = new Map(Object.entries(audioFiles).map(([path, url]) => [path.split('/').pop()!, url]));
const AUDIO_EXT = ['mp3', 'm4a', 'ogg', 'webm', 'wav'];
const findAudio = (stem: string) => AUDIO_EXT.map((e) => `${stem}.${e}`).find((n) => audioUrls.has(n)) ?? null;

interface LetterRow { id: string; order: number; audio: string | null }
interface WordRow { id: string; audio: string | null }
interface Unit { id: string; emoji: string; letters: string[] }

const alphabet = structuredClone(file('alphabet')) as { letters: LetterRow[] } & Json;
for (const l of alphabet.letters) l.audio ??= findAudio(`letter-${l.id}`);
const words = structuredClone(file('words')) as { words: WordRow[] } & Json;
for (const w of words.words) w.audio ??= findAudio(w.id);
const sentences = (file('sentences') ?? { language: LANG, sentences: [] }) as { sentences: { id: string; audio: string | null }[] } & Json;
for (const s of sentences.sentences) s.audio ??= findAudio(`sentence-${s.id}`);
const stories = (file('stories') ?? { language: LANG, stories: [] }) as { stories: { id: string; audio: string | null }[] } & Json;
for (const s of stories.stories) s.audio ??= findAudio(`story-${s.id}`);
const ui = Object.values(uiFile)[0];
/** Bokstavsvägen finns när `path.json` finns; annars alfabetet i grupper om fyra (som backenden). */
const pathFile = file('path') as ({ units: Unit[] } & Json) | undefined;
const learningPath = pathFile ?? {
  language: LANG,
  review: 'ok',
  units: [...alphabet.letters].sort((a, b) => a.order - b.order).reduce<Unit[]>((units, l, i) => {
    if (i % 4 === 0) units.push({ id: `u${units.length + 1}`, emoji: '⭐', letters: [] });
    units[units.length - 1].letters.push(l.id);
    return units;
  }, []),
};
/** Med bokstavsvägen kom fler belöningar och nya regler för stjärnor. */
const HAS_ROAD = Boolean(pathFile);

// ---- Lagrad demodata ------------------------------------------------------------------

interface DemoParent {
  id: string; email: string; help_language: 'sv' | 'en'; has_pin: boolean; created_at: string;
}
interface DemoChild {
  id: string; nickname: string; age_band: string; avatar: string; created_at: string;
}
interface DemoEvent { kind: string; item_id: string; score: number | null; local_date: string; at: number }
interface State {
  parents: Record<string, DemoParent>;
  tokens: Record<string, string>;
  children: Record<string, DemoChild & { parent_id: string }>;
  events: Record<string, DemoEvent[]>;
}

const STORE_KEY = 'farsi.demo';

function loadState(): State {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {
    /* tomt eller blockerat */
  }
  return { parents: {}, tokens: {}, children: {}, events: {} };
}
let state = loadState();
function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    /* privat läge: demon fungerar ändå tills sidan laddas om */
  }
}

interface DemoRecording {
  id: string; parent_id: string; language_code: string; item_id: string | null; custom_text: string | null;
  translit: string | null; speaker_label: string; mime_type: string; created_at: string; blob: Blob;
}
const recordings: DemoRecording[] = [];

const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const TERMS = { terms_version: '2026-11-19', consent_version: '2026-11-19' };

const parentView = (p: DemoParent) => ({
  id: p.id, email: p.email, help_language: p.help_language, terms_version: TERMS.terms_version,
  terms_accepted_at: p.created_at, created_at: p.created_at, has_password: true, has_pin: p.has_pin, providers: [],
});
const childView = (c: DemoChild) => ({
  id: c.id, nickname: c.nickname, age_band: c.age_band, language_code: LANG, avatar: c.avatar,
  guardian_consent_at: c.created_at, consent_version: TERMS.consent_version, created_at: c.created_at,
});
const recordingView = ({ blob: _blob, parent_id: _p, ...r }: DemoRecording) => r;

function signIn(email: string, helpLanguage: 'sv' | 'en' = 'sv') {
  const key = email.trim().toLowerCase();
  let p = Object.values(state.parents).find((x) => x.email === key);
  if (!p) {
    p = { id: uuid(), email: key, help_language: helpLanguage, has_pin: false, created_at: now() };
    state.parents[p.id] = p;
  }
  const token = uuid();
  state.tokens[token] = p.id;
  save();
  return { token, parent: parentView(p) };
}

// ---- Framsteg (samma regler som backend/src/domain) ------------------------------------

const DAY = 86_400_000;
const toDate = (s: string) => Date.parse(`${s}T00:00:00Z`);
const fromDate = (t: number) => new Date(t).toISOString().slice(0, 10);
const addDays = (s: string, n: number) => fromDate(toDate(s) + n * DAY);

function streak(days: string[], today: string) {
  const set = new Set(days.filter((d) => d <= today));
  const sorted = [...set].sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  const activeToday = set.has(today);
  let d: string | null = activeToday ? today : set.has(addDays(today, -1)) ? addDays(today, -1) : null;
  let current = 0;
  while (d && set.has(d)) {
    current += 1;
    d = addDays(d, -1);
  }
  return { current, longest, active_today: activeToday };
}

const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];
interface MemoryItem { item_id: string; level: number; due: string; last_seen: string; correct: number; wrong: number }
function replayMemory(answers: { item_id: string; date: string; correct: boolean }[]): MemoryItem[] {
  const items = new Map<string, MemoryItem>();
  for (const a of answers) {
    let it = items.get(a.item_id);
    if (!it) {
      it = { item_id: a.item_id, level: 0, due: a.date, last_seen: a.date, correct: 0, wrong: 0 };
      items.set(a.item_id, it);
    }
    if (a.correct) {
      it.correct += 1;
      if (it.level === 0 || a.date >= it.due) {
        it.level = Math.min(it.level + 1, 5);
        it.due = addDays(a.date, INTERVAL_DAYS[it.level]);
      }
    } else {
      it.wrong += 1;
      if (it.level > 0) {
        it.level = Math.max(it.level - 2, 1);
        it.due = addDays(a.date, INTERVAL_DAYS[it.level]);
      } else {
        it.due = a.date;
      }
    }
    it.last_seen = a.date;
  }
  return [...items.values()].sort((a, b) => (a.item_id < b.item_id ? -1 : 1));
}

type Stats = Record<'letters' | 'heard' | 'built' | 'spoken' | 'longest' | 'remembered' | 'mastered' | 'stickers', number>;
const REWARDS: [id: string, emoji: string, sv: string, en: string, target: number, metric: keyof Stats, road?: true][] = [
  ['first_letter', '✏️', 'Första bokstaven', 'First letter', 1, 'letters'],
  ['letters_8', '🌟', '8 bokstäver', '8 letters', 8, 'letters'],
  ['letters_16', '🚀', '16 bokstäver', '16 letters', 16, 'letters'],
  ['alphabet', '🏆', 'Hela alfabetet', 'Whole alphabet', 32, 'letters'],
  ['words_5', '👂', '5 ord hörda', '5 words heard', 5, 'heard'],
  ['words_20', '🎧', '20 ord hörda', '20 words heard', 20, 'heard'],
  ['builder_5', '🧱', '5 ord byggda', '5 words built', 5, 'built'],
  ['speaker_5', '🗣️', '5 ord sagda högt', '5 words said aloud', 5, 'spoken', true],
  ['remember_10', '🧠', '10 saker i minnet', '10 things remembered', 10, 'remembered', true],
  ['mastered_5', '💎', '5 saker sitter', '5 things mastered', 5, 'mastered', true],
  ['mastered_25', '👑', '25 saker sitter', '25 things mastered', 25, 'mastered', true],
  ['sticker_1', '🏅', 'Första klistermärket', 'First sticker', 1, 'stickers', true],
  ['sticker_all', '📒', 'Hela albumet', 'The whole album', 35, 'stickers', true],
  ['streak_3', '🔥', '3 dagar i rad', '3-day streak', 3, 'longest'],
  ['streak_7', '🌈', '7 dagar i rad', '7-day streak', 7, 'longest'],
];
const TEST_PASS_SCORE = 90;

function summary(child: DemoChild, today: string) {
  const events = state.events[child.id] ?? [];
  const distinct = (kind: string, prefix: string) =>
    [...new Set(events.filter((e) => e.kind === kind && e.item_id.startsWith(prefix)).map((e) => e.item_id.slice(prefix.length)))].sort();
  const order = new Map(alphabet.letters.map((l) => [l.id, l.order]));
  const letters_traced = distinct('letter_traced', 'letter:').sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9));
  const words_heard = distinct('word_heard', 'word:');
  const words_built = distinct('word_built', 'word:');
  const words_spoken = distinct('word_spoken', 'word:');
  const lessons_done = distinct('lesson_done', 'lesson:');
  const best = new Map<string, number>();
  for (const e of events.filter((x) => x.kind === 'test_done' && x.item_id.startsWith('test:'))) {
    const stop = e.item_id.slice(5);
    best.set(stop, Math.max(best.get(stop) ?? 0, e.score ?? 0));
  }
  const tests = [...best].sort(([a], [b]) => (a < b ? -1 : 1)).map(([stop, b]) => ({ stop, best: b, passed: b >= TEST_PASS_SCORE }));
  const memory = replayMemory(
    events.filter((e) => e.kind === 'recall').sort((a, b) => (a.local_date === b.local_date ? a.at - b.at : a.local_date < b.local_date ? -1 : 1))
      .map((e) => ({ item_id: e.item_id, date: e.local_date, correct: (e.score ?? 0) >= 50 })),
  );
  const perDay = new Map<string, number>();
  for (const e of events) perDay.set(e.local_date, (perDay.get(e.local_date) ?? 0) + 1);
  const s = streak([...perDay.keys()], today);
  const stats: Stats = {
    letters: letters_traced.length, heard: words_heard.length, built: words_built.length, spoken: words_spoken.length,
    longest: s.longest, remembered: memory.filter((m) => m.level >= 1).length, mastered: memory.filter((m) => m.level >= 3).length,
    stickers: tests.filter((t) => t.passed).length,
  };
  const stars = HAS_ROAD
    ? stats.letters + stats.built + stats.remembered + stats.mastered + 5 * stats.stickers
    : stats.letters + stats.heard + stats.built;
  return {
    child: childView(child),
    streak: s,
    stars,
    rewards: REWARDS.filter((r) => HAS_ROAD || !r[6]).map(([id, emoji, label_sv, label_en, target, metric]) => ({
      id, emoji, label_sv, label_en, target, progress: Math.min(stats[metric], target), earned: stats[metric] >= target,
    })),
    letters_traced, words_heard, words_built, words_spoken,
    total_events: events.length,
    last_14_days: Array.from({ length: 14 }, (_, i) => {
      const date = addDays(today, i - 13);
      return { date, count: perDay.get(date) ?? 0 };
    }),
    memory,
    due_today: memory.filter((m) => m.due <= today).length,
    mastered: stats.mastered,
    lessons_done,
    tests,
  };
}

// ---- Rutter ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}
const notFound = () => new HttpError(404, 'not_found', 'Hittades inte');

interface Req { method: string; path: string; query: URLSearchParams; body: unknown; parent: DemoParent | null }

function needParent(r: Req): DemoParent {
  if (!r.parent) throw new HttpError(401, 'unauthorized', 'Logga in först');
  return r.parent;
}
function ownChild(r: Req, id: string) {
  const p = needParent(r);
  const c = state.children[id];
  if (!c || c.parent_id !== p.id) throw notFound();
  return c;
}

function handle(r: Req): unknown {
  const b = (r.body ?? {}) as Json;
  const { method, path } = r;
  const m = (re: RegExp) => path.match(re);
  let g: RegExpMatchArray | null;

  // Innehåll
  if (method === 'GET' && path === '/api/v1/content/ui') return ui;
  if (method === 'GET' && (g = m(/^\/api\/v1\/content\/([^/]+)\/(alphabet|words|sentences|stories|path)$/))) {
    if (g[1] !== LANG) throw notFound();
    return { alphabet, words, sentences, stories, path: learningPath }[g[2]];
  }

  // Konto
  if (method === 'GET' && path === '/api/v1/auth/providers') return { google: false, apple: false };
  if (method === 'POST' && path === '/api/v1/auth/register') return signIn(String(b.email ?? 'demo@example.com'), b.help_language === 'en' ? 'en' : 'sv');
  if (method === 'POST' && path === '/api/v1/auth/login') return signIn(String(b.email ?? 'demo@example.com'));
  if (method === 'POST' && path === '/api/v1/auth/logout') return null;
  if (method === 'POST' && path === '/api/v1/auth/verify') return needParent(r) && null;
  if (path === '/api/v1/account') {
    const p = needParent(r);
    if (method === 'GET') return parentView(p);
    if (method === 'PATCH') {
      if (b.help_language === 'sv' || b.help_language === 'en') p.help_language = b.help_language;
      save();
      return parentView(p);
    }
    if (method === 'DELETE') {
      for (const c of Object.values(state.children).filter((x) => x.parent_id === p.id)) {
        delete state.children[c.id];
        delete state.events[c.id];
      }
      for (const [t, pid] of Object.entries(state.tokens)) if (pid === p.id) delete state.tokens[t];
      delete state.parents[p.id];
      save();
      return null;
    }
  }
  if (method === 'PUT' && path === '/api/v1/account/pin') {
    const p = needParent(r);
    p.has_pin = true;
    save();
    return parentView(p);
  }
  if (method === 'GET' && path === '/api/v1/account/export') {
    const p = needParent(r);
    const kids = Object.values(state.children).filter((c) => c.parent_id === p.id);
    return { parent: parentView(p), children: kids.map((c) => ({ ...childView(c), events: state.events[c.id] ?? [] })) };
  }

  // Profiler och framsteg
  if (path === '/api/v1/children') {
    const p = needParent(r);
    if (method === 'GET') {
      return Object.values(state.children).filter((c) => c.parent_id === p.id)
        .sort((a, b2) => (a.created_at < b2.created_at ? -1 : 1)).map(childView);
    }
    if (method === 'POST') {
      const nickname = String(b.nickname ?? '').trim();
      if (!nickname || nickname.length > 30) throw new HttpError(400, 'bad_request', 'Smeknamnet måste vara 1–30 tecken');
      const c = { id: uuid(), parent_id: p.id, nickname, age_band: String(b.age_band ?? '6-9'), avatar: String(b.avatar ?? '🐱'), created_at: now() };
      state.children[c.id] = c;
      save();
      return childView(c);
    }
  }
  if (method === 'DELETE' && (g = m(/^\/api\/v1\/children\/([^/]+)$/))) {
    const c = ownChild(r, g[1]);
    delete state.children[c.id];
    delete state.events[c.id];
    save();
    return null;
  }
  if (method === 'POST' && (g = m(/^\/api\/v1\/children\/([^/]+)\/events$/))) {
    const c = ownChild(r, g[1]);
    (state.events[c.id] ??= []).push({
      kind: String(b.kind), item_id: String(b.item_id), score: typeof b.score === 'number' ? b.score : null,
      local_date: String(b.local_date ?? fromDate(Date.now())), at: Date.now(),
    });
    save();
    return null;
  }
  if (method === 'GET' && (g = m(/^\/api\/v1\/children\/([^/]+)\/summary$/))) {
    const c = ownChild(r, g[1]);
    return summary(c, r.query.get('today') ?? fromDate(Date.now()));
  }

  // Släktläge
  if (path === '/api/v1/recordings') {
    const p = needParent(r);
    if (method === 'GET') {
      const item = r.query.get('item_id');
      return recordings.filter((x) => x.parent_id === p.id && (!item || x.item_id === item)).map(recordingView);
    }
    if (method === 'POST' && r.body instanceof FormData) {
      const f = r.body;
      const audio = f.get('audio');
      if (!(audio instanceof Blob)) throw new HttpError(400, 'bad_request', 'Ljud saknas');
      const text = (k: string) => (typeof f.get(k) === 'string' && f.get(k) ? String(f.get(k)) : null);
      const rec: DemoRecording = {
        id: uuid(), parent_id: p.id, language_code: text('language_code') ?? LANG, item_id: text('item_id'),
        custom_text: text('custom_text'), translit: text('translit'), speaker_label: text('speaker_label') ?? '',
        mime_type: audio.type || 'audio/webm', created_at: now(), blob: audio,
      };
      recordings.unshift(rec);
      return recordingView(rec);
    }
  }
  if ((g = m(/^\/api\/v1\/recordings\/([^/]+)(\/audio)?$/))) {
    const p = needParent(r);
    const i = recordings.findIndex((x) => x.id === g![1] && x.parent_id === p.id);
    if (i < 0) throw notFound();
    if (method === 'GET' && g[2]) return recordings[i].blob;
    if (method === 'DELETE' && !g[2]) {
      recordings.splice(i, 1);
      return null;
    }
  }
  throw notFound();
}

// ---- Installation ---------------------------------------------------------------------

/** Kopplar in demobackenden. Anrop som inte går till `/api/` skickas vidare som vanligt. */
export function installDemoBackend() {
  const realFetch = window.fetch.bind(window);
  // Innehållsljud spelas med `new Audio('/api/v1/content/<språk>/audio/<fil>')`, som inte går
  // genom fetch; adressen byts mot ljudfilen som byggts in i sidan.
  const RealAudio = window.Audio;
  const audioSrc = (src: string) => {
    const g = new URL(src, window.location.href).pathname.match(/^\/api\/v1\/content\/[^/]+\/audio\/([^/]+)$/);
    return g ? audioUrls.get(decodeURIComponent(g[1])) ?? src : src;
  };
  window.Audio = class extends RealAudio {
    constructor(src?: string) {
      super(src === undefined ? undefined : audioSrc(src));
    }
  };
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
    const headers = new Headers(init?.headers);
    const token = headers.get('Authorization')?.replace(/^Bearer /, '') ?? null;
    state = loadState();
    const parentId = token ? state.tokens[token] : undefined;
    let body: unknown = init?.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        /* inte JSON */
      }
    }
    try {
      const result = handle({
        method: (init?.method ?? 'GET').toUpperCase(), path: url.pathname, query: url.searchParams, body,
        parent: parentId ? state.parents[parentId] ?? null : null,
      });
      if (result === null || result === undefined) return new Response(null, { status: 204 });
      if (result instanceof Blob) return new Response(result, { status: 200, headers: { 'Content-Type': result.type } });
      return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } catch (e) {
      const err = e instanceof HttpError ? e : new HttpError(500, 'error', String(e));
      return new Response(JSON.stringify({ error: err.code, message: err.message }), { status: err.status, headers: { 'Content-Type': 'application/json' } });
    }
  };
}
