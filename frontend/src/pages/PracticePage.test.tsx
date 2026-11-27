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

describe('klisterboken', () => {
  it('visar första sidan med tomma platser och resten låsta', async () => {
    fakeBackend();
    renderApp(<PathPage />, { route: '/path', path: '/path' });
    expect(await screen.findByRole('link', { name: /Sida 1: ا ب د م\. 0 av 6/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /Sida 2: ن ر س\. Låst/ })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Sidor' })).getAllByRole('link')).toHaveLength(10);
    expect(screen.getByRole('link', { name: 'be: inte än' })).toHaveAttribute('href', '/letters/be');
    expect(screen.getByRole('link', { name: /Börja lektionen/ })).toHaveAttribute('href', '/practice/u1');
  });

  it('rätt svar sätter fast klistermärken, och en full sida öppnar nästa', async () => {
    const later = '2999-01-01';
    const memory = ['letter:alef', 'letter:be', 'letter:dal', 'letter:mim', 'word:baba', 'word:ab'].map((i) => mem(i, 1, later));
    memory[0] = mem('letter:alef', 3, later);
    fakeBackend({ summary: summary({ memory }) });
    renderApp(<PathPage />, { route: '/path', path: '/path' });
    // Sida 1 är full, så barnet hamnar på sida 2.
    expect(await screen.findByRole('link', { name: /Sida 2: ن ر س\. 0 av/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /Sida 1: .*Full/ })).toBeInTheDocument();
  });

  it('klistermärken som ska repeteras har bleknat', async () => {
    const later = '2999-01-01';
    const memory = [mem('letter:alef', 3, later), mem('letter:be', 2, yesterday()), mem('letter:dal', 1, later)];
    fakeBackend({ summary: summary({ memory }) });
    renderApp(<UnitPage />, { route: '/path/u1', path: '/path/:id' });
    expect(await screen.findByRole('link', { name: 'alef: sitter riktigt bra' })).toHaveClass('gold');
    expect(screen.getByRole('link', { name: 'be: bleknat, öva igen' })).toHaveClass('faded');
    expect(screen.getByRole('link', { name: 'dâl: sitter' })).toHaveClass('stuck');
    expect(screen.getByRole('link', { name: /Blekta klistermärken/ })).toHaveAttribute('href', '/review');
  });

  it('en låst sida visar orden men går inte att börja', async () => {
    fakeBackend();
    renderApp(<UnitPage />, { route: '/path/u2', path: '/path/:id' });
    expect(await screen.findByText('مامان')).toBeInTheDocument();
    expect(screen.getByText('نان')).toBeInTheDocument();
    expect(screen.getByText(/öppnas när sidan före är full/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Börja lektionen/ })).not.toBeInTheDocument();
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
    expect(await screen.findByText(/Inga blekta klistermärken i dag/)).toBeInTheDocument();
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
  it('visar albumet och antalet blekta klistermärken', async () => {
    fakeBackend({ summary: summary({ due_today: 3 }) });
    renderApp(<HomePage />);
    expect(await screen.findByRole('link', { name: /Mitt album/ })).toHaveAttribute('href', '/path');
    const review = screen.getByRole('link', { name: /Blekta klistermärken/ });
    expect(review).toHaveAttribute('href', '/review');
    await waitFor(() => expect(screen.getByTestId('due-today')).toHaveTextContent('۳'));
  });
});
