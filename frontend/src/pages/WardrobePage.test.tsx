import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeBackend, renderApp, summary } from '../test/harness';
import { WardrobePage } from './WardrobePage';

describe('garderoben', () => {
  it('visar låsta plagg och sparar det barnet tar på sig', async () => {
    localStorage.removeItem('farsi.pishi.c1');
    fakeBackend({ summary: summary({ stars: 6 }) });
    renderApp(<WardrobePage />, { route: '/wardrobe', path: '/wardrobe' });
    const hat = await screen.findByRole('button', { name: /کلاه قرمز/ });
    await waitFor(() => expect(hat).toBeEnabled());
    expect(screen.getByRole('button', { name: /تاج/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /پیراهن/ })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(hat);
    expect(hat).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem('farsi.pishi.c1')!)).toMatchObject({ head: 'hat', body: 'shirt' });
    expect(screen.getByTestId('wardrobe-next')).toHaveTextContent('۶');
  });
});
