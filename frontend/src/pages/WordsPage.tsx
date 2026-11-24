import { useState } from 'react';
import { useApp } from '../lib/app-context';
import type { Word } from '../lib/api';
import { Label, ReviewBadge, TopBar } from '../components/common';
import { FONT_FAMILY } from '../components/TraceCanvas';

export function WordsPage() {
  const { words, activeChild, play, record, recordings, helpLanguage, tr } = useApp();
  const [category, setCategory] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const showTranslit = activeChild?.age_band !== '10-15';
  const [revealed, setRevealed] = useState<Set<string>>(new Set());

  if (!words) return <main className="page center">…</main>;
  const list = words.words.filter((w) => !category || w.category === category);

  const hear = async (w: Word) => {
    setPlaying(w.id);
    setMissing(null);
    const src = await play(`word:${w.id}`, w.word, w.audio);
    if (src.kind === 'none') setMissing(w.id);
    else void record('word_heard', `word:${w.id}`);
    setRevealed((r) => new Set(r).add(w.id));
    setTimeout(() => setPlaying((p) => (p === w.id ? null : p)), 1200);
  };

  return (
    <main className="page house">
      <TopBar title={<Label k="words" />} />
      <div className="chips" role="group" aria-label={tr("Kategorier", "Categories")}>
        <button className={`chip ${!category ? 'active' : ''}`} onClick={() => setCategory(null)}>✨</button>
        {words.categories.map((c) => (
          <button key={c.id} className={`chip ${category === c.id ? 'active' : ''}`} onClick={() => setCategory(c.id)} title={c.label[helpLanguage]}>
            {c.emoji} <span className="help" dir="ltr">{c.label[helpLanguage]}</span>
          </button>
        ))}
      </div>
      <ul className="word-grid">
        {list.map((w) => {
          const hasRecording = recordings.some((r) => r.item_id === `word:${w.id}`) || !!w.audio;
          return (
            <li key={w.id}>
              <button className={`word-card ${playing === w.id ? 'playing' : ''}`} onClick={() => hear(w)} aria-label={`${w.translit} – ${w.meaning[helpLanguage]}`}>
                <span className="word-emoji" aria-hidden="true">{w.emoji}</span>
                <span className="word-fa" style={{ fontFamily: FONT_FAMILY }}>{w.word}</span>
                {(showTranslit || revealed.has(w.id)) && <span className="translit" dir="ltr">{w.translit}</span>}
                <span className="help" dir="ltr">{w.meaning[helpLanguage]}</span>
                {hasRecording && <span className="sound-state" aria-hidden="true">🔊</span>}
                <ReviewBadge status={w.review} />
              </button>
              {missing === w.id && (
                <p className="sv notice" dir="auto">{tr("Inget ljud ännu – spela in ordet i släktläget 🎙️.", "No sound yet – record the word in family mode 🎙️.")}</p>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
