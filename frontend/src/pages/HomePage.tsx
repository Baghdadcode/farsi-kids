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
      <main className="page center welcome">
        <div className="hero-letter" aria-hidden="true">الف</div>
        <Label k="app_title" as="h1" />
        <Sv>Lär dig läsa och skriva persiska – spåra bokstäver, lyssna på ord från hemmet och följ dina framsteg.</Sv>
        <Sv className="muted">En förälder skapar kontot. Barn behöver ingen egen inloggning.</Sv>
        <Link className="btn primary big" to="/parent">
          <Sv as="span">Förälder: logga in eller skapa konto</Sv>
        </Link>
      </main>
    );
  }

  if (!activeChild) {
    return (
      <main className="page center">
        <Label k="app_title" as="h1" />
        {children.length === 0 ? (
          <>
            <Sv>Lägg till en barnprofil i förälderns vy för att börja.</Sv>
            <Link className="btn primary" to="/parent"><Sv as="span">Till förälderns vy</Sv></Link>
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

function ChildHome() {
  const { api, activeChild, selectChild, t } = useApp();
  const [summary, setSummary] = useState<ChildSummary | null>(null);
  useEffect(() => {
    if (activeChild) api.summary(activeChild.id, localDate()).then(setSummary).catch(() => setSummary(null));
  }, [api, activeChild]);
  const [outfit] = useOutfit(activeChild?.id, summary?.stars ?? 0);
  if (!activeChild) return null;
  const older = activeChild.age_band === '10-15';
  const greeting = t('pishi_greeting');
  const longest = Math.max(summary?.streak.longest ?? 0, summary?.streak.current ?? 0);
  const stage = pishiStage(longest);
  const joy = pishiJoy(summary?.streak.current ?? 0, summary?.streak.active_today ?? false);
  const toNext = daysToNextStage(longest);
  return (
    <main className="page house">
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

      <div className="speech">
        <span className="fa"><bdi>{activeChild.nickname}</bdi>! {greeting.fa}</span>
        {greeting.help && <span className="help" dir="ltr">{greeting.help}</span>}
      </div>

      <nav className="room" aria-label="Övningar">
        <div className="room-floor" aria-hidden="true" />
        <Link to="/letters" className="room-item chalkboard-item">
          <span className="chalkboard-mini" aria-hidden="true"><span className="big">ت</span><span>ب ا</span></span>
          <Label k="letters" className="room-label" />
        </Link>
        <Link to="/words" className="room-item photos-item">
          <span className="photos" aria-hidden="true">
            <span className="photo tall">
              <svg viewBox="0 0 44 52"><circle cx="22" cy="18" r="10" fill="#e0a67a" /><path d="M4 52 q18 -30 36 0z" fill="#5b7fd6" /></svg>
            </span>
            <span className="photo round">
              <svg viewBox="0 0 24 24" fill="none" stroke="#3f8fd0" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></svg>
            </span>
          </span>
          <Label k="words" className="room-label" />
        </Link>
        <Link to="/stories" className="room-item shelf-item">
          <span className="bookshelf" aria-hidden="true">
            {[['#c4404a', '#ffd166', '#3f8fd0', '#3fa57c'], ['#5b3c8c', '#f28c3a', '#e8506a'], ['#3fa57c', '#ffd166', '#c4404a']].map((row, i) => (
              <span className="shelf" key={i}>
                {row.map((c, j) => <span className="book" key={j} style={{ background: c, height: `${78 + ((i + j) % 3) * 9}%` }} />)}
              </span>
            ))}
          </span>
          <Label k="stories" className="room-label" />
        </Link>
        {older && (
          <Link to="/build" className="room-item blocks-item">
            <span className="blocks" aria-hidden="true"><span>ک</span><span>ل</span><span>م</span></span>
            <Label k="build" className="room-label" />
          </Link>
        )}
        <div className="rug" aria-hidden="true" />
        <Link to="/wardrobe" className={`room-pishi stage-${stage}`} aria-label="Pishi">
          <Pishi stage={stage} joy={joy} outfit={outfit} />
        </Link>
      </nav>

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

      <Link className="btn wardrobe-btn" to="/wardrobe">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 7a2 2 0 1 1 2-2" /><path d="M12 7v2L3 16a1.5 1.5 0 0 0 1 2.5h16a1.5 1.5 0 0 0 1-2.5L12 9" /></svg>
        <Label k="wardrobe" />
      </Link>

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
