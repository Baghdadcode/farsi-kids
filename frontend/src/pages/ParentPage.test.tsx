import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBackend, parent, renderApp, summary } from '../test/harness';
import { ParentPage } from './ParentPage';

afterEach(() => vi.unstubAllGlobals());

describe('förälderns vy', () => {
  it('kräver godkända villkor för att skapa konto', async () => {
    const backend = fakeBackend({
      overrides: { 'POST /api/v1/auth/register': () => ({ token: 'ny', parent }) },
    });
    renderApp(<ParentPage />, { route: '/parent', path: '/parent', token: '', childId: null });
    await userEvent.click(await screen.findByRole('tab', { name: 'Skapa konto' }));
    await userEvent.type(screen.getByLabelText('E-post'), 'f@exempel.se');
    await userEvent.type(screen.getByLabelText(/Lösenord/), 'ett-langt-losenord');
    const submit = screen.getByRole('button', { name: 'Skapa konto' });
    await userEvent.click(submit);
    // Formuläret skickas inte utan kryss (HTML required).
    expect(backend.calls.some((c) => c.path === '/api/v1/auth/register')).toBe(false);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(submit);
    await waitFor(() => {
      const reg = backend.calls.find((c) => c.path === '/api/v1/auth/register');
      expect(reg?.body).toMatchObject({ email: 'f@exempel.se', accept_terms: true, age_confirmed: true });
    });
    expect(localStorage.getItem('farsi.token')).toBe('ny');
  });

  it('kräver lösenord (föräldraspärr) när man kommer från barnläget', async () => {
    const backend = fakeBackend();
    renderApp(<ParentPage />, { route: '/parent', path: '/parent' });
    await userEvent.type(await screen.findByLabelText('Lösenord'), 'hemligt-losen');
    await userEvent.click(screen.getByRole('button', { name: 'Öppna' }));
    expect(await screen.findByText('Framsteg')).toBeInTheDocument();
    expect(backend.calls.find((c) => c.path === '/api/v1/auth/verify')?.body).toEqual({ password: 'hemligt-losen' });
  });

  it('visar framsteg i klartext: klistermärken, bokstäver, serie', async () => {
    fakeBackend({ summary: summary({ tests: [{ stop: 'alef', best: 90, passed: true }] }) });
    renderApp(<ParentPage />, { route: '/parent', path: '/parent' });
    await userEvent.type(await screen.findByLabelText('Lösenord'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Öppna' }));
    expect(await screen.findByTestId('letters')).toHaveTextContent('Spårade bokstäver: 8 av 32');
    expect(screen.getByTestId('stickers')).toHaveTextContent('Klistermärken: 1 av 35');
    expect(screen.getByTestId('streak')).toHaveTextContent('Dagar i rad: 3');
    expect(document.querySelector('.bars')).toBeNull();
  });

  it('kräver målsmans samtycke när ett barn läggs till', async () => {
    const backend = fakeBackend({
      children: [],
      overrides: { 'POST /api/v1/children': () => ({ id: 'c2' }) },
    });
    renderApp(<ParentPage />, { route: '/parent', path: '/parent' });
    await userEvent.type(await screen.findByLabelText('Lösenord'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Öppna' }));
    await userEvent.type(await screen.findByLabelText(/Smeknamn/), 'Dara');
    await userEvent.click(screen.getByRole('button', { name: 'Lägg till' }));
    expect(backend.calls.some((c) => c.method === 'POST' && c.path === '/api/v1/children')).toBe(false);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Lägg till' }));
    await waitFor(() => {
      const call = backend.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/children');
      expect(call?.body).toMatchObject({ nickname: 'Dara', age_band: '6-9', guardian_consent: true });
    });
  });

  it('låter kontoinnehavaren lägga till en egen profil utan målsmans samtycke', async () => {
    const backend = fakeBackend({
      children: [],
      overrides: { 'POST /api/v1/children': () => ({ id: 'c2' }) },
    });
    renderApp(<ParentPage />, { route: '/parent', path: '/parent' });
    await userEvent.type(await screen.findByLabelText('Lösenord'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Öppna' }));
    await userEvent.type(await screen.findByLabelText(/Smeknamn/), 'Bamdad');
    await userEvent.click(screen.getByRole('radio', { name: 'Jag själv' }));
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Lägg till' }));
    await waitFor(() => {
      const call = backend.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/children');
      expect(call?.body).toMatchObject({ nickname: 'Bamdad', age_band: 'adult', guardian_consent: false });
    });
  });

  it('raderar allt efter bekräftelse med lösenord', async () => {
    const backend = fakeBackend({ overrides: { 'DELETE /api/v1/account': () => ({ status: 204 }) } });
    renderApp(<ParentPage />, { route: '/parent', path: '/parent' });
    await userEvent.type(await screen.findByLabelText('Lösenord'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Öppna' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Radera konto och all data' }));
    await userEvent.type(screen.getByLabelText('Bekräfta med lösenord'), 'losenordet');
    await userEvent.click(screen.getByRole('button', { name: 'Radera allt' }));
    await waitFor(() => expect(backend.calls.find((c) => c.method === 'DELETE')?.body).toEqual({ password: 'losenordet' }));
    await waitFor(() => expect(localStorage.getItem('farsi.token')).toBeNull());
  });
});
