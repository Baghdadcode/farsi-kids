import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Api, type Alphabet, type LearningPath, type Child, type EventKind, type HelpLanguage, type Parent, type Recording, type Sentence, type Story, type UiStrings, type WordList } from './api';
import { availableVoices, chooseSource, playUrl, SLOW_RATE, speak, type AudioSource } from './audio';
import { localDate } from './persian';
import { deviceLanguage, isHelpLanguage } from './language';
import type { OAuthReturn } from './oauth-return';

const TOKEN_KEY = 'farsi.token';
const CHILD_KEY = 'farsi.child';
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
  parent: Parent | null;
  children: Child[];
  activeChild: Child | null;
  alphabet: Alphabet | null;
  words: WordList | null;
  /** Lärstigen (bokstäver i undervisningsordning). */
  path: LearningPath | null;
  ui: UiStrings | null;
  sentences: Sentence[];
  stories: Story[];
  helpLanguage: HelpLanguage;
  contentError: string | null;
  parentUnlocked: boolean;
  /** Felkod efter en misslyckad inloggning med Google/Apple (`cancelled`, `needs_consent`, …). */
  oauthError: string | null;
  clearOAuthError: () => void;
  recordings: Recording[];
  t: (key: string) => { fa: string; help: string };
  /** Väljer texten på gränssnittsspråket: `tr('Hej', 'Hi')`. */
  tr: (sv: string, en: string) => string;
  signIn: (token: string, parent: Parent) => Promise<void>;
  /** Uppdaterar kontot efter en ändring (t.ex. ny PIN). */
  setParent: (parent: Parent) => void;
  signOut: () => Promise<void>;
  forgetAccount: () => void;
  unlockParent: (password: string) => Promise<void>;
  lockParent: () => void;
  selectChild: (id: string | null) => void;
  reloadChildren: () => Promise<Child[]>;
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
  const [parent, setParent] = useState<Parent | null>(null);
  const [childList, setChildList] = useState<Child[]>([]);
  const [activeChildId, setActiveChildId] = useState<string | null>(() => load(CHILD_KEY));
  const [alphabet, setAlphabet] = useState<Alphabet | null>(null);
  const [words, setWords] = useState<WordList | null>(null);
  const [ui, setUi] = useState<UiStrings | null>(null);
  const [path, setPath] = useState<LearningPath | null>(null);
  const [sentences, setSentences] = useState<Sentence[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [contentError, setContentError] = useState<string | null>(null);
  // Den som nyss loggade in med Google/Apple är vuxen och behöver inte låsa upp igen.
  const [parentUnlocked, setParentUnlocked] = useState(Boolean(oauthReturn?.token));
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

  const reloadChildren = useCallback(async () => {
    const list = await api.children();
    setChildList(list);
    return list;
  }, [api]);

  const reloadRecordings = useCallback(async () => {
    setRecordings(await api.recordings());
  }, [api]);

  useEffect(() => {
    if (!token) return;
    api.account()
      .then((p) => {
        setParent(p);
        return Promise.all([reloadChildren(), reloadRecordings()]);
      })
      .catch(() => {
        // Ogiltig eller utgången session.
        store(TOKEN_KEY, null);
        setToken(null);
        setParent(null);
      });
  }, [token, api, reloadChildren, reloadRecordings]);

  const activeChild = childList.find((c) => c.id === activeChildId) ?? null;
  const [localLanguage, setLocalLanguage] = useState<HelpLanguage>(() => {
    const saved = load(LANG_KEY);
    return isHelpLanguage(saved) ? saved : deviceLanguage();
  });
  const helpLanguage: HelpLanguage = parent?.help_language ?? localLanguage;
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

  const signIn = useCallback(async (newToken: string, p: Parent) => {
    store(TOKEN_KEY, newToken);
    setToken(newToken);
    setParent(p);
    setParentUnlocked(true);
  }, []);

  const forgetAccount = useCallback(() => {
    store(TOKEN_KEY, null);
    store(CHILD_KEY, null);
    setToken(null);
    setParent(null);
    setChildList([]);
    setRecordings([]);
    setActiveChildId(null);
    setParentUnlocked(false);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* redan utloggad */
    }
    forgetAccount();
  }, [api, forgetAccount]);

  const unlockParent = useCallback(async (password: string) => {
    await api.verifyPassword(password);
    setParentUnlocked(true);
  }, [api]);

  const selectChild = useCallback((id: string | null) => {
    store(CHILD_KEY, id);
    setActiveChildId(id);
    if (id) setParentUnlocked(false);
  }, []);

  const setHelpLanguage = useCallback(async (l: HelpLanguage) => {
    store(LANG_KEY, l);
    setLocalLanguage(l);
    if (token) setParent(await api.updateAccount(l));
  }, [api, token]);

  const record = useCallback(
    async (kind: EventKind, itemId: string, score?: number) => {
      if (!activeChild) return;
      try {
        await api.recordEvent(activeChild.id, kind, itemId, localDate(), score);
      } catch (e) {
        console.warn('Kunde inte spara framsteg', e);
      }
    },
    [api, activeChild],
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
    api, token, parent, children: childList, activeChild, alphabet, words, path, ui, sentences, stories, helpLanguage, contentError,
    setParent, parentUnlocked, oauthError, clearOAuthError: () => setOAuthError(null), recordings, t, tr, signIn, signOut, forgetAccount, unlockParent,
    lockParent: () => setParentUnlocked(false), selectChild, reloadChildren, reloadRecordings, setHelpLanguage, record, play,
  };
  return <Ctx.Provider value={value}>{kids}</Ctx.Provider>;
}
