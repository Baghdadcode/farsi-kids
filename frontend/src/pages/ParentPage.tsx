import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { ApiError, type AuthProviders, type Child, type ChildSummary, type OAuthProvider, type Parent, type ProfileBand } from '../lib/api';
import { localDate, toPersianDigits } from '../lib/persian';
import { LanguageSwitch, Label, Sv, TopBar } from '../components/common';

const AVATARS = ['🦁', '🐯', '🦊', '🐼', '🐸', '🦋', '🐢', '🦉', '🐬', '🦄'];

function errorText(e: unknown, tr: (sv: string, en: string) => string): string {
  if (e instanceof ApiError && e.code === 'locked') return tr('För många försök. Vänta några minuter.', 'Too many attempts. Please wait a few minutes.');
  if (e instanceof ApiError && e.code === 'bad_credentials') return tr('Fel lösenord eller PIN.', 'Wrong password or PIN.');
  if (e instanceof ApiError) return e.message;
  return tr('Något gick fel. Försök igen.', 'Something went wrong. Please try again.');
}

export function ParentPage() {
  const { token, parent, parentUnlocked } = useApp();
  if (!token) return <AuthForms />;
  if (!parent) return <main className="page center">…</main>;
  // Ett konto via Google/Apple har inget lösenord: vuxenspärren behöver en PIN.
  if (!hasSecret(parent)) return <ChoosePin />;
  if (!parentUnlocked) return <ParentGate />;
  return <ParentDashboard />;
}

const hasSecret = (p: Parent) => p.has_password || p.has_pin;

export function PrivacySummary() {
  const { tr } = useApp();
  return (
    <details className="privacy">
      <summary><Sv as="span">{tr("Så hanterar vi uppgifterna", "How we handle your data")}</Sv></summary>
      <ul>
        <Sv as="li">{tr("Bara den som skapar kontot har en inloggning (e-post och lösenord, eller Google/Apple) och måste vara 13 år eller äldre. Barn har ingen egen inloggning utan en profil i en vuxens konto.", "Only the person who creates the account has a login (email and password, or Google/Apple), and they must be 13 or older. Children have no login of their own, just a profile in a grown-up's account.")}</Sv>
        <Sv as="li">{tr("Loggar du in med Google eller Apple får vi bara din e-postadress och ett id från dem. Appen laddar inget från Google eller Apple; du skickas till deras sida och tillbaka.", "If you sign in with Google or Apple, we only get your email address and an id from them. The app loads nothing from Google or Apple; you're sent to their page and back.")}</Sv>
        <Sv as="li">{tr("Profiler innehåller bara smeknamn, åldersgrupp (6–9, 10–15 eller egen profil) och en emoji – inga riktiga namn eller födelsedatum.", "Profiles only contain a nickname, an age group (6–9, 10–15 or your own profile) and an emoji – no real names or birth dates.")}</Sv>
        <Sv as="li">{tr("Vi sparar vilka bokstäver och ord som övats och vilken dag, för att visa framsteg och serier.", "We save which letters and words were practised and on which day, to show progress and streaks.")}</Sv>
        <Sv as="li">{tr("Släktinspelningar sparas på servern tills du raderar dem.", "Family recordings are kept on the server until you delete them.")}</Sv>
        <Sv as="li">{tr("Inga annonser, ingen spårning, inga analysverktyg. Teckensnittet ligger på vår egen server.", "No ads, no tracking, no analytics. The fonts are served from our own server.")}</Sv>
        <Sv as="li">{tr("Du kan när som helst exportera all data eller radera kontot med allt innehåll.", "You can export all data or delete the account with everything in it at any time.")}</Sv>
        <Sv as="li">{tr("För barn under 13 år krävs vårdnadshavarens samtycke (GDPR art. 8), som du lämnar när du skapar profilen.", "Children under 13 need a guardian's consent (GDPR art. 8), which you give when you create their profile.")}</Sv>
      </ul>
    </details>
  );
}

function oauthErrorText(code: string, tr: (sv: string, en: string) => string): string {
  switch (code) {
    case 'cancelled': return tr('Inloggningen avbröts.', 'Sign-in was cancelled.');
    case 'expired': return tr('Inloggningen tog för lång tid. Försök igen.', 'Sign-in took too long. Please try again.');
    case 'needs_consent': return tr('Det finns inget konto än. Kryssa i rutan nedan och fortsätt igen för att skapa ett.', "There's no account yet. Tick the box below and continue again to create one.");
    case 'no_email': return tr('Vi fick ingen e-postadress. Försök igen och dela din e-postadress.', "We didn't get an email address. Please try again and share your email.");
    default: return tr('Det gick inte att logga in. Försök igen eller använd e-post.', "Couldn't sign in. Please try again or use email.");
  }
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function AppleLogo() {
  return (
    <svg viewBox="0 0 814 1000" width="18" height="22" aria-hidden="true" fill="currentColor">
      <path d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z" />
    </svg>
  );
}

/** "Fortsätt med Google/Apple": vanliga länkar till servern, som skickar vidare till leverantören. */
function ProviderButtons({ enabled, consent, register }: { enabled: AuthProviders; consent: boolean; register: boolean }) {
  const { api, tr, helpLanguage } = useApp();
  const list: { id: OAuthProvider; name: string; logo: ReactNode }[] = [];
  if (enabled.apple) list.push({ id: 'apple', name: 'Apple', logo: <AppleLogo /> });
  if (enabled.google) list.push({ id: 'google', name: 'Google', logo: <GoogleLogo /> });
  if (list.length === 0) return null;
  const blocked = register && !consent;
  return (
    <div className="provider-buttons">
      {list.map((p) => {
        const label = tr(`Fortsätt med ${p.name}`, `Continue with ${p.name}`);
        return blocked ? (
          <button key={p.id} type="button" className={`btn provider ${p.id}`} disabled>{p.logo}<span>{label}</span></button>
        ) : (
          <a key={p.id} className={`btn provider ${p.id}`} href={api.oauthStartUrl(p.id, register && consent, helpLanguage)}>{p.logo}<span>{label}</span></a>
        );
      })}
      {blocked && <Sv className="muted small">{tr('Kryssa i rutan ovan först.', 'Tick the box above first.')}</Sv>}
      <Sv className="or-divider">{tr('eller med e-post', 'or with email')}</Sv>
    </div>
  );
}

function AuthForms() {
  const { api, signIn, tr, helpLanguage, oauthError, clearOAuthError } = useApp();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>(oauthError === 'needs_consent' ? 'register' : 'login');
  const [providers, setProviders] = useState<AuthProviders>({ google: false, apple: false });
  useEffect(() => {
    api.providers().then(setProviders).catch(() => undefined);
  }, [api]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    clearOAuthError();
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
      {oauthError && <Sv className="error">{oauthErrorText(oauthError, tr)}</Sv>}
      {mode === 'register' && (
        <div className="form">
          <PrivacySummary />
          <Sv as="label" className="check-row">
            <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
            {tr("Jag är 13 år eller äldre, har läst hur uppgifterna hanteras och godkänner villkoren.", "I'm 13 or older, I've read how the data is handled and I accept the terms.")}
          </Sv>
        </div>
      )}
      <ProviderButtons enabled={providers} consent={accept} register={mode === 'register'} />
      <form className="form" onSubmit={submit}>
        <Sv as="label">{tr("E-post", "Email")}
          <input type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Sv>
        <Sv as="label">{tr("Lösenord", "Password")} {mode === 'register' && <span className="muted">{tr("(minst 10 tecken)", "(at least 10 characters)")}</span>}
          <input type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 10 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Sv>
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" disabled={busy || (mode === 'register' && !accept)} type="submit">
          <Sv as="span">{mode === 'login' ? tr("Logga in", "Sign in") : tr("Skapa konto", "Create account")}</Sv>
        </button>
      </form>
      <LanguageSwitch />
    </main>
  );
}

/** Vuxen-PIN för konton utan lösenord. Väljs direkt efter första inloggningen med Google/Apple. */
function ChoosePin() {
  const { api, tr, signOut, setParent } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <main className="page narrow">
      <TopBar title={<Label k="parent" />} />
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          setParent(await api.setPin(pin));
        } catch (err) {
          setError(err instanceof ApiError && err.code === 'bad_credentials'
            ? tr('Logga ut och in igen för att välja PIN.', 'Sign out and in again to choose a PIN.')
            : errorText(err, tr));
        }
      }}>
        <Sv as="h2">{tr("Välj en vuxen-PIN", "Choose a grown-up PIN")}</Sv>
        <Sv>{tr("PIN-koden låser vuxendelen så att barnen inte kan ändra eller radera något. Välj 4–8 siffror som barnen inte känner till.", "The PIN locks the grown-up part so children can't change or delete anything. Choose 4–8 digits the children don't know.")}</Sv>
        <PinInput value={pin} onChange={setPin} label={tr("PIN", "PIN")} autoComplete="new-password" />
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" type="submit" disabled={!/^\d{4,8}$/.test(pin)}><Sv as="span">{tr("Spara PIN", "Save PIN")}</Sv></button>
        <button className="btn ghost" type="button" onClick={() => signOut()}><Sv as="span">{tr("Logga ut", "Sign out")}</Sv></button>
      </form>
    </main>
  );
}

function PinInput({ value, onChange, label, autoComplete }: { value: string; onChange: (v: string) => void; label: string; autoComplete: string }) {
  return (
    <Sv as="label">{label}
      <input type="password" dir="ltr" inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} autoComplete={autoComplete}
        value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} />
    </Sv>
  );
}

/** Vad vuxenspärren frågar efter: lösenord, PIN eller något av dem. */
function secretLabel(p: Parent | null, tr: (sv: string, en: string) => string): string {
  if (p?.has_password && p.has_pin) return tr('Lösenord eller PIN', 'Password or PIN');
  if (p?.has_pin) return 'PIN';
  return tr('Lösenord', 'Password');
}

export function ParentGate() {
  const { unlockParent, tr, parent } = useApp();
  const pinOnly = Boolean(parent?.has_pin && !parent.has_password);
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
        <Sv>{pinOnly ? tr("Bara för vuxna: skriv din PIN.", "Grown-ups only: enter your PIN.")
          : parent?.has_pin ? tr("Bara för vuxna: skriv lösenordet eller din PIN.", "Grown-ups only: enter the password or your PIN.")
          : tr("Bara för vuxna: skriv kontots lösenord.", "Grown-ups only: enter the account password.")}</Sv>
        <Sv as="label">{secretLabel(parent, tr)}
          <input type="password" dir="ltr" inputMode={pinOnly ? 'numeric' : undefined} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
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

      <PinSettings />

      <PrivacyControls />

      <button className="btn ghost" onClick={async () => { await signOut(); navigate('/'); }}><Sv as="span">{tr("Logga ut", "Sign out")}</Sv></button>
    </main>
  );
}

function PinSettings() {
  const { api, parent, tr, setParent } = useApp();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!parent) return null;
  return (
    <section className="card">
      <Sv as="h3">{tr("Vuxenspärr", "Grown-up lock")}</Sv>
      <Sv className="muted">{parent.has_pin
        ? tr("Vuxendelen låses upp med din PIN.", "The grown-up part is unlocked with your PIN.")
        : tr("Vuxendelen låses upp med lösenordet. Du kan också välja en kortare PIN.", "The grown-up part is unlocked with the password. You can also choose a shorter PIN.")}</Sv>
      {parent.providers.length > 0 && (
        <Sv className="muted">{tr("Inloggning: ", "Sign-in: ")}{parent.providers.map((p) => (p === 'google' ? 'Google' : 'Apple')).join(', ')}{parent.has_password ? tr(" och lösenord", " and password") : ''}</Sv>
      )}
      {message && <Sv className="ok">{message}</Sv>}
      {!open ? (
        <button className="btn" onClick={() => { setOpen(true); setMessage(null); }}>
          <Sv as="span">{parent.has_pin ? tr("Byt PIN", "Change PIN") : tr("Välj PIN", "Choose PIN")}</Sv>
        </button>
      ) : (
        <form className="form" onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            setParent(await api.setPin(pin, current));
            setOpen(false);
            setPin('');
            setCurrent('');
            setMessage(tr("PIN sparad.", "PIN saved."));
          } catch (err) {
            setError(errorText(err, tr));
          }
        }}>
          <Sv as="label">{tr("Nuvarande", "Current")} ({secretLabel(parent, tr)})
            <input type="password" dir="ltr" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Sv>
          <PinInput value={pin} onChange={setPin} label={tr("Ny PIN (4–8 siffror)", "New PIN (4–8 digits)")} autoComplete="new-password" />
          {error && <Sv className="error">{error}</Sv>}
          <div className="row">
            <button type="button" className="btn" onClick={() => setOpen(false)}><Sv as="span">{tr("Avbryt", "Cancel")}</Sv></button>
            <button type="submit" className="btn primary" disabled={!/^\d{4,8}$/.test(pin)}><Sv as="span">{tr("Spara", "Save")}</Sv></button>
          </div>
        </form>
      )}
    </section>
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
  const { api, forgetAccount, tr, parent } = useApp();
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
          <Sv as="label">{parent?.has_password && parent.has_pin ? tr("Bekräfta med lösenord eller PIN", "Confirm with password or PIN")
            : parent?.has_pin ? tr("Bekräfta med PIN", "Confirm with PIN") : tr("Bekräfta med lösenord", "Confirm with password")}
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
