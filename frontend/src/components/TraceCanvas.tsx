import { useCallback, useEffect, useRef, useState } from 'react';
import { downsample, maskFromRgba, scoreTrace, TOLERANCE, type TraceResult } from '../lib/trace';
import type { AgeBand } from '../lib/api';

export type Point = { x: number; y: number };
export type Stroke = Point[];

export const FONT_FAMILY = "Vazirmatn, 'Noto Naskh Arabic', Tahoma, sans-serif";
const SCORE_SIZE = 200; // upplösning för bedömning (CSS-pixlar skalas hit)
const DOWNSAMPLE = 4;

interface Layout {
  fontPx: number;
  x: number;
  y: number;
}

/** Placerar glyfens bläck mitt i rutan oavsett form (början/slut sitter olika). */
function layoutGlyph(ctx: CanvasRenderingContext2D, text: string, size: number): Layout {
  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const measure = (fontPx: number) => {
    ctx.font = `${fontPx}px ${FONT_FAMILY}`;
    const m = ctx.measureText(text);
    const left = m.actualBoundingBoxLeft ?? 0;
    const right = m.actualBoundingBoxRight ?? fontPx * 0.5;
    const ascent = m.actualBoundingBoxAscent ?? fontPx * 0.7;
    const descent = m.actualBoundingBoxDescent ?? fontPx * 0.2;
    return { left, ascent, inkW: Math.max(1, left + right), inkH: Math.max(1, ascent + descent) };
  };
  // Skala så att bläcket fyller ~70 % av rutan (stora mål för små fingrar).
  const base = size * 0.5;
  const b = measure(base);
  const fontPx = Math.round(Math.min(base * Math.min((size * 0.7) / b.inkW, (size * 0.7) / b.inkH), size * 1.4));
  const m = measure(fontPx);
  return { fontPx, x: (size - m.inkW) / 2 + m.left, y: (size - m.inkH) / 2 + m.ascent };
}

function drawGlyph(ctx: CanvasRenderingContext2D, text: string, size: number, color: string) {
  const l = layoutGlyph(ctx, text, size);
  ctx.fillStyle = color;
  ctx.fillText(text, l.x, l.y);
}

function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[], width: number, color: string) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    if (s.length === 1) {
      ctx.beginPath();
      ctx.arc(s[0].x, s[0].y, width / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    s.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
}

export function inkWidth(size: number) {
  return Math.max(14, size * 0.075);
}

/** Bedömer strecken (i koordinater för en ruta med sidan `size`) mot glyfen. */
export function evaluateWithCanvas(text: string, strokes: Stroke[], size: number, ageBand: AgeBand): TraceResult | null {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = SCORE_SIZE;
    c.height = SCORE_SIZE;
    return c.getContext('2d', { willReadFrequently: true });
  };
  const g = make();
  const k = make();
  if (!g || !k) return null;
  const scale = SCORE_SIZE / size;
  drawGlyph(g, text, SCORE_SIZE, '#000');
  const scaled = strokes.map((s) => s.map((p) => ({ x: p.x * scale, y: p.y * scale })));
  drawStrokes(k, scaled, inkWidth(size) * scale, '#000');
  const template = downsample(maskFromRgba(g.getImageData(0, 0, SCORE_SIZE, SCORE_SIZE).data, SCORE_SIZE, SCORE_SIZE), DOWNSAMPLE);
  const ink = downsample(maskFromRgba(k.getImageData(0, 0, SCORE_SIZE, SCORE_SIZE).data, SCORE_SIZE, SCORE_SIZE), DOWNSAMPLE);
  return scoreTrace(template, ink, TOLERANCE[ageBand], 2);
}

export type Evaluator = (text: string, strokes: Stroke[], size: number, ageBand: AgeBand) => TraceResult | null;

interface Props {
  text: string;
  ageBand: AgeBand;
  onResult: (r: TraceResult) => void;
  evaluate?: Evaluator;
  /** Ökas för att sudda. */
  resetKey?: number;
  label: string;
  /** Färg på bokstaven som ska spåras och på det barnet ritar (t.ex. krita på svarta tavlan). */
  guideColor?: string;
  inkColor?: string;
}

export function TraceCanvas({ text, ageBand, onResult, evaluate = evaluateWithCanvas, resetKey = 0, label, guideColor, inkColor = 'rgba(232, 116, 59, 0.85)' }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const drawing = useRef(false);
  const [size, setSize] = useState(300);
  const [fontReady, setFontReady] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setSize(Math.max(220, Math.min(420, Math.floor(el.clientWidth || 300))));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts?.load) {
      setFontReady(true);
      return;
    }
    fonts.load(`100px Vazirmatn`, text).finally(() => alive && setFontReady(true));
    return () => {
      alive = false;
    };
  }, [text]);

  const prepare = (canvas: HTMLCanvasElement | null) => {
    if (!canvas) return null;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    return ctx;
  };

  const redrawInk = useCallback(() => {
    const ctx = prepare(inkRef.current);
    if (ctx) drawStrokes(ctx, strokes.current, inkWidth(size), inkColor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, inkColor]);

  useEffect(() => {
    const ctx = prepare(guideRef.current);
    if (ctx && fontReady) {
      // Hjälplinje (baslinjen) och bokstaven som ska spåras.
      const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      drawGlyph(ctx, text, size, guideColor ?? (dark ? 'rgba(120, 220, 200, 0.35)' : 'rgba(31, 122, 109, 0.28)'));
    }
    strokes.current = [];
    redrawInk();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, size, fontReady, resetKey, guideColor]);

  const point = (e: React.PointerEvent): Point => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const sx = r.width ? size / r.width : 1;
    const sy = r.height ? size / r.height : 1;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  };

  const onDown = (e: React.PointerEvent) => {
    e.preventDefault();
    try {
      // Håll kvar strecket även om fingret glider utanför rutan.
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* pekaren kan redan vara släppt (snabba tryck) – rita ändå */
    }
    drawing.current = true;
    strokes.current.push([point(e)]);
    redrawInk();
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    strokes.current[strokes.current.length - 1].push(point(e));
    redrawInk();
  };
  const onUp = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const result = evaluate(text, strokes.current, size, ageBand);
    if (result) onResult(result);
  };

  return (
    <div className="trace-wrap" ref={wrapRef}>
      <div className="trace-box" style={{ width: size, height: size }}>
        <canvas ref={guideRef} className="trace-layer" style={{ width: size, height: size }} aria-hidden="true" />
        <canvas
          ref={inkRef}
          className="trace-layer trace-ink"
          style={{ width: size, height: size }}
          role="img"
          aria-label={label}
          data-testid="trace-surface"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerLeave={onUp}
        />
      </div>
    </div>
  );
}
