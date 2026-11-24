import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { ApiError, type Child, type ChildSummary, type ProfileBand } from '../lib/api';
import { localDate, toPersianDigits } from '../lib/persian';
import { LanguageSwitch, Label, Sv, TopBar } from '../components/common';

const AVATARS = ['🦁', '🐯', '🦊', '🐼', '🐸', '🦋', '🐢', '🦉', '🐬', '🦄'];

function errorText(e: unknown, tr: (sv: string, en: string) => string): string {
  if (e instanceof ApiError) return e.message;
  return tr('Något gick fel. Försök igen.', 'Something went wrong. Please try again.');
}

export function ParentPage() {
  const { token, parent, parentUnlocked } = useApp();
  if (!token) return <AuthForms />;
  if (!parent) return <main className="page center">…</main>;
  if (!parentUnlocked) return <ParentGate />;
  return <ParentDashboard />;
}

export function PrivacySummary() {
  const { tr } = useApp();
  return (
    <details className="privacy">
      <summary><Sv as="span">{tr("Så hanterar vi uppgifterna", "How we handle your data")}</Sv></summary>
      <ul>
        <Sv as="li">{tr("Bara den som skapar kontot har en inloggning (e-post och lösenord) och måste vara 13 år eller äldre. Barn har ingen egen inloggning utan en profil i en vuxens konto.", "Only the person who creates the account has a login (email and password), and they must be 13 or older. Children have no login of their own, just a profile in a grown-up's account.")}</Sv>
        <Sv as="li">{tr("Profiler innehåller bara smeknamn, åldersgrupp (6–9, 10–15 eller egen profil) och en emoji – inga riktiga namn eller födelsedatum.", "Profiles only contain a nickname, an age group (6–9, 10–15 or your own profile) and an emoji – no real names or birth dates.")}</Sv>
        <Sv as="li">{tr("Vi sparar vilka bokstäver och ord som övats och vilken dag, för att visa framsteg och serier.", "We save which letters and words were practised and on which day, to show progress and streaks.")}</Sv>
        <Sv as="li">{tr("Släktinspelningar sparas på servern tills du raderar dem.", "Family recordings are kept on the server until you delete them.")}</Sv>
        <Sv as="li">{tr("Inga annonser, ingen spårning, inga analysverktyg, inga tredjepartstjänster. Teckensnittet ligger på vår egen server.", "No ads, no tracking, no analytics, no third-party services. The fonts are served from our own server.")}</Sv>
        <Sv as="li">{tr("Du kan när som helst exportera all data eller radera kontot med allt innehåll.", "You can export all data or delete the account with everything in it at any time.")}</Sv>
        <Sv as="li">{tr("För barn under 13 år krävs vårdnadshavarens samtycke (GDPR art. 8), som du lämnar när du skapar profilen.", "Children under 13 need a guardian's consent (GDPR art. 8), which you give when you create their profile.")}</Sv>
      </ul>
    </details>
  );
}

function AuthForms() {
  const { api, signIn, tr, helpLanguage } = useApp();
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
      const res = mode === 'login' ? await api.login(email, password) : await api.register(email, password, accept, accept, helpLanguage);
      await signIn(res.token, res.parent);
      navigate('/parent');
    } catch (err) {
      setError(errorText(err, tr));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page narrow">
      <TopBar title={<Label k="parent" />} />
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}><Sv as="span">{tr("Logga in", "Sign in")}</Sv></button>
        <button role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}><Sv as="span">{tr("Skapa konto", "Create account")}</Sv></button>
      </div>
      <form className="form" onSubmit={submit}>
        <Sv as="label">{tr("E-post", "Email")}
          <input type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Sv>
        <Sv as="label">{tr("Lösenord", "Password")} {mode === 'register' && <span className="muted">{tr("(minst 10 tecken)", "(at least 10 characters)")}</span>}
          <input type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 10 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Sv>
        {mode === 'register' && (
          <>
            <PrivacySummary />
            <Sv as="label" className="check-row">
              <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} required />
              {tr("Jag är 13 år eller äldre, har läst hur uppgifterna hanteras och godkänner villkoren.", "I'm 13 or older, I've read how the data is handled and I accept the terms.")}
            </Sv>
          </>
        )}
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" disabled={busy} type="submit">
          <Sv as="span">{mode === 'login' ? tr("Logga in", "Sign in") : tr("Skapa konto", "Create account")}</Sv>
        </button>
      </form>
      <LanguageSwitch />
    </main>
  );
}

export function ParentGate() {
  const { unlockParent, tr } = useApp();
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
          setError(errorText(err, tr));
        }
      }}>
        <Sv>{tr("Bara för vuxna: skriv kontots lösenord.", "Grown-ups only: enter the account password.")}</Sv>
        <Sv as="label">{tr("Lösenord", "Password")}
          <input type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Sv>
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" type="submit"><Sv as="span">{tr("Öppna", "Open")}</Sv></button>
      </form>
    </main>
  );
}

function ParentDashboard() {
  const { api, children, reloadChildren, selectChild, signOut, setHelpLanguage, helpLanguage, alphabet, words, tr } = useApp();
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
      <Sv as="h2">{tr("Framsteg", "Progress")}</Sv>
      {children.length === 0 && <Sv className="muted">{tr("Inga profiler än. Lägg till en för dig själv eller ett barn nedan.", "No profiles yet. Add one for yourself or a child below.")}</Sv>}
      <div className="summary-list">
        {children.map((c) => (
          <ChildProgress key={c.id} child={c} summary={summaries[c.id]} totalLetters={alphabet?.letters.length ?? 32} totalWords={words?.words.length ?? 20} onStart={() => start(c)} />
        ))}
      </div>

      <AddChild onAdded={() => reloadChildren()} />

      <section className="card">
        <Sv as="h3">{tr("Inställningar", "Settings")}</Sv>
        <Sv as="label">{tr("Appens språk (under persiskan)", "App language (under the Persian)")}
          <select value={helpLanguage} onChange={(e) => setHelpLanguage(e.target.value as 'sv' | 'en')}>
            <option value="sv">Svenska</option>
            <option value="en">English</option>
          </select>
        </Sv>
        <ContentReviewNote />
      </section>

      <PrivacyControls />

      <button className="btn ghost" onClick={async () => { await signOut(); navigate('/'); }}><Sv as="span">{tr("Logga ut", "Sign out")}</Sv></button>
    </main>
  );
}

function ContentReviewNote() {
  const { alphabet, words, tr } = useApp();
  const pending = (alphabet?.letters.filter((l) => l.review !== 'ok').length ?? 0) + (words?.words.filter((w) => w.review !== 'ok').length ?? 0);
  if (!pending) return null;
  return <Sv className="notice">{pending} {tr("persiska exempelord och texter väntar fortfarande på granskning av en modersmålstalare.", "Persian example words and texts are still waiting for review by a native speaker.")}</Sv>;
}

export function ChildProgress({ child, summary, totalLetters, totalWords, onStart }: {
  child: Child; summary?: ChildSummary; totalLetters: number; totalWords: number; onStart: () => void;
}) {
  const { tr } = useApp();
  const max = Math.max(1, ...(summary?.last_14_days.map((d) => d.count) ?? [1]));
  const weekday = new Intl.DateTimeFormat('fa-IR-u-ca-gregory', { weekday: 'narrow' });
  return (
    <article className="card progress-card" aria-label={`${tr("Framsteg för", "Progress for")} ${child.nickname}`}>
      <header className="progress-head">
        <span className="child-avatar small" aria-hidden="true">{child.avatar}</span>
        <div>
          {/* Egna rader: smeknamnet kan vara persiskt och åldern svensk – blandat på en rad kastar riktningen om. */}
          <strong dir="auto" style={{ display: 'block' }}>{child.nickname}</strong>
          <Sv as="span" className="muted">{tr(...BAND_LABEL[child.age_band])}</Sv>
        </div>
        <button className="btn primary small" onClick={onStart}><Sv as="span">{tr("Börja öva", "Start practising")}</Sv></button>
      </header>
      {!summary ? <Sv className="muted">{tr("Laddar…", "Loading…")}</Sv> : (
        <>
          <dl className="stats">
            <div><dt><Sv as="span">{tr("Dagar i rad", "Days in a row")}</Sv></dt><dd data-testid="streak">🔥 {toPersianDigits(summary.streak.current)}</dd></div>
            <div><dt><Sv as="span">{tr("Längsta serie", "Longest streak")}</Sv></dt><dd>{toPersianDigits(summary.streak.longest)}</dd></div>
            <div><dt><Sv as="span">{tr("Bokstäver", "Letters")}</Sv></dt><dd data-testid="letters">{toPersianDigits(summary.letters_traced.length)} / {toPersianDigits(totalLetters)}</dd></div>
            <div><dt><Sv as="span">{tr("Ord hörda", "Words heard")}</Sv></dt><dd data-testid="words">{toPersianDigits(summary.words_heard.length)} / {toPersianDigits(totalWords)}</dd></div>
            <div><dt><Sv as="span">{tr("Stjärnor", "Stars")}</Sv></dt><dd>⭐ {toPersianDigits(summary.stars)}</dd></div>
          </dl>
          <div className="bars" role="img" aria-label={tr("Övningar per dag, senaste 14 dagarna", "Practice per day, last 14 days")}>
            {summary.last_14_days.map((d) => (
              <div key={d.date} className="bar-col" title={`${d.date}: ${d.count}`}>
                <div className="bar" style={{ height: `${(d.count / max) * 100}%` }} />
                <span className="bar-label">{weekday.format(new Date(d.date + 'T12:00:00'))}</span>
              </div>
            ))}
          </div>
          <ul className="reward-list">
            {summary.rewards.map((r) => (
              <li key={r.id} className={r.earned ? 'earned' : ''} title={tr(r.label_sv, r.label_en)}>
                <span aria-hidden="true">{r.emoji}</span>
                <Sv as="span">{tr(r.label_sv, r.label_en)}</Sv>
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
  const { api, tr } = useApp();
  const [nickname, setNickname] = useState('');
  const [ageBand, setAgeBand] = useState<ProfileBand>('6-9');
  const self = ageBand === 'adult';
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="card">
      <Sv as="h3">{tr("Lägg till en profil", "Add a profile")}</Sv>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await api.createChild(nickname, ageBand, avatar, !self && consent);
          setNickname('');
          setConsent(false);
          onAdded();
        } catch (err) {
          setError(errorText(err, tr));
        }
      }}>
        <Sv as="label">{self ? tr("Smeknamn", "Nickname") : tr("Smeknamn (inte barnets riktiga namn)", "Nickname (not the child's real name)")}
          <input dir="auto" maxLength={30} required value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </Sv>
        <fieldset className="segmented">
          <legend className="sv" dir="auto">{tr("Vem ska öva?", "Who will practise?")}</legend>
          {(['6-9', '10-15', 'adult'] as ProfileBand[]).map((a) => (
            <label key={a} className={ageBand === a ? 'active' : ''}>
              <input type="radio" name="age" value={a} checked={ageBand === a} onChange={() => setAgeBand(a)} />
              <span dir="auto">{tr(...BAND_CHOICE[a])}</span>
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
            {tr("Jag är barnets vårdnadshavare och samtycker till att appen sparar barnets framsteg enligt beskrivningen ovan.", "I'm the child's guardian and agree that the app saves the child's progress as described above.")}
          </Sv>
        )}
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" type="submit"><Sv as="span">{tr("Lägg till", "Add")}</Sv></button>
      </form>
    </section>
  );
}

function PrivacyControls() {
  const { api, forgetAccount, tr } = useApp();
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
      <Sv as="h3">{tr("Integritet", "Privacy")}</Sv>
      <PrivacySummary />
      <div className="row">
        <button className="btn" onClick={exportData}><Sv as="span">{tr("Exportera all data", "Export all data")}</Sv></button>
        <button className="btn danger" onClick={() => setConfirming(true)}><Sv as="span">{tr("Radera konto och all data", "Delete account and all data")}</Sv></button>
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
            setError(errorText(err, tr));
          }
        }}>
          <Sv>{tr("Detta raderar kontot, alla profiler, alla framsteg och alla inspelningar permanent. Det går inte att ångra.", "This permanently deletes the account, all profiles, all progress and all recordings. It can't be undone.")}</Sv>
          <Sv as="label">{tr("Bekräfta med lösenord", "Confirm with password")}
            <input type="password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Sv>
          {error && <Sv className="error">{error}</Sv>}
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirming(false)}><Sv as="span">{tr("Avbryt", "Cancel")}</Sv></button>
            <button type="submit" className="btn danger"><Sv as="span">{tr("Radera allt", "Delete everything")}</Sv></button>
          </div>
        </form>
      )}
    </section>
  );
}

const BAND_LABEL: Record<ProfileBand, [string, string]> = { '6-9': ['6–9 år', 'Age 6–9'], '10-15': ['10–15 år', 'Age 10–15'], adult: ['Egen profil', 'My own profile'] };
const BAND_CHOICE: Record<ProfileBand, [string, string]> = { '6-9': ['Barn 6–9', 'Child 6–9'], '10-15': ['Barn 10–15', 'Child 10–15'], adult: ['Jag själv', 'Me'] };
