import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { useRoad } from '../lib/use-road';
import { AGE_GROUPS, ApiError, isUnder13, type Account, type AgeGroup, type AuthProviders, type OAuthProvider, type ProgressSummary, type SignUp } from '../lib/api';
import { localDate } from '../lib/persian';
import { LanguageSwitch, Label, Sv, TopBar } from '../components/common';

function errorText(e: unknown, tr: (sv: string, en: string) => string): string {
  if (e instanceof ApiError && e.code === 'bad_credentials') return tr('Fel e-post eller lösenord.', 'Wrong email or password.');
  if (e instanceof ApiError && e.code === 'conflict') return tr('Det finns redan ett konto med den e-postadressen. Logga in i stället.', 'There is already an account with that email. Sign in instead.');
  if (e instanceof ApiError) return e.message;
  return tr('Något gick fel. Försök igen.', 'Something went wrong. Please try again.');
}

/** Mitt konto: skapa konto eller logga in, och sedan framsteg och inställningar. */
export function AccountPage() {
  const { token, account, freshOAuthSignIn, clearFreshOAuthSignIn } = useApp();
  if (!token) return <AuthForms />;
  if (!account) return <main className="page center">…</main>;
  // Tillbaka från Google/Apple: rakt in i övningarna, som efter vanlig registrering.
  if (freshOAuthSignIn) return <ToLearning onLeave={clearFreshOAuthSignIn} />;
  return <AccountDashboard />;
}

function ToLearning({ onLeave }: { onLeave: () => void }) {
  useEffect(() => onLeave, [onLeave]);
  return <Navigate to="/" replace />;
}

export function PrivacySummary() {
  const { tr } = useApp();
  return (
    <details className="privacy">
      <summary><Sv as="span">{tr("Så hanterar vi uppgifterna", "How we handle your data")}</Sv></summary>
      <ul>
        <Sv as="li">{tr("Varje person har ett eget konto (e-post och lösenord, eller Google/Apple). Framstegen hör till kontot.", "Everyone has their own account (email and password, or Google/Apple). Progress belongs to the account.")}</Sv>
        <Sv as="li">{tr("Loggar du in med Google eller Apple får vi bara din e-postadress och ett id från dem. Appen laddar inget från Google eller Apple; du skickas till deras sida och tillbaka.", "If you sign in with Google or Apple, we only get your email address and an id from them. The app loads nothing from Google or Apple; you're sent to their page and back.")}</Sv>
        <Sv as="li">{tr("Utöver e-posten sparar vi bara ett valfritt smeknamn och en åldersgrupp (under 10, 10–12 eller 13+) – inga riktiga namn eller födelsedatum.", "Apart from the email we only keep an optional nickname and an age group (under 10, 10–12 or 13+) – no real names or birth dates.")}</Sv>
        <Sv as="li">{tr("Vi sparar vilka bokstäver och ord som övats och vilken dag, för att visa framsteg och serier.", "We save which letters and words were practised and on which day, to show progress and streaks.")}</Sv>
        <Sv as="li">{tr("Släktinspelningar sparas på servern tills du raderar dem.", "Family recordings are kept on the server until you delete them.")}</Sv>
        <Sv as="li">{tr("Inga annonser, ingen spårning, inga analysverktyg. Teckensnittet ligger på vår egen server.", "No ads, no tracking, no analytics. The fonts are served from our own server.")}</Sv>
        <Sv as="li">{tr("Du kan när som helst exportera all data eller radera kontot med allt innehåll.", "You can export all data or delete the account with everything in it at any time.")}</Sv>
        <Sv as="li">{tr("Barn under 13 år får ha ett eget konto om en vårdnadshavare samtycker (GDPR art. 8). Samtycket lämnas när kontot skapas.", "Children under 13 can have their own account if a guardian agrees (GDPR art. 8). The consent is given when the account is created.")}</Sv>
      </ul>
    </details>
  );
}

function oauthErrorText(code: string, tr: (sv: string, en: string) => string): string {
  switch (code) {
    case 'cancelled': return tr('Inloggningen avbröts.', 'Sign-in was cancelled.');
    case 'expired': return tr('Inloggningen tog för lång tid. Försök igen.', 'Sign-in took too long. Please try again.');
    case 'needs_consent': return tr('Det finns inget konto än. Fyll i rutorna nedan och fortsätt igen för att skapa ett.', "There's no account yet. Fill in the boxes below and continue again to create one.");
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
function ProviderButtons({ enabled, signUp, ready }: { enabled: AuthProviders; signUp: SignUp | null; ready: boolean }) {
  const { api, tr, helpLanguage } = useApp();
  const list: { id: OAuthProvider; name: string; logo: ReactNode }[] = [];
  if (enabled.apple) list.push({ id: 'apple', name: 'Apple', logo: <AppleLogo /> });
  if (enabled.google) list.push({ id: 'google', name: 'Google', logo: <GoogleLogo /> });
  if (list.length === 0) return null;
  return (
    <div className="provider-buttons">
      {list.map((p) => {
        const label = tr(`Fortsätt med ${p.name}`, `Continue with ${p.name}`);
        return !ready ? (
          <button key={p.id} type="button" className={`btn provider ${p.id}`} disabled>{p.logo}<span>{label}</span></button>
        ) : (
          <a key={p.id} className={`btn provider ${p.id}`} href={api.oauthStartUrl(p.id, signUp, helpLanguage)}>{p.logo}<span>{label}</span></a>
        );
      })}
      {!ready && <Sv className="muted small">{tr('Fyll i rutorna ovan först.', 'Fill in the boxes above first.')}</Sv>}
      <Sv className="or-divider">{tr('eller med e-post', 'or with email')}</Sv>
    </div>
  );
}

const AGE_CHOICE: Record<AgeGroup, [string, string]> = { under10: ['Under 10', 'Under 10'], '10-12': ['10–12', '10–12'], '13plus': ['13 eller äldre', '13 or older'] };

/**
 * Skapa konto eller logga in. Att skapa ett konto är ett enda steg: ålder, (valfritt) namn,
 * villkor och e-post/lösenord eller Google/Apple – sedan rakt in i övningarna.
 */
function AuthForms() {
  const { api, signIn, tr, helpLanguage, oauthError, clearOAuthError } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const wantsLogin = new URLSearchParams(location.search).has('login') || (oauthError !== null && oauthError !== 'needs_consent');
  const [mode, setMode] = useState<'login' | 'register'>(wantsLogin ? 'login' : 'register');
  const [providers, setProviders] = useState<AuthProviders>({ google: false, apple: false });
  useEffect(() => {
    api.providers().then(setProviders).catch(() => undefined);
  }, [api]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ageGroup, setAgeGroup] = useState<AgeGroup | null>(null);
  const [nickname, setNickname] = useState('');
  const [guardian, setGuardian] = useState(false);
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const child = ageGroup !== null && isUnder13(ageGroup);
  const signUp: SignUp | null = ageGroup ? { ageGroup, guardianConsent: child && guardian, nickname, acceptTerms: accept } : null;
  const ready = mode === 'login' || (signUp !== null && accept && (!child || guardian));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setError(null);
    clearOAuthError();
    setBusy(true);
    try {
      const res = mode === 'login' ? await api.login(email, password) : await api.register(email, password, signUp!, helpLanguage);
      await signIn(res.token, res.account);
      navigate('/');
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
        <button role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}><Sv as="span">{tr("Skapa konto", "Create account")}</Sv></button>
        <button role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}><Sv as="span">{tr("Logga in", "Sign in")}</Sv></button>
      </div>
      {oauthError && <Sv className="error">{oauthErrorText(oauthError, tr)}</Sv>}
      {mode === 'register' && (
        <div className="form">
          <fieldset className="segmented">
            <legend className="sv" dir="auto">{tr("Hur gammal är du?", "How old are you?")}</legend>
            {AGE_GROUPS.map((a) => (
              <label key={a} className={ageGroup === a ? 'active' : ''}>
                <input type="radio" name="age" value={a} checked={ageGroup === a} onChange={() => setAgeGroup(a)} />
                <span dir="auto">{tr(...AGE_CHOICE[a])}</span>
              </label>
            ))}
          </fieldset>
          {child && (
            <div className="notice guardian">
              <Sv>{tr("Under 13 år behövs en vuxen: be en förälder eller annan vårdnadshavare läsa och kryssa i.", "Under 13 you need a grown-up: ask a parent or guardian to read this and tick the box.")}</Sv>
              <Sv as="label" className="check-row">
                <input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} />
                {tr("Jag är barnets vårdnadshavare och samtycker till att barnet har ett konto och att appen sparar barnets framsteg enligt beskrivningen nedan.", "I'm the child's guardian and agree that the child has an account and that the app saves the child's progress as described below.")}
              </Sv>
            </div>
          )}
          <Sv as="label">{tr("Vad ska Pishi kalla dig? (valfritt, smeknamn går bra)", "What should Pishi call you? (optional, a nickname is fine)")}
            <input dir="auto" maxLength={30} autoComplete="nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} />
          </Sv>
          <PrivacySummary />
          <Sv as="label" className="check-row">
            <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
            {tr("Jag har läst hur uppgifterna hanteras och godkänner villkoren.", "I've read how the data is handled and I accept the terms.")}
          </Sv>
        </div>
      )}
      <ProviderButtons enabled={providers} signUp={mode === 'register' ? signUp : null} ready={ready} />
      <form className="form" onSubmit={submit}>
        <Sv as="label">{child ? tr("E-post (din eller vårdnadshavarens)", "Email (yours or your guardian's)") : tr("E-post", "Email")}
          <input type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Sv>
        <Sv as="label">{tr("Lösenord", "Password")} {mode === 'register' && <span className="muted">{tr("(minst 10 tecken)", "(at least 10 characters)")}</span>}
          <input type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 10 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Sv>
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn primary" disabled={busy || !ready} type="submit">
          <Sv as="span">{mode === 'login' ? tr("Logga in", "Sign in") : tr("Skapa konto och börja", "Create account and start")}</Sv>
        </button>
      </form>
      <LanguageSwitch />
    </main>
  );
}

function AccountDashboard() {
  const { api, account, signOut, setHelpLanguage, helpLanguage, alphabet, tr } = useApp();
  const road = useRoad();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<ProgressSummary | undefined>();
  useEffect(() => {
    api.summary(localDate()).then(setSummary).catch(() => undefined);
  }, [api]);
  if (!account) return null;

  return (
    <main className="page">
      <TopBar title={<Label k="parent" />} />
      <Sv as="h2">{tr("Framsteg", "Progress")}</Sv>
      <MyProgress summary={summary} totalLetters={alphabet?.letters.length ?? 32} totalStops={road?.length ?? 35} onStart={() => navigate('/')} />

      <ProfileSettings account={account} />

      <section className="card">
        <Sv as="h3">{tr("Inställningar", "Settings")}</Sv>
        <Sv as="label">{tr("Appens språk (under persiskan)", "App language (under the Persian)")}
          <select value={helpLanguage} onChange={(e) => setHelpLanguage(e.target.value as 'sv' | 'en')}>
            <option value="sv">Svenska</option>
            <option value="en">English</option>
          </select>
        </Sv>
        <Sv className="muted">{tr("Inloggning: ", "Sign-in: ")}{[
          ...account.providers.map((p) => (p === 'google' ? 'Google' : 'Apple')),
          ...(account.has_password ? [tr("e-post och lösenord", "email and password")] : []),
        ].join(', ')}</Sv>
        {account.age_group === '13plus' && <ContentReviewNote />}
      </section>

      <PrivacyControls />

      <button className="btn ghost" onClick={async () => { await signOut(); navigate('/'); }}><Sv as="span">{tr("Logga ut", "Sign out")}</Sv></button>
    </main>
  );
}

/** Namn och åldersgrupp. Att byta till under 13 år kräver vårdnadshavarens samtycke om det saknas. */
function ProfileSettings({ account }: { account: Account }) {
  const { api, tr, setAccount } = useApp();
  const [nickname, setNickname] = useState(account.nickname);
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(account.age_group);
  const [guardian, setGuardian] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needsConsent = isUnder13(ageGroup) && !account.guardian_consent_at;
  const changed = nickname.trim() !== account.nickname || ageGroup !== account.age_group;
  return (
    <section className="card">
      <Sv as="h3">{tr("Om dig", "About you")}</Sv>
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        setMessage(null);
        try {
          setAccount(await api.updateAccount({ nickname, age_group: ageGroup, guardian_consent: needsConsent ? guardian : undefined }));
          setMessage(tr("Sparat.", "Saved."));
        } catch (err) {
          setError(errorText(err, tr));
        }
      }}>
        <Sv as="label">{tr("Namn eller smeknamn", "Name or nickname")}
          <input dir="auto" maxLength={30} value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </Sv>
        <fieldset className="segmented">
          <legend className="sv" dir="auto">{tr("Ålder", "Age")}</legend>
          {AGE_GROUPS.map((a) => (
            <label key={a} className={ageGroup === a ? 'active' : ''}>
              <input type="radio" name="profile-age" value={a} checked={ageGroup === a} onChange={() => setAgeGroup(a)} />
              <span dir="auto">{tr(...AGE_CHOICE[a])}</span>
            </label>
          ))}
        </fieldset>
        {needsConsent && (
          <Sv as="label" className="check-row">
            <input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} required />
            {tr("Jag är barnets vårdnadshavare och samtycker till att barnet har ett konto.", "I'm the child's guardian and agree that the child has an account.")}
          </Sv>
        )}
        {message && <Sv className="ok">{message}</Sv>}
        {error && <Sv className="error">{error}</Sv>}
        <button className="btn" type="submit" disabled={!changed}><Sv as="span">{tr("Spara", "Save")}</Sv></button>
      </form>
    </section>
  );
}

function ContentReviewNote() {
  const { alphabet, words, tr } = useApp();
  const pending = (alphabet?.letters.filter((l) => l.review !== 'ok').length ?? 0) + (words?.words.filter((w) => w.review !== 'ok').length ?? 0);
  if (!pending) return null;
  return <Sv className="notice">{pending} {tr("persiska exempelord och texter väntar fortfarande på granskning av en modersmålstalare.", "Persian example words and texts are still waiting for review by a native speaker.")}</Sv>;
}

/** Framsteg i klartext: några få siffror, inga diagram eller märken. */
export function MyProgress({ summary, totalLetters, totalStops, onStart }: {
  summary?: ProgressSummary; totalLetters: number; totalStops: number; onStart: () => void;
}) {
  const { tr } = useApp();
  const stickers = summary?.tests.filter((t) => t.passed).length ?? 0;
  const remembered = summary?.memory.filter((m) => m.level >= 1).length ?? 0;
  return (
    <article className="card progress-card">
      {!summary ? <Sv className="muted">{tr("Laddar…", "Loading…")}</Sv> : (
        <ul className="plain-stats" dir="ltr">
          <li data-testid="stickers">{tr(`Klistermärken: ${stickers} av ${totalStops}`, `Stickers: ${stickers} of ${totalStops}`)}</li>
          <li data-testid="letters">{tr(`Spårade bokstäver: ${summary.letters_traced.length} av ${totalLetters}`, `Letters traced: ${summary.letters_traced.length} of ${totalLetters}`)}</li>
          <li data-testid="remembered">{tr(`Saker i minnet: ${remembered}`, `Things remembered: ${remembered}`)}</li>
          <li data-testid="streak">{tr(`Dagar i rad: ${summary.streak.current}`, `Days in a row: ${summary.streak.current}`)}</li>
          <li>{tr(`Stjärnor: ${summary.stars}`, `Stars: ${summary.stars}`)}</li>
        </ul>
      )}
      <button className="btn primary small" onClick={onStart}><Sv as="span">{tr("Fortsätt öva", "Keep practising")}</Sv></button>
    </article>
  );
}

function PrivacyControls() {
  const { api, forgetAccount, tr, account } = useApp();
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
            await api.deleteAccount(account?.has_password ? password : undefined);
            forgetAccount();
            navigate('/');
          } catch (err) {
            setError(err instanceof ApiError && err.code === 'reauth'
              ? tr("Av säkerhetsskäl: logga ut, logga in igen och radera sedan kontot inom 15 minuter.", "For safety: sign out, sign in again and then delete the account within 15 minutes.")
              : errorText(err, tr));
          }
        }}>
          <Sv>{tr("Detta raderar kontot, alla framsteg och alla inspelningar permanent. Det går inte att ångra.", "This permanently deletes the account, all progress and all recordings. It can't be undone.")}</Sv>
          {account?.has_password && (
            <Sv as="label">{tr("Bekräfta med lösenord", "Confirm with password")}
              <input type="password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Sv>
          )}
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
