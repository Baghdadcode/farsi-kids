import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { account, fakeBackend, renderApp, summary } from '../test/harness';
import { AccountPage } from './AccountPage';

afterEach(() => vi.unstubAllGlobals());

const route = { route: '/account', path: '/account' };

async function fillEmailAndPassword() {
  await userEvent.type(screen.getByLabelText(/E-post/), 'sara@exempel.se');
  await userEvent.type(screen.getByLabelText(/Lösenord/), 'ett-langt-losenord');
}

describe('mitt konto', () => {
  it('skapar ett konto i ett steg och går sedan direkt till övningarna', async () => {
    // Inte inloggad (ingen token); efter registreringen hämtas kontot med den nya.
    const backend = fakeBackend({
      account: { age_group: '13plus' },
      overrides: { 'POST /api/v1/auth/register': () => ({ token: 'ny', account: account('13plus') }) },
    });
    renderApp(<AccountPage />, { ...route, token: '' });
    expect(await screen.findByRole('tab', { name: 'Skapa konto' })).toHaveAttribute('aria-selected', 'true');
    await fillEmailAndPassword();
    const submit = screen.getByRole('button', { name: 'Skapa konto och börja' });
    expect(submit).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: '13 eller äldre' }));
    expect(screen.queryByText(/vårdnadshavare och samtycker/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Vad ska Pishi kalla dig/), 'Bamdad');
    expect(submit).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /godkänner villkoren/ }));
    await userEvent.click(submit);
    await waitFor(() => {
      const reg = backend.calls.find((c) => c.path === '/api/v1/auth/register');
      expect(reg?.body).toMatchObject({ email: 'sara@exempel.se', accept_terms: true, age_group: '13plus', guardian_consent: false, nickname: 'Bamdad' });
    });
    expect(await screen.findByText('annan sida')).toBeInTheDocument();
    expect(localStorage.getItem('farsi.token')).toBe('ny');
  });

  it('kräver vårdnadshavarens samtycke under 13 år', async () => {
    const backend = fakeBackend({
      loggedIn: false,
      overrides: { 'POST /api/v1/auth/register': () => ({ token: 'ny', account: account('10-12') }) },
    });
    renderApp(<AccountPage />, { ...route, token: '' });
    await userEvent.click(await screen.findByRole('radio', { name: '10–12' }));
    await fillEmailAndPassword();
    await userEvent.click(screen.getByRole('checkbox', { name: /godkänner villkoren/ }));
    const submit = screen.getByRole('button', { name: 'Skapa konto och börja' });
    expect(submit).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /barnets vårdnadshavare/ }));
    await userEvent.click(submit);
    await waitFor(() => {
      const reg = backend.calls.find((c) => c.path === '/api/v1/auth/register');
      expect(reg?.body).toMatchObject({ age_group: '10-12', guardian_consent: true });
    });
  });

  it('öppnar inloggningen från "Jag har redan ett konto"', async () => {
    const backend = fakeBackend({
      loggedIn: false,
      overrides: { 'POST /api/v1/auth/login': () => ({ token: 'tok2', account: account() }) },
    });
    renderApp(<AccountPage />, { route: '/account?login', path: '/account', token: '' });
    expect(await screen.findByRole('tab', { name: 'Logga in' })).toHaveAttribute('aria-selected', 'true');
    await fillEmailAndPassword();
    await userEvent.click(screen.getByRole('button', { name: 'Logga in' }));
    await waitFor(() => expect(backend.calls.find((c) => c.path === '/api/v1/auth/login')?.body).toEqual({ email: 'sara@exempel.se', password: 'ett-langt-losenord' }));
  });

  it('visar egna framsteg i klartext utan vuxenspärr', async () => {
    const backend = fakeBackend({ summary: summary({ tests: [{ stop: 'alef', best: 90, passed: true }] }) });
    renderApp(<AccountPage />, route);
    expect(await screen.findByTestId('letters')).toHaveTextContent('Spårade bokstäver: 8 av 32');
    expect(screen.getByTestId('stickers')).toHaveTextContent('Klistermärken: 1 av 35');
    expect(screen.getByTestId('streak')).toHaveTextContent('Dagar i rad: 3');
    expect(backend.calls.some((c) => c.path.startsWith('/api/v1/auth/verify'))).toBe(false);
    expect(screen.queryByText(/Lägg till en profil/)).not.toBeInTheDocument();
  });

  it('byter namn och åldersgrupp, med samtycke när det behövs', async () => {
    const backend = fakeBackend({
      account: { age_group: '13plus' },
      overrides: { 'PATCH /api/v1/account': () => account('under10', { nickname: 'Nika' }) },
    });
    renderApp(<AccountPage />, route);
    const name = await screen.findByLabelText('Namn eller smeknamn');
    await userEvent.clear(name);
    await userEvent.type(name, 'Nika');
    await userEvent.click(screen.getByRole('radio', { name: 'Under 10' }));
    await userEvent.click(screen.getByRole('button', { name: 'Spara' }));
    expect(backend.calls.some((c) => c.method === 'PATCH')).toBe(false);
    await userEvent.click(screen.getByRole('checkbox', { name: /barnets vårdnadshavare/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Spara' }));
    await waitFor(() => expect(backend.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ nickname: 'Nika', age_group: 'under10', guardian_consent: true }));
    expect(await screen.findByText('Sparat.')).toBeInTheDocument();
  });

  it('raderar allt efter bekräftelse med lösenord', async () => {
    const backend = fakeBackend({ overrides: { 'DELETE /api/v1/account': () => ({ status: 204 }) } });
    renderApp(<AccountPage />, route);
    await userEvent.click(await screen.findByRole('button', { name: 'Radera konto och all data' }));
    await userEvent.type(screen.getByLabelText('Bekräfta med lösenord'), 'losenordet');
    await userEvent.click(screen.getByRole('button', { name: 'Radera allt' }));
    await waitFor(() => expect(backend.calls.find((c) => c.method === 'DELETE')?.body).toEqual({ password: 'losenordet' }));
    await waitFor(() => expect(localStorage.getItem('farsi.token')).toBeNull());
  });
});
