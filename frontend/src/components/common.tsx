import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { toPersianDigits } from '../lib/persian';
import { HELP_LANGUAGES } from '../lib/language';
import { PishiHead } from './Pishi';
import type { HelpLanguage } from '../lib/api';

/**
 * Persisk text stort, hjälpspråk litet under (för barn som ännu inte läser).
 * `helpOnly` visar bara hjälpspråket, t.ex. för frågor som barnet måste förstå.
 */
export function Label({ k, as: Tag = 'span', className, faOnly = false, helpOnly = false }: { k: string; as?: 'span' | 'h1' | 'h2' | 'div'; className?: string; faOnly?: boolean; helpOnly?: boolean }) {
  const { t } = useApp();
  const s = t(k);
  if (helpOnly && s.help) return <Tag className={`label help-only ${className ?? ''}`} dir="ltr">{s.help}</Tag>;
  return (
    <Tag className={`label ${className ?? ''}`}>
      <span className="fa">{s.fa}</span>
      {s.help && !faOnly && <span className="help" dir="ltr">{s.help}</span>}
    </Tag>
  );
}

/** `close` visar ett kryss i stället för pilen, t.ex. för att lämna en lektion. */
export function TopBar({ back = '/', title, close = false }: { back?: string | null; title?: ReactNode; close?: boolean }) {
  const navigate = useNavigate();
  const { activeChild, t, tr } = useApp();
  return (
    <header className="topbar">
      {back !== null ? (
        <button className="icon-btn" onClick={() => navigate(back)} aria-label={close ? tr("Stäng", "Close") : t('back').help || t('back').fa}>
          {close
            ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12" /><path d="M18 6L6 18" /></svg>
            : <span aria-hidden="true">→</span>}
        </button>
      ) : (
        <span />
      )}
      <div className="topbar-title">{title}</div>
      {activeChild ? <span className="avatar" title={activeChild.nickname}><PishiHead size={44} /></span> : <span />}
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
