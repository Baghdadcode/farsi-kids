import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { ApiError, type Child, type ChildSummary, type ProfileBand } from '../lib/api';
import { localDate, toPersianDigits } from '../lib/persian';
import { Label, Sv, TopBar } from '../components/common';

const AVATARS = ['🦁', '🐯', '🦊', '🐼', '🐸', '🦋', '🐢', '🦉', '🐬', '🦄'];

function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return 'Något gick fel. Försök igen.';
}

export function ParentPage() {
  const { token, parent, parentUnlocked } = useApp();
  if (!token) return <AuthForms />;
  if (!parent) return <main className="page center">…</main>;
  if (!parentUnlocked) return <ParentGate />;
  return <ParentDashboard />;
}

export function PrivacySummary() {
  return (
    <details className="privacy">
      <summary><Sv as="span">Så hanterar vi uppgifterna</Sv></summary>
      <ul>
        <Sv as="li">Bara den som skapar kontot har en inloggning (e-post och lösenord) och måste vara 13 år eller äldre. Barn har ingen egen inloggning utan en profil i en vuxens konto.</Sv>
        <Sv as="li">Profiler innehåller bara smeknamn, åldersgrupp (6–9, 10–15 eller egen profil) och en emoji – inga riktiga namn eller födelsedatum.</Sv>
        <Sv as="li">Vi sparar vilka bokstäver och ord som övats och vilken dag, för att visa framsteg och serier.</Sv>
        <Sv as="li">Släktinspelningar sparas på servern tills du raderar dem.</Sv>
        <Sv as="li">Inga annonser, ingen spårning, inga analysverktyg, inga tredjepartstjänster. Teckensnittet ligger på vår egen server.</Sv>
        <Sv as="li">Du kan när som helst exportera all data eller radera kontot med allt innehåll.</Sv>
        <Sv as="li">För barn under 13 år krävs vårdnadshavarens samtycke (GDPR art. 8), som du lämnar när du skapar profilen.</Sv>
      </ul>
    </details>
  );
}

function AuthForms() {
  const { api, signIn } = useApp();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = mode === 'login' ? await api.login(email, password) : await api.register(email, password, accept, accept);
      await signIn(res.token, res.parent);
      navigate('/parent');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page narrow">
      <TopBar title={<Label k="parent" />} />
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}><Sv as="span">Logga in</Sv></button>
        <button role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}><Sv as="span">Skapa konto</Sv></button>
      </div>
      <form className="form" onSubmit={submit}>
        <Sv as="label">E-post
          <input type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Sv>
        <Sv as="label">Lösenord {mode === 'register' && <span className="muted">(minst 10 tecken)</span>}
          <input type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 10 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Sv>
        {mode === 'register' && (
          <>
            <PrivacySummary />
            <Sv as="label" className="check-row">
              <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} required />
              Jag är 13 år eller äldre, har läst hur uppgifterna hanteras och godkänner villkoren.
            </Sv>
          </>
        )}
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" disabled={busy} type="submit">
          <Sv as="span">{mode === 'login' ? 'Logga in' : 'Skapa konto'}</Sv>
        </button>
      </form>
    </main>
  );
}

export function ParentGate() {
  const { unlockParent } = useApp();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <main className="page narrow">
      <TopBar title={<Label k="parent" />} />
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        try {
          await unlockParent(password);
        } catch (err) {
          setError(errorText(err));
        }
      }}>
        <Sv>Bara för vuxna: skriv kontots lösenord.</Sv>
        <Sv as="label">Lösenord
          <input type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Sv>
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" type="submit"><Sv as="span">Öppna</Sv></button>
      </form>
    </main>
  );
}

function ParentDashboard() {
  const { api, parent, children, reloadChildren, selectChild, signOut, setHelpLanguage, alphabet, words } = useApp();
  const navigate = useNavigate();
  const [summaries, setSummaries] = useState<Record<string, ChildSummary>>({});

  useEffect(() => {
    let alive = true;
    Promise.all(children.map((c) => api.summary(c.id, localDate()).catch(() => null))).then((list) => {
      if (!alive) return;
      const map: Record<string, ChildSummary> = {};
      list.forEach((s) => s && (map[s.child.id] = s));
      setSummaries(map);
    });
    return () => {
      alive = false;
    };
  }, [api, children]);

  const start = (c: Child) => {
    selectChild(c.id);
    navigate('/');
  };

  return (
    <main className="page">
      <TopBar title={<Label k="parent" />} />
      <Sv as="h2">Framsteg</Sv>
      {children.length === 0 && <Sv className="muted">Inga profiler än. Lägg till en för dig själv eller ett barn nedan.</Sv>}
      <div className="summary-list">
        {children.map((c) => (
          <ChildProgress key={c.id} child={c} summary={summaries[c.id]} totalLetters={alphabet?.letters.length ?? 32} totalWords={words?.words.length ?? 20} onStart={() => start(c)} />
        ))}
      </div>

      <AddChild onAdded={() => reloadChildren()} />

      <section className="card">
        <Sv as="h3">Inställningar</Sv>
        <Sv as="label">Hjälpspråk under persiskan
          <select value={parent?.help_language ?? 'sv'} onChange={(e) => setHelpLanguage(e.target.value as 'sv' | 'en')}>
            <option value="sv">Svenska</option>
            <option value="en">English</option>
          </select>
        </Sv>
        <ContentReviewNote />
      </section>

      <PrivacyControls />

      <button className="btn ghost" onClick={async () => { await signOut(); navigate('/'); }}><Sv as="span">Logga ut</Sv></button>
    </main>
  );
}

function ContentReviewNote() {
  const { alphabet, words } = useApp();
  const pending = (alphabet?.letters.filter((l) => l.review !== 'ok').length ?? 0) + (words?.words.filter((w) => w.review !== 'ok').length ?? 0);
  if (!pending) return null;
  return <Sv className="notice">{pending} persiska exempelord och texter väntar fortfarande på granskning av en modersmålstalare.</Sv>;
}

export function ChildProgress({ child, summary, totalLetters, totalWords, onStart }: {
  child: Child; summary?: ChildSummary; totalLetters: number; totalWords: number; onStart: () => void;
}) {
  const max = Math.max(1, ...(summary?.last_14_days.map((d) => d.count) ?? [1]));
  const weekday = new Intl.DateTimeFormat('fa-IR-u-ca-gregory', { weekday: 'narrow' });
  return (
    <article className="card progress-card" aria-label={`Framsteg för ${child.nickname}`}>
      <header className="progress-head">
        <span className="child-avatar small" aria-hidden="true">{child.avatar}</span>
        <div>
          {/* Egna rader: smeknamnet kan vara persiskt och åldern svensk – blandat på en rad kastar riktningen om. */}
          <strong dir="auto" style={{ display: 'block' }}>{child.nickname}</strong>
          <Sv as="span" className="muted">{BAND_LABEL[child.age_band]}</Sv>
        </div>
        <button className="btn primary small" onClick={onStart}><Sv as="span">Börja öva</Sv></button>
      </header>
      {!summary ? <Sv className="muted">Laddar…</Sv> : (
        <>
          <dl className="stats">
            <div><dt><Sv as="span">Dagar i rad</Sv></dt><dd data-testid="streak">🔥 {toPersianDigits(summary.streak.current)}</dd></div>
            <div><dt><Sv as="span">Längsta serie</Sv></dt><dd>{toPersianDigits(summary.streak.longest)}</dd></div>
            <div><dt><Sv as="span">Bokstäver</Sv></dt><dd data-testid="letters">{toPersianDigits(summary.letters_traced.length)} / {toPersianDigits(totalLetters)}</dd></div>
            <div><dt><Sv as="span">Ord hörda</Sv></dt><dd data-testid="words">{toPersianDigits(summary.words_heard.length)} / {toPersianDigits(totalWords)}</dd></div>
            <div><dt><Sv as="span">Stjärnor</Sv></dt><dd>⭐ {toPersianDigits(summary.stars)}</dd></div>
          </dl>
          <div className="bars" role="img" aria-label="Övningar per dag, senaste 14 dagarna">
            {summary.last_14_days.map((d) => (
              <div key={d.date} className="bar-col" title={`${d.date}: ${d.count}`}>
                <div className="bar" style={{ height: `${(d.count / max) * 100}%` }} />
                <span className="bar-label">{weekday.format(new Date(d.date + 'T12:00:00'))}</span>
              </div>
            ))}
          </div>
          <ul className="reward-list">
            {summary.rewards.map((r) => (
              <li key={r.id} className={r.earned ? 'earned' : ''} title={r.label_sv}>
                <span aria-hidden="true">{r.emoji}</span>
                <Sv as="span">{r.label_sv}</Sv>
                <span className="muted">{toPersianDigits(r.progress)}/{toPersianDigits(r.target)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}

function AddChild({ onAdded }: { onAdded: () => void }) {
  const { api } = useApp();
  const [nickname, setNickname] = useState('');
  const [ageBand, setAgeBand] = useState<ProfileBand>('6-9');
  const self = ageBand === 'adult';
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="card">
      <Sv as="h3">Lägg till en profil</Sv>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await api.createChild(nickname, ageBand, avatar, !self && consent);
          setNickname('');
          setConsent(false);
          onAdded();
        } catch (err) {
          setError(errorText(err));
        }
      }}>
        <Sv as="label">{self ? 'Smeknamn' : 'Smeknamn (inte barnets riktiga namn)'}
          <input dir="auto" maxLength={30} required value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </Sv>
        <fieldset className="segmented">
          <legend className="sv" dir="auto">Vem ska öva?</legend>
          {(['6-9', '10-15', 'adult'] as ProfileBand[]).map((a) => (
            <label key={a} className={ageBand === a ? 'active' : ''}>
              <input type="radio" name="age" value={a} checked={ageBand === a} onChange={() => setAgeBand(a)} />
              <span dir="auto">{BAND_CHOICE[a]}</span>
            </label>
          ))}
        </fieldset>
        <div className="avatar-picker" role="radiogroup" aria-label="Avatar">
          {AVATARS.map((a) => (
            <button type="button" key={a} role="radio" aria-checked={avatar === a} className={avatar === a ? 'active' : ''} onClick={() => setAvatar(a)}>{a}</button>
          ))}
        </div>
        {!self && (
          <Sv as="label" className="check-row">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
            Jag är barnets vårdnadshavare och samtycker till att appen sparar barnets framsteg enligt beskrivningen ovan.
          </Sv>
        )}
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" type="submit"><Sv as="span">Lägg till</Sv></button>
      </form>
    </section>
  );
}

function PrivacyControls() {
  const { api, forgetAccount } = useApp();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const exportData = async () => {
    const data = await api.exportAccount();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `farsi-data-${localDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card">
      <Sv as="h3">Integritet</Sv>
      <PrivacySummary />
      <div className="row">
        <button className="btn" onClick={exportData}><Sv as="span">Exportera all data</Sv></button>
        <button className="btn danger" onClick={() => setConfirming(true)}><Sv as="span">Radera konto och all data</Sv></button>
      </div>
      {confirming && (
        <form className="form danger-zone" onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            await api.deleteAccount(password);
            forgetAccount();
            navigate('/');
          } catch (err) {
            setError(errorText(err));
          }
        }}>
          <Sv>Detta raderar kontot, alla barnprofiler, alla framsteg och alla inspelningar permanent. Det går inte att ångra.</Sv>
          <Sv as="label">Bekräfta med lösenord
            <input type="password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Sv>
          {error && <Sv className="error">{error}</Sv>}
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirming(false)}><Sv as="span">Avbryt</Sv></button>
            <button type="submit" className="btn danger"><Sv as="span">Radera allt</Sv></button>
          </div>
        </form>
      )}
    </section>
  );
}

const BAND_LABEL: Record<ProfileBand, string> = { '6-9': '6–9 år', '10-15': '10–15 år', adult: 'Egen profil' };
const BAND_CHOICE: Record<ProfileBand, string> = { '6-9': 'Barn 6–9', '10-15': 'Barn 10–15', adult: 'Jag själv' };
