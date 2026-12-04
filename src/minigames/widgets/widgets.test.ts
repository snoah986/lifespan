import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderCrimeHeat, renderFameRadar, renderSportsPitch, type CrimeHeatOptions, type FameRadarOptions, type SportsPitchOptions } from './index';

interface RecordedCall {
  readonly name: string;
  readonly args: readonly unknown[];
}

function fakeContext(): { ctx: CanvasRenderingContext2D; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const proxy = new Proxy({} as CanvasRenderingContext2D, {
    get(_target, property) {
      if (typeof property !== 'string') return undefined;
      if (property === 'measureText') {
        return (text: string) => {
          calls.push({ name: 'measureText', args: [text] });
          return { width: String(text).length * 5.5 };
        };
      }
      return (...args: unknown[]) => {
        calls.push({ name: property, args });
      };
    },
    set() {
      return true;
    },
  });
  return { ctx: proxy, calls };
}

const sports: SportsPitchOptions = {
  width: 640,
  height: 360,
  homeLabel: 'St. Bede',
  awayLabel: 'Northgate',
  homeScore: 2,
  awayScore: 1,
  minute: 68,
  momentum: [-0.8, -0.4, 0.2, 0.55, 0.9],
  highlights: [
    { minute: 12, side: 'away', label: 'GOAL' },
    { minute: 61, side: 'home', label: 'GOAL' },
  ],
  sport: 'football',
};

const crime: CrimeHeatOptions = {
  width: 640,
  height: 360,
  heat: 72,
  exposure: 41,
  crews: [
    { name: 'Mags', role: 'driver', readiness: 0.9, heat: 80 },
    { name: 'Tiny', role: 'muscle', readiness: 0.4, heat: 30 },
    { name: 'Nell', role: 'fence', readiness: 0.7, heat: 55 },
  ],
  territories: [
    { name: 'Docks', control: 1.4 },
    { name: 'Old town', control: 0.45 },
    { name: 'Airport', control: -2 },
  ],
};

const fame: FameRadarOptions = {
  width: 640,
  height: 360,
  reach: 82,
  pressHeat: 63,
  brandSafety: 48,
};

function numbers(calls: readonly RecordedCall[]): number[] {
  return calls.flatMap((call) => call.args.filter((arg): arg is number => typeof arg === 'number'));
}

describe('pure canvas visualizers', () => {
  it('render each board deterministically', () => {
    const renders: ReadonlyArray<[string, (ctx: CanvasRenderingContext2D) => void]> = [
      ['sports', (ctx) => renderSportsPitch(ctx, sports)],
      ['crime', (ctx) => renderCrimeHeat(ctx, crime)],
      ['fame', (ctx) => renderFameRadar(ctx, fame)],
    ];
    for (const [name, render] of renders) {
      const first = fakeContext();
      const second = fakeContext();
      render(first.ctx);
      render(second.ctx);
      expect(first.calls.length).toBeGreaterThan(20);
      expect(first.calls, name).toEqual(second.calls);
      expect(first.calls.filter((call) => call.name === 'save')).toHaveLength(1);
      expect(first.calls.filter((call) => call.name === 'restore')).toHaveLength(1);
      expect(numbers(first.calls).every((value) => Number.isFinite(value))).toBe(true);
    }
  });

  it('changes output when the underlying numbers change', () => {
    const first = fakeContext();
    const second = fakeContext();
    renderFameRadar(first.ctx, fame);
    renderFameRadar(second.ctx, { ...fame, reach: 30, pressHeat: 90 });
    expect(first.calls).not.toEqual(second.calls);
  });

  it('clamps hostile input instead of drawing non-finite geometry', () => {
    const sportsOut = fakeContext();
    renderSportsPitch(sportsOut.ctx, {
      ...sports,
      width: Number.NaN,
      height: Number.NaN,
      minute: Number.NaN,
      homeScore: Number.POSITIVE_INFINITY,
      momentum: [Number.NaN, 8, -8],
    });
    const crimeOut = fakeContext();
    renderCrimeHeat(crimeOut.ctx, {
      ...crime,
      heat: Number.POSITIVE_INFINITY,
      exposure: Number.NEGATIVE_INFINITY,
      crews: [],
      territories: [{ name: 'nowhere', control: Number.NaN }],
    });
    const fameOut = fakeContext();
    renderFameRadar(fameOut.ctx, {
      width: 120,
      height: 80,
      reach: Number.NaN,
      pressHeat: 400,
      brandSafety: -50,
    });
    for (const { calls } of [sportsOut, crimeOut, fameOut]) {
      expect(numbers(calls).every((value) => Number.isFinite(value))).toBe(true);
    }
    expect(crimeOut.calls.filter((call) => call.name === 'fillText').map((call) => call.args[0])).toContain('HEAT 0 · EXPOSURE 0');
  });

  it('stays free of DOM listeners and randomness', () => {
    for (const file of ['sportsPitch.ts', 'crimeHeat.ts', 'fameRadar.ts', 'primitives.ts']) {
      const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
      expect(source, file).not.toMatch(/\b(window|document|addEventListener|requestAnimationFrame|setTimeout|Math\.random|performance\.now)\b/);
    }
  });
});
