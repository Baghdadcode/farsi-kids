/** Pishi, appens katt. Ritad i SVG så att den skalar och inte kräver bildfiler. */
export type PishiMood = 'happy' | 'cheer';

const ORANGE = '#f28c3a';
const STRIPE = '#d96f22';
const CREAM = '#fff1e0';
const INK = '#2a2233';

function Head({ mood }: { mood: PishiMood }) {
  return (
    <>
      <path d="M18 50 L22 8 L50 30 Z" fill={ORANGE} />
      <path d="M102 50 L98 8 L70 30 Z" fill={ORANGE} />
      <path d="M25 40 L27 18 L42 31 Z" fill="#ffb3a7" />
      <path d="M95 40 L93 18 L78 31 Z" fill="#ffb3a7" />
      <ellipse cx="60" cy="62" rx="48" ry="42" fill={ORANGE} />
      <path d="M60 22 v12 M49 24 l2 10 M71 24 l-2 10" stroke={STRIPE} strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="60" cy="79" rx="22" ry="16" fill={CREAM} />
      {mood === 'cheer' ? (
        <>
          <path d="M35 58 q7 -9 14 0 M71 58 q7 -9 14 0" stroke={INK} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d="M55 70 h10 l-5 6 z" fill="#e86a7a" />
          <path d="M50 78 q10 12 20 0 z" fill="#c2405a" />
        </>
      ) : (
        <>
          <ellipse cx="42" cy="58" rx="7" ry="9" fill={INK} />
          <ellipse cx="78" cy="58" rx="7" ry="9" fill={INK} />
          <circle cx="44.5" cy="54.5" r="2.6" fill="#fff" />
          <circle cx="80.5" cy="54.5" r="2.6" fill="#fff" />
          <path d="M55 70 h10 l-5 6 z" fill="#e86a7a" />
          <path d="M60 76 q-5 7 -11 3 M60 76 q5 7 11 3" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </>
      )}
      <circle cx="29" cy="74" r="6" fill="#ff8f7a" opacity="0.55" />
      <circle cx="91" cy="74" r="6" fill="#ff8f7a" opacity="0.55" />
    </>
  );
}

/** Bara huvudet – för små ytor (t.ex. bredvid ett "Bra jobbat"). */
export function PishiHead({ mood = 'happy', size = 80, className }: { mood?: PishiMood; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={(size * 110) / 120} viewBox="0 0 120 110" aria-hidden="true">
      <Head mood={mood} />
    </svg>
  );
}

/** Hela katten, sittande med halsduk. */
export function Pishi({ mood = 'happy', className }: { mood?: PishiMood; className?: string }) {
  return (
    <svg className={className} viewBox="0 -24 120 184" aria-hidden="true">
      <path d="M96 140 q34 -8 18 -46" stroke={ORANGE} strokeWidth="10" fill="none" strokeLinecap="round" />
      <ellipse cx="60" cy="128" rx="40" ry="34" fill={ORANGE} />
      <ellipse cx="60" cy="132" rx="22" ry="24" fill={CREAM} />
      <ellipse cx="44" cy="158" rx="12" ry="7" fill="#f9a35f" />
      <ellipse cx="76" cy="158" rx="12" ry="7" fill="#f9a35f" />
      <Head mood={mood} />
      <path d="M30 100 q30 14 60 0 l-4 10 q-26 10 -52 0z" fill="#3fa57c" />
    </svg>
  );
}
