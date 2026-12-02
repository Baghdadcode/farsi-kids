import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import alphabet from '../../../content/fa-IR/alphabet.json';
import words from '../../../content/fa-IR/words.json';
import ui from '../../../content/ui.json';
import path from '../../../content/fa-IR/path.json';
import { AppProvider } from '../lib/app-context';
import type { OAuthReturn } from '../lib/oauth-return';
import type { Child, ChildSummary, Parent, Recording, Sentence, Story } from '../lib/api';

export const parent: Parent = {
  id: 'p1', email: 'f@exempel.se', help_language: 'sv', terms_version: 'v1',
  terms_accepted_at: '2026-11-19T00:00:00Z', created_at: '2026-11-19T00:00:00Z',
  has_password: true, has_pin: false, providers: [],
};

export const child = (age_band: '6-9' | '10-15' = '6-9'): Child => ({
  id: 'c1', nickname: 'Sara', age_band, language_code: 'fa-IR', avatar: '🐯',
  guardian_consent_at: '2026-11-19T00:00:00Z', consent_version: 'v1', created_at: '2026-11-19T00:00:00Z',
});

export function summary(over: Partial<ChildSummary> = {}): ChildSummary {
  return {
    child: child(),
    streak: { current: 3, longest: 5, active_today: true },
    stars: 28,
    rewards: [
      { id: 'letters_8', emoji: '🌟', label_sv: '8 bokstäver', label_en: '8 letters', target: 8, progress: 8, earned: true },
      { id: 'words_20', emoji: '🎧', label_sv: '20 ord hörda', label_en: '20 words heard', target: 20, progress: 20, earned: true },
    ],
    letters_traced: ['alef', 'be', 'pe', 'te', 'se', 'jim', 'che', 'he-jimi'],
    words_heard: words.words.slice(0, 20).map((w) => w.id),
    words_built: [],
    words_spoken: [],
    total_events: 28,
    last_14_days: Array.from({ length: 14 }, (_, i) => ({ date: `2026-11-${String(6 + i).padStart(2, '0')}`, count: i === 13 ? 28 : 0 })),
    memory: [],
    due_today: 0,
    mastered: 0,
    lessons_done: [],
    tests: [],
    ...over,
  };
}

export interface Call { method: string; path: string; body: unknown }

export interface FakeBackend {
  calls: Call[];
  fetch: ReturnType<typeof vi.fn>;
}

type Handler = (call: Call) => unknown;

/** Fejkad backend: innehåll från /content, användardata från `overrides`. */
export function fakeBackend(opts: {
  loggedIn?: boolean;
  parent?: Partial<Parent>;
  providers?: { google: boolean; apple: boolean };
  children?: Child[];
  summary?: ChildSummary;
  recordings?: Recording[];
  sentences?: Sentence[];
  stories?: Story[];
  overrides?: Record<string, Handler>;
} = {}): FakeBackend {
  const calls: Call[] = [];
  const routes: Record<string, Handler> = {
    'GET /api/v1/content/fa-IR/alphabet': () => alphabet,
    'GET /api/v1/content/fa-IR/words': () => words,
    'GET /api/v1/content/ui': () => ui,
    'GET /api/v1/content/fa-IR/path': () => path,
    'GET /api/v1/content/fa-IR/sentences': () => ({ language: 'fa-IR', sentences: opts.sentences ?? [] }),
    'GET /api/v1/content/fa-IR/stories': () => ({ language: 'fa-IR', stories: opts.stories ?? [] }),
    'GET /api/v1/account': () => (opts.loggedIn === false ? { status: 401 } : { ...parent, ...opts.parent }),
    'GET /api/v1/auth/providers': () => opts.providers ?? { google: false, apple: false },
    'GET /api/v1/children': () => opts.children ?? [child()],
    'GET /api/v1/recordings': () => opts.recordings ?? [],
    'GET /api/v1/children/c1/summary': () => opts.summary ?? summary({ letters_traced: [], words_heard: [], stars: 0 }),
    'POST /api/v1/children/c1/events': () => ({ status: 201 }),
    'POST /api/v1/auth/verify': () => ({ status: 204 }),
    ...opts.overrides,
  };
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    let body: unknown = undefined;
    if (typeof init?.body === 'string') body = JSON.parse(init.body);
    else if (init?.body instanceof FormData) body = Object.fromEntries(init.body.entries());
    const call = { method, path: url.pathname + url.search, body };
    calls.push(call);
    const handler = routes[`${method} ${url.pathname}`];
    if (!handler) return new Response(JSON.stringify({ error: 'not_found', message: 'saknas' }), { status: 404 });
    const result = handler(call) as { status?: number } | undefined;
    if (result && typeof result === 'object' && 'status' in result && Object.keys(result).length === 1) {
      const status = result.status!;
      return new Response(status === 204 || status === 201 ? null : JSON.stringify({ error: 'x', message: 'fel' }), { status });
    }
    if (result instanceof Blob) return new Response(result, { status: 200 });
    return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetch);
  return { calls, fetch };
}

export function renderApp(ui: ReactNode, { route = '/', path = '/', token = 'tok', childId = 'c1' as string | null, oauthReturn = undefined as OAuthReturn | undefined } = {}) {
  if (token) localStorage.setItem('farsi.token', token);
  if (childId) localStorage.setItem('farsi.child', childId);
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AppProvider oauthReturn={oauthReturn}>
        <Routes>
          <Route path={path} element={ui} />
          <Route path="*" element={<div>annan sida</div>} />
        </Routes>
      </AppProvider>
    </MemoryRouter>,
  );
}

export function stubMedia() {
  const play = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('Audio', vi.fn(function (this: { play: typeof play; pause: () => void; src?: string }, src?: string) {
    this.src = src;
    this.play = play;
    this.pause = () => undefined;
  }));
  if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:fake';
  return { play };
}
