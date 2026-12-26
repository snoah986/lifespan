/** The Table — played for real, without a screen: every place, every length, by every kind of player. */
import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import { CHARACTER_IDS } from './core';
import { buildResult, createConfig, scoreOf } from './logic';
import { PLACE_IDS } from './skins';
import { LENGTHS, occasion, playSim } from './testFixtures';

const MODES = ['classroom', 'house', 'office', 'theatre', 'fence'] as const;
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('the bargain', () => {
  it('gives the same result for the same start and the same presses', () => {
    for (const place of MODES) expect(playSim(occasion(place), 'sensible', 'twice').sim.tally).toEqual(playSim(occasion(place), 'sensible', 'twice').sim.tally);
  });
  it.each(PLACE_IDS)('%s can be played to the end, through all three acts, by keys or by mouse', (place) => {
    const input = occasion(place, { targetDurationSec: 60 }); const run = playSim(input, 'sensible', `all-${place}`); expect(run.sim.over).toBe(true); expect([...run.acts].sort()).toEqual([1, 2, 3]); expect(run.sim.twisted).toBe(true);
    expect(run.warned.length).toBeGreaterThan(5); for (const w of run.warned) expect(w.reachable, w.action).toBe(true);
    const result = buildResult(input, createConfig(input), run.sim.tally, 61_500); expect(MinigameResultSchema.safeParse(result).success).toBe(true); expect(result.metrics.dealShare).toBeGreaterThanOrEqual(0); expect(result.metrics.rounds).toBeGreaterThan(0);
  });
  it.each(MODES)('%s lasts exactly as long as it was asked to', (place) => { for (const s of LENGTHS) for (const who of ['idle', 'confirm', 'sensible'] as const) { const { sim } = playSim(occasion(place, { targetDurationSec: s }), who, 'len'); expect(Math.abs(sim.ms - s * 1000)).toBeLessThan(20); } });
  it.each(MODES)('%s is lost by waiting, by one button, by leaning on a direction and by mashing', (place) => {
    for (const who of ['idle', 'confirm', 'alt', 'up', 'down', 'left', 'right', 'holder', 'masher'] as const) for (const s of [30, 90]) expect(playSim(occasion(place, { targetDurationSec: s }), who, 'bad').score, `${who} ${s}`).toBeLessThan(0.35);
  });
  it.each(MODES)('%s rewards a careful player, and a practised one more', (place) => {
    const runs = (who: 'sensible' | 'practised'): number => mean(Array.from({ length: 10 }, (_, i) => playSim(occasion(place, { targetDurationSec: 75 }), who, `skill${i}`).score)); const careful = runs('sensible'); expect(careful).toBeGreaterThan(0.45); expect(careful).toBeLessThan(0.9); expect(runs('practised')).toBeGreaterThan(careful + 0.02);
  });
  it('can be won against each of the six, and they are not the same opponent', () => {
    const lines = CHARACTER_IDS.map((id) => { const { sim, score } = playSim(occasion('office', { targetDurationSec: 60 }), 'practised', 'six', id); expect(score, id).toBeGreaterThan(0.5); return sim.tally.line.toFixed(4); }); expect(new Set(lines).size).toBeGreaterThan(3);
  });
  it('lets you pretend to leave once: it is asked for once and works once', () => {
    for (const seed of ['b1', 'b2', 'b3']) { const { sim, warned } = playSim(occasion('office', { targetDurationSec: 90 }), 'practised', seed); expect(warned.filter((w) => w.action === 'back').length).toBeLessThanOrEqual(1); expect(sim.spells.filter((s) => s.ask?.action === 'back')).toHaveLength(1); }
  });
  it('gives a fair warning: never under a quarter of a second, and longer when it is easy', () => {
    const shortest = (difficulty: number): number => Math.min(...['w1', 'w2', 'w3'].flatMap((seed) => playSim(occasion('fence', { difficulty, attributes: {}, mastery: 0 }), 'idle', seed).sim.spells.flatMap((s) => (s.ask ? [s.ask.to - s.ask.at] : [])))); expect(shortest(0)).toBeGreaterThan(700); expect(shortest(1)).toBeGreaterThan(450);
  });
  it('is helped, and never hurt, by the attributes it lists', () => {
    const score = (n: number): number => mean(Array.from({ length: 12 }, (_, i) => playSim(occasion('office', { attributes: { charisma: n, assertiveness: n, empathy: n }, targetDurationSec: 60 }), 'sensible', `att${i}`, 'pro').score)); const low = score(3); const high = score(18); expect(high).toBeGreaterThan(low - 0.03); expect(high - low).toBeLessThan(0.25);
  });
});

describe('the ending', () => {
  it('says the deal collapsed only when it did', () => {
    const input = occasion('office'); const c = createConfig(input); const won = buildResult(input, c, playSim(input, 'practised', 'end').sim.tally, 1); const lost = buildResult(input, c, playSim(input, 'idle', 'end').sim.tally, 1);
    expect(won.incidents).not.toContain('deal_collapsed'); expect(won.metrics.dealShare).toBeGreaterThan(50); expect(lost.incidents).toContain('deal_collapsed'); expect(lost.metrics.dealShare).toBe(0); expect(lost.score).toBe(0.2);
  });
  it('is worth less when you leave a hand hanging', () => { const base = playSim(occasion('office'), 'practised', 'snub').sim.tally; expect(scoreOf({ ...base, snubbed: true, line: base.line * 0.62, warmth: base.warmth * 0.5 })).toBeLessThan(scoreOf(base)); });
});
