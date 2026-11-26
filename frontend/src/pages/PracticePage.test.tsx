import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBackend, renderApp, stubMedia, summary } from '../test/harness';
import { PracticePage } from './PracticePage';
import { PathPage, UnitPage } from './PathPage';
import { HomePage } from './HomePage';
import { localDate } from '../lib/persian';
import type { MemoryItem } from '../lib/api';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const mem = (item_id: string, level: number, due: string): MemoryItem => ({ item_id, level, due, last_seen: due, correct: 1, wrong: 0 });
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDate(d);
};
const recalls = (calls: { method: string; path: string; body: unknown }[]) =>
  calls.filter((c) => c.method === 'POST' && c.path.endsWith('/events')).map((c) => c.body as { kind: string; item_id: string; score: number });

/** Svarar (på första alternativet) tills passet är klart. */
async function playThrough() {
  const user = userEvent.setup();
  for (let round = 0; round < 40; round++) {
    if (screen.queryByText('Klart!')) return;
    const group = await screen.findByRole('region', { name: 'Övning' });
    const options = within(group).getAllByRole('button').filter((b) => b.classList.contains('option'));
    await user.click(options[0]);
    await user.click(await screen.findByRole('button', { name: /Nästa/ }));
  }
  throw new Error('passet tog aldrig slut');
}

describe('lärstigen', () => {
  it('visar första lektionen öppen och resten låsta', async () => {
    fakeBackend();
    renderApp(<PathPage />, { route: '/path', path: '/path' });
    expect(await screen.findByRole('link', { name: /Lektion 1: ا ب د م/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Lektion 2: ن ر س\. Låst/ })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
  });

  it('öppnar lektion 2 när allt i lektion 1 är rätt besvarat', async () => {
    const today = localDate();
    const memory = ['letter:alef', 'letter:be', 'letter:dal', 'letter:mim', 'word:baba', 'word:ab'].map((i) => mem(i, 1, today));
    fakeBackend({ summary: summary({ memory }) });
    renderApp(<PathPage />, { route: '/path', path: '/path' });
    expect(await screen.findByRole('link', { name: /Lektion 1: .*Klar/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lektion 2: ن ر س/ })).toBeInTheDocument();
  });

  it('en enhet visar nya bokstäver och ord som går att läsa', async () => {
    fakeBackend();
    renderApp(<UnitPage />, { route: '/path/u2', path: '/path/:id' });
    expect(await screen.findByText('مامان')).toBeInTheDocument();
    expect(screen.getByText('نان')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'nun' })).toHaveAttribute('href', '/letters/nun');
    expect(screen.getByText(/öppnas när du klarat lektionen före/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Börja lektionen/ })).not.toBeInTheDocument();
  });

  it('den första enheten går att börja', async () => {
    fakeBackend();
    renderApp(<UnitPage />, { route: '/path/u1', path: '/path/:id' });
    expect(await screen.findByRole('link', { name: /Börja lektionen/ })).toHaveAttribute('href', '/practice/u1');
  });
});

describe('lektion', () => {
  it('sparar varje svar som recall (100 rätt, 0 fel) och tar om fel svar på slutet', async () => {
    const backend = fakeBackend();
    stubMedia();
    renderApp(<PracticePage seed={11} />, { route: '/practice/u1', path: '/practice/:unitId' });
    await playThrough();
    const events = recalls(backend.calls);
    expect(events.every((e) => e.kind === 'recall' && (e.score === 0 || e.score === 100))).toBe(true);
    const items = new Set(events.map((e) => e.item_id));
    expect(items).toEqual(new Set(['letter:alef', 'letter:be', 'letter:dal', 'letter:mim', 'word:baba', 'word:ab']));
    // 6 saker × 2 övningar, plus en omtagning per fel svar (högst en per övning).
    const wrong = events.filter((e) => e.score === 0).length;
    expect(events.length).toBeGreaterThanOrEqual(12);
    expect(events.length).toBeLessThanOrEqual(12 + wrong);
    expect(screen.getByText(/rätt av/)).toBeInTheDocument();
  });

  it('markerar rätt svar grönt och ett fel svar rött', async () => {
    fakeBackend();
    stubMedia();
    renderApp(<PracticePage seed={3} />, { route: '/practice/u1', path: '/practice/:unitId' });
    const group = await screen.findByRole('region', { name: 'Övning' });
    const options = within(group).getAllByRole('button').filter((b) => b.classList.contains('option'));
    await userEvent.click(options[0]);
    const right = options.filter((o) => o.classList.contains('right'));
    expect(right).toHaveLength(1);
    if (right[0] !== options[0]) expect(options[0]).toHaveClass('wrong');
    for (const o of options) expect(o).toBeDisabled();
  });
});

describe('familjeuppdrag och vokaltecken', () => {
  it('efter lektionen kan barnet säga orden för någon hemma', async () => {
    const backend = fakeBackend();
    stubMedia();
    renderApp(<PracticePage seed={11} />, { route: '/practice/u1', path: '/practice/:unitId' });
    await playThrough();
    expect(screen.getByText(/Säg de här orden för någon hemma/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Vi har gjort det/ }));
    await waitFor(() => {
      const spoken = recalls(backend.calls).filter((e) => e.kind === 'word_spoken').map((e) => e.item_id).sort();
      expect(spoken).toEqual(['word:ab', 'word:baba']);
    });
  });

  it('visar vokaltecken för ord som är nya, inte för ord som sitter', async () => {
    fakeBackend({ summary: summary({ memory: [mem('word:salam', 1, '2000-01-01'), mem('word:gol', 3, '2000-01-01')] }) });
    stubMedia();
    renderApp(<PracticePage seed={2} />, { route: '/review', path: '/review' });
    await screen.findByRole('region', { name: 'Övning' });
    const text = document.body.textContent ?? '';
    // Repetitionen visar orden skrivna (läs- eller välj-ordövningar) eller som bild.
    expect(text).not.toContain('گُل');
  });
});

describe('dagens repetition', () => {
  it('säger att inget behöver repeteras när inget är dags', async () => {
    fakeBackend({ summary: summary({ memory: [mem('word:nan', 2, '2099-01-01')] }) });
    renderApp(<PracticePage seed={1} />, { route: '/review', path: '/review' });
    expect(await screen.findByText(/Inget att repetera i dag/)).toBeInTheDocument();
  });

  it('övar det som är dags och laddar om stjärnorna efteråt', async () => {
    const backend = fakeBackend({ summary: summary({ stars: 4, memory: [mem('word:nan', 2, yesterday()), mem('word:ab', 1, '2099-01-01')] }) });
    stubMedia();
    renderApp(<PracticePage seed={5} />, { route: '/review', path: '/review' });
    await playThrough();
    const events = recalls(backend.calls);
    expect(new Set(events.map((e) => e.item_id))).toEqual(new Set(['word:nan']));
    await waitFor(() => expect(backend.calls.filter((c) => c.path.includes('/summary')).length).toBeGreaterThanOrEqual(2));
  });
});

describe('startsidan', () => {
  it('visar stigen och antalet saker att repetera', async () => {
    fakeBackend({ summary: summary({ due_today: 3 }) });
    renderApp(<HomePage />);
    expect(await screen.findByRole('link', { name: /Min stig/ })).toHaveAttribute('href', '/path');
    const review = screen.getByRole('link', { name: /Dagens repetition/ });
    expect(review).toHaveAttribute('href', '/review');
    await waitFor(() => expect(screen.getByTestId('due-today')).toHaveTextContent('۳'));
  });
});
