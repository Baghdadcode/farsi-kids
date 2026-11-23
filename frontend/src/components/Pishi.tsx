import { useId } from 'react';
import type { PishiJoy, PishiStage } from '../lib/pishi';

/**
 * Pishi, appens persiska katt: rund som en tygdocka, med röd mössa och randig tröja.
 * Ritad i SVG så att den skalar utan bildfiler.
 */
export type PishiMood = 'happy' | 'cheer';

const FUR = '#f7c873';
const FUR_SHADE = '#e9a94e';
const MUZZLE = '#fff1d6';
const INK = '#2a2233';
const IRIS = '#1f4fa8';
const HAT = '#d8323a';
const HAT_DARK = '#a8222a';
const SWEATER = '#2f5fc4';
const STRIPE = '#f2f5ff';

/** Per steg: en kattunge har större ögon och mindre kropp; huvudet är lika stort hela tiden. */
const SHAPE: Record<PishiStage, { body: number; eye: number; tail: number }> = {
  0: { body: 30, eye: 1.2, tail: 0.65 },
  1: { body: 35, eye: 1.12, tail: 0.8 },
  2: { body: 40, eye: 1.05, tail: 0.9 },
  3: { body: 44, eye: 1, tail: 1 },
};

function Sparkle({ x, y, s }: { x: number; y: number; s: number }) {
  return <path d={`M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s}Z`} fill="#ffc83d" />;
}

function Eye({ x, k }: { x: number; k: number }) {
  return (
    <g>
      <ellipse cx={x} cy={84} rx={10.5 * k} ry={12 * k} fill="#fff" />
      <circle cx={x} cy={85} r={8 * k} fill={IRIS} />
      <circle cx={x} cy={85.5} r={5 * k} fill={INK} />
      <circle cx={x + 2.6 * k} cy={81.5} r={2.6 * k} fill="#fff" />
      <circle cx={x - 2.4 * k} cy={88} r={1.2 * k} fill="#fff" />
    </g>
  );
}

function Head({ stage, mood, joy }: { stage: PishiStage; mood: PishiMood; joy: PishiJoy }) {
  const k = SHAPE[stage].eye;
  const cheer = mood === 'cheer';
  return (
    <>
      {/* Små runda öron, långt isär som hos en persisk katt */}
      <path d="M34 66 Q30 30 60 42 Z" fill={FUR} />
      <path d="M126 66 Q130 30 100 42 Z" fill={FUR} />
      <path d="M40 58 Q39 40 55 46 Z" fill="#f5a3a8" />
      <path d="M120 58 Q121 40 105 46 Z" fill="#f5a3a8" />
      {/* Runt, platt ansikte med fluffiga kinder */}
      <ellipse cx="80" cy="84" rx="50" ry="45" fill={FUR} />
      <ellipse cx="34" cy="98" rx="12" ry="10" fill={FUR} />
      <ellipse cx="126" cy="98" rx="12" ry="10" fill={FUR} />
      <path d="M26 102 l-7 4 M28 108 l-6 6 M134 102 l7 4 M132 108 l6 6" stroke={FUR_SHADE} strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="80" cy="106" rx="24" ry="17" fill={MUZZLE} />

      {cheer ? (
        <path d="M51 86 q11 -12 22 0 M87 86 q11 -12 22 0" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />
      ) : (
        <>
          <Eye x={62} k={k} />
          <Eye x={98} k={k} />
        </>
      )}

      <path d="M75.5 99 q4.5 -3 9 0 q-1 4 -4.5 5.5 q-3.5 -1.5 -4.5 -5.5z" fill="#f07c8c" />
      {cheer || joy === 2 ? (
        <>
          <path d="M66 108 q14 16 28 0 z" fill="#c8283a" />
          <path d="M74 114 q6 5 12 0 q-6 -3 -12 0z" fill="#ff8fa0" />
        </>
      ) : joy === 1 ? (
        <path d="M68 108 q12 10 24 0" stroke="#c8283a" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      ) : (
        <path d="M73 109 q7 4 14 0" stroke="#c8283a" strokeWidth="3" fill="none" strokeLinecap="round" />
      )}
      <circle cx="46" cy="104" r="7" fill="#ff8a9a" opacity={cheer || joy > 0 ? 0.55 : 0.3} />
      <circle cx="114" cy="104" r="7" fill="#ff8a9a" opacity={cheer || joy > 0 ? 0.55 : 0.3} />
      <path d="M56 106 H40 M57 111 L42 116 M104 106 H120 M103 111 L118 116" stroke={INK} strokeWidth="1.3" strokeLinecap="round" opacity="0.35" />

      {/* Röd mössa, lite på sned, med en fluffig lugg under */}
      <path d="M60 48 l-3 -9 l8 5 l2 -9 l5 9 l5 -7 l1 11" fill={FUR_SHADE} />
      <g transform="rotate(-12 80 40)">
        <path d="M52 44 Q53 8 82 9 Q110 10 110 44 Z" fill={HAT} />
        <path d="M74 15 Q88 11 100 19" stroke="#ff6a6f" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.6" />
        <rect x="47" y="39" width="68" height="12" rx="6" fill={HAT_DARK} />
      </g>
    </>
  );
}

/** Hela katten. `stage` 0 = kattunge … 3 = vuxen; `joy` gör den gladare. */
export function Pishi({ mood = 'happy', stage = 3, joy = 1, className }: { mood?: PishiMood; stage?: PishiStage; joy?: PishiJoy; className?: string }) {
  const clip = useId();
  const s = SHAPE[stage];
  const top = 200 - s.body * 2.1;
  const body = `M${80 - s.body} 200 Q${80 - s.body} ${top} 80 ${top} Q${80 + s.body} ${top} ${80 + s.body} 200 Z`;
  return (
    <svg className={className} viewBox="0 0 160 210" aria-hidden="true">
      {/* Fluffig svans */}
      <path
        d={`M${80 + s.body * 0.7} 196 q${34 * s.tail} 4 ${30 * s.tail} -${40 * s.tail} q-2 -${16 * s.tail} ${10 * s.tail} -${22 * s.tail}`}
        stroke={FUR}
        strokeWidth={16 * s.tail}
        fill="none"
        strokeLinecap="round"
      />
      {/* Randig tröja */}
      <clipPath id={clip}>
        <path d={body} />
      </clipPath>
      <path d={body} fill={SWEATER} />
      <g clipPath={`url(#${clip})`}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect key={i} x="0" y={200 - i * 12 - 5} width="160" height="5" fill={STRIPE} />
        ))}
      </g>
      {/* Vantar */}
      <ellipse cx={80 - s.body * 0.45} cy="200" rx={s.body * 0.3} ry="8" fill={MUZZLE} />
      <ellipse cx={80 + s.body * 0.45} cy="200" rx={s.body * 0.3} ry="8" fill={MUZZLE} />
      <g transform={`translate(0 ${Math.max(0, top - 124)})`}>
        <Head stage={stage} mood={mood} joy={joy} />
      </g>
      {(mood === 'cheer' || joy === 2) && (
        <>
          <Sparkle x={18} y={60} s={8} />
          <Sparkle x={146} y={34} s={6} />
          <Sparkle x={150} y={120} s={5} />
        </>
      )}
    </svg>
  );
}

/** Bara huvudet – för små ytor (t.ex. bredvid ett "Bra jobbat"). */
export function PishiHead({ mood = 'happy', stage = 3, size = 80, className }: { mood?: PishiMood; stage?: PishiStage; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="16 -4 128 136" aria-hidden="true">
      <Head stage={stage} mood={mood} joy={mood === 'cheer' ? 2 : 1} />
    </svg>
  );
}
