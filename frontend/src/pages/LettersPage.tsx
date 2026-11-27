import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { distinctForms, letterForm, localDate, toPersianDigits, type FormName } from '../lib/persian';
import { Label, ReviewBadge, TopBar } from '../components/common';
import { FONT_FAMILY, TraceCanvas, type Evaluator } from '../components/TraceCanvas';
import type { TraceResult } from '../lib/trace';
import { learningLevel } from '../lib/api';
import { PishiHead } from '../components/Pishi';
import { pishiStage, type PishiStage } from '../lib/pishi';
import { useOutfit } from '../lib/wardrobe';

function useTracedLetters(): [Set<string>, (id: string) => void, PishiStage, number] {
  const { api, activeChild } = useApp();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState<PishiStage>(3);
  const [stars, setStars] = useState(0);
  useEffect(() => {
    if (!activeChild) return;
    api
      .summary(activeChild.id, localDate())
      .then((s) => {
        setDone(new Set(s.letters_traced));
        setStage(pishiStage(Math.max(s.streak.longest, s.streak.current)));
        setStars(s.stars);
      })
      .catch(() => undefined);
  }, [api, activeChild]);
  return [done, (id) => setDone((d) => new Set(d).add(id)), stage, stars];
}

export function LettersPage() {
  const { alphabet } = useApp();
  const [done] = useTracedLetters();
  if (!alphabet) return <main className="page center">…</main>;
  return (
    <main className="page house">
      <TopBar title={<Label k="letters" />} />
      <ol className="letter-grid">
        {alphabet.letters.map((l) => (
          <li key={l.id}>
            <Link to={`/letters/${l.id}`} className={`letter-cell ${done.has(l.id) ? 'done' : ''}`} aria-label={`${l.order} ${l.name_translit}`}>
              <span className="letter-num">{toPersianDigits(l.order)}</span>
              <span className="letter-char" style={{ fontFamily: FONT_FAMILY }}>{l.char}</span>
              {done.has(l.id) && <span className="check" aria-hidden="true">✓</span>}
            </Link>
          </li>
        ))}
      </ol>
    </main>
  );
}

export function LetterPage({ evaluate }: { evaluate?: Evaluator }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { alphabet, activeChild, record, play, t, tr, helpLanguage } = useApp();
  const [, markDone, stage, stars] = useTracedLetters();
  const [outfit] = useOutfit(activeChild?.id, stars);
  const [form, setForm] = useState<FormName>('isolated');
  const [result, setResult] = useState<TraceResult | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [showTranslit, setShowTranslit] = useState(true);
  const [audioMissing, setAudioMissing] = useState(false);
  const recorded = useRef<string | null>(null);

  const index = alphabet?.letters.findIndex((l) => l.id === id) ?? -1;
  const letter = index >= 0 ? alphabet!.letters[index] : undefined;
  const forms = useMemo(() => (letter ? distinctForms(letter.joining) : []), [letter]);
  const band = activeChild?.age_band ?? '6-9';
  const ageBand = learningLevel(band);

  useEffect(() => {
    setForm('isolated');
    setResult(null);
    setAudioMissing(false);
    setShowTranslit(band !== '10-15');
  }, [id, band]);

  if (!alphabet) return <main className="page center">…</main>;
  if (!letter) return <main className="page center"><Link to="/letters">←</Link></main>;

  const prev = alphabet.letters[index - 1];
  const next = alphabet.letters[index + 1];

  const onResult = (r: TraceResult) => {
    setResult(r);
    if (r.passed && recorded.current !== `${letter.id}:${form}`) {
      recorded.current = `${letter.id}:${form}`;
      markDone(letter.id);
      void record('letter_traced', `letter:${letter.id}`, r.score);
    }
  };

  const listen = async () => {
    const src = await play(`letter:${letter.id}`, letter.example.word, letter.audio);
    setAudioMissing(src.kind === 'none');
  };

  const changeForm = (f: FormName) => {
    setForm(f);
    setResult(null);
    setResetKey((k) => k + 1);
  };

  return (
    <main className="page house">
      <TopBar back="/letters" title={<span className="letter-title">{toPersianDigits(letter.order)} · <span dir="ltr">{letter.name_translit}</span></span>} />

      <div className="form-tabs" role="tablist" aria-label={tr("Bokstavens former", "Letter forms")}>
        {forms.map((f) => (
          <button key={f} role="tab" aria-selected={form === f} className={`form-tab ${form === f ? 'active' : ''}`} onClick={() => changeForm(f)}>
            <span className="form-glyph" style={{ fontFamily: FONT_FAMILY }}>{letterForm(letter.char, letter.joining, f)}</span>
            <Label k={`form_${f}`} />
          </button>
        ))}
      </div>

      <Label k="trace_hint" className="hint" />
      <div className="chalkboard">
        <TraceCanvas
          text={letterForm(letter.char, letter.joining, form)}
          ageBand={ageBand}
          onResult={onResult}
          evaluate={evaluate}
          resetKey={resetKey}
          label={t('trace_hint').help || t('trace_hint').fa}
          guideColor="rgba(244, 241, 230, 0.26)"
          inkColor="rgba(255, 249, 225, 0.95)"
        />
        <div className="chalk-tray" aria-hidden="true"><span /><span /><span /></div>
      </div>

      <div className="trace-feedback" aria-live="polite">
        {result && (
          <div className={`pishi-says ${result.passed ? 'success' : ''}`}>
            <PishiHead mood={result.passed ? 'cheer' : 'happy'} stage={stage} outfit={outfit} size={72} />
            <div className="bubble">
              {result.passed ? <Label k="well_done" faOnly /> : <Label k="try_again" faOnly />}
            </div>
          </div>
        )}
      </div>

      <div className="row">
        <button className="btn" onClick={() => { setResult(null); setResetKey((k) => k + 1); }}>
          🧽 <Label k="clear" />
        </button>
        <button className="btn primary" onClick={listen}>
          🔊 <Label k="listen" />
        </button>
      </div>

      <section className="example-card" onClick={listen}>
        <span className="example-emoji" aria-hidden="true">{letter.example.emoji}</span>
        <div>
          <div className="example-word" style={{ fontFamily: FONT_FAMILY }}>{letter.example.word}</div>
          {showTranslit ? (
            <div className="translit" dir="ltr">{letter.example.translit} · {letter.example.meaning[helpLanguage]}</div>
          ) : (
            <button className="link" onClick={(e) => { e.stopPropagation(); setShowTranslit(true); }} dir="ltr">{tr("Visa uttal", "Show pronunciation")}</button>
          )}
          <ReviewBadge status={letter.review} />
        </div>
      </section>
      {audioMissing && (
        <p className="sv notice" dir="auto">{tr("Inget ljud ännu. Be en vuxen eller släkting spela in ordet i släktläget 🎙️.", "No sound yet. Ask a grown-up or relative to record the word in family mode 🎙️.")}</p>
      )}

      <nav className="row between">
        <button className="btn" disabled={!prev} onClick={() => prev && navigate(`/letters/${prev.id}`)}>
          → <Label k="previous" />
        </button>
        <button className="btn" disabled={!next} onClick={() => next && navigate(`/letters/${next.id}`)}>
          <Label k="next" /> ←
        </button>
      </nav>
    </main>
  );
}
