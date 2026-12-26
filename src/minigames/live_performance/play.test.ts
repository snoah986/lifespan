import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import type { MinigameAction } from '../types';
import { createConfig, createShow, finaleLanded, walkedOut } from './logic';
import { sceneFor } from './scenes';
import { LENGTHS, PLACE_IDS, occasion, playShow, seeded, type Who } from './testFixtures';

const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
const SEEDS = ['one', 'two', 'three', 'four', 'five'];

describe.each(PLACE_IDS)('%s', (place) => {
  it('cannot be won by waiting, leaning on a key, one key over and over, or mashing', () => {
    for (const s of [30, 105]) for (const who of ['idle', 'holder', 'masher', 'up', 'down', 'left', 'right', 'confirm', 'alt'] as Who[]) { const v = mean(SEEDS.slice(0, 3).map((q) => playShow(occasion(place, { targetDurationSec: s }), who, q).score)); expect(v, `${who} at ${s}`).toBeLessThan(0.35); }
  });
  it('rewards care, and practice more', () => {
    for (const s of [30, 75, 105]) { const care = mean(SEEDS.map((q) => playShow(occasion(place, { targetDurationSec: s }), 'sensible', q).score)); const skill = mean(SEEDS.map((q) => playShow(occasion(place, { targetDurationSec: s }), 'practised', q).score)); expect(care).toBeGreaterThanOrEqual(0.45); expect(care).toBeLessThanOrEqual(0.9); expect(skill).toBeGreaterThan(care + 0.02); }
  });
  it('has three acts, a twist in the middle and an end that lands, at every length', () => {
    for (const s of LENGTHS) { const r = playShow(occasion(place, { targetDurationSec: s }), 'practised', 'acts'); expect([...r.acts].sort()).toEqual([1, 2, 3]); expect(r.show.twisted && r.show.joined && r.show.over).toBe(true); expect(r.show.score.twist / r.show.end).toBeGreaterThan(0.3); expect(r.show.score.twist / r.show.end).toBeLessThan(0.55); expect(finaleLanded(r.show)).toBe(true); expect(walkedOut(r.show)).toBe(false); expect(r.show.end).toBe(s * 1000); }
  });
  it('is the same show for the same seed and presses', () => {
    const go = () => { const r = playShow(occasion(place), 'sensible', 'again'); return JSON.stringify([r.score, r.show.tally, r.show.mood, r.show.score]); }; expect(go()).toBe(go());
  });
  it('only asks for what is already on show, with time to answer', () => {
    playShow(occasion(place, { difficulty: 1 }), 'idle', 'fair', (s) => { for (const w of s.warnings()) { const c = s.score.cues.find((x) => x.id === w.id)!; expect(c.show).toBeLessThan(c.tell); expect(s.ms).toBeGreaterThanOrEqual(c.tell); expect(c.to - c.tell).toBeGreaterThan(280); } });
  });
  it('can be played with the mouse alone', () => {
    const input = occasion(place); const show = createShow(createConfig(input), seeded('mouse')); const scene = sceneFor({ show, config: createConfig(input), input }, createRng('mouse', 'minigame')); let missing = 0;
    while (!show.over) { scene.step(1000 / 60); const w = show.warnings()[0]; const c = w ? { action: w.action!, atMs: w.atMs } : undefined; let press: MinigameAction[] = []; if (c && show.ms - c.atMs > 200) { const found = new Set<MinigameAction>(); for (let x = 60; x < 1600; x += 90) for (let y = 40; y < 900; y += 60) found.add(scene.hit(x, y)); if (!found.has(c.action)) missing++; press = [c.action]; } const d = show.desired(); show.step(1000 / 60, press, (a) => d[a] === true); for (const e of show.events.splice(0)) scene.on?.(e); }
    expect(missing).toBe(0);
  });
});

it('gives the walking voter a hearing only if you go to them', () => {
  let far = 0; playShow(occasion('hustings', { targetDurationSec: 60 }), 'practised', 'walk', (s) => { far = Math.max(far, Math.abs(s.x)); }); expect(far).toBeGreaterThan(0.5);
});
