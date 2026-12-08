/**
 * Demoläge: en låtsasbackend i webbläsaren, så att appen kan visas som en statisk
 * sida (GitHub Pages) utan server och databas.
 *
 * Den fångar appens anrop till `/api/v1/...` och svarar som den riktiga backenden.
 * Läromedlet kommer från `content/` vid byggtid. Konton och framsteg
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

/** Ett konto per person, som i den riktiga backenden. */
interface DemoAccount {
  id: string; email: string; nickname: string; age_group: string; guardian_consent_at: string | null;
  help_language: 'sv' | 'en'; created_at: string;
}
interface DemoEvent { kind: string; item_id: string; score: number | null; local_date: string; at: number }
interface State {
  /** Version 2: ett konto per person (version 1 hade profiler under kontot). */
  version: 2;
  accounts: Record<string, DemoAccount>;
  tokens: Record<string, string>;
  /** Framsteg per konto. */
  events: Record<string, DemoEvent[]>;
}

/** Demodata från före "ett konto per person": kontots egen profil (annars den äldsta) behålls. */
interface OldState {
  parents?: Record<string, { id: string; email: string; help_language: 'sv' | 'en'; created_at: string }>;
  tokens?: Record<string, string>;
  children?: Record<string, { id: string; parent_id: string; nickname: string; age_band: string; created_at: string }>;
  events?: Record<string, DemoEvent[]>;
}
function migrate(old: OldState): State {
  const next: State = { version: 2, accounts: {}, tokens: old.tokens ?? {}, events: {} };
  for (const p of Object.values(old.parents ?? {})) {
    const kids = Object.values(old.children ?? {}).filter((c) => c.parent_id === p.id)
      .sort((a, b) => Number(b.age_band === 'adult') - Number(a.age_band === 'adult') || (a.created_at < b.created_at ? -1 : 1));
    const kept = kids[0];
    const age_group = !kept || kept.age_band === 'adult' ? '13plus' : kept.age_band === '6-9' ? 'under10' : '10-12';
    next.accounts[p.id] = {
      id: p.id, email: p.email, nickname: kept?.nickname ?? '', age_group,
      guardian_consent_at: age_group === '13plus' ? null : kept!.created_at, help_language: p.help_language, created_at: p.created_at,
    };
    if (kept) next.events[p.id] = old.events?.[kept.id] ?? [];
  }
  return next;
}

const STORE_KEY = 'farsi.demo';

function loadState(): State {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as State | OldState;
      return 'version' in parsed && parsed.version === 2 ? parsed : migrate(parsed as OldState);
    }
  } catch {
    /* tomt eller blockerat */
  }
  return { version: 2, accounts: {}, tokens: {}, events: {} };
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
  id: string; account_id: string; language_code: string; item_id: string | null; custom_text: string | null;
  translit: string | null; speaker_label: string; mime_type: string; created_at: string; blob: Blob;
}
const recordings: DemoRecording[] = [];

const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const TERMS_VERSION = '2026-11-19';
const AGE_GROUPS = ['under10', '10-12', '13plus'];

const accountView = (a: DemoAccount) => ({
  id: a.id, email: a.email, nickname: a.nickname, age_group: a.age_group, language_code: LANG, help_language: a.help_language,
  terms_version: TERMS_VERSION, terms_accepted_at: a.created_at, guardian_consent_at: a.guardian_consent_at,
  created_at: a.created_at, has_password: true, providers: [],
});
const recordingView = ({ blob: _blob, account_id: _a, ...r }: DemoRecording) => r;

function checkAge(ageGroup: unknown, guardianConsent: unknown) {
  if (typeof ageGroup !== 'string' || !AGE_GROUPS.includes(ageGroup)) throw new HttpError(400, 'invalid_input', 'Välj en åldersgrupp');
  if (ageGroup !== '13plus' && guardianConsent !== true) throw new HttpError(400, 'invalid_input', 'Under 13 år krävs samtycke från en vårdnadshavare');
}
const cleanNickname = (n: unknown) => {
  const s = String(n ?? '').trim();
  if (s.length > 30) throw new HttpError(400, 'invalid_input', 'Namnet får vara högst 30 tecken');
  return s;
};

function session(a: DemoAccount) {
  const token = uuid();
  state.tokens[token] = a.id;
  save();
  return { token, account: accountView(a) };
}

/** Demon tar vilket lösenord som helst; e-posten identifierar kontot. */
function register(b: Json) {
  if (b.accept_terms !== true) throw new HttpError(400, 'invalid_input', 'Villkoren måste godkännas');
  checkAge(b.age_group, b.guardian_consent);
  const email = String(b.email ?? '').trim().toLowerCase();
  if (Object.values(state.accounts).some((x) => x.email === email)) throw new HttpError(409, 'conflict', 'Det finns redan ett konto med den e-postadressen');
  const created = now();
  const a: DemoAccount = {
    id: uuid(), email, nickname: cleanNickname(b.nickname), age_group: String(b.age_group),
    guardian_consent_at: b.age_group === '13plus' ? null : created, help_language: b.help_language === 'en' ? 'en' : 'sv', created_at: created,
  };
  state.accounts[a.id] = a;
  return session(a);
}

function login(b: Json) {
  const email = String(b.email ?? '').trim().toLowerCase();
  const a = Object.values(state.accounts).find((x) => x.email === email);
  if (!a) throw new HttpError(401, 'bad_credentials', 'Fel e-post eller lösenord');
  return session(a);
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

function summary(a: DemoAccount, today: string) {
  const events = state.events[a.id] ?? [];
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

interface Req { method: string; path: string; query: URLSearchParams; body: unknown; account: DemoAccount | null }

function needAccount(r: Req): DemoAccount {
  if (!r.account) throw new HttpError(401, 'unauthorized', 'Logga in först');
  return r.account;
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
  if (method === 'POST' && path === '/api/v1/auth/register') return register(b);
  if (method === 'POST' && path === '/api/v1/auth/login') return login(b);
  if (method === 'POST' && path === '/api/v1/auth/logout') return null;
  if (path === '/api/v1/account') {
    const a = needAccount(r);
    if (method === 'GET') return accountView(a);
    if (method === 'PATCH') {
      if (b.help_language === 'sv' || b.help_language === 'en') a.help_language = b.help_language;
      if (b.nickname !== undefined) a.nickname = cleanNickname(b.nickname);
      if (b.age_group !== undefined) {
        checkAge(b.age_group, b.guardian_consent === true || a.guardian_consent_at !== null);
        a.age_group = String(b.age_group);
        if (a.age_group !== '13plus') a.guardian_consent_at ??= now();
      }
      save();
      return accountView(a);
    }
    if (method === 'DELETE') {
      delete state.events[a.id];
      for (const [t, id] of Object.entries(state.tokens)) if (id === a.id) delete state.tokens[t];
      for (let i = recordings.length - 1; i >= 0; i--) if (recordings[i].account_id === a.id) recordings.splice(i, 1);
      delete state.accounts[a.id];
      save();
      return null;
    }
  }
  if (method === 'GET' && path === '/api/v1/account/export') {
    const a = needAccount(r);
    return {
      exported_at: now(), account: accountView(a),
      progress_events: (state.events[a.id] ?? []).map(({ at: _at, ...e }) => e),
      recordings: recordings.filter((x) => x.account_id === a.id).map(recordingView),
    };
  }

  // Framsteg
  if (method === 'POST' && path === '/api/v1/progress/events') {
    const a = needAccount(r);
    (state.events[a.id] ??= []).push({
      kind: String(b.kind), item_id: String(b.item_id), score: typeof b.score === 'number' ? b.score : null,
      local_date: String(b.local_date ?? fromDate(Date.now())), at: Date.now(),
    });
    save();
    return null;
  }
  if (method === 'GET' && path === '/api/v1/progress/summary') {
    return summary(needAccount(r), r.query.get('today') ?? fromDate(Date.now()));
  }

  // Släktläge
  if (path === '/api/v1/recordings') {
    const a = needAccount(r);
    if (method === 'GET') {
      const item = r.query.get('item_id');
      return recordings.filter((x) => x.account_id === a.id && (!item || x.item_id === item)).map(recordingView);
    }
    if (method === 'POST' && r.body instanceof FormData) {
      const f = r.body;
      const audio = f.get('audio');
      if (!(audio instanceof Blob)) throw new HttpError(400, 'bad_request', 'Ljud saknas');
      const text = (k: string) => (typeof f.get(k) === 'string' && f.get(k) ? String(f.get(k)) : null);
      const rec: DemoRecording = {
        id: uuid(), account_id: a.id, language_code: text('language_code') ?? LANG, item_id: text('item_id'),
        custom_text: text('custom_text'), translit: text('translit'), speaker_label: text('speaker_label') ?? '',
        mime_type: audio.type || 'audio/webm', created_at: now(), blob: audio,
      };
      recordings.unshift(rec);
      return recordingView(rec);
    }
  }
  if ((g = m(/^\/api\/v1\/recordings\/([^/]+)(\/audio)?$/))) {
    const a = needAccount(r);
    const i = recordings.findIndex((x) => x.id === g![1] && x.account_id === a.id);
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
    const accountId = token ? state.tokens[token] : undefined;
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
        account: accountId ? state.accounts[accountId] ?? null : null,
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
