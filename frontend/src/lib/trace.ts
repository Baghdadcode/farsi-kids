/**
 * Bedömning av spårning. Bokstaven (mallen) och barnets streck rastreras till
 * alfa-masker av samma storlek. Vi mäter
 *  - täckning: hur stor del av bokstaven som strecken täcker
 *  - precision: hur stor del av strecken som ligger på (eller nära) bokstaven
 * Funktionerna är rena så att de kan testas utan canvas.
 */

export interface Mask {
  width: number;
  height: number;
  /** 1 = ifylld, 0 = tom. Längd width*height. */
  data: Uint8Array;
}

export interface TraceResult {
  coverage: number;
  precision: number;
  /** 0–100 */
  score: number;
  passed: boolean;
}

export interface Tolerance {
  minCoverage: number;
  minPrecision: number;
}

/** Yngre barn (6–9) får mer förlåtande bedömning. */
export const TOLERANCE: Record<'6-9' | '10-15', Tolerance> = {
  '6-9': { minCoverage: 0.5, minPrecision: 0.55 },
  '10-15': { minCoverage: 0.65, minPrecision: 0.7 },
};

/** Gör om RGBA-pixlar till en mask (alfa över tröskel). */
export function maskFromRgba(rgba: Uint8ClampedArray, width: number, height: number, threshold = 64): Mask {
  const data = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) data[i] = rgba[i * 4 + 3] >= threshold ? 1 : 0;
  return { width, height, data };
}

/** Förstorar masken med radie r (kvadratiskt grannskap). */
export function dilate(mask: Mask, r: number): Mask {
  const { width, height, data } = mask;
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[y * width + x]) continue;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < width) out[yy * width + xx] = 1;
        }
      }
    }
  }
  return { width, height, data: out };
}

export function scoreTrace(template: Mask, ink: Mask, tolerance: Tolerance, slack = 2): TraceResult {
  if (template.width !== ink.width || template.height !== ink.height) {
    throw new Error('Maskerna måste ha samma storlek');
  }
  const near = dilate(template, slack);
  let templateCount = 0;
  let covered = 0;
  let inkCount = 0;
  let inkOnTarget = 0;
  for (let i = 0; i < template.data.length; i++) {
    const t = template.data[i];
    const k = ink.data[i];
    if (t) {
      templateCount++;
      if (k) covered++;
    }
    if (k) {
      inkCount++;
      if (near.data[i]) inkOnTarget++;
    }
  }
  const coverage = templateCount ? covered / templateCount : 0;
  const precision = inkCount ? inkOnTarget / inkCount : 0;
  const passed = coverage >= tolerance.minCoverage && precision >= tolerance.minPrecision;
  const score = Math.round(100 * Math.min(1, coverage / 0.85) * Math.min(1, precision / 0.9));
  return { coverage, precision, score, passed };
}

/** Skalar ned en mask (max-pooling) för snabbare bedömning. */
export function downsample(mask: Mask, factor: number): Mask {
  const width = Math.floor(mask.width / factor);
  const height = Math.floor(mask.height / factor);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let dy = 0; dy < factor && !v; dy++) {
        for (let dx = 0; dx < factor && !v; dx++) {
          v = mask.data[(y * factor + dy) * mask.width + (x * factor + dx)];
        }
      }
      data[y * width + x] = v;
    }
  }
  return { width, height, data };
}
