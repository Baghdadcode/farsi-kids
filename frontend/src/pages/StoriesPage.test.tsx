import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBackend, renderApp, stubMedia } from '../test/harness';
import { StoriesPage, StoryPage } from './StoriesPage';
import { BuildPage } from './BuildPage';
import type { Recording, Sentence, Story } from '../lib/api';

afterEach(() => vi.unstubAllGlobals());

// Testinnehåll byggt av ord som redan finns i ordlistan – inte riktigt läromedel.
const story = (audio: string | null): Story => ({
  id: 'test-saga', kind: 'story', title: 'سلام مامان', title_translation: { sv: 'Hej mamma', en: 'Hi mum' },
  level: '6-9', emoji: '📖', audio, review: 'needs_review',
  lines: [
    { translation: { sv: 'Hej mamma', en: 'Hi mum' }, words: [
      { text: 'سلام', item_id: 'word:salam', start: audio ? 0 : null, end: audio ? 0.6 : null },
      { text: 'مامان', item_id: 'word:maman', start: audio ? 0.6 : null, end: audio ? 1.2 : null },
    ] },
  ],
});

const rec = (word: string): Recording => ({
  id: `r-${word}`, language_code: 'fa-IR', item_id: `word:${word}`, custom_text: null, translit: null,
  speaker_label: 'Baba', mime_type: 'audio/webm', created_at: '2026-11-19T10:00:00Z',
});

describe('sagor och sånger', () => {
  it('visar "kommer snart" utan granskat innehåll', async () => {
    fakeBackend();
    renderApp(<StoriesPage />, { route: '/stories', path: '/stories' });
    expect(await screen.findByText('Sagor och sånger kommer snart.')).toBeInTheDocument();
  });

  it('listar sagor när innehåll finns', async () => {
    fakeBackend({ stories: [story(null)] });
    renderApp(<StoriesPage />, { route: '/stories', path: '/stories' });
    expect(await screen.findByRole('link', { name: /سلام مامان/ })).toHaveAttribute('href', '/stories/test-saga');
  });

  it('ett tryck på ett ord spelar ordets ljud', async () => {
    fakeBackend({
      stories: [story(null)],
      recordings: [rec('maman')],
      overrides: { 'GET /api/v1/recordings/r-maman/audio': () => new Blob(['x'], { type: 'audio/webm' }) },
    });
    const { play } = stubMedia();
    renderApp(<StoryPage />, { route: '/stories/test-saga', path: '/stories/:id' });
    const word = await screen.findByRole('button', { name: 'مامان' });
    await waitFor(() => expect(screen.getByText('Tryck på ett ord för att höra det.')).toBeInTheDocument());
    // Vänta tills inspelningarna laddats.
    await new Promise((r) => setTimeout(r, 50));
    await userEvent.click(word);
    await waitFor(() => expect(play).toHaveBeenCalled());
    expect(word).toHaveClass('active');
  });

  it('med tider spelas ordet ur berättelsens egen inspelning', async () => {
    fakeBackend({ stories: [story('story-test-saga.mp3')] });
    const instances: { src?: string; currentTime: number; play: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal('Audio', vi.fn(function (this: Record<string, unknown>, src?: string) {
      this.src = src;
      this.currentTime = 0;
      this.play = vi.fn().mockResolvedValue(undefined);
      this.pause = () => undefined;
      this.addEventListener = () => undefined;
      this.removeEventListener = () => undefined;
      instances.push(this as never);
    }));
    renderApp(<StoryPage />, { route: '/stories/test-saga', path: '/stories/:id' });
    const word = await screen.findByRole('button', { name: 'مامان' });
    await new Promise((r) => setTimeout(r, 50)); // låt barnprofilen laddas (ny `record`)
    await userEvent.click(word);
    expect(instances).toHaveLength(1);
    const a = instances[0];
    expect(a.src).toBe('/api/v1/content/fa-IR/audio/story-test-saga.mp3');
    expect(a.currentTime).toBe(0.6);
    expect(a.play).toHaveBeenCalled();
  });
});

describe('meningsbygge', () => {
  const sentence: Sentence = {
    id: 'test-mening', level: '10-15', words: ['سلام', 'مامان'], translation: { sv: 'Hej mamma', en: 'Hi mum' },
    emoji: '👋', audio: null, review: 'needs_review',
  };

  it('visas bara när meningar finns', async () => {
    fakeBackend({ account: { age_group: '10-12' } });
    renderApp(<BuildPage seed={1} />, { route: '/build', path: '/build' });
    expect(await screen.findByText(/Korta meningar läggs till/)).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Meningar' })).not.toBeInTheDocument();
  });

  it('rätt ordning bygger meningen och sparas', async () => {
    const backend = fakeBackend({ account: { age_group: '10-12' }, sentences: [sentence] });
    renderApp(<BuildPage seed={3} />, { route: '/build', path: '/build' });
    await userEvent.click(await screen.findByRole('tab', { name: 'Meningar' }));
    await userEvent.click(screen.getByRole('button', { name: 'سلام' }));
    await userEvent.click(screen.getByRole('button', { name: 'مامان' }));
    expect(screen.getByTestId('sentence-answer')).toHaveTextContent('سلام مامان');
    expect(await screen.findByText('آفرین!')).toBeInTheDocument();
    await waitFor(() => {
      const ev = backend.calls.find((c) => c.method === 'POST' && c.path.endsWith('/events'));
      expect(ev?.body).toMatchObject({ kind: 'sentence_built', item_id: 'sentence:test-mening' });
    });
  });

  it('fel ordning ger "försök igen"', async () => {
    const backend = fakeBackend({ account: { age_group: '10-12' }, sentences: [sentence] });
    renderApp(<BuildPage seed={3} />, { route: '/build', path: '/build' });
    await userEvent.click(await screen.findByRole('tab', { name: 'Meningar' }));
    await userEvent.click(screen.getByRole('button', { name: 'مامان' }));
    await userEvent.click(screen.getByRole('button', { name: 'سلام' }));
    expect(await screen.findByText('دوباره امتحان کن')).toBeInTheDocument();
    expect(backend.calls.some((c) => c.method === 'POST')).toBe(false);
  });
});
