import { useMemo, useState } from 'react';
import { useApp } from '../lib/app-context';
import { shuffle, splitLetters } from '../lib/build';
import { toPersianDigits } from '../lib/persian';
import { Label, Sv, TopBar } from '../components/common';
import { FONT_FAMILY } from '../components/TraceCanvas';

/** Ordbygge (10–15 år): tryck bokstäverna i rätt ordning – se hur de binds ihop. */
export function BuildPage({ seed = Date.now() }: { seed?: number }) {
  const { words, play, record, helpLanguage } = useApp();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [status, setStatus] = useState<'building' | 'correct' | 'wrong'>('building');

  const word = words?.words[index % (words?.words.length || 1)];
  const letters = useMemo(() => (word ? splitLetters(word.word) : []), [word]);
  const tiles = useMemo(() => shuffle(letters.map((l, i) => ({ l, i })), seed + index), [letters, seed, index]);

  if (!words || !word) return <main className="page center">…</main>;

  const answer = picked.map((i) => tiles[i].l).join('');

  const pick = (i: number) => {
    if (picked.includes(i) || status === 'correct') return;
    const next = [...picked, i];
    setPicked(next);
    if (next.length === letters.length) {
      const built = next.map((n) => tiles[n].l).join('');
      if (built === letters.join('')) {
        setStatus('correct');
        void record('word_built', `word:${word.id}`, 100);
        void play(`word:${word.id}`, word.word, word.audio);
      } else {
        setStatus('wrong');
      }
    }
  };

  const reset = () => {
    setPicked([]);
    setStatus('building');
  };
  const nextWord = () => {
    setIndex((i) => i + 1);
    reset();
  };

  return (
    <main className="page">
      <TopBar title={<Label k="build" />} />
      <Sv className="muted">Ord {toPersianDigits(index % words.words.length + 1)} / {toPersianDigits(words.words.length)}</Sv>
      <button className="example-card" onClick={() => play(`word:${word.id}`, word.word, word.audio)}>
        <span className="example-emoji" aria-hidden="true">{word.emoji}</span>
        <span className="help" dir="ltr">{word.meaning[helpLanguage]} · 🔊</span>
      </button>
      <div className={`build-answer ${status}`} style={{ fontFamily: FONT_FAMILY }} aria-live="polite" data-testid="answer">
        {answer || ' '}
      </div>
      <div className="build-tiles">
        {tiles.map((t, i) => (
          <button key={i} className="build-tile" disabled={picked.includes(i)} onClick={() => pick(i)} style={{ fontFamily: FONT_FAMILY }}>
            {t.l}
          </button>
        ))}
      </div>
      {status === 'correct' && <div className="success"><span aria-hidden="true">🎉</span><Label k="well_done" /></div>}
      {status === 'wrong' && <Label k="try_again" className="muted" />}
      <div className="row">
        <button className="btn" onClick={reset}>🧽 <Label k="clear" /></button>
        <button className="btn primary" onClick={nextWord}><Label k="next" /> ←</button>
      </div>
      <Sv className="muted">Korta meningar läggs till när texterna har granskats av en modersmålstalare.</Sv>
    </main>
  );
}
