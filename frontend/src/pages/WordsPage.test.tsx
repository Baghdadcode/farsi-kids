import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBackend, renderApp, stubMedia } from '../test/harness';
import { WordsPage } from './WordsPage';
import type { Recording } from '../lib/api';

afterEach(() => vi.unstubAllGlobals());

const rec = (word: string, id: string): Recording => ({
  id, language_code: 'fa-IR', item_id: `word:${word}`, custom_text: null, translit: null,
  speaker_label: 'Khale Mina', mime_type: 'audio/webm', created_at: '2026-11-19T10:00:00Z',
});

describe('ordlistan', () => {
  it('visar 20 ord från hemmet med translitteration för 6–9', async () => {
    fakeBackend();
    renderApp(<WordsPage />, { route: '/words', path: '/words' });
    expect(await screen.findByText('مامان')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(20);
    for (const w of ['بابا', 'نان', 'چای', 'خاله', 'عمو', 'مادربزرگ']) expect(screen.getByText(w)).toBeInTheDocument();
    expect(screen.getByText('mâmân')).toBeInTheDocument();
  });

  it('visar inte granskningsmärken för barnen', async () => {
    fakeBackend();
    renderApp(<WordsPage />, { route: '/words', path: '/words' });
    await screen.findByText('مامان');
    expect(screen.queryByText('behöver granskning')).not.toBeInTheDocument();
  });

  it('spelar släktens inspelning och sparar "hört ord"', async () => {
    const backend = fakeBackend({
      recordings: [rec('maman', 'r1')],
      overrides: { 'GET /api/v1/recordings/r1/audio': () => new Blob(['x'], { type: 'audio/webm' }) },
    });
    const { play } = stubMedia();
    renderApp(<WordsPage />, { route: '/words', path: '/words' });
    await screen.findByText('مامان');
    await waitFor(() => expect(backend.calls.some((c) => c.path === '/api/v1/recordings')).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: /mâmân/ }));
    await waitFor(() => expect(play).toHaveBeenCalled());
    await waitFor(() => {
      const ev = backend.calls.find((c) => c.method === 'POST' && c.path.endsWith('/events'));
      expect(ev?.body).toMatchObject({ kind: 'word_heard', item_id: 'word:maman' });
    });
  });

  it('räknar inte ett ord som hört när ljud saknas', async () => {
    const backend = fakeBackend();
    renderApp(<WordsPage />, { route: '/words', path: '/words' });
    await screen.findByText('نان');
    await userEvent.click(screen.getByRole('button', { name: /nân/ }));
    expect(await screen.findByText(/Inget ljud ännu/)).toBeInTheDocument();
    expect(backend.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('döljer translitteration för 10–15 tills ordet hörts', async () => {
    fakeBackend({ children: [{ ...(await import('../test/harness')).child('10-15') }] });
    renderApp(<WordsPage />, { route: '/words', path: '/words' });
    await screen.findByText('مامان');
    await waitFor(() => expect(screen.queryByText('mâmân')).not.toBeInTheDocument());
  });
});
