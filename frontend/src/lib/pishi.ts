/**
 * Pishi växer från kattunge till vuxen katt med barnets dagsserie.
 *
 * Storleken följer den längsta serien barnet haft, så Pishi krymper aldrig om
 * barnet missar en dag (inget dåligt samvete). Glädjen följer den pågående serien.
 */
export type PishiStage = 0 | 1 | 2 | 3;
export type PishiJoy = 0 | 1 | 2;

/** Antal dagar i rad som krävs för varje steg: kattunge, liten, ung, vuxen. */
export const STAGE_DAYS = [0, 2, 4, 7] as const;

export function pishiStage(longestStreak: number): PishiStage {
  let stage: PishiStage = 0;
  STAGE_DAYS.forEach((days, i) => {
    if (longestStreak >= days) stage = i as PishiStage;
  });
  return stage;
}

/** Dagar kvar till nästa steg, eller null när Pishi är fullvuxen. */
export function daysToNextStage(longestStreak: number): number | null {
  const next = STAGE_DAYS.find((d) => d > longestStreak);
  return next === undefined ? null : next - longestStreak;
}

export function pishiJoy(currentStreak: number, activeToday: boolean): PishiJoy {
  if (currentStreak >= 3) return 2;
  if (currentStreak >= 1 || activeToday) return 1;
  return 0;
}
