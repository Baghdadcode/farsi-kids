import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { toPersianDigits } from '../lib/persian';

/** Persisk text stort, hjälpspråk litet under (för barn som ännu inte läser). */
export function Label({ k, as: Tag = 'span', className }: { k: string; as?: 'span' | 'h1' | 'h2' | 'div'; className?: string }) {
  const { t } = useApp();
  const s = t(k);
  return (
    <Tag className={`label ${className ?? ''}`}>
      <span className="fa">{s.fa}</span>
      {s.help && <span className="help" dir="ltr">{s.help}</span>}
    </Tag>
  );
}

export function TopBar({ back = '/', title }: { back?: string | null; title?: ReactNode }) {
  const navigate = useNavigate();
  const { activeChild, t } = useApp();
  return (
    <header className="topbar">
      {back !== null ? (
        <button className="icon-btn" onClick={() => navigate(back)} aria-label={t('back').help || t('back').fa}>
          <span aria-hidden="true">→</span>
        </button>
      ) : (
        <span />
      )}
      <div className="topbar-title">{title}</div>
      {activeChild ? <span className="avatar" title={activeChild.nickname}>{activeChild.avatar}</span> : <span />}
    </header>
  );
}

export function Stars({ n }: { n: number }) {
  return (
    <span className="stars" aria-label={`${n} stjärnor`}>
      ⭐ {toPersianDigits(n)}
    </span>
  );
}

export function Tile({ to, emoji, k, disabled }: { to: string; emoji: string; k: string; disabled?: boolean }) {
  if (disabled) {
    return (
      <div className="tile tile-disabled" aria-disabled="true">
        <span className="tile-emoji" aria-hidden="true">{emoji}</span>
        <Label k={k} />
      </div>
    );
  }
  return (
    <Link className="tile" to={to}>
      <span className="tile-emoji" aria-hidden="true">{emoji}</span>
      <Label k={k} />
    </Link>
  );
}

/** Svenska texter i förälderns vy: följer textens egen riktning inom RTL-layouten. */
export function Sv({ children, as: Tag = 'p', className }: { children: ReactNode; as?: 'p' | 'span' | 'h2' | 'h3' | 'li' | 'label' | 'div'; className?: string }) {
  return <Tag className={`sv ${className ?? ''}`} dir="auto">{children}</Tag>;
}

export function ReviewBadge({ status }: { status: string }) {
  if (status === 'ok') return null;
  return <span className="review-badge" dir="ltr" title="Persiskt innehåll som väntar på granskning av modersmålstalare">behöver granskning</span>;
}
