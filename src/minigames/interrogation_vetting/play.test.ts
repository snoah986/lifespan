import { describe, expect, it } from 'vitest';
import { newTally } from './core';
import { endingOf, metricsOf, createConfig, scoreOf } from './logic';
import { VENUES } from './skins';
import { occasion, playSim, simFor } from './testFixtures';

const SEEDS = ['m', 'n', 'o', 'p', 'q', 'r', 's', 't'];
const mean = (x: number[]): number => x.reduce((a, b) => a + b, 0) / x.length;
/** One occasion for each way of playing. */
const MODES = ['police', 'sting', 'doorstep', 'corridor'] as const;

describe('a whole conversation', () => {
  it.each(VENUES)('%s runs its full length at every length, in three acts', (venue) => {
    for (const seconds of [30, 35, 60, 90, 105, 150]) { const r = playSim(occasion(venue, { targetDurationSec: seconds }), 'sensible', `len-${seconds}`); expect(r.mode.ms).toBeGreaterThanOrEqual(seconds * 1000); expect(r.mode.ms).toBeLessThan(seconds * 1000 + 40); expect(r.acts).toEqual(new Set([1, 2, 3])); }
  });
  it.each(VENUES)('%s: care pays, practice pays more, noise does not', (venue) => {
    const at = (who: Parameters<typeof playSim>[1]): number => mean(SEEDS.map((s) => playSim(occasion(venue, { targetDurationSec: 30 }), who, s).score));
    const [idle, mash, care, good] = [at('idle'), at('masher'), at('sensible'), at('practised')];
    expect(idle).toBeLessThan(0.35); expect(mash).toBeLessThan(0.35); expect(care).toBeGreaterThan(0.55); expect(care).toBeLessThan(0.95); expect(good).toBeGreaterThan(care); expect(care).toBeGreaterThan(mash + 0.3);
  });
  it.each(MODES)('%s cannot be won with one button', (venue) => {
    for (const a of ['up', 'down', 'left', 'right', 'confirm', 'alt'] as const) expect(mean(SEEDS.map((s) => playSim(occasion(venue, { targetDurationSec: 60 }), a, s).score)), a).toBeLessThan(0.35);
  });
  it.each(VENUES)('%s can be played with the mouse: everything it asks for can be clicked', (venue) => {
    const r = playSim(occasion(venue, { targetDurationSec: 75 }), 'practised', 'mouse'); expect(r.warned.length).toBeGreaterThan(8); expect(r.warned.filter((w) => !w.reachable)).toEqual([]);
  });
  it('is the same conversation from the same seed, and another from another', () => {
    const go = (s: string) => playSim(occasion('vetting'), 'sensible', s); expect(go('one').tally).toEqual(go('one').tally); expect([...go('one').questions]).not.toEqual([...go('two').questions]);
  });
  it('brings back what was said, and catches a different answer', () => {
    // Always say the first thing that floats up on the left: sooner or later that is a different thing.
    const r = playSim(occasion('police', { targetDurationSec: 90 }), 'left', 'slip'); expect(r.tally.recalls).toBeGreaterThan(2); expect(r.tally.caught).toBeGreaterThan(0); expect(r.tally.caught).toBe(r.tally.recalls - r.tally.recallsRight);
  });
  it('gives you a shield when you ask for a solicitor, and it costs little', () => {
    const sim = simFor(occasion('police', { skin: { id: 'police_interview_1970s', jobId: 'docker', label: 'x', palette: '1970s' } }), 'brief') as import('./roomSim').RoomSim; const none = { pressed: () => false, held: () => false };
    while (sim.phase !== 'reply') sim.step(none, 8); for (let i = 0; i < 20; i++) sim.step(none, 8); sim.step({ pressed: (a) => a === 'down', held: () => false }, 8);
    expect(sim.counsel).toBe(true); expect(sim.shield).toBe(true); expect(sim.tally.answered).toBe(1); expect(sim.thoughts.length).toBeGreaterThan(0);
  });
});

describe('the reckoning', () => {
  it('only says you were caught when you were caught in a lie', () => {
    const t = newTally(); expect(scoreOf(t)).toBe(0); expect(endingOf(t)).toBe('doubt'); t.caught = 5; t.lastCaught = true; expect(endingOf(t)).toBe('doubt'); t.lies = 1; expect(endingOf(t)).toBe('caught');
    expect(metricsOf(t, createConfig(occasion('police'))).cleared).toBe(0); expect(metricsOf(newTally(), createConfig(occasion('police'))).cleared).toBe(1);
  });
});
