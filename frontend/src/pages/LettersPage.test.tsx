import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBackend, renderApp, stubMedia, summary } from '../test/harness';
import { LetterPage, LettersPage } from './LettersPage';
import type { Evaluator } from '../components/TraceCanvas';

afterEach(() => vi.unstubAllGlobals());

describe('bokstavslistan', () => {
  it('visar alla 32 bokstäver med persiska siffror', async () => {
    fakeBackend();
    renderApp(<LettersPage />, { route: '/letters', path: '/letters' });
    const list = await screen.findByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(32);
    expect(items[0]).toHaveTextContent('۱');
    expect(items[0]).toHaveTextContent('ا');
    expect(items[31]).toHaveTextContent('۳۲');
    expect(items[31]).toHaveTextContent('ی');
  });

  it('markerar spårade bokstäver', async () => {
    fakeBackend({ summary: summary({ letters_traced: ['alef', 'be'] }) });
    renderApp(<LettersPage />, { route: '/letters', path: '/letters' });
    await waitFor(() => expect(document.querySelectorAll('.letter-cell.done')).toHaveLength(2));
  });
});

describe('spårning', () => {
  const passing: Evaluator = () => ({ coverage: 0.9, precision: 0.95, score: 92, passed: true });
  const failing: Evaluator = () => ({ coverage: 0.1, precision: 0.2, score: 5, passed: false });

  function trace() {
    const surface = screen.getByTestId('trace-surface');
    fireEvent.pointerDown(surface, { clientX: 100, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(surface, { clientX: 100, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(surface, { clientX: 100, clientY: 200, pointerId: 1 });
  }

  it('alef har två former och be har fyra', async () => {
    fakeBackend();
    const { unmount } = renderApp(<LetterPage evaluate={passing} />, { route: '/letters/alef', path: '/letters/:id' });
    expect(await screen.findAllByRole('tab')).toHaveLength(2);
    unmount();
    renderApp(<LetterPage evaluate={passing} />, { route: '/letters/be', path: '/letters/:id' });
    const tabs = await screen.findAllByRole('tab');
    expect(tabs).toHaveLength(4);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('lyckad spårning firas och sparas som framsteg', async () => {
    const backend = fakeBackend();
    renderApp(<LetterPage evaluate={passing} />, { route: '/letters/be', path: '/letters/:id' });
    await screen.findAllByRole('tab');
    trace();
    expect(await screen.findByText('آفرین!')).toBeInTheDocument();
    await waitFor(() => {
      const ev = backend.calls.find((c) => c.method === 'POST' && c.path.endsWith('/events'));
      expect(ev?.body).toMatchObject({ kind: 'letter_traced', item_id: 'letter:be', score: 92 });
    });
  });

  it('fungerar även när setPointerCapture kastar (snabba tryck)', async () => {
    fakeBackend();
    const original = HTMLElement.prototype.setPointerCapture;
    HTMLElement.prototype.setPointerCapture = () => {
      throw new DOMException('No active pointer with the given id is found.', 'NotFoundError');
    };
    try {
      renderApp(<LetterPage evaluate={passing} />, { route: '/letters/jim', path: '/letters/:id' });
      await screen.findAllByRole('tab');
      trace();
      expect(await screen.findByText('آفرین!')).toBeInTheDocument();
    } finally {
      HTMLElement.prototype.setPointerCapture = original;
    }
  });

  it('misslyckad spårning sparas inte', async () => {
    const backend = fakeBackend();
    renderApp(<LetterPage evaluate={failing} />, { route: '/letters/te', path: '/letters/:id' });
    await screen.findAllByRole('tab');
    trace();
    expect(await screen.findByText('دوباره امتحان کن')).toBeInTheDocument();
    expect(backend.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('visar exempelordet och kan gå till nästa bokstav', async () => {
    fakeBackend();
    stubMedia();
    renderApp(<LetterPage evaluate={passing} />, { route: '/letters/alef', path: '/letters/:id' });
    expect(await screen.findByText('اسب')).toBeInTheDocument();
    expect(screen.getByText(/asb/)).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: /بعدی/ }));
    expect(await screen.findByText('ببر')).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it('säger till när ljud saknas', async () => {
    fakeBackend();
    renderApp(<LetterPage evaluate={passing} />, { route: '/letters/alef', path: '/letters/:id' });
    await screen.findByText('اسب');
    await userEvent.click(screen.getByRole('button', { name: /گوش کن/ }));
    expect(await screen.findByText(/Inget ljud ännu/)).toBeInTheDocument();
  });
});
