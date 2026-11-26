import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';

/** Hur länge klistermärket hoppar innan sidan byts (ms). Samma som `sticker-pop` i styles.css. */
export const STICKER_TAP_MS = 420;

const reducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * En länk som ser ut som ett klistermärke: när barnet trycker hoppar den, snurrar lite
 * och sprider stjärnor, och sedan öppnas sidan. Utan animationer (systeminställning)
 * öppnas sidan direkt.
 */
export function StickerLink({ to, className = '', children, 'aria-label': ariaLabel }: { to: string; className?: string; children: ReactNode; 'aria-label'?: string }) {
  const navigate = useNavigate();
  const [tapped, setTapped] = useState(false);
  const timer = useRef<number | null>(null);

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // Ny flik/fönster: låt webbläsaren sköta det.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (reducedMotion()) return;
    e.preventDefault();
    if (timer.current !== null) return;
    setTapped(true);
    timer.current = window.setTimeout(() => navigate(to), STICKER_TAP_MS);
  };

  return (
    <Link to={to} className={`${className}${tapped ? ' tapped' : ''}`} onClick={onClick} aria-label={ariaLabel}>
      {children}
      {tapped && (
        <span className="sticker-burst" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} style={{ ['--i' as string]: i }} />)}
        </span>
      )}
    </Link>
  );
}
