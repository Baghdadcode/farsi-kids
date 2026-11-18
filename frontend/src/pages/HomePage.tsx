import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import type { ChildSummary } from '../lib/api';
import { localDate, toPersianDigits } from '../lib/persian';
import { Label, Stars, Sv, Tile } from '../components/common';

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
  const { api, activeChild, selectChild } = useApp();
  const [summary, setSummary] = useState<ChildSummary | null>(null);
  useEffect(() => {
    if (activeChild) api.summary(activeChild.id, localDate()).then(setSummary).catch(() => setSummary(null));
  }, [api, activeChild]);
  if (!activeChild) return null;
  const older = activeChild.age_band === '10-15';
  return (
    <main className="page">
      <header className="child-header">
        <button className="child-switch" onClick={() => selectChild(null)} aria-label="Byt profil">
          <span className="child-avatar small" aria-hidden="true">{activeChild.avatar}</span>
          <span dir="auto">{activeChild.nickname}</span>
        </button>
        <div className="badges">
          <Stars n={summary?.stars ?? 0} />
          <span className="streak" aria-label={`${summary?.streak.current ?? 0} dagar i rad`}>🔥 {toPersianDigits(summary?.streak.current ?? 0)}</span>
        </div>
      </header>
      <nav className="tiles" aria-label="Övningar">
        <Tile to="/letters" emoji="✏️" k="letters" />
        <Tile to="/words" emoji="🏠" k="words" />
        {older && <Tile to="/build" emoji="🧱" k="build" />}
        <Tile to="/stories" emoji="📖" k="stories" />
        <Tile to="/family" emoji="🎙️" k="family" />
        <Tile to="/parent" emoji="👪" k="parent" />
      </nav>
      {summary && summary.rewards.some((r) => r.earned) && (
        <section className="reward-strip" aria-label="Belöningar">
          {summary.rewards.filter((r) => r.earned).map((r) => (
            <span key={r.id} className="reward" title={r.label_sv}>{r.emoji}</span>
          ))}
        </section>
      )}
    </main>
  );
}
