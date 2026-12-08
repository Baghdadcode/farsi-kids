import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBackend, renderApp } from '../test/harness';
import { AccountPage } from './AccountPage';
import { takeOAuthReturn } from '../lib/oauth-return';

afterEach(() => vi.unstubAllGlobals());

const route = { route: '/account', path: '/account' };

describe('inloggning med Google och Apple', () => {
  it('visar knapparna bara när servern har dem påslagna', async () => {
    fakeBackend({ loggedIn: false, providers: { google: true, apple: false } });
    renderApp(<AccountPage />, { ...route, route: '/account?login', token: '' });
    const google = await screen.findByRole('link', { name: /Fortsätt med Google/ });
    expect(google).toHaveAttribute('href', '/api/v1/auth/oauth/google/start?consent=false&lang=sv');
    expect(screen.queryByText(/Fortsätt med Apple/)).not.toBeInTheDocument();
  });

  it('skapar konto bara efter ålder, villkor och (under 13) vårdnadshavarens samtycke', async () => {
    fakeBackend({ loggedIn: false, providers: { google: true, apple: true } });
    renderApp(<AccountPage />, { ...route, token: '' });
    expect(await screen.findByRole('button', { name: /Fortsätt med Apple/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'Under 10' }));
    await userEvent.type(screen.getByLabelText(/Vad ska Pishi kalla dig/), 'Nika');
    await userEvent.click(screen.getByRole('checkbox', { name: /godkänner villkoren/ }));
    expect(screen.getByRole('button', { name: /Fortsätt med Apple/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /barnets vårdnadshavare/ }));
    expect(screen.getByRole('link', { name: /Fortsätt med Apple/ }))
      .toHaveAttribute('href', '/api/v1/auth/oauth/apple/start?consent=true&lang=sv&age=under10&guardian=true&name=Nika');
  });

  it('läser token från adressen och tar bort den', () => {
    const replaceState = vi.fn();
    const loc = { hash: '#token=abc', pathname: '/account', search: '' } as Location;
    expect(takeOAuthReturn(loc, { state: null, replaceState } as unknown as History)).toEqual({ token: 'abc', error: null });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/account');
    expect(takeOAuthReturn({ hash: '', pathname: '/', search: '' } as Location, { replaceState } as unknown as History)).toEqual({ token: null, error: null });
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it('förklarar att konto saknas och öppnar "Skapa konto"', async () => {
    fakeBackend({ loggedIn: false, providers: { google: true, apple: true } });
    renderApp(<AccountPage />, { ...route, token: '', oauthReturn: { token: null, error: 'needs_consent' } });
    expect(await screen.findByText(/Det finns inget konto än/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Skapa konto/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('går direkt till övningarna efter inloggning med Google', async () => {
    fakeBackend({ account: { has_password: false, providers: ['google'] } });
    localStorage.removeItem('farsi.token');
    renderApp(<AccountPage />, { ...route, token: '', oauthReturn: { token: 'ny-token', error: null } });
    expect(await screen.findByText('annan sida')).toBeInTheDocument();
    expect(localStorage.getItem('farsi.token')).toBe('ny-token');
  });

  it('ett konto utan lösenord raderas utan lösenordsfält, men kräver en ny inloggning efter en stund', async () => {
    const backend = fakeBackend({
      account: { has_password: false, providers: ['apple'] },
      overrides: { 'DELETE /api/v1/account': () => ({ status: 401 }) },
    });
    renderApp(<AccountPage />, route);
    expect(await screen.findByText(/Inloggning: Apple/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Radera konto och all data' }));
    expect(screen.queryByLabelText(/Bekräfta med lösenord/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Radera allt' }));
    await waitFor(() => expect(backend.calls.find((c) => c.method === 'DELETE')?.body).toEqual({}));
  });
});
