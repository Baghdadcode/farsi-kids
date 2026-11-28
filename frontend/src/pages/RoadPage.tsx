import { Link, useLocation, useParams } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { alphabetGroup, currentStop, latinOf, lessonOpen, roadProgress, testOpen, testPass, type Stop, type StopProgress } from '../lib/road';
import { useRoad } from '../lib/use-road';
import { useSummary } from '../lib/use-summary';
import { toPersianDigits } from '../lib/persian';
import { Label, TopBar } from '../components/common';
import { FONT_FAMILY } from '../components/TraceCanvas';

export const STICKER_COLORS = ['c-teal', 'c-coral', 'c-purple', 'c-yellow', 'c-blue'];

/** Det som står på klistermärket: bokstaven, eller vokaltecknet på en tatweel (ـَ). */
export function stopGlyph(stop: Stop): string {
  if (stop.kind === 'mark') return `ـ${stop.mark.char}`;
  return stop.kind === 'letter' ? stop.letter.char : stop.letters[0].char;
}

export function stopName(stop: Stop): string {
  if (stop.kind === 'alphabet') return 'alefbâ';
  return stop.kind === 'letter' ? stop.letter.name_translit : stop.mark.id;
}

export function StopSticker({ stop, state, big = false, current = false }: { stop: Stop; state: 'locked' | 'open' | 'passed'; big?: boolean; current?: boolean }) {
  const color = state === 'passed' ? STICKER_COLORS[stop.index % STICKER_COLORS.length] : '';
  return (
    <span className={`stop-sticker ${state} ${color}${big ? ' big' : ''}${current ? ' current' : ''}`} aria-hidden="true">
      <span style={{ fontFamily: FONT_FAMILY }}>{stopGlyph(stop)}</span>
    </span>
  );
}

function stateText(p: StopProgress, tr: (sv: string, en: string) => string): string {
  if (p.state === 'locked') return tr("Låst", "Locked");
  if (p.state === 'passed') return tr("Klistermärket är ditt", "Sticker collected");
  return tr("Öppen", "Open");
}

/** Bokstavsvägen: alla stopp i ordning, grupperade efter steg. */
export function RoadPage() {
  const { tr } = useApp();
  const road = useRoad();
  const [summary] = useSummary();
  if (!road) return <main className="page center">…</main>;
  const progress = roadProgress(road, summary);
  const current = currentStop(progress);
  const collected = progress.filter((p) => p.state === 'passed').length;

  return (
    <main className="page house sticker-page road">
      <TopBar title={<Label k="road" />} />
      <p className="sv muted center-text">
        {tr(`Först hela alfabetet, sedan en bokstav i taget. Klara lektionerna och sluttestet så får du klistermärket. ${collected} av ${road.length} klistermärken.`,
          `First the whole alphabet, then one letter at a time. Finish the lessons and the final test to win the sticker. ${collected} of ${road.length} stickers.`)}
      </p>
      <ol className="road-list" aria-label={tr("Stopp", "Stops")}>
        {road.map((stop, i) => {
          const p = progress[i];
          const label = `${tr("Stopp", "Stop")} ${i + 1}: ${stopName(stop)}. ${stateText(p, tr)}`;
          const sticker = <StopSticker stop={stop} state={p.state} current={i === current} />;
          return (
              <li key={stop.id} className={`road-stop pos-${i % 4}`}>
                {p.state === 'locked'
                  ? <span className="road-token" role="img" aria-label={label}>{sticker}</span>
                  : <Link className="road-token" to={`/road/${stop.id}`} aria-label={label}>{sticker}</Link>}
                {i === current && <span className="road-here sv">{tr("Du är här", "You are here")}</span>}
              </li>
          );
        })}
      </ol>
    </main>
  );
}

/** Ett stopp: dess lektioner och sluttestet. */
export function StopPage() {
  const { stopId } = useParams();
  const location = useLocation();
  const { tr, helpLanguage } = useApp();
  const road = useRoad();
  const [summary] = useSummary();
  if (!road) return <main className="page center">…</main>;
  const stop = road.find((s) => s.id === stopId);
  if (!stop) return <main className="page center"><TopBar back="/road" /><p className="sv">{tr("Stoppet finns inte.", "Stop not found.")}</p></main>;
  const p = roadProgress(road, summary)[stop.index];
  const latin = stop.kind === 'letter' ? latinOf(stop.id, helpLanguage) : stop.kind === 'mark' ? stop.mark.latin : null;
  const best = p.best === null ? null : Math.round((p.best * stop.testLength) / 100);
  // Nästa lektion att göra lyser, och den barnet just klarat får en liten bock-animation.
  const nextLesson = p.state === 'locked' ? null : Array.from({ length: stop.lessons }, (_, k) => k + 1).find((n) => !p.lessonsDone.has(n)) ?? null;
  const justDone = (location.state as { justDone?: number } | null)?.justDone;
  const testIsNext = nextLesson === null && p.state === 'open' && testOpen(stop, p);

  return (
    <main className="page house sticker-page stop-page">
      <TopBar back="/road" title={<span className="label"><span className="fa">{tr("Stopp", "Stop")} {toPersianDigits(stop.index + 1)}</span></span>} />
      <div className="stop-hero">
        <StopSticker stop={stop} state={p.state} big />
        <p className="stop-name" dir="ltr">
          <strong>{stopName(stop)}</strong>
          {latin && <span className="muted"> · {latin}</span>}
        </p>
        {stop.kind === 'alphabet' && <p className="sv muted center-text">{tr("Hela alfabetet: fyra nya bokstäver i varje lektion.", "The whole alphabet: four new letters in each lesson.")}</p>}
        {stop.kind === 'letter' && p.state !== 'locked' && (
          <Link className="btn" to={`/letters/${stop.id}`}>{tr("Spåra bokstaven", "Trace the letter")}</Link>
        )}
      </div>
      {p.state === 'locked' && <p className="sv notice">{tr("Det här stoppet öppnas när du fått klistermärket före.", "This stop opens when you have won the sticker before it.")}</p>}
      <ol className="lesson-list" aria-label={tr("Lektioner", "Lessons")}>
        {Array.from({ length: stop.lessons }, (_, k) => k + 1).map((n) => {
          const done = p.lessonsDone.has(n);
          const isNext = n === nextLesson;
          const open = lessonOpen(p, n);
          const text = `${tr("Lektion", "Lesson")} ${n}`;
          const mark = done ? '✓' : open ? '' : '';
          return (
            <li key={n}>
              {open
                ? <Link className={`lesson-card${done ? ' done' : ''}${isNext ? ' next' : ''}${n === justDone ? ' just-done' : ''}`} to={`/road/${stop.id}/lesson/${n}`} aria-label={`${text}${done ? `: ${tr("klar", "done")}` : ''}`}>
                    <span className="lesson-num">{toPersianDigits(n)}</span><span className="sv">{text}</span><GroupLetters stop={stop} n={n} /><span className="lesson-mark" aria-hidden="true">{mark}</span>
                  </Link>
                : <span className="lesson-card locked" aria-label={`${text}: ${tr("låst", "locked")}`}>
                    <span className="lesson-num">{toPersianDigits(n)}</span><span className="sv">{text}</span><GroupLetters stop={stop} n={n} /><LockIcon />
                  </span>}
            </li>
          );
        })}
      </ol>
      <section className={`test-card${testOpen(stop, p) ? '' : ' locked'}`} aria-label={tr("Sluttest", "Final test")}>
        <Label k="final_test" />
        <p className="sv">
          {tr(`${stop.testLength} frågor. ${testPass(stop)} rätt ger klistermärket.`, `${stop.testLength} questions. ${testPass(stop)} right wins the sticker.`)}
          {best !== null && ` ${tr(`Bästa: ${best} av ${stop.testLength}.`, `Best: ${best} of ${stop.testLength}.`)}`}
        </p>
        {testOpen(stop, p)
          ? <Link className={`btn primary big${testIsNext ? ' pulse' : ''}`} to={`/road/${stop.id}/test`}>{p.state === 'passed' ? tr("Gör testet igen", "Take the test again") : tr("Börja testet", "Start the test")}</Link>
          : <p className="sv muted">{tr("Öppnas när alla lektioner är klara.", "Opens when all the lessons are done.")}</p>}
      </section>
    </main>
  );
}

/** I alfabetsstoppet visar varje lektion sina fyra bokstäver. */
function GroupLetters({ stop, n }: { stop: Stop; n: number }) {
  if (stop.kind !== 'alphabet') return null;
  return <span className="lesson-letters" style={{ fontFamily: FONT_FAMILY }} aria-hidden="true">{alphabetGroup(stop, n).map((l) => l.char).join(' ')}</span>;
}

function LockIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
}
