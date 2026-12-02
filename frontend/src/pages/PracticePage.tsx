import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { learningLevel, type ChildSummary, type Letter, type Word } from '../lib/api';
import { readingForm, reviewExercises, type Exercise, type Pools } from '../lib/exercises';
import { markQuestion, roadLesson, roadTest, type RoadContext } from '../lib/road-exercises';
import { currentStop, readableWords, roadProgress, testPass, type Stop } from '../lib/road';
import { useRoad } from '../lib/use-road';
import { recordingSupported, useLocalRecorder } from '../lib/voice';
import { checkSpoken } from '../lib/speech-check';
import { modelState, onModelState, preloadSpeechModel, type ModelState } from '../lib/speech-model';
import { dueItems } from '../lib/path';
import { letterForm, localDate, toPersianDigits } from '../lib/persian';
import { pishiStage } from '../lib/pishi';
import { useSummary } from '../lib/use-summary';
import { useOutfit } from '../lib/wardrobe';
import { splitLetters } from '../lib/build';
import { Label, Stars, TopBar } from '../components/common';
import { TapPishi } from '../components/Pishi';
import { FONT_FAMILY, TraceCanvas } from '../components/TraceCanvas';
import { StopSticker } from './RoadPage';

type Mode = { kind: 'lesson'; stop: Stop; n: number } | { kind: 'test'; stop: Stop } | { kind: 'review' };

/**
 * En lektion (`/road/:stopId/lesson/:n`), ett sluttest (`/road/:stopId/test`) eller
 * repetitionen av blekta klistermärken (`/review`).
 */
export function PracticePage({ seed: firstSeed = Date.now(), test = false }: { seed?: number; test?: boolean }) {
  const { stopId, n } = useParams();
  const { activeChild, alphabet, words, recordings, tr, helpLanguage } = useApp();
  const road = useRoad();
  const [summary, reload] = useSummary();
  const [seed, setSeed] = useState(firstSeed);
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [startStars, setStartStars] = useState(0);
  const [levels, setLevels] = useState<Map<string, number>>(new Map());

  const mode: Mode | null = useMemo(() => {
    if (!road) return null;
    if (!stopId) return { kind: 'review' };
    const stop = road.find((s) => s.id === stopId);
    if (!stop) return null;
    if (test) return { kind: 'test', stop };
    const lesson = Number(n);
    return lesson >= 1 && lesson <= stop.lessons ? { kind: 'lesson', stop, n: lesson } : null;
  }, [road, stopId, n, test]);

  // Frågorna bestäms en gång när innehåll och framsteg har laddats.
  useEffect(() => {
    if (exercises || !road || !mode || !summary || !alphabet || !words || !activeChild) return;
    const reach = mode.kind === 'review' ? currentStop(roadProgress(road, summary)) : mode.stop.index;
    const hasAudio = (item: string) => {
      if (recordings.some((r) => r.item_id === item)) return true;
      const [type, id] = item.split(':');
      if (type === 'word') return Boolean(words.words.find((w) => w.id === id)?.audio);
      return Boolean(alphabet.letters.find((l) => l.id === id)?.audio);
    };
    const young = activeChild.age_band === '6-9';
    const pools: Pools = {
      alphabet, words: words.words,
      // Alfabetet kommer först på vägen, så alla bokstäver kan vara svarsalternativ.
      known: { letters: alphabet.letters, words: readableWords(road, reach, alphabet, words.words) },
      hasAudio, optionCount: young ? 3 : 4, spelling: !young, speaking: recordingSupported(),
    };
    const ctx: RoadContext = { road, alphabet, words: words.words, pools, lang: helpLanguage };
    if (mode.kind === 'lesson') setExercises(roadLesson(ctx, mode.stop, mode.n, seed));
    else if (mode.kind === 'test') setExercises(roadTest(ctx, mode.stop, seed));
    else {
      const level = new Map(summary.memory.map((m) => [m.item_id, m.level]));
      const due = dueItems(summary.memory, localDate());
      const marks = due.filter((i) => i.startsWith('mark:')).map((i, k) => markQuestion(ctx, i.slice(5), seed + k)).filter((e): e is Exercise => Boolean(e));
      const rest = reviewExercises(due.filter((i) => !i.startsWith('mark:')).map((item_id) => ({ item_id, level: level.get(item_id) ?? 0 })), pools, seed);
      setExercises([...rest, ...marks]);
    }
    setStartStars(summary.stars);
    setLevels(new Map(summary.memory.map((m) => [m.item_id, m.level])));
  }, [exercises, road, mode, summary, alphabet, words, activeChild, recordings, seed, helpLanguage]);

  // Taligenkänningen laddas i bakgrunden medan barnet gör de andra frågorna.
  useEffect(() => {
    if (exercises?.some((e) => e.kind === 'word_say')) preloadSpeechModel();
  }, [exercises]);

  const back = mode && mode.kind !== 'review' ? `/road/${mode.stop.id}` : '/';
  const title = !mode || mode.kind === 'review'
    ? <Label k="review_today" />
    : mode.kind === 'test'
      ? <Label k="final_test" />
      : <span className="label"><span className="fa">{tr("Lektion", "Lesson")} {toPersianDigits(mode.n)}</span></span>;

  if (!activeChild) return <main className="page center"><TopBar /><p className="sv">{tr("Välj en profil först.", "Pick a profile first.")}</p></main>;
  if (road && !mode) return <main className="page center"><TopBar back="/road" /><p className="sv">{tr("Lektionen finns inte.", "Lesson not found.")}</p></main>;
  if (!exercises) return <main className="page center"><TopBar back={back} title={title} close />…</main>;

  if (exercises.length === 0) {
    return (
      <main className="page house sticker-page center">
        <TopBar back={back} title={title} close />
        <TapPishi className="practice-pishi" label="Pishi" stage={pishiStage(summary?.streak.longest ?? 0)} joy={2} />
        <p className="sv center-text">
          {tr("Inga blekta klistermärken i dag – Pishi är stolt över dig! Fortsätt på bokstavsvägen.",
            "No faded stickers today – Pishi is proud of you! Carry on along the letter road.")}
        </p>
        <Link className="btn primary big" to="/road"><Label k="road" /></Link>
      </main>
    );
  }

  const retry = () => {
    setExercises(null);
    setSeed((s) => s + 1);
  };

  return (
    <LevelContext.Provider value={levels}>
      <Session
        key={`${seed}:${exercises.map((e) => e.item).join()}`}
        exercises={exercises}
        mode={mode!}
        title={title}
        back={back}
        startStars={startStars}
        reload={reload}
        road={road!}
        onRetry={retry}
      />
    </LevelContext.Provider>
  );
}

/** Lådan för varje sak när passet började (styr om vokaltecken visas). */
const LevelContext = createContext<Map<string, number>>(new Map());

function useReading() {
  const levels = useContext(LevelContext);
  return (w: Word) => readingForm(w, levels.get(`word:${w.id}`) ?? 0);
}

interface Result { right: number; total: number; firstRight: number; wrong: Exercise[] }

/** Pil åt höger: nästa fråga. */
function NextIcon() {
  return <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>;
}

function Session({ exercises, mode, title, back, startStars, reload, road, onRetry }: {
  exercises: Exercise[]; mode: Mode; title: ReactNode; back: string; startStars: number;
  reload: () => Promise<ChildSummary | null>; road: Stop[]; onRetry: () => void;
}) {
  const { record, activeChild, tr } = useApp();
  const [queue, setQueue] = useState(exercises);
  const [pos, setPos] = useState(0);
  const [answered, setAnswered] = useState<boolean | null>(null);
  const [result, setResult] = useState<Result>({ right: 0, total: 0, firstRight: 0, wrong: [] });
  const [retried] = useState(() => new Set<number>());
  const [finished, setFinished] = useState<ChildSummary | null | 'loading'>(null);
  const isTest = mode.kind === 'test';

  const exercise = queue[pos];
  const answer = (correct: boolean, score?: number) => {
    if (answered !== null) return;
    setAnswered(correct);
    // Ett sagt ord sparas som "sagt", en spårad bokstav som spårad; allt annat går till minnet.
    if (exercise.kind === 'word_say') {
      if (correct) void record('word_spoken', exercise.item, 100);
    } else if (exercise.kind === 'letter_trace') {
      void record('letter_traced', exercise.item, score ?? (correct ? 100 : 0));
    } else {
      void record('recall', exercise.item, correct ? 100 : 0);
    }
    const first = pos < exercises.length;
    setResult((r) => ({
      right: r.right + (correct ? 1 : 0),
      total: r.total + 1,
      firstRight: r.firstRight + (correct && first ? 1 : 0),
      wrong: correct || !first ? r.wrong : [...r.wrong, exercise],
    }));
    // I lektioner kommer det barnet svarade fel på tillbaka en gång i slutet. Testet har inga omtag.
    if (!correct && !isTest && !retried.has(pos)) {
      retried.add(queue.length);
      setQueue((q) => [...q, exercise]);
    }
  };
  const next = async () => {
    setAnswered(null);
    if (pos + 1 < queue.length) {
      setPos(pos + 1);
      return;
    }
    setFinished('loading');
    const score = Math.round((100 * result.firstRight) / exercises.length);
    if (mode.kind === 'lesson') await record('lesson_done', `lesson:${mode.stop.id}:${mode.n}`, score);
    if (mode.kind === 'test') await record('test_done', `test:${mode.stop.id}`, score);
    setFinished(await reload());
  };

  if (finished) {
    const summary = finished === 'loading' ? null : finished;
    if (mode.kind === 'test') return <TestFinished stop={mode.stop} road={road} result={result} count={exercises.length} summary={summary} back={back} title={title} onRetry={onRetry} startStars={startStars} />;
    if (mode.kind === 'lesson') return <LessonCelebration stop={mode.stop} n={mode.n} result={result} summary={summary} childId={activeChild?.id} startStars={startStars} />;
    return <Finished words={uniqueWords(queue)} summary={summary} result={result} startStars={startStars} mode={mode} back={back} title={title} childId={activeChild?.id} />;
  }

  return (
    <main className="page house sticker-page practice">
      <TopBar back={back} title={title} close />
      <div className="practice-progress" role="progressbar" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={pos}>
        <span style={{ width: `${(pos / queue.length) * 100}%` }} />
      </div>
      <ExerciseView key={pos} exercise={exercise} answered={answered} onAnswer={answer} />
      <div className="practice-feedback" aria-live="polite">
        {answered === true && <span className="success"><Label k="well_done" faOnly /></span>}
        {answered === false && <span className="oops"><Label k="try_again" faOnly /></span>}
      </div>
      {answered !== null && (
        <button className="btn next-arrow" onClick={() => void next()} autoFocus aria-label={tr("Nästa", "Next")}>
          <NextIcon />
        </button>
      )}
    </main>
  );
}

function uniqueWords(list: Exercise[]): Word[] {
  const out = new Map<string, Word>();
  for (const e of list) if ('word' in e) out.set(e.word.id, e.word);
  return [...out.values()];
}

function Finished({ words, summary, result, startStars, mode, back, title, childId }: {
  words: Word[]; summary: ChildSummary | null; result: Result; startStars: number; mode: Mode; back: string; title: ReactNode; childId?: string;
}) {
  const { tr } = useApp();
  const [outfit] = useOutfit(childId, summary?.stars ?? startStars);
  const gained = summary ? Math.max(0, summary.stars - startStars) : 0;
  const lesson = mode.kind === 'lesson' ? mode : null;
  const nextLesson = lesson && lesson.n < lesson.stop.lessons ? lesson.n + 1 : null;
  return (
    <main className="page house sticker-page center practice-done">
      <TopBar back={back} title={title} close />
      <TapPishi className="practice-pishi" label="Pishi" stage={pishiStage(summary?.streak.longest ?? 0)} joy={2} outfit={outfit} />
      <Label k="all_done" as="h2" />
      <p className="sv center-text">
        {tr(`${result.right} rätt av ${result.total}.`, `${result.right} right out of ${result.total}.`)}{' '}
        {gained > 0 && tr(`Du fick ${gained} ⭐!`, `You earned ${gained} ⭐!`)}
      </p>
      {summary && <p className="center-text"><Stars n={summary.stars} /></p>}
      {words.length > 0 && <FamilyTask words={words.slice(0, 3)} />}
      <div className="row">
        {lesson && nextLesson && (
          <Link className="btn primary" to={`/road/${lesson.stop.id}/lesson/${nextLesson}`}>
            {tr(`Lektion ${nextLesson}`, `Lesson ${nextLesson}`)}
          </Link>
        )}
        {lesson && !nextLesson && <Link className="btn primary" to={`/road/${lesson.stop.id}/test`}><Label k="final_test" /></Link>}
        <Link className="btn" to={back}><Label k="back" /></Link>
      </div>
    </main>
  );
}

/** Hur länge firandet visas innan barnet kommer tillbaka till stoppet. */
export const CELEBRATION_MS = 3800;
const BURST = Array.from({ length: 16 }, (_, i) => i);

/**
 * Efter en lektion: Pishi hoppar och stjärnor sprakar, sedan tillbaka till stoppet där
 * nästa lektion väntar. Barnet kan också trycka på "Fortsätt" direkt.
 */
function LessonCelebration({ stop, n, result, summary, childId, startStars }: {
  stop: Stop; n: number; result: Result; summary: ChildSummary | null; childId?: string; startStars: number;
}) {
  const { tr } = useApp();
  const navigate = useNavigate();
  const [outfit] = useOutfit(childId, summary?.stars ?? startStars);
  const target = `/road/${stop.id}`;
  useEffect(() => {
    const t = window.setTimeout(() => navigate(target, { state: { justDone: n } }), CELEBRATION_MS);
    return () => window.clearTimeout(t);
  }, [navigate, target, n]);
  const last = n >= stop.lessons;
  return (
    <main className="page house sticker-page center celebration" aria-live="polite">
      <div className="burst" aria-hidden="true">
        {BURST.map((i) => <span key={i} className={`spark s${i % 4}`} style={{ ['--a' as string]: `${(360 / BURST.length) * i}deg`, ['--d' as string]: `${110 + (i % 3) * 30}px` }} />)}
      </div>
      <TapPishi className="practice-pishi celebrate-pishi" label="Pishi" stage={pishiStage(summary?.streak.longest ?? 0)} joy={2} outfit={outfit} />
      <h2 className="label celebrate-title"><span className="fa">آفرین!</span></h2>
      <p className="sv center-text">
        {tr(`Lektion ${n} klar! ${result.firstRight} rätt av ${result.firstRight + result.wrong.length}.`, `Lesson ${n} done! ${result.firstRight} right out of ${result.firstRight + result.wrong.length}.`)}{' '}
        {last ? tr("Nu väntar sluttestet.", "The final test is waiting.") : tr(`Lektion ${n + 1} är öppen.`, `Lesson ${n + 1} is open.`)}
      </p>
      <div className="celebrate-timer" aria-hidden="true"><span style={{ animationDuration: `${CELEBRATION_MS}ms` }} /></div>
      <Link className="btn primary big" to={target} state={{ justDone: n }}>{tr("Fortsätt", "Continue")}</Link>
    </main>
  );
}

/** Efter sluttestet: klistermärket (18 rätt eller fler) eller ett nytt försök. */
function TestFinished({ stop, road, result, count, summary, back, title, onRetry, startStars }: {
  stop: Stop; road: Stop[]; result: Result; count: number; summary: ChildSummary | null; back: string; title: ReactNode; onRetry: () => void; startStars: number;
}) {
  const { tr } = useApp();
  // 90 % rätt: 18 av 20 för alfabetet, 9 av 10 för en bokstav.
  const needed = testPass(stop, count);
  const passed = result.firstRight >= needed;
  const next = road[stop.index + 1];
  const gained = summary ? Math.max(0, summary.stars - startStars) : 0;
  return (
    <main className="page house sticker-page center practice-done">
      <TopBar back={back} title={title} close />
      {passed ? (
        <>
          <div className="test-sticker"><StopSticker stop={stop} state="passed" big /></div>
          <h2 className="label"><span className="fa">آفرین!</span></h2>
          <p className="sv center-text">
            {tr(`${result.firstRight} rätt av ${count}. Klistermärket är ditt och sitter nu i albumet.`,
              `${result.firstRight} right out of ${count}. The sticker is yours and is now in your album.`)}
            {gained > 0 && ` ${tr(`Du fick ${gained} ⭐!`, `You earned ${gained} ⭐!`)}`}
          </p>
          <div className="row">
            {next && <Link className="btn primary" to={`/road/${next.id}`}>{tr("Nästa stopp", "Next stop")}</Link>}
            <Link className="btn" to="/path"><Label k="path" /></Link>
          </div>
        </>
      ) : (
        <>
          <div className="test-sticker"><StopSticker stop={stop} state="open" big /></div>
          <p className="sv center-text">
            {tr(`${result.firstRight} rätt av ${count}. Du behöver ${needed} för klistermärket. Titta på de här och försök igen!`,
              `${result.firstRight} right out of ${count}. You need ${needed} for the sticker. Look at these and try again!`)}
          </p>
          <ul className="test-mistakes">
            {result.wrong.map((e, i) => <li key={i} dir="ltr"><MistakeLine exercise={e} /></li>)}
          </ul>
          <div className="row">
            <button className="btn primary" onClick={onRetry}>{tr("Försök igen", "Try again")}</button>
            <Link className="btn" to={back}><Label k="back" /></Link>
          </div>
        </>
      )}
    </main>
  );
}

/** En fråga barnet svarade fel på, med rätt svar. */
function MistakeLine({ exercise: e }: { exercise: Exercise }) {
  const { helpLanguage } = useApp();
  const fa = (t: string) => <span className="fa" style={{ fontFamily: FONT_FAMILY }}>{t}</span>;
  if (e.kind === 'choice') {
    const right = e.options.find((o) => o.id === e.answer);
    return <>{e.prompt.persian ? fa(e.prompt.text) : <span>{e.prompt.text}</span>} → {right?.persian ? fa(right.label) : <span>{right?.label || '♪'}</span>}</>;
  }
  if ('word' in e) return <>{fa(e.word.word)} → <span>{e.word.meaning[helpLanguage]}</span></>;
  return <>{fa(e.letter.char)} → <span>{e.letter.name_translit}</span></>;
}

/** Familjeuppdrag: säg orden för någon hemma (social inlärning). */
function FamilyTask({ words }: { words: Word[] }) {
  const { record, tr } = useApp();
  const [done, setDone] = useState(false);
  const confirm = () => {
    setDone(true);
    for (const w of words) void record('word_spoken', `word:${w.id}`, 100);
  };
  return (
    <section className="family-task" aria-label={tr("Familjeuppdrag", "Family task")}>
      <span className="tape" aria-hidden="true" />
      <p className="sv"><strong>{tr("Familjeuppdrag", "Family task")}</strong></p>
      <p className="sv">{tr("Säg de här orden för någon hemma i dag, och fråga hur de säger dem:", "Say these words to someone at home today, and ask how they say them:")}</p>
      <p className="family-words" style={{ fontFamily: FONT_FAMILY }}>{words.map((w) => w.word).join('   ')}</p>
      {done
        ? <p className="sv success">✓ {tr("Bra! Pishi är stolt.", "Great! Pishi is proud.")}</p>
        : <button className="btn" onClick={confirm}><span className="sv">{tr("Vi har gjort det!", "We did it!")}</span></button>}
    </section>
  );
}

function ExerciseView({ exercise, answered, onAnswer }: { exercise: Exercise; answered: boolean | null; onAnswer: (correct: boolean, score?: number) => void }) {
  if (exercise.kind === 'choice') return <GenericChoiceView exercise={exercise} answered={answered} onAnswer={onAnswer} />;
  if (exercise.kind === 'letter_trace') return <TraceView exercise={exercise} answered={answered} onAnswer={onAnswer} />;
  if (exercise.kind === 'word_say') return <SayView exercise={exercise} answered={answered} onAnswer={onAnswer} />;
  if (exercise.kind === 'word_spell') return <SpellView exercise={exercise} answered={answered} onAnswer={onAnswer} />;
  return <ChoiceView exercise={exercise} answered={answered} onAnswer={onAnswer} />;
}

type ChoiceExercise = Exclude<Exercise, { kind: 'word_spell' | 'word_say' | 'choice' | 'letter_trace' }>;

function usePlayItem() {
  const { play } = useApp();
  return (ex: Exclude<Exercise, { kind: 'choice' }>, slow = false) => {
    if ('word' in ex) return play(ex.item, ex.word.word, ex.word.audio, { slow });
    return play(ex.item, ex.letter.char, ex.letter.audio, { slow });
  };
}

/**
 * Flervalsfråga på bokstavsvägen. Ett ljudalternativ spelas vid första trycket och
 * väljs vid andra, så att barnet hinner lyssna på alla innan det svarar.
 */
function GenericChoiceView({ exercise, answered, onAnswer }: { exercise: Extract<Exercise, { kind: 'choice' }>; answered: boolean | null; onAnswer: (correct: boolean) => void }) {
  const { play, tr } = useApp();
  const [chosen, setChosen] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const prompt = exercise.prompt;
  const played = useRef(false);
  useEffect(() => {
    if (prompt.play && !played.current) {
      played.current = true;
      void play(prompt.play.item, prompt.play.text, prompt.play.audio);
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const sounds = exercise.options.some((o) => o.play && !o.label);

  const choose = (id: string) => {
    if (answered !== null) return;
    const o = exercise.options.find((x) => x.id === id);
    if (o?.play && !o.label && pending !== id) {
      setPending(id);
      void play(o.play.item, o.play.text, o.play.audio);
      return;
    }
    setChosen(id);
    onAnswer(id === exercise.answer);
  };
  const stateOf = (id: string) => {
    if (answered === null) return id === pending ? 'pending' : '';
    if (id === exercise.answer) return 'right';
    return id === chosen ? 'wrong' : 'dim';
  };

  return (
    <section className="exercise" aria-label={tr("Övning", "Exercise")}>
      <Label k={exercise.question} className="question" helpOnly />
      <div className="prompt-picture">
        {prompt.text && (prompt.persian
          ? <span className="prompt-word" style={{ fontFamily: FONT_FAMILY }}>{prompt.text}</span>
          : <span className="prompt-latin" dir="ltr">{prompt.text}</span>)}
        {prompt.play && <ListenButtons small={Boolean(prompt.text)} onPlay={(slow) => void play(prompt.play!.item, prompt.play!.text, prompt.play!.audio, { slow })} />}
      </div>
      <div className={`options options-${exercise.options.length} ${exercise.options.some((o) => o.persian) ? 'options-letters' : 'options-latin'}`}>
        {exercise.options.map((o, i) => (
          <button key={o.id} className={`option ${stateOf(o.id)}`} onClick={() => choose(o.id)} disabled={answered !== null}
            aria-label={o.label || `${tr("Ljud", "Sound")} ${i + 1}`}>
            {o.label
              ? <span className={o.persian ? 'option-letter' : 'option-latin'} style={o.persian ? { fontFamily: FONT_FAMILY } : undefined} dir={o.persian ? undefined : 'ltr'}>{o.label}</span>
              : <span className="option-sound"><SpeakerIcon /></span>}
          </button>
        ))}
      </div>
      {sounds && answered === null && <p className="help center-text">{tr("Tryck för att lyssna, tryck igen för att välja.", "Tap to listen, tap again to choose.")}</p>}
    </section>
  );
}

/** Spåra bokstaven: godkänd spårning räknas som rätt svar. */
function TraceView({ exercise, answered, onAnswer }: { exercise: Extract<Exercise, { kind: 'letter_trace' }>; answered: boolean | null; onAnswer: (correct: boolean, score?: number) => void }) {
  const { activeChild, t, tr } = useApp();
  const [resetKey, setResetKey] = useState(0);
  const [tries, setTries] = useState(0);
  const ageBand = learningLevel(activeChild?.age_band ?? '6-9');
  return (
    <section className="exercise" aria-label={tr("Övning", "Exercise")}>
      <Label k="trace_it" className="question" helpOnly />
      <div className="practice-trace">
        <TraceCanvas
          text={exercise.letter.char}
          ageBand={ageBand}
          resetKey={resetKey}
          label={t('trace_hint').help || t('trace_hint').fa}
          onResult={(r) => {
            if (answered !== null) return;
            // Två försök innan det räknas som fel.
            if (r.passed || tries >= 1) onAnswer(r.passed, r.score);
            else {
              setTries(tries + 1);
              setResetKey((k) => k + 1);
            }
          }}
        />
      </div>
      {tries > 0 && answered === null && <p className="sv notice">{tr("Nästan! Försök en gång till.", "Almost! Try once more.")}</p>}
    </section>
  );
}

/** Lyssna-knapp med sköldpadda för långsam uppspelning. */
function ListenButtons({ onPlay, small = false }: { onPlay: (slow: boolean) => void; small?: boolean }) {
  const { tr } = useApp();
  return (
    <div className="listen-buttons">
      <button className={`prompt-listen${small ? ' small' : ''}`} onClick={() => onPlay(false)} aria-label={tr("Lyssna", "Listen")}>
        <SpeakerIcon />
      </button>
      <button className="prompt-slow" onClick={() => onPlay(true)} aria-label={tr("Lyssna långsamt", "Listen slowly")}>
        <SlowIcon />
      </button>
    </div>
  );
}

function useModelState(): ModelState {
  const [s, setS] = useState(modelState());
  useEffect(() => onModelState(setS), []);
  return s;
}

/**
 * Säg ordet: barnet ser bilden och det skrivna ordet (inget ljud, ingen översättning),
 * säger ordet och får direkt veta om det var rätt. Inspelningen stannar på enheten.
 */
function SayView({ exercise, answered, onAnswer }: { exercise: Extract<Exercise, { kind: 'word_say' }>; answered: boolean | null; onAnswer: (correct: boolean) => void }) {
  const { tr } = useApp();
  const reading = useReading();
  const mic = useLocalRecorder(4);
  const [checking, setChecking] = useState(false);
  const checked = useRef<Blob | null>(null);
  const model = useModelState();

  useEffect(() => {
    if (mic.state !== 'done' || !mic.blob || checked.current === mic.blob || answered !== null) return;
    checked.current = mic.blob;
    setChecking(true);
    void checkSpoken(mic.blob, exercise.word).then((verdict) => {
      setChecking(false);
      // Utan igenkänning på enheten räknas ordet som sagt (inget rätt/fel).
      onAnswer(verdict !== 'wrong');
    });
  }, [mic.state, mic.blob, exercise.word, answered, onAnswer]);

  return (
    <section className="exercise" aria-label={tr("Övning", "Exercise")}>
      <Label k="say_it" className="question" helpOnly />
      <div className="prompt-picture">
        <span className="prompt-word" style={{ fontFamily: FONT_FAMILY }}>{reading(exercise.word)}</span>
      </div>
      {mic.state === 'recording' ? (
        <button className="btn danger big mic recording" onClick={mic.stop} aria-label={tr("Klar", "Done")}><StopIcon /></button>
      ) : (
        <button className="btn big mic" onClick={() => void mic.start()} disabled={answered !== null || checking} aria-label={tr("Spela in", "Record")}>
          <MicIcon />
        </button>
      )}
      {checking && (
        <p className="checking sv" aria-live="polite">
          {model.status === 'loading'
            ? tr(`Pishi lär sig lyssna … ${model.progress} %`, `Pishi is learning to listen … ${model.progress}%`)
            : '…'}
        </p>
      )}
      {mic.state === 'denied' && answered === null && (
        <>
          <p className="sv notice">{tr("Mikrofonen gick inte att använda. Säg ordet högt ändå!", "The microphone could not be used. Say the word out loud anyway!")}</p>
          <button className="btn primary" onClick={() => onAnswer(true)}><span className="sv">{tr("Jag sa det", "I said it")}</span></button>
        </>
      )}
    </section>
  );
}

function ChoiceView({ exercise, answered, onAnswer }: { exercise: ChoiceExercise; answered: boolean | null; onAnswer: (correct: boolean) => void }) {
  const { helpLanguage, tr } = useApp();
  const playItem = usePlayItem();
  const reading = useReading();
  const [chosen, setChosen] = useState<string | null>(null);
  const listen = exercise.kind === 'word_listen' || exercise.kind === 'letter_listen';
  const played = useRef(false);
  useEffect(() => {
    if (listen && !played.current) {
      played.current = true;
      void playItem(exercise);
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (id: string) => {
    if (answered !== null) return;
    setChosen(id);
    const correct = id === targetId(exercise);
    onAnswer(correct);
    // Efter svaret hörs ordet, så att barnet kopplar ihop bild, skrift och ljud.
    if (!listen && exercise.kind.startsWith('word')) void playItem(exercise);
  };
  const stateOf = (id: string) => {
    if (answered === null) return '';
    if (id === targetId(exercise)) return 'right';
    return id === chosen ? 'wrong' : 'dim';
  };

  return (
    <section className="exercise" aria-label={tr("Övning", "Exercise")}>
      <Label k={questionKey(exercise)} className="question" helpOnly />
      <Prompt exercise={exercise} onPlay={(slow) => void playItem(exercise, slow)} />
      <div className={`options options-${exercise.options.length} ${optionStyle(exercise)}`}>
        {exercise.kind.startsWith('word')
          ? (exercise.options as Word[]).map((w) => (
            <button key={w.id} className={`option ${stateOf(w.id)}`} onClick={() => choose(w.id)} disabled={answered !== null}
              aria-label={exercise.kind === 'word_pick' ? w.word : w.meaning[helpLanguage]}>
              {exercise.kind === 'word_pick'
                ? <span className="option-word" style={{ fontFamily: FONT_FAMILY }}>{reading(w)}</span>
                : <span className="option-meaning" dir="ltr">{w.meaning[helpLanguage]}</span>}
            </button>
          ))
          : (exercise.options as Letter[]).map((l) => (
            <button key={l.id} className={`option ${stateOf(l.id)}`} onClick={() => choose(l.id)} disabled={answered !== null} aria-label={l.char}>
              <span className="option-letter" style={{ fontFamily: FONT_FAMILY }}>{l.char}</span>
            </button>
          ))}
      </div>
    </section>
  );
}

function targetId(ex: ChoiceExercise): string {
  return 'word' in ex ? ex.word.id : ex.letter.id;
}

function questionKey(ex: Exercise): string {
  switch (ex.kind) {
    case 'word_listen':
    case 'word_read': return 'what_means';
    case 'word_pick': return 'which_word';
    case 'word_spell': return 'spell_word';
    default: return 'which_letter';
  }
}

function optionStyle(ex: ChoiceExercise): string {
  if (ex.kind === 'word_pick') return 'options-words';
  return ex.kind.startsWith('word') ? 'options-pictures' : 'options-letters';
}

function Prompt({ exercise, onPlay }: { exercise: ChoiceExercise; onPlay: (slow: boolean) => void }) {
  const { helpLanguage, tr } = useApp();
  const reading = useReading();
  switch (exercise.kind) {
    case 'word_listen':
    case 'letter_listen':
      return <ListenButtons onPlay={onPlay} />;
    case 'word_read':
      return <div className="prompt-word" style={{ fontFamily: FONT_FAMILY }}>{reading(exercise.word)}</div>;
    case 'word_pick':
      return (
        <div className="prompt-picture">
          <span className="prompt-meaning" dir="ltr">{exercise.word.meaning[helpLanguage]}</span>
        </div>
      );
    case 'letter_find':
      return (
        <div className="prompt-picture">
          <span className="prompt-word" style={{ fontFamily: FONT_FAMILY }}>{exercise.letter.example.word}</span>
          <span className="help" dir="ltr">{tr("Vilken bokstav finns i ordet?", "Which letter is in the word?")}</span>
        </div>
      );
    case 'letter_form':
      return (
        <div className="prompt-picture">
          <span className="prompt-word" style={{ fontFamily: FONT_FAMILY }}>{letterForm(exercise.letter.char, exercise.letter.joining, exercise.form)}</span>
          <span className="help" dir="ltr">{tr("Samma bokstav, ensam", "The same letter, on its own")}</span>
        </div>
      );
  }
}

/** Stava: tryck på bokstäverna i läsordning. Ett fel tryck räknas som fel svar, men barnet får bygga klart. */
function SpellView({ exercise, answered, onAnswer }: { exercise: Extract<Exercise, { kind: 'word_spell' }>; answered: boolean | null; onAnswer: (correct: boolean) => void }) {
  const { helpLanguage, tr } = useApp();
  const playItem = usePlayItem();
  const target = useMemo(() => splitLetters(exercise.word.word), [exercise]);
  const [used, setUsed] = useState<number[]>([]);
  const [mistake, setMistake] = useState(false);
  const [shake, setShake] = useState<number | null>(null);
  const done = used.length === target.length;

  const tap = (i: number) => {
    if (used.includes(i) || done) return;
    if (exercise.tiles[i] === target[used.length]) {
      const next = [...used, i];
      setUsed(next);
      if (next.length === target.length) {
        onAnswer(!mistake);
        void playItem(exercise);
      }
    } else {
      setMistake(true);
      setShake(i);
      window.setTimeout(() => setShake(null), 400);
    }
  };

  return (
    <section className="exercise" aria-label={tr("Övning", "Exercise")}>
      <Label k="spell_word" className="question" helpOnly />
      <div className="prompt-picture">
        <ListenButtons small onPlay={(slow) => void playItem(exercise, slow)} />
        <span className="prompt-meaning" dir="ltr">{exercise.word.meaning[helpLanguage]}</span>
      </div>
      <div className="build-answer" style={{ fontFamily: FONT_FAMILY }} aria-live="polite">{used.map((i) => exercise.tiles[i]).join('')}</div>
      <div className="build-tiles">
        {exercise.tiles.map((c, i) => (
          <button key={i} className={`build-tile ${used.includes(i) ? 'used' : ''} ${shake === i ? 'shake' : ''}`} style={{ fontFamily: FONT_FAMILY }}
            onClick={() => tap(i)} disabled={used.includes(i) || answered !== null}>
            {c}
          </button>
        ))}
      </div>
    </section>
  );
}

/* Enkla ikoner (inga emojier i övningarna). */
const iconProps = { width: 40, height: 40, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

function SpeakerIcon() {
  return <svg {...iconProps}><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" /><path d="M16 9a4 4 0 0 1 0 6" /><path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" /></svg>;
}

function SlowIcon() {
  return <svg {...iconProps} width={26} height={26}><path d="M3 17h13a4 4 0 0 0 4-4v-1" /><path d="M5 17a6 6 0 0 1 12 0" /><circle cx="20" cy="9" r="1.6" /><path d="M7 17v2M14 17v2" /></svg>;
}

function MicIcon() {
  return <svg {...iconProps} width={34} height={34}><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" /></svg>;
}

function StopIcon() {
  return <svg {...iconProps} width={30} height={30}><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>;
}
