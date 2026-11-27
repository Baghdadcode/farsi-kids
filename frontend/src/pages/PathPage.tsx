import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { readingForm } from '../lib/exercises';
import { useApp } from '../lib/app-context';
import { currentUnitIndex, planPath, unitProgress, type UnitPlan, type UnitProgress } from '../lib/path';
import { useSummary } from '../lib/use-summary';
import { toPersianDigits } from '../lib/persian';
import { Label, Stars, TopBar } from '../components/common';
import { StickerLink } from '../components/StickerLink';
import { FONT_FAMILY } from '../components/TraceCanvas';

const COLORS = ['c-teal', 'c-coral', 'c-purple', 'c-yellow', 'c-blue'];

/** Lärstigen med enheter (bokstäver och ord som går att läsa med dem). */
export function usePlans(): UnitPlan[] | null {
  const { path, alphabet, words } = useApp();
  return useMemo(() => (path && alphabet && words ? planPath(path, alphabet, words.words) : null), [path, alphabet, words]);
}

export function PathPage() {
  const { tr } = useApp();
  const plans = usePlans();
  const [summary] = useSummary();
  if (!plans) return <main className="page center">…</main>;
  const progress = unitProgress(plans, summary?.memory ?? []);
  const current = currentUnitIndex(progress);

  return (
    <main className="page house sticker-page">
      <TopBar title={<Label k="path" />} />
      <p className="sv muted center-text">
        {tr("Varje lektion lär dig några nya bokstäver och ord du kan läsa med dem. Nästa lektion öppnas när du kan allt i den förra.",
          "Each lesson teaches a few new letters and the words you can read with them. The next lesson opens when you know everything in the one before.")}
      </p>
      <ol className="path-list" aria-label={tr("Lektioner", "Lessons")}>
        {plans.map((p, i) => (
          <li key={p.id} className={`path-stop ${i % 2 ? 'right' : 'left'}`}>
            <UnitSticker plan={p} progress={progress[i]} current={i === current} />
          </li>
        ))}
      </ol>
      {summary && <p className="center-text"><Stars n={summary.stars} /></p>}
    </main>
  );
}

function UnitSticker({ plan, progress, current }: { plan: UnitPlan; progress: UnitProgress; current: boolean }) {
  const { tr } = useApp();
  const letters = plan.letters.map((l) => l.char).join(' ');
  const label = `${tr("Lektion", "Lesson")} ${plan.index + 1}: ${letters}. ${stateLabel(progress, tr)}`;
  const body = (
    <>
      <span className="tape" aria-hidden="true" />
      <span className="unit-num" aria-hidden="true">{toPersianDigits(plan.index + 1)}</span>
      <span className="unit-letters" style={{ fontFamily: FONT_FAMILY }} aria-hidden="true">{letters}</span>
      {progress.state !== 'locked' && (
        <span className="unit-meta" aria-hidden="true">
          {progress.state === 'mastered' ? '✓✓' : progress.state === 'done' ? '✓' : `${toPersianDigits(progress.remembered)}/${toPersianDigits(progress.total)}`}
        </span>
      )}
    </>
  );
  const cls = `unit-sticker ${COLORS[plan.index % COLORS.length]} state-${progress.state}${current ? ' current' : ''}`;
  if (progress.state === 'locked') {
    return <span className={cls} aria-label={label} role="img">{body}</span>;
  }
  return <StickerLink to={`/path/${plan.id}`} className={cls} aria-label={label}>{body}</StickerLink>;
}

function stateLabel(p: UnitProgress, tr: (sv: string, en: string) => string): string {
  switch (p.state) {
    case 'locked': return tr("Låst", "Locked");
    case 'mastered': return tr("Allt sitter", "All mastered");
    case 'done': return tr("Klar", "Done");
    default: return tr(`${p.remembered} av ${p.total} kan du`, `You know ${p.remembered} of ${p.total}`);
  }
}

/** En enhet: de nya bokstäverna (tryck för att spåra) och orden, och knappen till lektionen. */
export function UnitPage() {
  const { id } = useParams();
  const { tr, helpLanguage } = useApp();
  const plans = usePlans();
  const [summary] = useSummary();
  if (!plans) return <main className="page center">…</main>;
  const index = plans.findIndex((p) => p.id === id);
  const plan = plans[index];
  if (!plan) return <main className="page center"><TopBar back="/path" /><p className="sv">{tr("Lektionen finns inte.", "Lesson not found.")}</p></main>;
  const progress = unitProgress(plans, summary?.memory ?? [])[index];
  const level = new Map((summary?.memory ?? []).map((m) => [m.item_id, m.level]));
  const mark = (item: string) => {
    const l = level.get(item) ?? 0;
    return l >= 3 ? '✓✓' : l >= 1 ? '✓' : null;
  };

  return (
    <main className="page house sticker-page">
      <TopBar back="/path" title={<span className="label"><span className="fa">{tr("Lektion", "Lesson")} {toPersianDigits(index + 1)}</span></span>} />
      {progress?.state === 'locked' ? (
        <p className="sv notice">{tr("Den här lektionen öppnas när du klarat lektionen före.", "This lesson opens when you have finished the one before.")}</p>
      ) : null}
      <section aria-label={tr("Nya bokstäver", "New letters")}>
        <p className="sv muted">{tr("Nya bokstäver – tryck för att spåra", "New letters – tap to trace")}</p>
        <div className="unit-letter-row">
          {plan.letters.map((l, i) => (
            <Link key={l.id} to={`/letters/${l.id}`} className={`letter-sticker ${COLORS[i % COLORS.length]}`} aria-label={l.name_translit}>
              <span style={{ fontFamily: FONT_FAMILY }}>{l.char}</span>
              {mark(`letter:${l.id}`) && <span className="sticker-mark" aria-hidden="true">{mark(`letter:${l.id}`)}</span>}
            </Link>
          ))}
        </div>
      </section>
      {plan.words.length > 0 && (
        <section aria-label={tr("Ord du kan läsa nu", "Words you can read now")}>
          <p className="sv muted">{tr("Ord du kan läsa nu", "Words you can read now")}</p>
          <ul className="word-grid">
            {plan.words.map((w) => (
              <li key={w.id}>
                <span className="word-card static">
                  <span className="word-emoji" aria-hidden="true">{w.emoji}</span>
                  <span className="word-fa" style={{ fontFamily: FONT_FAMILY }}>{readingForm(w, level.get(`word:${w.id}`) ?? 0)}</span>
                  <span className="help" dir="ltr">{w.meaning[helpLanguage]}</span>
                  {mark(`word:${w.id}`) && <span className="sound-state" aria-hidden="true">{mark(`word:${w.id}`)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {progress?.state !== 'locked' && (
        <Link className="btn primary big" to={`/practice/${plan.id}`}>
          <Label k="start_lesson" />
        </Link>
      )}
    </main>
  );
}
