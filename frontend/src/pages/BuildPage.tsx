import { useMemo, useState } from 'react';
import { useApp } from '../lib/app-context';
import { shuffle, splitLetters } from '../lib/build';
import { toPersianDigits } from '../lib/persian';
import { Label, ReviewBadge, Sv, TopBar } from '../components/common';

function SentencesPendingNote() {
  const { sentences, tr } = useApp();
  if (sentences.length > 0) return null;
  return <Sv className="muted">{tr("Korta meningar läggs till när texterna har granskats av en modersmålstalare.", "Short sentences will be added once a native speaker has reviewed the texts.")}</Sv>;
}
import { FONT_FAMILY } from '../components/TraceCanvas';

/** Ordbygge och meningsbygge (10–15 år). */
export function BuildPage({ seed = Date.now() }: { seed?: number }) {
  const { sentences } = useApp();
  const [mode, setMode] = useState<'words' | 'sentences'>('words');
  return (
    <>
      {sentences.length > 0 && (
        <div className="segmented build-mode" role="tablist">
          <button role="tab" aria-selected={mode === 'words'} className={mode === 'words' ? 'active' : ''} onClick={() => setMode('words')}>
            <Sv as="span">Ord</Sv>
          </button>
          <button role="tab" aria-selected={mode === 'sentences'} className={mode === 'sentences' ? 'active' : ''} onClick={() => setMode('sentences')}>
            <Sv as="span">Meningar</Sv>
          </button>
        </div>
      )}
      {mode === 'words' ? <WordBuilder seed={seed} /> : <SentenceBuilder seed={seed} />}
    </>
  );
}

/** Meningsbygge: tryck orden i rätt ordning (läsordning höger till vänster). */
export function SentenceBuilder({ seed }: { seed: number }) {
  const { sentences, play, record, helpLanguage } = useApp();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [status, setStatus] = useState<'building' | 'correct' | 'wrong'>('building');
  const sentence = sentences[index % (sentences.length || 1)];
  const tiles = useMemo(() => (sentence ? shuffle(sentence.words.map((w, i) => ({ w, i })), seed + index) : []), [sentence, seed, index]);
  if (!sentence) return null;

  const pick = (i: number) => {
    if (picked.includes(i) || status === 'correct') return;
    const next = [...picked, i];
    setPicked(next);
    if (next.length === sentence.words.length) {
      if (next.map((n) => tiles[n].w).join(' ') === sentence.words.join(' ')) {
        setStatus('correct');
        void record('sentence_built', `sentence:${sentence.id}`, 100);
        if (sentence.audio) void play(`sentence:${sentence.id}`, sentence.words.join(' '), sentence.audio);
      } else {
        setStatus('wrong');
      }
    }
  };
  const reset = () => {
    setPicked([]);
    setStatus('building');
  };

  return (
    <main className="page house">
      <TopBar title={<Label k="build" />} />
      <Sv className="muted">Mening {toPersianDigits(index % sentences.length + 1)} / {toPersianDigits(sentences.length)}</Sv>
      <div className="example-card">
        <span className="example-emoji" aria-hidden="true">{sentence.emoji}</span>
        <span className="help" dir="ltr">{sentence.translation[helpLanguage]}</span>
      </div>
      <div className={`build-answer sentence ${status}`} style={{ fontFamily: FONT_FAMILY }} aria-live="polite" data-testid="sentence-answer">
        {picked.map((i) => tiles[i].w).join(' ') || ' '}
      </div>
      <div className="build-tiles">
        {tiles.map((t, i) => (
          <button key={i} className="build-tile word-tile" disabled={picked.includes(i)} onClick={() => pick(i)} style={{ fontFamily: FONT_FAMILY }}>
            {t.w}
          </button>
        ))}
      </div>
      {status === 'correct' && <div className="success"><span aria-hidden="true">🎉</span><Label k="well_done" /></div>}
      {status === 'wrong' && <Label k="try_again" className="muted" />}
      <div className="row">
        <button className="btn" onClick={reset}>🧽 <Label k="clear" /></button>
        <button className="btn primary" onClick={() => { setIndex((i) => i + 1); reset(); }}><Label k="next" /> ←</button>
      </div>
      <ReviewBadge status={sentence.review} />
    </main>
  );
}

/** Ordbygge: tryck bokstäverna i rätt ordning – se hur de binds ihop. */
function WordBuilder({ seed }: { seed: number }) {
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
    <main className="page house">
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
      <SentencesPendingNote />
    </main>
  );
}
