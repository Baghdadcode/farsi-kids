import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBackend, parent, renderApp } from '../test/harness';
import { ParentPage } from './ParentPage';
import { takeOAuthReturn } from '../lib/oauth-return';

afterEach(() => vi.unstubAllGlobals());

const route = { route: '/parent', path: '/parent' };

describe('inloggning med Google och Apple', () => {
  it('visar knapparna bara när servern har dem påslagna', async () => {
    fakeBackend({ loggedIn: false, providers: { google: true, apple: false } });
    renderApp(<ParentPage />, { ...route, token: '' });
    const google = await screen.findByRole('link', { name: /Fortsätt med Google/ });
    expect(google).toHaveAttribute('href', '/api/v1/auth/oauth/google/start?consent=false&lang=sv');
    expect(screen.queryByText(/Fortsätt med Apple/)).not.toBeInTheDocument();
  });

  it('skapar konto bara efter 13+ och villkor', async () => {
    fakeBackend({ loggedIn: false, providers: { google: true, apple: true } });
    renderApp(<ParentPage />, { ...route, token: '' });
    await userEvent.click(await screen.findByRole('tab', { name: /Skapa konto/ }));
    expect(screen.getByRole('button', { name: /Fortsätt med Apple/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('link', { name: /Fortsätt med Apple/ })).toHaveAttribute('href', '/api/v1/auth/oauth/apple/start?consent=true&lang=sv');
  });

  it('läser token från adressen och tar bort den', () => {
    const replaceState = vi.fn();
    const loc = { hash: '#token=abc', pathname: '/parent', search: '' } as Location;
    expect(takeOAuthReturn(loc, { state: null, replaceState } as unknown as History)).toEqual({ token: 'abc', error: null });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/parent');
    expect(takeOAuthReturn({ hash: '', pathname: '/', search: '' } as Location, { replaceState } as unknown as History)).toEqual({ token: null, error: null });
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it('förklarar att konto saknas och öppnar "Skapa konto"', async () => {
    fakeBackend({ loggedIn: false, providers: { google: true, apple: true } });
    renderApp(<ParentPage />, { ...route, token: '', oauthReturn: { token: null, error: 'needs_consent' } });
    expect(await screen.findByText(/Det finns inget konto än/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Skapa konto/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('ber ett nytt konto utan lösenord välja PIN och öppnar sedan vuxenvyn', async () => {
    const backend = fakeBackend({
      parent: { has_password: false, has_pin: false, providers: ['google'] },
      overrides: { 'PUT /api/v1/account/pin': () => ({ ...parent, has_password: false, has_pin: true, providers: ['google'] }) },
    });
    localStorage.removeItem('farsi.token');
    renderApp(<ParentPage />, { ...route, token: '', oauthReturn: { token: 'ny-token', error: null } });
    expect(await screen.findByRole('heading', { name: /Välj en vuxen-PIN/ })).toBeInTheDocument();
    expect(localStorage.getItem('farsi.token')).toBe('ny-token');
    await userEvent.type(screen.getByLabelText(/PIN/), '24a68');
    await userEvent.click(screen.getByRole('button', { name: /Spara PIN/ }));
    await waitFor(() => expect(backend.calls.find((c) => c.method === 'PUT')?.body).toEqual({ pin: '2468' }));
    expect(await screen.findByRole('heading', { name: /Framsteg/ })).toBeInTheDocument();
    expect(screen.getByText(/Inloggning: Google/)).toBeInTheDocument();
  });

  it('vuxenspärren frågar efter PIN när kontot inte har lösenord', async () => {
    fakeBackend({ parent: { has_password: false, has_pin: true, providers: ['apple'] } });
    renderApp(<ParentPage />, route);
    expect(await screen.findByText('Bara för vuxna: skriv din PIN.')).toBeInTheDocument();
  });
});
