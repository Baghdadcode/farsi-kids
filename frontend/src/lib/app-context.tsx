import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Api, type Account, type Alphabet, type LearningPath, type EventKind, type HelpLanguage, type Recording, type Sentence, type Story, type UiStrings, type WordList } from './api';
import { availableVoices, chooseSource, playUrl, SLOW_RATE, speak, type AudioSource } from './audio';
import { localDate } from './persian';
import { deviceLanguage, isHelpLanguage } from './language';
import type { OAuthReturn } from './oauth-return';

const TOKEN_KEY = 'farsi.token';
/** Språkval innan någon loggat in (annars sparas det på kontot). */
const LANG_KEY = 'farsi.lang';

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* privat läge: ignorera */
  }
}

export interface AppContextValue {
  api: Api;
  token: string | null;
  /** Den inloggade, som också är den som lär sig (ett konto per person). */
  account: Account | null;
  alphabet: Alphabet | null;
  words: WordList | null;
  /** Lärstigen (bokstäver i undervisningsordning). */
  path: LearningPath | null;
  ui: UiStrings | null;
  sentences: Sentence[];
  stories: Story[];
  helpLanguage: HelpLanguage;
  contentError: string | null;
  /** Personen kom nyss tillbaka från Google/Apple; appen går då direkt till övningarna. */
  freshOAuthSignIn: boolean;
  clearFreshOAuthSignIn: () => void;
  /** Felkod efter en misslyckad inloggning med Google/Apple (`cancelled`, `needs_consent`, …). */
  oauthError: string | null;
  clearOAuthError: () => void;
  recordings: Recording[];
  t: (key: string) => { fa: string; help: string };
  /** Väljer texten på gränssnittsspråket: `tr('Hej', 'Hi')`. */
  tr: (sv: string, en: string) => string;
  signIn: (token: string, account: Account) => Promise<void>;
  /** Uppdaterar kontot efter en ändring (t.ex. nytt namn). */
  setAccount: (account: Account) => void;
  signOut: () => Promise<void>;
  forgetAccount: () => void;
  reloadRecordings: () => Promise<void>;
  setHelpLanguage: (l: HelpLanguage) => Promise<void>;
  record: (kind: EventKind, itemId: string, score?: number) => Promise<void>;
  /** Spelar ett ord eller en bokstav; `slow` spelar långsammare. */
  play: (itemId: string, text: string, contentAudio: string | null, opts?: { slow?: boolean }) => Promise<AudioSource>;
}

const Ctx = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp utanför AppProvider');
  return v;
}

const DEFAULT_API = new Api();

export function AppProvider({ children: kids, api: baseApi = DEFAULT_API, oauthReturn }: { children: ReactNode; api?: Api; oauthReturn?: OAuthReturn }) {
  const [token, setToken] = useState<string | null>(() => {
    if (oauthReturn?.token) store(TOKEN_KEY, oauthReturn.token);
    return oauthReturn?.token ?? load(TOKEN_KEY);
  });
  const [oauthError, setOAuthError] = useState<string | null>(oauthReturn?.error ?? null);
  const [account, setAccount] = useState<Account | null>(null);
  const [alphabet, setAlphabet] = useState<Alphabet | null>(null);
  const [words, setWords] = useState<WordList | null>(null);
  const [ui, setUi] = useState<UiStrings | null>(null);
  const [path, setPath] = useState<LearningPath | null>(null);
  const [sentences, setSentences] = useState<Sentence[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [contentError, setContentError] = useState<string | null>(null);
  const [freshOAuthSignIn, setFreshOAuthSignIn] = useState(Boolean(oauthReturn?.token));
  const clearFreshOAuthSignIn = useCallback(() => setFreshOAuthSignIn(false), []);
  const [recordings, setRecordings] = useState<Recording[]>([]);

  const api = useMemo(() => baseApi.withToken(token), [baseApi, token]);
  const lang = 'fa-IR';

  useEffect(() => {
    Promise.all([api.alphabet(lang), api.words(lang), api.ui()])
      .then(([a, w, u]) => {
        setAlphabet(a);
        setWords(w);
        setUi(u);
      })
      .catch((e) => setContentError(String(e?.message ?? e)));
    // Meningar och sagor är valfria: saknas de visas en "kommer snart"-sida.
    api.sentences(lang).then((s) => setSentences(s.sentences)).catch(() => setSentences([]));
    api.stories(lang).then((s) => setStories(s.stories)).catch(() => setStories([]));
    api.path(lang).then(setPath).catch(() => setPath(null));
    // Innehållet är publikt och oberoende av inloggning, så det laddas bara en gång.
  }, [baseApi]); // eslint-disable-line react-hooks/exhaustive-deps

  const reloadRecordings = useCallback(async () => {
    setRecordings(await api.recordings());
  }, [api]);

  useEffect(() => {
    if (!token) return;
    api.account()
      .then((a) => {
        setAccount(a);
        return reloadRecordings();
      })
      .catch(() => {
        // Ogiltig eller utgången session.
        store(TOKEN_KEY, null);
        setToken(null);
        setAccount(null);
      });
  }, [token, api, reloadRecordings]);

  const [localLanguage, setLocalLanguage] = useState<HelpLanguage>(() => {
    const saved = load(LANG_KEY);
    return isHelpLanguage(saved) ? saved : deviceLanguage();
  });
  const helpLanguage: HelpLanguage = account?.help_language ?? localLanguage;
  const tr = useCallback((sv: string, en: string) => (helpLanguage === 'sv' ? sv : en), [helpLanguage]);

  useEffect(() => {
    document.documentElement.dataset.helpLanguage = helpLanguage;
  }, [helpLanguage]);

  const t = useCallback(
    (key: string) => {
      const s = ui?.strings[key];
      return { fa: s?.fa ?? key, help: s?.[helpLanguage] ?? '' };
    },
    [ui, helpLanguage],
  );

  const signIn = useCallback(async (newToken: string, a: Account) => {
    store(TOKEN_KEY, newToken);
    setToken(newToken);
    setAccount(a);
  }, []);

  const forgetAccount = useCallback(() => {
    store(TOKEN_KEY, null);
    setToken(null);
    setAccount(null);
    setRecordings([]);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* redan utloggad */
    }
    forgetAccount();
  }, [api, forgetAccount]);

  const setHelpLanguage = useCallback(async (l: HelpLanguage) => {
    store(LANG_KEY, l);
    setLocalLanguage(l);
    if (token) setAccount(await api.updateAccount({ help_language: l }));
  }, [api, token]);

  const record = useCallback(
    async (kind: EventKind, itemId: string, score?: number) => {
      if (!account) return;
      try {
        await api.recordEvent(kind, itemId, localDate(), score);
      } catch (e) {
        console.warn('Kunde inte spara framsteg', e);
      }
    },
    [api, account],
  );

  const play = useCallback(
    async (itemId: string, text: string, contentAudio: string | null, opts?: { slow?: boolean }): Promise<AudioSource> => {
      const rate = opts?.slow ? SLOW_RATE : 1;
      const source = chooseSource({
        recordings: recordings.filter((r) => r.item_id === itemId),
        contentAudioUrl: contentAudio ? api.contentAudioUrl(lang, contentAudio) : null,
        text,
        voices: availableVoices(),
      });
      try {
        if (source.kind === 'recording') {
          const blob = await api.recordingBlob(source.recordingId);
          const url = URL.createObjectURL(blob);
          await playUrl(url, rate);
        } else if (source.kind === 'content') {
          await playUrl(source.url, rate);
        } else if (source.kind === 'tts') {
          speak(source.text, source.voiceName, opts?.slow ? 0.55 : 0.8);
        }
      } catch (e) {
        console.warn('Uppspelning misslyckades', e);
      }
      return source;
    },
    [api, recordings],
  );

  const value: AppContextValue = {
    api, token, account, alphabet, words, path, ui, sentences, stories, helpLanguage, contentError,
    setAccount, freshOAuthSignIn, clearFreshOAuthSignIn, oauthError, clearOAuthError: () => setOAuthError(null),
    recordings, t, tr, signIn, signOut, forgetAccount, reloadRecordings, setHelpLanguage, record, play,
  };
  return <Ctx.Provider value={value}>{kids}</Ctx.Provider>;
}
