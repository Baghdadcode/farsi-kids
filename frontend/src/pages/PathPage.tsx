import { Link } from 'react-router-dom';
import type { MemoryItem } from '../lib/api';
import { useApp } from '../lib/app-context';
import { MASTERED_LEVEL } from '../lib/path';
import { localDate, toPersianDigits } from '../lib/persian';
import { roadProgress, stopItem, type Stage } from '../lib/road';
import { useRoad } from '../lib/use-road';
import { useSummary } from '../lib/use-summary';
import { Label, TopBar } from '../components/common';
import { FONT_FAMILY } from '../components/TraceCanvas';
import { STICKER_COLORS, stopGlyph, stopName } from './RoadPage';

/**
 * Ett klistermärkes läge i albumet:
 * - `empty`: inte vunnet ännu, bara en streckad plats.
 * - `stuck`: vunnet på bokstavsvägen.
 * - `faded`: dags att repetera, klistermärket har bleknat.
 * - `gold`: sitter riktigt bra (nivå 3 eller mer).
 */
export type StickerState = 'empty' | 'stuck' | 'faded' | 'gold';

export function stickerState(won: boolean, m: MemoryItem | undefined, today: string): StickerState {
  if (!won) return 'empty';
  if (m && m.due <= today) return 'faded';
  return m && m.level >= MASTERED_LEVEL ? 'gold' : 'stuck';
}

const PAGES: { stages: Stage[]; sv: string; en: string; fa: string }[] = [
  { stages: ['A', 'M'], fa: 'صفحه ۱', sv: 'Första bokstäverna och vokalerna', en: 'First letters and vowels' },
  { stages: ['B'], fa: 'صفحه ۲', sv: 'Första orden', en: 'First words' },
  { stages: ['C'], fa: 'صفحه ۳', sv: 'Läsa', en: 'Reading' },
  { stages: ['D'], fa: 'صفحه ۴', sv: 'Samma ljud', en: 'Same sounds' },
];

/** Albumet: ett klistermärke per bokstav och vokaltecken, vunnet på bokstavsvägen. */
export function PathPage() {
  const { tr, helpLanguage } = useApp();
  const road = useRoad();
  const [summary] = useSummary();
  if (!road) return <main className="page center">…</main>;
  const progress = roadProgress(road, summary);
  const byItem = new Map((summary?.memory ?? []).map((m) => [m.item_id, m]));
  const today = localDate();
  const states = road.map((s, i) => stickerState(progress[i].state === 'passed', byItem.get(stopItem(s)), today));
  const won = states.filter((s) => s !== 'empty').length;
  const faded = states.filter((s) => s === 'faded').length;

  return (
    <main className="page house sticker-page album">
      <TopBar title={<Label k="path" />} />
      <p className="sv muted center-text">
        {tr(`${won} av ${road.length} klistermärken. Klistermärken bleknar med tiden; öva så blir de fina igen.`,
          `${won} of ${road.length} stickers. Stickers fade over time; practise and they look new again.`)}
      </p>
      {faded > 0 && (
        <Link className="btn big" to="/review">
          <Label k="review_today" /> <span className="due-badge">{toPersianDigits(faded)}</span>
        </Link>
      )}
      {PAGES.map((page) => {
        const stops = road.filter((s) => page.stages.includes(s.stage));
        return (
          <section key={page.fa} className="album-page" aria-label={page[helpLanguage]}>
            <header className="album-page-head">
              <span className="fa album-page-num">{page.fa}</span>
              <span className="help" dir="ltr">{page[helpLanguage]}</span>
            </header>
            <div className="album-letters">
              {stops.map((s) => {
                const st = states[s.index];
                return (
                  <Link key={s.id} to={`/road/${s.id}`} className={`slot letter-slot ${st} ${st === 'empty' ? '' : STICKER_COLORS[s.index % STICKER_COLORS.length]}`}
                    aria-label={`${stopName(s)}: ${slotText(st, tr)}`}>
                    <span style={{ fontFamily: FONT_FAMILY }}>{stopGlyph(s)}</span>
                    <SlotMark state={st} />
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
      <Link className="btn primary big" to="/road"><Label k="road" /></Link>
    </main>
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

function slotText(s: StickerState, tr: (sv: string, en: string) => string): string {
  switch (s) {
    case 'empty': return tr("inte än", "not yet");
    case 'faded': return tr("bleknat, öva igen", "faded, practise again");
    case 'gold': return tr("sitter riktigt bra", "stuck for good");
    default: return tr("sitter", "stuck");
  }
}
