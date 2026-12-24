import { describe, expect, it } from 'vitest';
import { createBot } from '../kit/bot';
import { MinigameResultSchema, type MinigameInput } from '../types';
import { along } from './city';
import { createRun, finished, incidentsOf, pointerControls, resultOf, scoreOf, stepRun } from './logic';
import { eyeOf, toScreen, toWorld } from './look';
import { resolveRouteSkin, ROUTE_SKINS } from './skins';
import { onScreen, type RunState } from './state';
import { JOBS, sampleInput, seeded } from './testFixtures';
import type { Controls } from './vehicle';

const DT = 1 / 120;
const OFF: Controls = { throttle: 0, brake: 0, steer: 0, hand: false };
const setup = (over: Partial<MinigameInput>, seed: string | number = 1): RunState => { const input = sampleInput(over); return createRun(input, resolveRouteSkin(input), seeded(seed)); };
type Hands = (s: RunState, n: number) => { c: Controls; horn: boolean };

function run(s: RunState, hands: Hands, each?: (s: RunState) => void): RunState {
  for (let n = 0; !finished(s) && n < 120 * 400; n++) { const h = hands(s, n); stepRun(s, h.c, h.horn, DT); each?.(s); s.cues.length = 0; }
  return s;
}
/** The same careful player the standard uses. */
function careful(seed: string): Hands {
  const bot = createBot('sensible', { seed }); const held = new Set<string>();
  return (s, n) => {
    let horn = false;
    if (n % 4 === 0) for (const m of bot.poll(s.ms, { warnings: s.warnings, desired: { up: s.wish.up, down: s.wish.down, left: s.wish.left, right: s.wish.right } } as never)) { if (m.pressed) { held.add(m.action); if (m.action === 'confirm') horn = true; } else held.delete(m.action); }
    return { c: { throttle: held.has('up') ? 1 : 0, brake: held.has('down') ? 1 : 0, steer: (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0), hand: held.has('alt') }, horn };
  };
}
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('the run', () => {
  it('has a job, a car and lines of its own for every skin that is sent', () => {
    for (const [name, job] of Object.entries(JOBS)) expect(resolveRouteSkin(sampleInput(job)).id).toBe(name);
    const skins = Object.values(ROUTE_SKINS);
    expect(new Set(skins.map((k) => k.brief)).size).toBe(skins.length);
    expect(new Set(skins.map((k) => k.say.won)).size).toBe(skins.length);
    for (const k of skins) expect(k.brief.split(' ').length).toBeLessThanOrEqual(10);
  });

  it('is the same drive for the same seed and the same hands', () => {
    const go = (): string => JSON.stringify(resultOf(run(setup(JOBS.taxi!, 'same'), careful('same'))));
    expect(go()).toBe(go());
    const other = resultOf(run(setup(JOBS.taxi!, 'other'), careful('same')));
    expect(JSON.stringify(other)).not.toBe(go());
  });

  for (const name of Object.keys(JOBS)) it(`${name}: waiting, leaning on a key and flailing lose; careful driving does well`, () => {
    expect(scoreOf(run(setup(JOBS[name]!), () => ({ c: OFF, horn: false })))).toBeLessThan(0.35);
    for (const c of [{ ...OFF, throttle: 1 }, { ...OFF, steer: 1 }, { ...OFF, hand: true }]) expect(scoreOf(run(setup(JOBS[name]!), () => ({ c, horn: false })))).toBeLessThan(0.35);
    const scores: number[] = [];
    for (let i = 0; i < 8; i++) {
      const s = run(setup({ ...JOBS[name]!, targetDurationSec: 30 }, i), careful(`c${i}`)); scores.push(scoreOf(s));
      const r = resultOf(s); expect(() => MinigameResultSchema.parse(r)).not.toThrow();
      expect(r.incidents.includes('crash_injury')).toBe(s.injured);
      expect(r.incidents.includes('all_jobs_delivered')).toBe(s.stops.every((x) => x.phase === 'done') && s.stops.some((x) => x.final));
      if (r.incidents.includes('clean_run')) expect(r.metrics.crashes! + r.metrics.scrapes! + r.metrics.knockedOver!).toBe(0);
      if (s.skin.mode === 'bus' || s.skin.mode === 'delivery') expect(r.incidents).not.toContain('spotted_by_patrol');
    }
    expect(mean(scores)).toBeGreaterThan(0.45); expect(mean(scores)).toBeLessThan(0.93);
  }, 60_000);

  it('lasts as long as it said, whatever it said', () => {
    for (const T of [30, 35, 60, 75, 90, 105, 120, 150]) for (const name of ['bus', 'getaway']) {
      const s = run(setup({ ...JOBS[name]!, targetDurationSec: T }), careful(`t${T}`));
      expect(s.ms / 1000, `${name} at ${T}`).toBeGreaterThanOrEqual(T * 0.9);
      expect(s.ms / 1000, `${name} at ${T}`).toBeLessThanOrEqual(T * 1.1 + 1.6);
    }
  }, 60_000);

  it('can be driven with nothing but a mouse', () => {
    const scores: number[] = [];
    for (let i = 0; i < 5; i++) {
      scores.push(scoreOf(run(setup({ ...JOBS.taxi!, targetDurationSec: 30 }, `m${i}`), (s) => {
        const l = s.line; if (!l || !s.stop || s.stop.phase !== 'ahead') return { c: OFF, horn: false };
        // Point a little way along the painted line; let the pointer come home to the bay to stop.
        const left = l.length - s.lineS; const bend = Math.max(0, Math.min(1, (s.corner.d - 40) / 260)); const at = along(l, Math.min(l.length, s.lineS + 95 + 175 * (Number.isFinite(bend) ? bend : 1)));
        const p = left < 22 ? s.me : at;
        return { c: pointerControls(s, p.x, p.y), horn: false };
      })));
    }
    expect(mean(scores)).toBeGreaterThan(0.4);
  }, 60_000);

  it('only warns of things that are on the screen', () => {
    for (const [name, job] of Object.entries(JOBS)) {
      let known = 0;
      run(setup({ ...job, targetDurationSec: 30 }, 'w'), careful('w'), (s) => {
        if (s.warnings.length === known) return; known = s.warnings.length;
        expect(s.arrivedMs, name).toBeLessThan(0); 
        const id = String(s.warnings.at(-1)!.id); const car = id.startsWith('slow') ? s.cars.find((q) => id.startsWith(`slow${q.id}:`)) : undefined;
        const at = id.startsWith('turn') ? s.corner : car; if (at) expect(onScreen(s, at.x, at.y), `${name} ${id}`).toBe(true);
      });
      expect(known, name).toBeGreaterThan(0);
    }
  }, 60_000);

  it('hurts nobody at walking pace', () => {
    const s = setup(JOBS.taxi!); run(s, () => ({ c: { ...OFF, throttle: s.me.v < 90 ? 1 : 0, steer: 0.4 }, horn: false }));
    expect(incidentsOf(s)).not.toContain('crash_injury');
  });
});

describe('the view', () => {
  it('puts the driver in the same place on every screen, and the pointer lands where it points', () => {
    const s = setup(JOBS.taxi!); for (let i = 0; i < 120; i++) stepRun(s, OFF, false, DT);
    for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1600], [3840, 2160]] as const) {
      const e = eyeOf(s, w, h); const p = toScreen(e, s.me.x, s.me.y);
      expect(p.x / w).toBeGreaterThan(0.4); expect(p.x / w).toBeLessThan(0.6); expect(p.y / h).toBeGreaterThan(0.5); expect(p.y / h).toBeLessThan(0.8);
      const q = toWorld(e, p.x, p.y); expect(Math.hypot(q.x - s.me.x, q.y - s.me.y)).toBeLessThan(0.5);
    }
  });
});
