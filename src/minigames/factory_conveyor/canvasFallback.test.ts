import { describe, expect, it } from 'vitest';
import { CanvasConveyorRenderer, pickRendererBackend } from './canvasFallback';
import { computeLayout } from './layout';
import { advanceConveyor, createConveyorConfig, createConveyorState, type Judgement } from './logic';
import { ERA_THEMES } from './skins';
import { sampleInput, seeded } from './testFixtures';

interface TextCall {
  text: string;
  x: number;
  y: number;
  align: string;
  width: number;
}

interface RectCall {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Minimal recording stand-in for a 2D context: geometry and text only, no pixels. */
function makeCtx() {
  const texts: TextCall[] = [];
  const rects: RectCall[] = [];
  let font = '10px Arial';
  let fillStyle = '#000';
  let textAlign = 'left';
  let globalAlpha = 1;
  let tx = 0;
  let ty = 0;
  const stack: Array<{
    font: string;
    fillStyle: string;
    textAlign: string;
    globalAlpha: number;
    tx: number;
    ty: number;
  }> = [];

  const sizeOf = (): number => {
    const match = /(\d+(?:\.\d+)?)px/.exec(font);
    return match ? Number(match[1]) : 10;
  };

  const ctx = {
    get font() {
      return font;
    },
    set font(value: string) {
      font = value;
    },
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: string) {
      fillStyle = value;
    },
    get strokeStyle() {
      return fillStyle;
    },
    set strokeStyle(value: string) {
      fillStyle = value;
    },
    get textAlign() {
      return textAlign;
    },
    set textAlign(value: string) {
      textAlign = value;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(value: number) {
      globalAlpha = value;
    },
    lineWidth: 1,
    textBaseline: 'alphabetic',
    save() {
      stack.push({ font, fillStyle, textAlign, globalAlpha, tx, ty });
    },
    restore() {
      const prev = stack.pop();
      if (prev) ({ font, fillStyle, textAlign, globalAlpha, tx, ty } = prev);
    },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    fill() {},
    stroke() {},
    clearRect() {},
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x: x + tx, y: y + ty, w, h });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      rects.push({ x: x + tx, y: y + ty, w, h });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x: x + tx, y: y + ty, align: textAlign, width: text.length * sizeOf() * 0.6 });
    },
    measureText(text: string) {
      return { width: text.length * sizeOf() * 0.6 };
    },
    setLineDash() {},
    setTransform() {
      tx = 0;
      ty = 0;
    },
    translate(x: number, y: number) {
      tx += x;
      ty += y;
    },
    rotate() {},
    scale() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, rects };
}

const theme = ERA_THEMES.enamel;

function buildState() {
  const input = sampleInput();
  const state = createConveyorState(createConveyorConfig(input));
  const rng = seeded(7);
  // Run a few frames so crates are on the belt.
  for (let i = 0; i < 12; i += 1) advanceConveyor(state, 200, rng);
  return state;
}

const JUDGEMENT: Judgement = {
  kind: 'perfect',
  itemId: 1,
  itemKind: 'good',
  progress: 0.74,
  distance: 0.01,
  correct: true,
  combo: 3,
};

describe('factory conveyor Canvas 2D fallback', () => {
  it('selects a backend when WebGL fails', () => {
    expect(pickRendererBackend(true, true)).toBe('pixi');
    expect(pickRendererBackend(true, false)).toBe('pixi');
    expect(pickRendererBackend(false, true)).toBe('canvas');
    expect(pickRendererBackend(false, false)).toBe('none');
  });

  it('draws a complete, in-bounds scene at compact and large sizes', () => {
    for (const [width, height] of [
      [360, 280],
      [1024, 640],
      [1920, 1080],
      [3840, 2160],
    ] as const) {
      const layout = computeLayout(width, height);
      const state = buildState();
      const renderer = new CanvasConveyorRenderer(theme);
      const { ctx, texts, rects } = makeCtx();

      renderer.judge(JUDGEMENT, layout);
      renderer.draw(ctx, layout, state, { paused: false, finished: false, finalScore: 0, dtMs: 16 });

      expect(texts.length).toBeGreaterThan(10);
      expect(rects.length).toBeGreaterThan(10);
      // Crates ride the belt edges, so allow belt-height slack for scenery, but the HUD
      // and the three controls must sit wholly inside the surface.
      const slack = layout.belt.h * 1.2;
      for (const rect of rects) {
        expect(Number.isFinite(rect.x)).toBe(true);
        expect(Number.isFinite(rect.y)).toBe(true);
        expect(Number.isFinite(rect.w)).toBe(true);
        expect(Number.isFinite(rect.h)).toBe(true);
        expect(rect.x).toBeGreaterThanOrEqual(-slack);
        expect(rect.y).toBeGreaterThanOrEqual(-slack);
        expect(rect.x + rect.w).toBeLessThanOrEqual(width + slack);
        expect(rect.y + rect.h).toBeLessThanOrEqual(height + slack);
      }
      for (const control of [layout.acceptButton, layout.rejectButton, layout.passChute, layout.hud]) {
        expect(control.x).toBeGreaterThanOrEqual(0);
        expect(control.y).toBeGreaterThanOrEqual(0);
        expect(control.x + control.w).toBeLessThanOrEqual(width + 0.5);
        expect(control.y + control.h).toBeLessThanOrEqual(height + 0.5);
      }
      for (const control of [layout.acceptButton, layout.rejectButton, layout.passChute]) {
        expect(
          rects.some(
            (rect) => Math.abs(rect.x - control.x) < 0.01 && Math.abs(rect.w - control.w) < 0.01,
          ),
        ).toBe(true);
      }
      for (const text of texts) {
        expect(Number.isFinite(text.x)).toBe(true);
        expect(Number.isFinite(text.y)).toBe(true);
        expect(text.y).toBeGreaterThanOrEqual(0);
        expect(text.y).toBeLessThanOrEqual(height + 1);
        // Truncation keeps each line inside the surface for every alignment.
        if (text.align === 'left') expect(text.x + text.width).toBeLessThanOrEqual(width + 4);
        if (text.align === 'right') expect(text.x - text.width).toBeGreaterThanOrEqual(-4);
        if (text.align === 'center') {
          expect(text.x - text.width / 2).toBeGreaterThanOrEqual(-4);
          expect(text.x + text.width / 2).toBeLessThanOrEqual(width + 4);
        }
      }
      // The HUD clock, score and controls are all present.
      expect(texts.some((text) => text.text === 'ACCEPT')).toBe(true);
      expect(texts.some((text) => text.text.includes('COMBO'))).toBe(true);
      expect(texts.some((text) => text.text === 'PASS')).toBe(true);
    }
  });

  it('keeps the pause and result overlays readable', () => {
    const layout = computeLayout(1280, 720);
    const state = buildState();
    const renderer = new CanvasConveyorRenderer(theme);

    const paused = makeCtx();
    renderer.draw(paused.ctx, layout, state, { paused: true, finished: false, finalScore: 0, dtMs: 0 });
    expect(paused.texts.some((text) => text.text === 'PAUSED')).toBe(true);
    expect(paused.texts.some((text) => text.text.includes('resumes the line'))).toBe(true);

    const finished = makeCtx();
    state.finished = true;
    renderer.draw(finished.ctx, layout, state, {
      paused: false,
      finished: true,
      finalScore: 0.82,
      dtMs: 0,
    });
    expect(finished.texts.some((text) => text.text === 'SHIFT OVER')).toBe(true);
    expect(finished.texts.some((text) => text.text === '0.82')).toBe(true);
    for (const text of finished.texts) {
      expect(text.text).not.toContain('undefined');
      expect(text.text).not.toContain('NaN');
    }
  });

  it('animates the belt and gauges across frames without drifting out of bounds', () => {
    const layout = computeLayout(900, 600);
    const state = buildState();
    const renderer = new CanvasConveyorRenderer(theme);
    const frames: TextCall[][] = [];
    for (let i = 0; i < 5; i += 1) {
      const { ctx, texts } = makeCtx();
      renderer.draw(ctx, layout, state, { paused: false, finished: false, finalScore: 0, dtMs: 16 });
      frames.push(texts);
    }
    expect(frames).toHaveLength(5);
    const gauges = frames[4]!.filter((text) => text.text.startsWith('ENERGY') || text.text.startsWith('FOCUS'));
    expect(gauges).toHaveLength(2);
    for (const gauge of gauges) {
      expect(gauge.width).toBeLessThanOrEqual(layout.hud.w);
    }
  });
});
