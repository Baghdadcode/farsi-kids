import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import type { ChildSummary } from '../lib/api';
import { localDate, toPersianDigits } from '../lib/persian';
import { Label, Stars, Sv } from '../components/common';
import { Pishi } from '../components/Pishi';
import { daysToNextStage, pishiJoy, pishiStage, STAGE_DAYS } from '../lib/pishi';
import { useOutfit } from '../lib/wardrobe';

export function HomePage() {
  const { token, activeChild, children, selectChild, contentError } = useApp();

  if (contentError) {
    return (
      <main className="page center">
        <Sv>Kunde inte ladda innehållet. Är servern igång?</Sv>
        <Sv className="muted">{contentError}</Sv>
      </main>
    );
  }

  if (!token) {
    return (
      <main className="page center welcome sticker-page">
        <WelcomeStickers />
        <WelcomeTitle />
        <Sv>Lär dig läsa och skriva persiska – spåra bokstäver, lyssna på ord från hemmet och samla klistermärken. För barn, och för alla vuxna som vill lära sig.</Sv>
        <Sv className="muted">Den som skapar kontot ska vara 13 år eller äldre. Barn får en egen profil i kontot, utan inloggning.</Sv>
        <Link className="btn primary big" to="/parent">
          <Sv as="span">Logga in eller skapa konto</Sv>
        </Link>
      </main>
    );
  }

  if (!activeChild) {
    return (
      <main className="page center sticker-page">
        <WelcomeTitle />
        {children.length === 0 ? (
          <>
            <Sv>Lägg till en profil för dig själv eller ett barn för att börja.</Sv>
            <Link className="btn primary" to="/parent"><Sv as="span">Till mitt konto</Sv></Link>
          </>
        ) : (
          <>
            <Sv>Vem ska öva?</Sv>
            <div className="child-picker">
              {children.map((c) => (
                <button key={c.id} className="child-card" onClick={() => selectChild(c.id)}>
                  <span className="child-avatar" aria-hidden="true">{c.avatar}</span>
                  <span className="child-name" dir="auto">{c.nickname}</span>
                </button>
              ))}
            </div>
            <Link className="btn ghost" to="/parent"><Label k="parent" /></Link>
          </>
        )}
      </main>
    );
  }

  return <ChildHome />;
}


/** "فارسی با پیشی" med Pishis namn i en egen färg (som ett klistermärke). */
function WelcomeTitle() {
  const { t } = useApp();
  const s = t('welcome_title');
  const [before, after] = s.fa.includes('پیشی') ? s.fa.split('پیشی') : [s.fa, null];
  return (
    <h1 className="label welcome-title">
      <span className="fa">
        {before}
        {after !== null && <><span className="title-sticker">پیشی</span>{after}</>}
      </span>
      {s.help && <span className="help" dir="ltr">{s.help}</span>}
    </h1>
  );
}

function WelcomeStickers() {
  return (
    <div className="welcome-stickers" aria-hidden="true">
      <span className="letter-sticker c-purple">ا</span>
      <span className="letter-sticker c-teal">ب</span>
      <span className="letter-sticker c-coral round">پ</span>
      <span className="polaroid">
        <span className="tape" />
        <Pishi stage={3} joy={2} outfit={{ body: 'shirt', head: 'hat' }} />
      </span>
    </div>
  );
}

const BOOK_SLOTS = 7;

function ChildHome() {
  const { api, activeChild, selectChild, alphabet, t } = useApp();
  const [summary, setSummary] = useState<ChildSummary | null>(null);
  useEffect(() => {
    if (activeChild) api.summary(activeChild.id, localDate()).then(setSummary).catch(() => setSummary(null));
  }, [api, activeChild]);
  const [outfit] = useOutfit(activeChild?.id, summary?.stars ?? 0);
  if (!activeChild) return null;
  const older = activeChild.age_band !== '6-9';
  const greeting = t('pishi_greeting');
  const longest = Math.max(summary?.streak.longest ?? 0, summary?.streak.current ?? 0);
  const stage = pishiStage(longest);
  const joy = pishiJoy(summary?.streak.current ?? 0, summary?.streak.active_today ?? false);
  const toNext = daysToNextStage(longest);

  // Klistermärkesboken: varje spårad bokstav blir ett klistermärke (de senaste i alfabetsordning).
  const traced = new Set(summary?.letters_traced ?? []);
  const letters = alphabet?.letters ?? [];
  const stickers = letters.filter((l) => traced.has(l.id)).slice(-BOOK_SLOTS);
  const empty = Math.max(0, BOOK_SLOTS - stickers.length);

  return (
    <main className="page house sticker-page">
      <header className="child-header">
        <button className="child-switch" onClick={() => selectChild(null)} aria-label="Byt profil">
          <span className="child-avatar small" aria-hidden="true">{activeChild.avatar}</span>
          <span dir="auto">{activeChild.nickname}</span>
        </button>
        <div className="badges">
          <span className="pill"><Stars n={summary?.stars ?? 0} /></span>
          <span className="pill streak" aria-label={`${summary?.streak.current ?? 0} dagar i rad`}>🔥 {toPersianDigits(summary?.streak.current ?? 0)}</span>
        </div>
      </header>

      <div className="pishi-hello">
        <Link to="/wardrobe" className={`hello-pishi stage-${stage}`} aria-label="Pishi">
          <Pishi stage={stage} joy={joy} outfit={outfit} />
        </Link>
        <div className="speech">
          <span className="fa"><bdi>{activeChild.nickname}</bdi>! {greeting.fa}</span>
          {greeting.help && <span className="help" dir="ltr">{greeting.help}</span>}
        </div>
      </div>

      <section className="pishi-growth" aria-label="Pishi växer" data-testid="pishi-growth" data-stage={stage}>
        <div className="growth-steps" aria-hidden="true">
          {STAGE_DAYS.map((_, i) => <span key={i} className={i <= stage ? 'on' : ''} />)}
        </div>
        <Label k={`pishi_stage_${stage}`} className="growth-name" />
        {toNext !== null && (
          <span className="growth-next">
            {toPersianDigits(toNext)} <Label k="pishi_days_to_grow" />
          </span>
        )}
      </section>

      <section className="sticker-book" aria-label="Klistermärkesboken">
        <div className="sticker-book-head">
          <Label k="sticker_book" />
          <span className="sticker-count">{toPersianDigits(traced.size)} / {toPersianDigits(letters.length || 32)}</span>
        </div>
        <div className="sticker-row">
          {stickers.map((l, i) => (
            <span key={l.id} className={`mini-sticker ${COLORS[i % COLORS.length]}`} title={l.name_translit}>{l.char}</span>
          ))}
          {Array.from({ length: empty }, (_, i) => <span key={`e${i}`} className="mini-sticker empty" aria-hidden="true" />)}
        </div>
      </section>

      <nav className="sticker-grid" aria-label="Övningar">
        <Link to="/letters" className="sticker-card c-teal">
          <span className="tape" aria-hidden="true" />
          <span className="sticker-glyph" aria-hidden="true">ت</span>
          <Label k="letters" />
        </Link>
        <Link to="/words" className="sticker-card c-coral">
          <span className="tape" aria-hidden="true" />
          <svg className="sticker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></svg>
          <Label k="words" />
        </Link>
        <Link to="/stories" className="sticker-card c-purple">
          <span className="tape" aria-hidden="true" />
          <svg className="sticker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2z" /><path d="M22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z" /></svg>
          <Label k="stories" />
        </Link>
        {older && (
          <Link to="/build" className="sticker-card c-blue">
            <span className="tape" aria-hidden="true" />
            <span className="sticker-glyph small" aria-hidden="true">کلم</span>
            <Label k="build" />
          </Link>
        )}
        <Link to="/wardrobe" className="sticker-card c-yellow">
          <span className="tape" aria-hidden="true" />
          <svg className="sticker-icon" viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-12 60 60)"><path d="M18 80 Q20 14 62 16 Q102 18 102 80 Z" fill="#d8323a" /><rect x="10" y="74" width="100" height="18" rx="9" fill="#a8222a" /></g></svg>
          <Label k="wardrobe" />
        </Link>
      </nav>

      {summary && summary.rewards.some((r) => r.earned) && (
        <section className="reward-strip" aria-label="Belöningar">
          {summary.rewards.filter((r) => r.earned).map((r) => (
            <span key={r.id} className="reward" title={r.label_sv}>{r.emoji}</span>
          ))}
        </section>
      )}

      <details className="grownups">
        <summary>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
          <Label k="grownups" />
        </summary>
        <div className="row">
          <Link className="btn small" to="/parent">👪 <Label k="parent" /></Link>
          <Link className="btn small" to="/family">🎙️ <Label k="family" /></Link>
        </div>
      </details>
    </main>
  );
}

const COLORS = ['c-purple', 'c-teal', 'c-coral', 'c-yellow', 'c-blue'];
