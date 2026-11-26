import { useEffect, useState } from 'react';
import { useApp } from '../lib/app-context';
import type { ChildSummary } from '../lib/api';
import { localDate, toPersianDigits } from '../lib/persian';
import { pishiJoy, pishiStage } from '../lib/pishi';
import { ITEMS, isUnlocked, nextItem, toggleItem, useOutfit, type ItemId } from '../lib/wardrobe';
import { Label, Stars, TopBar } from '../components/common';
import { TapPishi } from '../components/Pishi';

/** Små bilder av plaggen i garderoben. */
function ItemIcon({ id }: { id: ItemId }) {
  switch (id) {
    case 'shirt':
      return (
        <svg viewBox="0 0 48 48"><path d="M16 8 L6 16 L11 24 L15 21 V42 H33 V21 L37 24 L42 16 L32 8 Q24 14 16 8Z" fill="#3fa57c" /><path d="M19 9 L24 15 L29 9" fill="#fff" /></svg>
      );
    case 'hat':
      return (
        <svg viewBox="0 0 48 48"><path d="M8 32 Q9 8 24 8 Q39 8 40 32 Z" fill="#d8323a" /><rect x="5" y="29" width="38" height="9" rx="4.5" fill="#a8222a" /></svg>
      );
    case 'sweater':
      return (
        <svg viewBox="0 0 48 48">
          <clipPath id="sweater-icon"><path d="M16 8 L5 18 L10 26 L15 23 V42 H33 V23 L38 26 L43 18 L32 8 Q24 13 16 8Z" /></clipPath>
          <path d="M16 8 L5 18 L10 26 L15 23 V42 H33 V23 L38 26 L43 18 L32 8 Q24 13 16 8Z" fill="#2f5fc4" />
          <g clipPath="url(#sweater-icon)" fill="#f2f5ff">{[12, 19, 26, 33, 40].map((y) => <rect key={y} x="0" y={y} width="48" height="3" />)}</g>
        </svg>
      );
    case 'scarf':
      return (
        <svg viewBox="0 0 48 48"><path d="M6 14 Q24 26 42 14 L42 23 Q24 35 6 23Z" fill="#f26b3a" /><path d="M30 24 l6 18 l-8 1 l-4 -16z" fill="#e0532f" /></svg>
      );
    case 'glasses':
      return (
        <svg viewBox="0 0 48 48" fill="none" stroke="#2a2233" strokeWidth="3.5"><circle cx="14" cy="26" r="9" /><circle cx="34" cy="26" r="9" /><path d="M23 25 Q24 22 25 25" /></svg>
      );
    case 'crown':
      return (
        <svg viewBox="0 0 48 48"><path d="M7 38 L5 12 L16 22 L24 6 L32 22 L43 12 L41 38Z" fill="#ffd166" stroke="#e0a800" strokeWidth="2.5" strokeLinejoin="round" /><circle cx="24" cy="30" r="3.5" fill="#d8323a" /></svg>
      );
  }
}

export function WardrobePage() {
  const { api, activeChild } = useApp();
  const [summary, setSummary] = useState<ChildSummary | null>(null);
  useEffect(() => {
    if (activeChild) api.summary(activeChild.id, localDate()).then(setSummary).catch(() => setSummary(null));
  }, [api, activeChild]);
  const stars = summary?.stars ?? 0;
  const [outfit, setOutfit] = useOutfit(activeChild?.id, stars);
  const stage = pishiStage(Math.max(summary?.streak.longest ?? 0, summary?.streak.current ?? 0));
  const joy = pishiJoy(summary?.streak.current ?? 0, summary?.streak.active_today ?? false);
  const next = nextItem(stars);

  return (
    <main className="page house">
      <TopBar title={<Label k="wardrobe" />} />
      <div className="wardrobe-stage">
        <TapPishi className="wardrobe-pishi" label="Pishi" stage={stage} joy={joy} outfit={outfit} />
      </div>
      <div className="wardrobe-status">
        <span className="pill"><Stars n={stars} /></span>
        {next && (
          <span className="wardrobe-next" data-testid="wardrobe-next">
            {toPersianDigits(next.stars - stars)} ⭐ <Label k="wardrobe_more_for" /> <Label k={`item_${next.id}`} />
          </span>
        )}
      </div>
      <ul className="wardrobe-grid">
        {ITEMS.map((item) => {
          const unlocked = isUnlocked(item, stars);
          const worn = outfit[item.slot] === item.id;
          return (
            <li key={item.id}>
              <button
                className={`wardrobe-item ${worn ? 'worn' : ''} ${unlocked ? '' : 'locked'}`}
                aria-pressed={worn}
                disabled={!unlocked}
                onClick={() => setOutfit(toggleItem(outfit, item))}
              >
                <span className="wardrobe-icon" aria-hidden="true"><ItemIcon id={item.id} /></span>
                <Label k={`item_${item.id}`} />
                {!unlocked && (
                  <span className="wardrobe-lock">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                    {toPersianDigits(item.stars)} ⭐
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
