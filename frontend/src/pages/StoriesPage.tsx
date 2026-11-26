import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import type { Story } from '../lib/api';
import { activeWordIndex, flattenWords, hasTimings, type PlacedWord } from '../lib/story';
import { Label, ReviewBadge, Sv, TopBar } from '../components/common';
import { StickerLink } from '../components/StickerLink';
import { FONT_FAMILY } from '../components/TraceCanvas';

/** Lista över sagor och sånger. Innehållet kommer från content/<språk>/stories.json. */
export function StoriesPage() {
  const { stories, helpLanguage, tr } = useApp();
  if (stories.length === 0) {
    return (
      <main className="page center">
        <TopBar title={<Label k="stories" />} />
        <div className="hero-letter" aria-hidden="true">📖</div>
        <Sv>{tr("Sagor och sånger kommer snart.", "Stories and songs are coming soon.")}</Sv>
        <Sv className="muted">{tr("Texterna och inspelningarna måste komma från en modersmålstalare innan de läggs in.", "The texts and recordings have to come from a native speaker before they are added.")}</Sv>
      </main>
    );
  }
  return (
    <main className="page house">
      <TopBar title={<Label k="stories" />} />
      <ul className="story-list">
        {stories.map((s) => (
          <li key={s.id}>
            <StickerLink className="story-card" to={`/stories/${s.id}`}>
              <span className="example-emoji" aria-hidden="true">{s.emoji}</span>
              <span className="story-title" style={{ fontFamily: FONT_FAMILY }}>{s.title}</span>
              <span className="help" dir="ltr">{s.kind === 'song' ? '🎵 ' : ''}{s.title_translation[helpLanguage]}</span>
              <ReviewBadge status={s.review} />
            </StickerLink>
          </li>
        ))}
      </ul>
    </main>
  );
}

export function StoryPage() {
  const { id } = useParams();
  const { stories } = useApp();
  const story = stories.find((s) => s.id === id);
  if (!story) {
    return (
      <main className="page center">
        <TopBar back="/stories" />
        <Link to="/stories"><Label k="back" /></Link>
      </main>
    );
  }
  return <StoryReader story={story} />;
}

/** Läser en saga: texten följer uppläsningen och ett tryck på ett ord spelar just det ordet. */
export function StoryReader({ story }: { story: Story }) {
  const { api, play, record, words: wordList, helpLanguage, tr } = useApp();
  const words = useMemo(() => flattenWords(story), [story]);
  const timed = hasTimings(story);
  const audio = useRef<HTMLAudioElement | null>(null);
  const segmentEnd = useRef<number | null>(null);
  const [active, setActive] = useState(-1);
  const [playing, setPlaying] = useState(false);
  // Senaste `record` utan att ljudelementet skapas om (vilket skulle avbryta uppläsningen).
  const recordRef = useRef(record);
  recordRef.current = record;

  useEffect(() => {
    if (!story.audio) return;
    const a = new Audio(api.contentAudioUrl('fa-IR', story.audio));
    audio.current = a;
    const onTime = () => {
      if (segmentEnd.current != null && a.currentTime >= segmentEnd.current) {
        a.pause();
        segmentEnd.current = null;
      }
      setActive(activeWordIndex(words, a.currentTime));
    };
    const onEnded = () => {
      setPlaying(false);
      setActive(-1);
      void recordRef.current('story_read', `story:${story.id}`);
    };
    const onPause = () => setPlaying(false);
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('ended', onEnded);
    a.addEventListener('pause', onPause);
    return () => {
      a.pause();
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('ended', onEnded);
      a.removeEventListener('pause', onPause);
    };
  }, [api, story, words]);

  const toggle = async () => {
    const a = audio.current;
    if (!a) return;
    if (playing) {
      a.pause();
      return;
    }
    segmentEnd.current = null;
    setPlaying(true);
    try {
      await a.play();
    } catch {
      setPlaying(false);
    }
  };

  const tapWord = async (w: PlacedWord, flatIndex: number) => {
    setActive(flatIndex);
    // 1) Ordet ur berättelsens egen inspelning, om tider finns.
    const a = audio.current;
    if (a && w.start != null && w.end != null) {
      a.currentTime = w.start;
      segmentEnd.current = w.end;
      try {
        await a.play();
        return;
      } catch {
        /* fall tillbaka */
      }
    }
    // 2) Ordlistans ljud (släktinspelning, innehållsljud, lokal röst).
    if (w.item_id) {
      const entry = wordList?.words.find((x) => `word:${x.id}` === w.item_id);
      await play(w.item_id, w.text, entry?.audio ?? null);
    }
  };

  let flat = -1;
  return (
    <main className="page house">
      <TopBar back="/stories" title={<span style={{ fontFamily: FONT_FAMILY }}>{story.title}</span>} />
      <span className="help center-text" dir="ltr">{story.title_translation[helpLanguage]}</span>
      <ReviewBadge status={story.review} />
      {story.audio && (
        <button className="btn primary big" onClick={toggle} aria-pressed={playing}>
          {playing ? '⏸' : '▶'} <Label k="listen" />
        </button>
      )}
      {!timed && <Sv className="muted">{tr("Tryck på ett ord för att höra det.", "Tap a word to hear it.")}</Sv>}
      <article className={`story-text ${story.kind}`} style={{ fontFamily: FONT_FAMILY }}>
        {story.lines.map((line, li) => (
          <p key={li} className="story-line">
            {line.words.map((w, wi) => {
              flat += 1;
              const idx = flat;
              return (
                <button key={wi} className={`story-word ${active === idx ? 'active' : ''}`} onClick={() => tapWord(words[idx], idx)} data-testid={`word-${idx}`}>
                  {w.text}
                </button>
              );
            })}
            {line.translation && <span className="help line-translation" dir="ltr">{line.translation[helpLanguage]}</span>}
          </p>
        ))}
      </article>
    </main>
  );
}
