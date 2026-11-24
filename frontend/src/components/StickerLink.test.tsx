import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StickerLink } from './StickerLink';
import { Pishi, PishiHead, TapPishi } from './Pishi';

afterEach(() => vi.unstubAllGlobals());

function app() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<StickerLink to="/stories" className="sticker-card">Sagor</StickerLink>} />
        <Route path="/stories" element={<div>sagosidan</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('klistermärkeslänken', () => {
  it('hoppar och sprider stjärnor innan sidan byts', async () => {
    app();
    await userEvent.click(screen.getByRole('link', { name: 'Sagor' }));
    expect(screen.getByRole('link', { name: 'Sagor' })).toHaveClass('sticker-card', 'tapped');
    expect(document.querySelectorAll('.sticker-burst span')).toHaveLength(6);
    expect(screen.queryByText('sagosidan')).not.toBeInTheDocument();
    expect(await screen.findByText('sagosidan')).toBeInTheDocument();
  });

  it('byter sida direkt när enheten vill ha mindre rörelse', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
    app();
    await userEvent.click(screen.getByRole('link', { name: 'Sagor' }));
    expect(screen.getByText('sagosidan')).toBeInTheDocument();
  });
});

describe('Pishi', () => {
  it('har delar som animeras (svans, ögon, öron, huvud)', () => {
    const { container } = render(<><Pishi /><PishiHead /></>);
    const [whole, head] = container.querySelectorAll('svg.pishi-anim');
    for (const part of ['.pishi-tail', '.pishi-body', '.pishi-head', '.pishi-eyes', '.pishi-ear.left', '.pishi-ear.right']) {
      expect(whole.querySelector(part), part).not.toBeNull();
    }
    expect(head.querySelector('.pishi-eyes')).not.toBeNull();
  });
});

describe('tryck på Pishi', () => {
  it('ler, hoppar och visar ett hjärta', async () => {
    const { container } = render(<TapPishi label="Pishi" joy={0} />);
    const button = screen.getByRole('button', { name: 'Pishi' });
    expect(container.querySelector('.pishi-eyes')).not.toBeNull();
    await userEvent.click(button);
    expect(button).toHaveClass('smiling');
    expect(button).toHaveAttribute('aria-pressed', 'true');
    // Glada, slutna ögon i stället för öppna, och ett stort leende.
    expect(container.querySelector('.pishi-eyes')).toBeNull();
    expect(container.querySelector('.tap-heart')).not.toBeNull();
    await waitFor(() => expect(button).not.toHaveClass('smiling'), { timeout: 3000 });
  });
});
