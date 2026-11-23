import type { PishiJoy, PishiStage } from '../lib/pishi';

/** Pishi, appens persiska katt med röd mössa. Ritad i SVG så att den skalar utan bildfiler. */
export type PishiMood = 'happy' | 'cheer';

const FUR = '#ebe7ef';
const FUR_SHADE = '#cdc6d6';
const FUR_LIGHT = '#fbf9fd';
const EYE = '#e0902a';
const INK = '#2a2233';
const HAT = '#d33a3a';
const HAT_DARK = '#a82a2a';

/** Kropp, ögon och svans per steg: en kattunge har stort huvud, stora ögon och liten kropp. */
const SHAPE: Record<PishiStage, { body: number; eye: number; tail: number }> = {
  0: { body: 26, eye: 11.5, tail: 0.6 },
  1: { body: 32, eye: 10.5, tail: 0.75 },
  2: { body: 38, eye: 9.5, tail: 0.9 },
  3: { body: 44, eye: 9, tail: 1 },
};

/** Ett fluffigt moln: en cirkel med små tofsar runt kanten. */
function Fluff({ cx, cy, r, fill, tufts = 22, tuft = 0.13 }: { cx: number; cy: number; r: number; fill: string; tufts?: number; tuft?: number }) {
  const t = r * tuft;
  return (
    <g fill={fill}>
      <circle cx={cx} cy={cy} r={r} />
      {Array.from({ length: tufts }, (_, i) => {
        const a = (i / tufts) * Math.PI * 2;
        return <circle key={i} cx={cx + Math.cos(a) * r} cy={cy + Math.sin(a) * r} r={t} />;
      })}
    </g>
  );
}

function Sparkle({ x, y, s }: { x: number; y: number; s: number }) {
  return <path d={`M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s}Z`} fill="#ffc83d" />;
}

function Face({ stage, mood, joy }: { stage: PishiStage; mood: PishiMood; joy: PishiJoy }) {
  const e = SHAPE[stage].eye;
  const cheer = mood === 'cheer';
  return (
    <>
      {cheer ? (
        <path d={`M${64 - e} 90 q${e} -${e * 1.2} ${e * 2} 0 M${96 - e} 90 q${e} -${e * 1.2} ${e * 2} 0`} stroke={INK} strokeWidth="3.5" fill="none" strokeLinecap="round" />
      ) : (
        <>
          {[64, 96].map((x) => (
            <g key={x}>
              <circle cx={x} cy={88} r={e} fill={EYE} />
              <circle cx={x} cy={89} r={e * 0.55} fill={INK} />
              <circle cx={x + e * 0.3} cy={88 - e * 0.35} r={e * 0.25} fill="#fff" />
            </g>
          ))}
        </>
      )}
      <path d="M76.5 100 h7 l-3.5 4 z" fill="#e58a9a" />
      {cheer || joy === 2 ? (
        <path d="M72 106 q8 10 16 0 z" fill="#c2405a" />
      ) : joy === 1 ? (
        <path d="M80 104 q-4 5 -8 2 M80 104 q4 5 8 2" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />
      ) : (
        <path d="M75 106 h10" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      )}
      {(cheer || joy > 0) && (
        <>
          <circle cx="54" cy="102" r="6" fill="#ff9aa8" opacity="0.5" />
          <circle cx="106" cy="102" r="6" fill="#ff9aa8" opacity="0.5" />
        </>
      )}
    </>
  );
}

function Head({ stage, mood, joy }: { stage: PishiStage; mood: PishiMood; joy: PishiJoy }) {
  return (
    <>
      {/* Små, runda öron långt isär – typiskt för persiska katter */}
      <path d="M36 70 Q34 40 58 50 Z" fill={FUR_SHADE} />
      <path d="M124 70 Q126 40 102 50 Z" fill={FUR_SHADE} />
      <path d="M41 64 Q41 48 54 53 Z" fill="#f4b8c0" />
      <path d="M119 64 Q119 48 106 53 Z" fill="#f4b8c0" />
      <Fluff cx={80} cy={90} r={44} fill={FUR_SHADE} tufts={24} tuft={0.12} />
      <Fluff cx={80} cy={88} r={42} fill={FUR} tufts={24} tuft={0.11} />
      <Fluff cx={80} cy={104} r={17} fill={FUR_LIGHT} tufts={12} tuft={0.18} />
      <Face stage={stage} mood={mood} joy={joy} />
      {/* Röd mössa med tofs */}
      <g transform="rotate(-10 80 56)">
        <path d="M44 62 Q80 2 116 62 Z" fill={HAT} />
        <path d="M40 58 Q80 46 120 58 L121 68 Q80 56 39 68 Z" fill={HAT_DARK} />
        <circle cx="80" cy="30" r="9" fill="#fff6e8" />
      </g>
    </>
  );
}

/** Hela katten. `stage` 0 = kattunge … 3 = vuxen; `joy` gör den gladare. */
export function Pishi({ mood = 'happy', stage = 3, joy = 1, className }: { mood?: PishiMood; stage?: PishiStage; joy?: PishiJoy; className?: string }) {
  const s = SHAPE[stage];
  const bodyY = 176 - s.body;
  return (
    <svg className={className} viewBox="0 0 160 210" aria-hidden="true">
      <g transform={`translate(${80 + s.body * 0.8} ${bodyY + s.body * 0.55}) scale(${s.tail})`}>
        {[[0, 0, 13], [12, -16, 14], [18, -36, 14], [14, -56, 12], [4, -70, 10]].map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} fill={i % 2 ? FUR : FUR_SHADE} />
        ))}
      </g>
      <Fluff cx={80} cy={bodyY + 2} r={s.body} fill={FUR_SHADE} tufts={22} />
      <Fluff cx={80} cy={bodyY} r={s.body - 1} fill={FUR} tufts={22} />
      <Fluff cx={80} cy={bodyY - s.body * 0.25} r={s.body * 0.5} fill={FUR_LIGHT} tufts={12} tuft={0.18} />
      <ellipse cx={80 - s.body * 0.4} cy={bodyY + s.body} rx={s.body * 0.3} ry="7" fill={FUR_LIGHT} />
      <ellipse cx={80 + s.body * 0.4} cy={bodyY + s.body} rx={s.body * 0.3} ry="7" fill={FUR_LIGHT} />
      <Head stage={stage} mood={mood} joy={joy} />
      {(mood === 'cheer' || joy === 2) && (
        <>
          <Sparkle x={20} y={70} s={8} />
          <Sparkle x={144} y={40} s={6} />
          <Sparkle x={150} y={110} s={5} />
        </>
      )}
    </svg>
  );
}

/** Bara huvudet – för små ytor (t.ex. bredvid ett "Bra jobbat"). */
export function PishiHead({ mood = 'happy', stage = 3, size = 80, className }: { mood?: PishiMood; stage?: PishiStage; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="28 4 104 140" aria-hidden="true">
      <Head stage={stage} mood={mood} joy={mood === 'cheer' ? 2 : 1} />
    </svg>
  );
}
