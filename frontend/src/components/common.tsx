import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { toPersianDigits } from '../lib/persian';
import { HELP_LANGUAGES } from '../lib/language';
import type { HelpLanguage } from '../lib/api';

/** Persisk text stort, hjälpspråk litet under (för barn som ännu inte läser). */
export function Label({ k, as: Tag = 'span', className, faOnly = false }: { k: string; as?: 'span' | 'h1' | 'h2' | 'div'; className?: string; faOnly?: boolean }) {
  const { t } = useApp();
  const s = t(k);
  return (
    <Tag className={`label ${className ?? ''}`}>
      <span className="fa">{s.fa}</span>
      {s.help && !faOnly && <span className="help" dir="ltr">{s.help}</span>}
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
  const { tr } = useApp();
  return (
    <span className="stars" aria-label={`${n} ${tr("stjärnor", "stars")}`}>
      ⭐ {toPersianDigits(n)}
    </span>
  );
}

/** Svenska texter i förälderns vy: följer textens egen riktning inom RTL-layouten. */
export function Sv({ children, as: Tag = 'p', className }: { children: ReactNode; as?: 'p' | 'span' | 'h2' | 'h3' | 'li' | 'label' | 'div'; className?: string }) {
  return <Tag className={`sv ${className ?? ''}`} dir="auto">{children}</Tag>;
}

/** Visas bara för en förälder som låst upp föräldraläget – barnen ska inte se granskningsstatus. */
export function ReviewBadge({ status }: { status: string }) {
  const { parentUnlocked, tr } = useApp();
  if (status === 'ok' || !parentUnlocked) return null;
  return <span className="review-badge" dir="ltr" title={tr("Persiskt innehåll som väntar på granskning av modersmålstalare", "Persian content waiting for review by a native speaker")}>{tr("behöver granskning", "needs review")}</span>;
}

/** Byter appens språk (allt utom persiskan). Sparas på kontot, eller på enheten innan inloggning. */
export function LanguageSwitch() {
  const { helpLanguage, setHelpLanguage, tr } = useApp();
  return (
    <div className="lang-switch" role="group" aria-label={tr('Språk', 'Language')}>
      {HELP_LANGUAGES.map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={helpLanguage === l} className={helpLanguage === l ? 'active' : ''} onClick={() => void setHelpLanguage(l)}>
          {LANGUAGE_NAMES[l]}
        </button>
      ))}
    </div>
  );
}

const LANGUAGE_NAMES: Record<HelpLanguage, string> = { sv: 'Svenska', en: 'English' };
