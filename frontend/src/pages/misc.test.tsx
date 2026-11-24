import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { child, fakeBackend, renderApp, stubMedia, summary } from '../test/harness';
import { HomePage } from './HomePage';
import { BuildPage } from './BuildPage';
import { shuffle, splitLetters } from '../lib/build';

afterEach(() => vi.unstubAllGlobals());

describe('dokumentet', () => {
  it('är persiskt och höger-till-vänster', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).toMatch(/<html lang="fa" dir="rtl">/);
  });
  it('laddar inga externa skript eller teckensnitt (ingen tredjepartsspårning)', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).not.toMatch(/https?:\/\//);
  });
});

describe('startsidan', () => {
  it('visar inloggning när ingen är inloggad', async () => {
    fakeBackend({ loggedIn: false });
    renderApp(<HomePage />, { token: '', childId: null });
    expect(await screen.findByRole('link', { name: /Logga in eller skapa konto/ })).toHaveAttribute('href', '/parent');
  });

  it('följer enhetens språk, faller tillbaka på engelska och går att byta', async () => {
    Object.defineProperty(window.navigator, 'languages', { value: ['fa-IR', 'de-DE'], configurable: true });
    try {
      fakeBackend({ loggedIn: false });
      renderApp(<HomePage />, { token: '', childId: null });
      expect(await screen.findByRole('link', { name: /Sign in or create an account/ })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Svenska' }));
      expect(await screen.findByRole('link', { name: /Logga in eller skapa konto/ })).toBeInTheDocument();
      expect(localStorage.getItem('farsi.lang')).toBe('sv');
    } finally {
      Object.defineProperty(window.navigator, 'languages', { value: ['sv-SE'], configurable: true });
    }
  });

  it('låter barnet välja profil utan inloggning', async () => {
    fakeBackend();
    renderApp(<HomePage />, { childId: null });
    await userEvent.click(await screen.findByRole('button', { name: /Sara/ }));
    expect(await screen.findByRole('link', { name: /حروف الفبا/ })).toBeInTheDocument();
    expect(localStorage.getItem('farsi.child')).toBe('c1');
  });

  it('hämtar innehållet bara en gång (ingen omladdningsloop)', async () => {
    const backend = fakeBackend();
    renderApp(<HomePage />);
    await screen.findByRole('link', { name: /حروف الفبا/ });
    await new Promise((r) => setTimeout(r, 100));
    expect(backend.calls.filter((c) => c.path === '/api/v1/content/fa-IR/alphabet')).toHaveLength(1);
    expect(backend.calls.filter((c) => c.path === '/api/v1/account')).toHaveLength(1);
  });

  it('lägger förälder och släktläge bakom "för vuxna" i stället för bland barnens rutor', async () => {
    fakeBackend();
    renderApp(<HomePage />);
    await screen.findByRole('link', { name: /حروف الفبا/ });
    const nav = screen.getByRole('navigation', { name: 'Övningar' });
    expect(nav.querySelector('a[href="/parent"]')).toBeNull();
    expect(nav.querySelector('a[href="/family"]')).toBeNull();
    const grownups = document.querySelector('details.grownups')!;
    expect(grownups.querySelector('a[href="/parent"]')).not.toBeNull();
    expect(grownups.querySelector('a[href="/family"]')).not.toBeNull();
  });

  it('Pishi är kattunge utan serie och fullvuxen efter en vecka', async () => {
    // Ingen serie alls (standardsvaret har en serie, och då berodde testet på om svaret hann komma).
    fakeBackend({ summary: summary({ streak: { current: 0, longest: 0, active_today: false } }) });
    const { unmount } = renderApp(<HomePage />);
    await screen.findByRole('link', { name: /حروف الفبا/ });
    await waitFor(() => expect(screen.getByTestId('pishi-growth')).toHaveAttribute('data-stage', '0'));
    unmount();
    fakeBackend({ summary: summary({ streak: { current: 7, longest: 9, active_today: true } }) });
    renderApp(<HomePage />);
    await waitFor(() => expect(screen.getByTestId('pishi-growth')).toHaveAttribute('data-stage', '3'));
  });

  it('visar ordbygge bara för 10–15', async () => {
    fakeBackend();
    const { unmount } = renderApp(<HomePage />);
    await screen.findByRole('link', { name: /حروف الفبا/ });
    expect(screen.queryByRole('link', { name: /کلمه‌سازی/ })).not.toBeInTheDocument();
    unmount();
    fakeBackend({ children: [child('10-15')] });
    renderApp(<HomePage />);
    expect(await screen.findByRole('link', { name: /کلمه‌سازی/ })).toBeInTheDocument();
  });
});

describe('ordbygge', () => {
  it('delar ord i bokstäver', () => {
    expect(splitLetters('مامان')).toEqual(['م', 'ا', 'م', 'ا', 'ن']);
    expect(splitLetters('آب')).toEqual(['آ', 'ب']);
    expect(splitLetters('لاک‌پشت')).toEqual(['ل', 'ا', 'ک', 'پ', 'ش', 'ت']);
  });

  it('blandar deterministiskt och aldrig i rätt ordning', () => {
    const letters = ['ب', 'ا', 'ب', 'ا'];
    expect(shuffle(letters, 7)).toEqual(shuffle(letters, 7));
    expect(shuffle(letters, 7)).not.toEqual(letters);
    expect([...shuffle(letters, 7)].sort()).toEqual([...letters].sort());
  });

  it('rätt ordning bygger ordet och sparas', async () => {
    const backend = fakeBackend({ children: [child('10-15')] });
    stubMedia();
    renderApp(<BuildPage seed={42} />, { route: '/build', path: '/build' });
    await screen.findByTestId('answer');
    // Första ordet är "maman": م ا م ا ن
    for (const letter of ['م', 'ا', 'م', 'ا', 'ن']) {
      const tile = screen.getAllByRole('button', { name: letter }).find((b) => !(b as HTMLButtonElement).disabled)!;
      await userEvent.click(tile);
    }
    expect(screen.getByTestId('answer')).toHaveTextContent('مامان');
    expect(await screen.findByText('آفرین!')).toBeInTheDocument();
    await waitFor(() => {
      const ev = backend.calls.find((c) => c.method === 'POST' && c.path.endsWith('/events'));
      expect(ev?.body).toMatchObject({ kind: 'word_built', item_id: 'word:maman' });
    });
  });
});
