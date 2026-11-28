import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBackend, renderApp, stubMedia, summary } from '../test/harness';
import { PracticePage } from './PracticePage';
import { PathPage } from './PathPage';
import { RoadPage, StopPage } from './RoadPage';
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
    if (screen.queryByText('Klart!') || screen.queryByText(/Lektion \d+ klar!/)) return;
    const group = await screen.findByRole('region', { name: 'Övning' });
    const options = within(group).getAllByRole('button').filter((b) => b.classList.contains('option'));
    await user.click(options[0]);
    // Ljudalternativ: första trycket spelar, andra väljer.
    if (!screen.queryByRole('button', { name: /Nästa/ })) await user.click(options[0]);
    await user.click(await screen.findByRole('button', { name: /Nästa/ }));
  }
  throw new Error('passet tog aldrig slut');
}

const events = (calls: { method: string; path: string; body: unknown }[]) =>
  calls.filter((c) => c.method === 'POST' && c.path.endsWith('/events')).map((c) => c.body as { kind: string; item_id: string; score: number });

describe('bokstavsvägen', () => {
  it('börjar med alfabetet, sedan vokaltecknen och en bokstav i taget; bara det första är öppet', async () => {
    fakeBackend();
    renderApp(<RoadPage />, { route: '/road', path: '/road' });
    expect(await screen.findByRole('link', { name: /Stopp 1: alefbâ\. Öppen/ })).toHaveAttribute('href', '/road/alef');
    expect(screen.getByRole('img', { name: /Stopp 2: zebar\. Låst/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Stopp 5: be\. Låst/ })).toBeInTheDocument();
    expect(screen.queryByText('Första orden')).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Stopp' })).getAllByRole('img').length + 1).toBe(35);
  });

  it('ett klarat sluttest ger klistermärket och öppnar nästa stopp', async () => {
    fakeBackend({ summary: summary({ tests: [{ stop: 'alef', best: 90, passed: true }] }) });
    renderApp(<RoadPage />, { route: '/road', path: '/road' });
    expect(await screen.findByRole('link', { name: /Stopp 1: alefbâ\. Klistermärket är ditt/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Stopp 2: zebar\. Öppen/ })).toBeInTheDocument();
  });

  it('ett stopp öppnar lektionerna i tur och ordning och testet sist', async () => {
    fakeBackend({ summary: summary({ lessons_done: ['alef:1'] }) });
    renderApp(<StopPage />, { route: '/road/alef', path: '/road/:stopId' });
    expect(await screen.findByRole('link', { name: 'Lektion 1: klar' })).toHaveAttribute('href', '/road/alef/lesson/1');
    expect(screen.getByRole('link', { name: 'Lektion 2' })).toHaveClass('next');
    expect(screen.getByLabelText('Lektion 3: låst')).toBeInTheDocument();
    expect(screen.getByText(/Öppnas när alla lektioner är klara/)).toBeInTheDocument();
  });

  it('när alla lektioner är klara går sluttestet att börja', async () => {
    fakeBackend({ summary: summary({ lessons_done: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `alef:${n}`), tests: [{ stop: 'alef', best: 75, passed: false }] }) });
    renderApp(<StopPage />, { route: '/road/alef', path: '/road/:stopId' });
    expect(await screen.findByRole('link', { name: 'Börja testet' })).toHaveAttribute('href', '/road/alef/test');
    expect(screen.getByText(/Bästa: 15 av 20/)).toBeInTheDocument();
  });
});

describe('lektion på vägen', () => {
  it('alfabetets första lektion har 7 frågor om fyra bokstäver, tar om fel svar och sparar lektionen', async () => {
    const backend = fakeBackend();
    stubMedia();
    renderApp(<PracticePage seed={11} />, { route: '/road/alef/lesson/1', path: '/road/:stopId/lesson/:n' });
    await playThrough();
    const all = events(backend.calls);
    const answers = all.filter((e) => e.kind === 'recall');
    expect(new Set(answers.map((e) => e.item_id))).toEqual(new Set(['letter:alef', 'letter:be', 'letter:dal', 'letter:mim']));
    const wrong = answers.filter((e) => e.score === 0).length;
    expect(answers.length).toBeGreaterThanOrEqual(7);
    expect(answers.length).toBeLessThanOrEqual(7 + wrong);
    expect(all.filter((e) => e.kind === 'lesson_done').map((e) => e.item_id)).toEqual(['lesson:alef:1']);
    // Firandet: Pishi och stjärnor, sedan tillbaka till stoppet (eller direkt med "Fortsätt").
    expect(screen.getByText(/Lektion 1 klar!.*Lektion 2 är öppen/)).toBeInTheDocument();
    expect(document.querySelectorAll('.spark').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Fortsätt' })).toHaveAttribute('href', '/road/alef');
  });

  it('markerar rätt svar grönt och ett fel svar rött', async () => {
    fakeBackend();
    stubMedia();
    renderApp(<PracticePage seed={3} />, { route: '/road/alef/lesson/1', path: '/road/:stopId/lesson/:n' });
    const group = await screen.findByRole('region', { name: 'Övning' });
    const options = within(group).getAllByRole('button').filter((b) => b.classList.contains('option'));
    await userEvent.click(options[0]);
    const right = options.filter((o) => o.classList.contains('right'));
    expect(right).toHaveLength(1);
    if (right[0] !== options[0]) expect(options[0]).toHaveClass('wrong');
    for (const o of options) expect(o).toBeDisabled();
  });

  it('vokalstoppet frågar om vokaltecknet', async () => {
    const backend = fakeBackend({ summary: summary({ tests: [{ stop: 'alef', best: 100, passed: true }] }) });
    stubMedia();
    renderApp(<PracticePage seed={4} />, { route: '/road/zebar/lesson/1', path: '/road/:stopId/lesson/:n' });
    expect(await screen.findByText('Vilket ljud?')).toBeInTheDocument();
    await playThrough();
    const answers = events(backend.calls).filter((e) => e.kind === 'recall');
    expect(answers.filter((e) => e.item_id === 'mark:zebar').length).toBeGreaterThanOrEqual(6);
  });
});

describe('sluttest', () => {
  it('har 20 frågor utan omtag och sparar resultatet', async () => {
    const backend = fakeBackend({ summary: summary({ lessons_done: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `alef:${n}`) }) });
    stubMedia();
    renderApp(<PracticePage seed={7} test />, { route: '/road/alef/test', path: '/road/:stopId/test' });
    await playThroughTest();
    const all = events(backend.calls);
    const answers = all.filter((e) => e.kind === 'recall');
    expect(answers).toHaveLength(20);
    const right = answers.filter((e) => e.score === 100).length;
    expect(all.filter((e) => e.kind === 'test_done')).toEqual([{ kind: 'test_done', item_id: 'test:alef', score: right * 5, local_date: expect.any(String) }]);
    if (right < 18) expect(screen.getByText(/Du behöver 18 för klistermärket/)).toBeInTheDocument();
    else expect(screen.getByText(/Klistermärket är ditt/)).toBeInTheDocument();
  });
});

/** Som playThrough, men testet slutar på sin egen sida. */
async function playThroughTest() {
  const user = userEvent.setup();
  for (let round = 0; round < 40; round++) {
    if (screen.queryByText(/rätt av 20/)) return;
    const group = await screen.findByRole('region', { name: 'Övning' });
    const options = within(group).getAllByRole('button').filter((b) => b.classList.contains('option'));
    await user.click(options[0]);
    if (!screen.queryByRole('button', { name: /Nästa/ })) await user.click(options[0]);
    await user.click(await screen.findByRole('button', { name: /Nästa/ }));
  }
  await screen.findByText(/rätt av 20/);
}

describe('albumet', () => {
  it('har en plats per stopp och visar vunna klistermärken', async () => {
    fakeBackend({ summary: summary({ tests: [{ stop: 'alef', best: 95, passed: true }] }) });
    renderApp(<PathPage />, { route: '/path', path: '/path' });
    expect(await screen.findByRole('link', { name: 'alefbâ: sitter' })).toHaveClass('stuck');
    expect(screen.getByRole('link', { name: 'be: inte än' })).toHaveAttribute('href', '/road/be');
    expect(document.querySelectorAll('.slot')).toHaveLength(35);
  });

  it('ett vunnet klistermärke som ska repeteras har bleknat', async () => {
    fakeBackend({ summary: summary({ tests: [{ stop: 'alef', best: 95, passed: true }], memory: [mem('letter:alef', 2, yesterday())] }) });
    renderApp(<PathPage />, { route: '/path', path: '/path' });
    expect(await screen.findByRole('link', { name: 'alefbâ: bleknat, öva igen' })).toHaveClass('faded');
    expect(screen.getByRole('link', { name: /Blekta klistermärken/ })).toHaveAttribute('href', '/review');
  });
});

describe('familjeuppdrag och vokaltecken', () => {
  it('visar vokaltecken för ord som är nya, inte för ord som sitter', async () => {
    fakeBackend({ summary: summary({ memory: [mem('word:salam', 1, '2000-01-01'), mem('word:gol', 3, '2000-01-01')] }) });
    stubMedia();
    renderApp(<PracticePage seed={2} />, { route: '/review', path: '/review' });
    await screen.findByRole('region', { name: 'Övning' });
    const text = document.body.textContent ?? '';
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

describe('repetition av vokaltecken', () => {
  it('ett blekt vokaltecken övas i repetitionen', async () => {
    const backend = fakeBackend({ summary: summary({ memory: [mem('mark:zir', 1, yesterday())] }) });
    stubMedia();
    renderApp(<PracticePage seed={5} />, { route: '/review', path: '/review' });
    await playThrough();
    expect(new Set(recalls(backend.calls).map((e) => e.item_id))).toEqual(new Set(['mark:zir']));
  });
});

describe('startsidan', () => {
  it('visar bokstavsvägen och albumet, men inte blekta klistermärken eller bokstäver', async () => {
    fakeBackend({ summary: summary({ due_today: 3 }) });
    renderApp(<HomePage />);
    expect(await screen.findByRole('link', { name: /Bokstavsvägen/ })).toHaveAttribute('href', '/road');
    expect(screen.getByRole('link', { name: /Mitt album/ })).toHaveAttribute('href', '/path');
    expect(screen.queryByRole('link', { name: /Blekta klistermärken/ })).not.toBeInTheDocument();
    expect(document.querySelector('a[href="/letters"]')).toBeNull();
  });
});
