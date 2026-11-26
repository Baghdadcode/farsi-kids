import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import type { ChildSummary, Letter, Word } from '../lib/api';
import { lessonExercises, reviewExercises, type Exercise, type Pools } from '../lib/exercises';
import { currentUnitIndex, dueItems, knownUpTo, unitProgress, type UnitPlan } from '../lib/path';
import { letterForm, localDate, toPersianDigits } from '../lib/persian';
import { pishiStage } from '../lib/pishi';
import { useSummary } from '../lib/use-summary';
import { useOutfit } from '../lib/wardrobe';
import { splitLetters } from '../lib/build';
import { Label, Stars, TopBar } from '../components/common';
import { TapPishi } from '../components/Pishi';
import { FONT_FAMILY } from '../components/TraceCanvas';
import { usePlans } from './PathPage';

type Mode = { kind: 'lesson'; unit: UnitPlan } | { kind: 'review' };

/** Lektion för en enhet (`/practice/:unitId`) eller dagens repetition (`/review`). */
export function PracticePage({ seed = Date.now() }: { seed?: number }) {
  const { unitId } = useParams();
  const { activeChild, alphabet, words, recordings, tr } = useApp();
  const plans = usePlans();
  const [summary, reload] = useSummary();
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [startStars, setStartStars] = useState(0);

  const mode: Mode | null = useMemo(() => {
    if (!plans) return null;
    if (!unitId) return { kind: 'review' };
    const unit = plans.find((p) => p.id === unitId);
    return unit ? { kind: 'lesson', unit } : null;
  }, [plans, unitId]);

  // Övningarna bestäms en gång när innehåll och framsteg har laddats.
  useEffect(() => {
    if (exercises || !plans || !mode || !summary || !alphabet || !words || !activeChild) return;
    const progress = unitProgress(plans, summary.memory);
    const reach = mode.kind === 'lesson' ? mode.unit.index : currentUnitIndex(progress);
    const hasAudio = (item: string) => {
      if (recordings.some((r) => r.item_id === item)) return true;
      const [type, id] = item.split(':');
      if (type === 'word') return Boolean(words.words.find((w) => w.id === id)?.audio);
      return Boolean(alphabet.letters.find((l) => l.id === id)?.audio);
    };
    const young = activeChild.age_band === '6-9';
    const pools: Pools = {
      alphabet, words: words.words, known: knownUpTo(plans, reach), hasAudio,
      optionCount: young ? 3 : 4, spelling: !young,
    };
    if (mode.kind === 'lesson') {
      setExercises(lessonExercises(mode.unit.items, pools, seed));
    } else {
      const level = new Map(summary.memory.map((m) => [m.item_id, m.level]));
      const due = dueItems(summary.memory, localDate()).map((item_id) => ({ item_id, level: level.get(item_id) ?? 0 }));
      setExercises(reviewExercises(due, pools, seed));
    }
    setStartStars(summary.stars);
  }, [exercises, plans, mode, summary, alphabet, words, activeChild, recordings, seed]);

  const back = mode?.kind === 'lesson' ? `/path/${mode.unit.id}` : '/';
  const title = mode?.kind === 'lesson'
    ? <span className="label"><span className="fa">{tr("Lektion", "Lesson")} {toPersianDigits(mode.unit.index + 1)}</span></span>
    : <Label k="review_today" />;

  if (!activeChild) return <main className="page center"><TopBar /><p className="sv">{tr("Välj en profil först.", "Pick a profile first.")}</p></main>;
  if (plans && !mode) return <main className="page center"><TopBar back="/path" /><p className="sv">{tr("Lektionen finns inte.", "Lesson not found.")}</p></main>;
  if (!exercises) return <main className="page center"><TopBar back={back} title={title} />…</main>;

  if (exercises.length === 0) {
    return (
      <main className="page house sticker-page center">
        <TopBar back={back} title={title} />
        <TapPishi className="practice-pishi" label="Pishi" stage={pishiStage(summary?.streak.longest ?? 0)} joy={2} />
        <p className="sv center-text">
          {tr("Inget att repetera i dag – Pishi är stolt över dig! Fortsätt på stigen och lär dig något nytt.",
            "Nothing to review today – Pishi is proud of you! Carry on along the path and learn something new.")}
        </p>
        <Link className="btn primary big" to="/path"><Label k="path" /></Link>
      </main>
    );
  }

  return (
    <Session
      key={exercises.map((e) => e.item).join()}
      exercises={exercises}
      mode={mode!}
      title={title}
      back={back}
      startStars={startStars}
      reload={reload}
      plans={plans!}
    />
  );
}

interface Result { right: number; total: number }

function Session({ exercises, mode, title, back, startStars, reload, plans }: {
  exercises: Exercise[]; mode: Mode; title: ReactNode; back: string; startStars: number;
  reload: () => Promise<ChildSummary | null>; plans: UnitPlan[];
}) {
  const { record, activeChild } = useApp();
  const [queue, setQueue] = useState(exercises);
  const [pos, setPos] = useState(0);
  const [answered, setAnswered] = useState<boolean | null>(null);
  const [result, setResult] = useState<Result>({ right: 0, total: 0 });
  const [retried] = useState(() => new Set<number>());
  const [finished, setFinished] = useState<ChildSummary | null | 'loading'>(null);

  const exercise = queue[pos];
  const answer = (correct: boolean) => {
    if (answered !== null) return;
    setAnswered(correct);
    void record('recall', exercise.item, correct ? 100 : 0);
    setResult((r) => ({ right: r.right + (correct ? 1 : 0), total: r.total + 1 }));
    // Det barnet svarade fel på kommer tillbaka en gång i slutet av passet.
    if (!correct && !retried.has(pos)) {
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
    setFinished(await reload());
  };

  if (finished) {
    return <Finished summary={finished === 'loading' ? null : finished} result={result} startStars={startStars} mode={mode} plans={plans} back={back} title={title} childId={activeChild?.id} />;
  }

  return (
    <main className="page house sticker-page practice">
      <TopBar back={back} title={title} />
      <div className="practice-progress" role="progressbar" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={pos}>
        <span style={{ width: `${(pos / queue.length) * 100}%` }} />
      </div>
      <ExerciseView key={pos} exercise={exercise} answered={answered} onAnswer={answer} />
      <div className="practice-feedback" aria-live="polite">
        {answered === true && <span className="success"><span className="confetti" aria-hidden="true">🎉</span><Label k="well_done" /></span>}
        {answered === false && <span className="oops"><Label k="try_again" /></span>}
      </div>
      {answered !== null && (
        <button className="btn primary big" onClick={() => void next()} autoFocus>
          <Label k="next" />
        </button>
      )}
    </main>
  );
}

function Finished({ summary, result, startStars, mode, plans, back, title, childId }: {
  summary: ChildSummary | null; result: Result; startStars: number; mode: Mode; plans: UnitPlan[]; back: string; title: ReactNode; childId?: string;
}) {
  const { tr } = useApp();
  const [outfit] = useOutfit(childId, summary?.stars ?? startStars);
  const gained = summary ? Math.max(0, summary.stars - startStars) : 0;
  let unlocked: UnitPlan | null = null;
  if (summary && mode.kind === 'lesson') {
    const progress = unitProgress(plans, summary.memory);
    const i = mode.unit.index;
    if ((progress[i].state === 'done' || progress[i].state === 'mastered') && plans[i + 1]) unlocked = plans[i + 1];
  }
  return (
    <main className="page house sticker-page center practice-done">
      <TopBar back={back} title={title} />
      <TapPishi className="practice-pishi" label="Pishi" stage={pishiStage(summary?.streak.longest ?? 0)} joy={2} outfit={outfit} />
      <Label k="all_done" as="h2" />
      <p className="sv center-text">
        {tr(`${result.right} rätt av ${result.total}.`, `${result.right} right out of ${result.total}.`)}{' '}
        {gained > 0 && tr(`Du fick ${gained} ⭐!`, `You earned ${gained} ⭐!`)}
      </p>
      {summary && <p className="center-text"><Stars n={summary.stars} /></p>}
      {unlocked && (
        <p className="notice sv center-text">
          🎉 {tr(`Lektion ${unlocked.index + 1} är öppen: ${unlocked.letters.map((l) => l.char).join(' ')}`, `Lesson ${unlocked.index + 1} is open: ${unlocked.letters.map((l) => l.char).join(' ')}`)}
        </p>
      )}
      <p className="sv muted center-text">
        {tr("Pishi frågar om det här igen om några dagar, precis innan du hinner glömma.", "Pishi will ask about these again in a few days, just before you would forget.")}
      </p>
      <div className="row">
        <Link className="btn primary" to="/path"><Label k="path" /></Link>
        <Link className="btn" to="/"><Label k="back" /></Link>
      </div>
    </main>
  );
}

function ExerciseView({ exercise, answered, onAnswer }: { exercise: Exercise; answered: boolean | null; onAnswer: (correct: boolean) => void }) {
  if (exercise.kind === 'word_spell') return <SpellView exercise={exercise} answered={answered} onAnswer={onAnswer} />;
  return <ChoiceView exercise={exercise} answered={answered} onAnswer={onAnswer} />;
}

type ChoiceExercise = Exclude<Exercise, { kind: 'word_spell' }>;

function usePlayItem() {
  const { play } = useApp();
  return (ex: Exercise) => {
    if ('word' in ex) return play(ex.item, ex.word.word, ex.word.audio);
    return play(ex.item, ex.letter.char, ex.letter.audio);
  };
}

function ChoiceView({ exercise, answered, onAnswer }: { exercise: ChoiceExercise; answered: boolean | null; onAnswer: (correct: boolean) => void }) {
  const { helpLanguage, tr } = useApp();
  const playItem = usePlayItem();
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
      <Label k={questionKey(exercise)} className="question" />
      <Prompt exercise={exercise} onPlay={() => void playItem(exercise)} />
      <div className={`options options-${exercise.options.length} ${optionStyle(exercise)}`}>
        {exercise.kind.startsWith('word')
          ? (exercise.options as Word[]).map((w) => (
            <button key={w.id} className={`option ${stateOf(w.id)}`} onClick={() => choose(w.id)} disabled={answered !== null}
              aria-label={exercise.kind === 'word_pick' ? w.word : `${w.emoji} ${w.meaning[helpLanguage]}`}>
              {exercise.kind === 'word_pick'
                ? <span className="option-word" style={{ fontFamily: FONT_FAMILY }}>{w.word}</span>
                : <><span className="option-emoji" aria-hidden="true">{w.emoji}</span><span className="help" dir="ltr">{w.meaning[helpLanguage]}</span></>}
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
    case 'word_read': return 'which_picture';
    case 'word_pick': return 'which_word';
    case 'word_spell': return 'spell_word';
    default: return 'which_letter';
  }
}

function optionStyle(ex: ChoiceExercise): string {
  if (ex.kind === 'word_pick') return 'options-words';
  return ex.kind.startsWith('word') ? 'options-pictures' : 'options-letters';
}

function Prompt({ exercise, onPlay }: { exercise: ChoiceExercise; onPlay: () => void }) {
  const { helpLanguage, tr } = useApp();
  switch (exercise.kind) {
    case 'word_listen':
    case 'letter_listen':
      return (
        <button className="prompt-listen" onClick={onPlay} aria-label={tr("Lyssna igen", "Listen again")}>
          <span aria-hidden="true">🔊</span>
        </button>
      );
    case 'word_read':
      return <div className="prompt-word" style={{ fontFamily: FONT_FAMILY }}>{exercise.word.word}</div>;
    case 'word_pick':
      return (
        <div className="prompt-picture">
          <span className="prompt-emoji" aria-hidden="true">{exercise.word.emoji}</span>
          <span className="help" dir="ltr">{exercise.word.meaning[helpLanguage]}</span>
        </div>
      );
    case 'letter_find':
      return (
        <div className="prompt-picture">
          <span className="prompt-emoji" aria-hidden="true">{exercise.letter.example.emoji}</span>
          <span className="prompt-word small" style={{ fontFamily: FONT_FAMILY }}>{exercise.letter.example.word}</span>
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
      <Label k="spell_word" className="question" />
      <div className="prompt-picture">
        <button className="prompt-listen small" onClick={() => void playItem(exercise)} aria-label={tr("Lyssna", "Listen")}><span aria-hidden="true">🔊</span></button>
        <span className="prompt-emoji" aria-hidden="true">{exercise.word.emoji}</span>
        <span className="help" dir="ltr">{exercise.word.meaning[helpLanguage]}</span>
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
