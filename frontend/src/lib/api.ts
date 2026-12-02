/** Typad klient för backendens REST-API (se docs/openapi.json). */

import type { Joining } from './persian';

export type AgeBand = '6-9' | '10-15';
/** En profils nivå: barn (6–9, 10–15) eller kontoinnehavarens egen profil (13+). */
export type ProfileBand = AgeBand | 'adult';

/** Svårighetsnivå i övningarna: en egen profil övar som 10–15. */
export const learningLevel = (band: ProfileBand): AgeBand => (band === '6-9' ? '6-9' : '10-15');
export type HelpLanguage = 'sv' | 'en';

export interface Translations { sv: string; en: string }

export interface Letter {
  id: string;
  order: number;
  char: string;
  name_translit: string;
  joining: Joining;
  example: { word: string; translit: string; meaning: Translations; emoji: string };
  audio: string | null;
  review: string;
}
export interface Alphabet { language: string; letters: Letter[] }

export interface Word {
  id: string;
  category: string;
  word: string;
  /** Ordet med vokaltecken för nybörjare (samma bokstäver). */
  vowelled?: string;
  translit: string;
  meaning: Translations;
  emoji: string;
  source: string;
  audio: string | null;
  review: string;
}
export interface WordList {
  language: string;
  categories: { id: string; emoji: string; label: Translations }[];
  words: Word[];
}
export interface Sentence {
  id: string;
  level: AgeBand;
  words: string[];
  translation: Translations;
  emoji: string;
  audio: string | null;
  review: string;
}
export interface SentenceList { language: string; sentences: Sentence[] }

export interface StoryWord { text: string; item_id: string | null; start: number | null; end: number | null }
export interface StoryLine { words: StoryWord[]; translation: Translations | null }
export interface Story {
  id: string;
  kind: 'story' | 'song';
  title: string;
  title_translation: Translations;
  level: AgeBand;
  emoji: string;
  audio: string | null;
  lines: StoryLine[];
  review: string;
}
export interface StoryList { language: string; stories: Story[] }

/** En enhet på lärstigen (content/<språk>/path.json). */
export interface PathUnit { id: string; emoji: string; letters: string[] }
export interface LearningPath { language: string; review: string; units: PathUnit[] }

/** Hur väl barnet minns en bokstav eller ett ord (Leitner-låda 0–5). */
export interface MemoryItem {
  item_id: string;
  level: number;
  /** YYYY-MM-DD: när saken ska repeteras. */
  due: string;
  last_seen: string;
  correct: number;
  wrong: number;
}

export interface UiStrings {
  review: Record<string, string>;
  strings: Record<string, Record<string, string>>;
}

export interface Parent {
  id: string;
  email: string;
  help_language: HelpLanguage;
  terms_version: string;
  terms_accepted_at: string;
  created_at: string;
  /** Kontot har ett lösenord (annars loggar man in med Google/Apple). */
  has_password: boolean;
  /** Kontot har en vuxen-PIN. */
  has_pin: boolean;
  /** Kopplade inloggningar. */
  providers: OAuthProvider[];
}
export type OAuthProvider = 'google' | 'apple';
export interface AuthProviders { google: boolean; apple: boolean }
export interface Child {
  id: string;
  nickname: string;
  age_band: ProfileBand;
  language_code: string;
  avatar: string;
  guardian_consent_at: string;
  consent_version: string;
  created_at: string;
}
export interface Reward {
  id: string;
  emoji: string;
  label_sv: string;
  label_en: string;
  target: number;
  progress: number;
  earned: boolean;
}
export interface ChildSummary {
  child: Child;
  streak: { current: number; longest: number; active_today: boolean };
  stars: number;
  rewards: Reward[];
  letters_traced: string[];
  words_heard: string[];
  words_built: string[];
  words_spoken: string[];
  total_events: number;
  last_14_days: { date: string; count: number }[];
  memory: MemoryItem[];
  due_today: number;
  mastered: number;
  /** Klara lektioner på bokstavsvägen (`alef:1`). */
  lessons_done: string[];
  /** Bästa resultat på varje sluttest. */
  tests: TestResult[];
}
export interface TestResult { stop: string; best: number; passed: boolean }
export interface Recording {
  id: string;
  language_code: string;
  item_id: string | null;
  custom_text: string | null;
  translit: string | null;
  speaker_label: string;
  mime_type: string;
  created_at: string;
}
export type EventKind = 'letter_traced' | 'word_heard' | 'word_built' | 'sentence_built' | 'story_read' | 'recall' | 'word_spoken' | 'lesson_done' | 'test_done';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export class Api {
  constructor(private token: string | null = null, private base = '') {}

  withToken(token: string | null) {
    return new Api(token, this.base);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(this.base + path, { method, headers, body: payload });
    if (!res.ok) {
      let code = 'error';
      let message = res.statusText;
      try {
        const err = await res.json();
        code = err.error ?? code;
        message = err.message ?? message;
      } catch {
        /* inte JSON */
      }
      throw new ApiError(res.status, code, message);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  // Innehåll
  alphabet = (lang = 'fa-IR') => this.request<Alphabet>('GET', `/api/v1/content/${lang}/alphabet`);
  words = (lang = 'fa-IR') => this.request<WordList>('GET', `/api/v1/content/${lang}/words`);
  ui = () => this.request<UiStrings>('GET', '/api/v1/content/ui');
  sentences = (lang = 'fa-IR') => this.request<SentenceList>('GET', `/api/v1/content/${lang}/sentences`);
  stories = (lang = 'fa-IR') => this.request<StoryList>('GET', `/api/v1/content/${lang}/stories`);
  path = (lang = 'fa-IR') => this.request<LearningPath>('GET', `/api/v1/content/${lang}/path`);
  contentAudioUrl = (lang: string, file: string) => `${this.base}/api/v1/content/${lang}/audio/${encodeURIComponent(file)}`;

  // Konto
  register = (email: string, password: string, acceptTerms: boolean, ageConfirmed: boolean, helpLanguage: HelpLanguage = 'sv') =>
    this.request<{ token: string; parent: Parent }>('POST', '/api/v1/auth/register', {
      email, password, accept_terms: acceptTerms, age_confirmed: ageConfirmed, help_language: helpLanguage,
    });
  login = (email: string, password: string) =>
    this.request<{ token: string; parent: Parent }>('POST', '/api/v1/auth/login', { email, password });
  logout = () => this.request<void>('POST', '/api/v1/auth/logout');
  providers = () => this.request<AuthProviders>('GET', '/api/v1/auth/providers');
  /** Adressen som startar inloggning hos Google/Apple (webbläsaren går dit, inget skript från dem laddas). */
  oauthStartUrl = (provider: OAuthProvider, consent: boolean, helpLanguage: HelpLanguage) =>
    `${this.base}/api/v1/auth/oauth/${provider}/start?consent=${consent}&lang=${helpLanguage}`;
  setPin = (pin: string, current?: string) => this.request<Parent>('PUT', '/api/v1/account/pin', { pin, current: current || undefined });
  verifyPassword = (password: string) => this.request<void>('POST', '/api/v1/auth/verify', { password });
  account = () => this.request<Parent>('GET', '/api/v1/account');
  updateAccount = (help_language: HelpLanguage) => this.request<Parent>('PATCH', '/api/v1/account', { help_language });
  exportAccount = () => this.request<unknown>('GET', '/api/v1/account/export');
  deleteAccount = (password: string) => this.request<void>('DELETE', '/api/v1/account', { password });

  // Barn
  children = () => this.request<Child[]>('GET', '/api/v1/children');
  createChild = (nickname: string, ageBand: ProfileBand, avatar: string, guardianConsent: boolean) =>
    this.request<Child>('POST', '/api/v1/children', { nickname, age_band: ageBand, avatar, guardian_consent: guardianConsent });
  deleteChild = (id: string) => this.request<void>('DELETE', `/api/v1/children/${id}`);
  recordEvent = (childId: string, kind: EventKind, itemId: string, localDate: string, score?: number) =>
    this.request<void>('POST', `/api/v1/children/${childId}/events`, { kind, item_id: itemId, score, local_date: localDate });
  summary = (childId: string, today: string) =>
    this.request<ChildSummary>('GET', `/api/v1/children/${childId}/summary?today=${today}`);

  // Släktläge
  recordings = (itemId?: string) =>
    this.request<Recording[]>('GET', `/api/v1/recordings${itemId ? `?item_id=${encodeURIComponent(itemId)}` : ''}`);
  uploadRecording = (form: FormData) => this.request<Recording>('POST', '/api/v1/recordings', form);
  deleteRecording = (id: string) => this.request<void>('DELETE', `/api/v1/recordings/${id}`);
  async recordingBlob(id: string): Promise<Blob> {
    const res = await fetch(`${this.base}/api/v1/recordings/${id}/audio`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!res.ok) throw new ApiError(res.status, 'not_found', 'Ljud saknas');
    return res.blob();
  }
}
