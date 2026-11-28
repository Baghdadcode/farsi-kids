import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import type { ChildSummary } from '../lib/api';
import { localDate, toPersianDigits } from '../lib/persian';
import { LanguageSwitch, Label, Stars, Sv } from '../components/common';
import { TapPishi } from '../components/Pishi';
import { StickerLink } from '../components/StickerLink';
import { pishiJoy, pishiStage } from '../lib/pishi';
import { useOutfit } from '../lib/wardrobe';
import { useRoad } from '../lib/use-road';
import { roadProgress } from '../lib/road';
import { stopGlyph, stopName } from './RoadPage';

export function HomePage() {
  const { token, activeChild, children, selectChild, contentError, tr } = useApp();

  if (contentError) {
    return (
      <main className="page center">
        <Sv>{tr("Kunde inte ladda innehållet. Är servern igång?", "Could not load the content. Is the server running?")}</Sv>
        <Sv className="muted">{contentError}</Sv>
      </main>
    );
  }

  if (!token) {
    return (
      <main className="page center welcome sticker-page">
        <WelcomeStickers />
        <WelcomeTitle />
        <Sv>{tr("Lär dig läsa och skriva persiska – spåra bokstäver, lyssna på ord från hemmet och samla klistermärken. För barn, och för alla vuxna som vill lära sig.", "Learn to read and write Persian – trace letters, listen to words from home and collect stickers. For children, and for every grown-up who wants to learn.")}</Sv>
        <Sv className="muted">{tr("Den som skapar kontot ska vara 13 år eller äldre. Barn får en egen profil i kontot, utan inloggning.", "The person who creates the account must be 13 or older. Children get their own profile in the account, without a login.")}</Sv>
        <Link className="btn primary big" to="/parent">
          <Sv as="span">{tr("Logga in eller skapa konto", "Sign in or create an account")}</Sv>
        </Link>
        <LanguageSwitch />
      </main>
    );
  }

  if (!activeChild) {
    return (
      <main className="page center sticker-page">
        <WelcomeTitle />
        {children.length === 0 ? (
          <>
            <Sv>{tr("Lägg till en profil för dig själv eller ett barn för att börja.", "Add a profile for yourself or a child to get started.")}</Sv>
            <Link className="btn primary" to="/parent"><Sv as="span">{tr("Till mitt konto", "Go to my account")}</Sv></Link>
          </>
        ) : (
          <>
            <Sv>{tr("Vem ska öva?", "Who will practise?")}</Sv>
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
    <div className="welcome-stickers">
      <span className="letter-sticker c-purple" aria-hidden="true">ا</span>
      <span className="letter-sticker c-teal" aria-hidden="true">ب</span>
      <span className="letter-sticker c-coral round" aria-hidden="true">پ</span>
      <span className="polaroid">
        <span className="tape" aria-hidden="true" />
        <TapPishi label="Pishi" stage={3} joy={2} outfit={{ body: 'shirt', head: 'hat' }} />
      </span>
    </div>
  );
}

const BOOK_SLOTS = 7;

function ChildHome() {
  const { api, activeChild, selectChild, t, tr } = useApp();
  const [summary, setSummary] = useState<ChildSummary | null>(null);
  useEffect(() => {
    if (activeChild) api.summary(activeChild.id, localDate()).then(setSummary).catch(() => setSummary(null));
  }, [api, activeChild]);
  const [outfit] = useOutfit(activeChild?.id, summary?.stars ?? 0);
  const road = useRoad();
  if (!activeChild) return null;
  const greeting = t('pishi_greeting');
  const longest = Math.max(summary?.streak.longest ?? 0, summary?.streak.current ?? 0);
  const stage = pishiStage(longest);
  const joy = pishiJoy(summary?.streak.current ?? 0, summary?.streak.active_today ?? false);

  // Klistermärkesboken: klistermärkena barnet vunnit på bokstavsvägen (de senaste).
  const progress = road ? roadProgress(road, summary) : [];
  const won = (road ?? []).filter((_, i) => progress[i].state === 'passed');
  const stickers = won.slice(-BOOK_SLOTS);
  const empty = Math.max(0, BOOK_SLOTS - stickers.length);

  return (
    <main className="page house sticker-page">
      <header className="child-header">
        <button className="child-switch" onClick={() => selectChild(null)} aria-label={tr("Byt profil", "Switch profile")}>
          <span className="child-avatar small" aria-hidden="true">{activeChild.avatar}</span>
          <span dir="auto">{activeChild.nickname}</span>
        </button>
        <div className="badges">
          <span className="pill"><Stars n={summary?.stars ?? 0} /></span>
          <span className="pill streak" aria-label={`${summary?.streak.current ?? 0} ${tr("dagar i rad", "days in a row")}`}>🔥 {toPersianDigits(summary?.streak.current ?? 0)}</span>
        </div>
      </header>

      <div className="pishi-hello">
        <TapPishi className={`hello-pishi stage-${stage}`} label={tr("Pishi – tryck så ler han", "Pishi – tap to make him smile")} stage={stage} joy={joy} outfit={outfit} />
        <div className="speech">
          <span className="fa"><bdi>{activeChild.nickname}</bdi>! {greeting.fa}</span>
          {greeting.help && <span className="help" dir="ltr">{greeting.help}</span>}
        </div>
      </div>

      <section className="pishi-growth" aria-label={tr("Pishi växer", "Pishi is growing")} data-testid="pishi-growth" data-stage={stage}>
        <Label k={stage === 3 ? 'pishi_grown' : 'pishi_grow_hint'} className="growth-name" />
      </section>

      <Link to="/path" className="sticker-book" aria-label={`${tr("Klistermärkesboken", "Sticker book")}: ${won.length} / ${road?.length ?? 35}`}>
        <div className="sticker-book-head">
          <Label k="sticker_book" />
          <span className="sticker-count">{toPersianDigits(won.length)} / {toPersianDigits(road?.length ?? 35)}</span>
        </div>
        <div className="sticker-row">
          {stickers.map((s) => (
            <span key={s.id} className={`mini-sticker ${COLORS[s.index % COLORS.length]}`} title={stopName(s)}>{stopGlyph(s)}</span>
          ))}
          {Array.from({ length: empty }, (_, i) => <span key={`e${i}`} className="mini-sticker empty" aria-hidden="true" />)}
        </div>
      </Link>

      <nav className="learn-row" aria-label={tr("Lär dig", "Learn")}>
        <StickerLink to="/road" className="sticker-card big wide c-purple" aria-label={tr("Bokstavsvägen", "Letter road")}>
          <span className="tape" aria-hidden="true" />
          <svg className="sticker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 21c0-5 12-4 12-9S8 8 8 3" strokeDasharray="2.5 2.5" /><circle cx="8" cy="3" r="1.6" fill="currentColor" /><circle cx="18" cy="12" r="1.6" fill="currentColor" /><circle cx="6" cy="21" r="1.6" fill="currentColor" /></svg>
          <Label k="road" />
        </StickerLink>
        <StickerLink to="/path" className="sticker-card big wide c-teal" aria-label={tr("Mitt album", "My album")}>
          <span className="tape" aria-hidden="true" />
          <span className="sticker-glyph" aria-hidden="true">ت</span>
          <Label k="path" />
        </StickerLink>
      </nav>

      <nav className="sticker-grid" aria-label={tr("Övningar", "Activities")}>
        <StickerLink to="/stories" className="sticker-card c-purple">
          <span className="tape" aria-hidden="true" />
          <svg className="sticker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2z" /><path d="M22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z" /></svg>
          <Label k="stories" />
        </StickerLink>
        <StickerLink to="/wardrobe" className="sticker-card c-yellow">
          <span className="tape" aria-hidden="true" />
          <svg className="sticker-icon" viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-12 60 60)"><path d="M18 80 Q20 14 62 16 Q102 18 102 80 Z" fill="#d8323a" /><rect x="10" y="74" width="100" height="18" rx="9" fill="#a8222a" /></g></svg>
          <Label k="wardrobe" />
        </StickerLink>
      </nav>

      {summary && summary.rewards.some((r) => r.earned) && (
        <section className="reward-strip" aria-label={tr("Belöningar", "Rewards")}>
          {summary.rewards.filter((r) => r.earned).map((r) => (
            <span key={r.id} className="reward" title={tr(r.label_sv, r.label_en)}>{r.emoji}</span>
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
