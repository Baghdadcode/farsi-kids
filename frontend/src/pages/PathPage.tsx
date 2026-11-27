import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { MemoryItem } from '../lib/api';
import { readingForm } from '../lib/exercises';
import { useApp } from '../lib/app-context';
import { currentUnitIndex, MASTERED_LEVEL, planPath, unitProgress, type UnitPlan, type UnitProgress } from '../lib/path';
import { localDate, toPersianDigits } from '../lib/persian';
import { useSummary } from '../lib/use-summary';
import { Label, TopBar } from '../components/common';
import { FONT_FAMILY } from '../components/TraceCanvas';

const COLORS = ['c-teal', 'c-coral', 'c-purple', 'c-yellow', 'c-blue'];

/** Albumets sidor: varje sida har några nya bokstäver och de ord som går att läsa med dem. */
export function usePlans(): UnitPlan[] | null {
  const { path, alphabet, words } = useApp();
  return useMemo(() => (path && alphabet && words ? planPath(path, alphabet, words.words) : null), [path, alphabet, words]);
}

/**
 * Ett klistermärkes läge:
 * - `empty`: inte lärt ännu, bara en streckad plats.
 * - `stuck`: barnet har svarat rätt, klistermärket sitter.
 * - `faded`: dags att repetera, klistermärket har bleknat.
 * - `gold`: sitter riktigt bra (nivå 3 eller mer).
 */
export type StickerState = 'empty' | 'stuck' | 'faded' | 'gold';

export function stickerState(m: MemoryItem | undefined, today: string): StickerState {
  if (!m || m.level < 1) return 'empty';
  if (m.due <= today) return 'faded';
  return m.level >= MASTERED_LEVEL ? 'gold' : 'stuck';
}

/** /path visar sidan barnet är på; /path/:id en bestämd sida. */
export function PathPage() {
  return <AlbumPage />;
}

export function UnitPage() {
  const { id } = useParams();
  return <AlbumPage id={id} />;
}

function AlbumPage({ id }: { id?: string }) {
  const { tr, helpLanguage } = useApp();
  const plans = usePlans();
  const [summary] = useSummary();
  if (!plans) return <main className="page center">…</main>;
  const memory = summary?.memory ?? [];
  const progress = unitProgress(plans, memory);
  const index = id === undefined ? currentUnitIndex(progress) : plans.findIndex((p) => p.id === id);
  const plan = plans[index];
  if (!plan) return <main className="page center"><TopBar back="/path" /><p className="sv">{tr("Sidan finns inte.", "Page not found.")}</p></main>;
  const state = progress[index];
  const locked = state.state === 'locked';
  const today = localDate();
  const byItem = new Map(memory.map((m) => [m.item_id, m]));
  const sticker = (item: string): StickerState => (locked ? 'empty' : stickerState(byItem.get(item), today));
  const faded = plan.items.filter((i) => sticker(i) === 'faded').length;
  const full = state.state === 'done' || state.state === 'mastered';
  const next = plans[index + 1];

  return (
    <main className="page house sticker-page album">
      <TopBar back="/" title={<Label k="path" />} />
      <PageTabs plans={plans} progress={progress} index={index} />

      <section className={`album-page${locked ? ' locked' : ''}`} aria-label={`${tr("Sida", "Page")} ${index + 1}`}>
        <header className="album-page-head">
          <span className="fa album-page-num">صفحه {toPersianDigits(index + 1)}</span>
          <span className="album-count" aria-label={tr(`${state.remembered} av ${state.total} klistermärken`, `${state.remembered} of ${state.total} stickers`)}>
            {toPersianDigits(state.remembered)}/{toPersianDigits(state.total)}
          </span>
        </header>

        <div className="album-letters">
          {plan.letters.map((l, i) => {
            const s = sticker(`letter:${l.id}`);
            return (
              <Link key={l.id} to={`/letters/${l.id}`} className={`slot letter-slot ${s} ${COLORS[i % COLORS.length]}`} aria-label={`${l.name_translit}: ${stateText(s, tr)}`}>
                <span style={{ fontFamily: FONT_FAMILY }}>{l.char}</span>
                <SlotMark state={s} />
              </Link>
            );
          })}
        </div>

        {plan.words.length > 0 && (
          <ul className="album-words" aria-label={tr("Ord", "Words")}>
            {plan.words.map((w, i) => {
              const s = sticker(`word:${w.id}`);
              return (
                <li key={w.id} className={`slot word-slot ${s} ${COLORS[(i + 2) % COLORS.length]}`} aria-label={`${w.meaning[helpLanguage]}: ${stateText(s, tr)}`}>
                  <span className="word-fa" style={{ fontFamily: FONT_FAMILY }}>{readingForm(w, byItem.get(`word:${w.id}`)?.level ?? 0)}</span>
                  <span className="help" dir="ltr">{w.meaning[helpLanguage]}</span>
                  <SlotMark state={s} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {locked ? (
        <p className="sv notice">{tr("Den här sidan öppnas när sidan före är full.", "This page opens when the page before is full.")}</p>
      ) : (
        <div className="album-actions">
          {!full && (
            <Link className="btn primary big" to={`/practice/${plan.id}`}>
              <Label k="start_lesson" />
            </Link>
          )}
          {faded > 0 && (
            <Link className="btn big" to="/review">
              <Label k="review_today" /> <span className="due-badge">{toPersianDigits(faded)}</span>
            </Link>
          )}
          {full && faded === 0 && (
            <p className="sv center-text">{tr("Sidan är full!", "The page is full!")}</p>
          )}
          {full && next && (
            <Link className="btn primary big" to={`/path/${next.id}`}>
              {tr("Nästa sida", "Next page")}
            </Link>
          )}
        </div>
      )}
      <p className="sv muted center-text">
        {tr("Rätt svar sätter fast ett klistermärke. Klistermärken bleknar med tiden; öva så blir de fina igen.",
          "A right answer sticks a sticker on. Stickers fade over time; practise and they look new again.")}
      </p>
    </main>
  );
}

function PageTabs({ plans, progress, index }: { plans: UnitPlan[]; progress: UnitProgress[]; index: number }) {
  const { tr } = useApp();
  return (
    <nav className="album-tabs" aria-label={tr("Sidor", "Pages")}>
      {plans.map((p, i) => {
        const s = progress[i].state;
        const label = `${tr("Sida", "Page")} ${i + 1}: ${p.letters.map((l) => l.char).join(' ')}. ${tabState(progress[i], tr)}`;
        return (
          <Link
            key={p.id}
            to={`/path/${p.id}`}
            className={`album-tab state-${s}${i === index ? ' active' : ''}`}
            aria-label={label}
            aria-current={i === index ? 'page' : undefined}
          >
            {toPersianDigits(i + 1)}
          </Link>
        );
      })}
    </nav>
  );
}

function SlotMark({ state }: { state: StickerState }) {
  if (state === 'gold') return <span className="slot-mark gold" aria-hidden="true">★</span>;
  if (state === 'faded') {
    return (
      <span className="slot-mark faded" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
      </span>
    );
  }
  return null;
}

function stateText(s: StickerState, tr: (sv: string, en: string) => string): string {
  switch (s) {
    case 'empty': return tr("inte än", "not yet");
    case 'faded': return tr("bleknat, öva igen", "faded, practise again");
    case 'gold': return tr("sitter riktigt bra", "stuck for good");
    default: return tr("sitter", "stuck");
  }
}

function tabState(p: UnitProgress, tr: (sv: string, en: string) => string): string {
  switch (p.state) {
    case 'locked': return tr("Låst", "Locked");
    case 'mastered': return tr("Allt sitter riktigt bra", "All stuck for good");
    case 'done': return tr("Full", "Full");
    default: return tr(`${p.remembered} av ${p.total}`, `${p.remembered} of ${p.total}`);
  }
}
