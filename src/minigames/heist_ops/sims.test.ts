import { describe, expect, it } from 'vitest';
import { createJob } from './logic';
import { openPlay } from './open';
import { SneakPlay, type Buttons, type Playing } from './sims';
import { HoldupPlay, NEAR } from './holdup';
import { FRONT, TailPlay } from './tail';
import { VENUE_IDS, drive, occasion, seeded } from './testFixtures';

const still: Buttons = { mx: 0, my: 0, use: false, alt: false, whistle: false, swap: false, done: false };
const start = (v: (typeof VENUE_IDS)[number], seconds = 60): Playing => openPlay(createJob(occasion(v, { targetDurationSec: seconds })), seeded(v));
const run = (p: Playing, ms: number, b: Buttons = still): void => { for (let t = 0; t < ms && !p.over; t += 1000 / 60) p.step(b, 1000 / 60); };

describe('every job', () => {
  it.each(VENUE_IDS.map((v) => [v] as const))('%s: three acts, over on time, and waiting gets you nothing', (v) => {
    const p = start(v, 40); const acts = new Set<number>(); let t = 0; while (!p.over && t < 60000) { p.step(still, 1000 / 60); t += 1000 / 60; acts.add(p.act); }
    expect(Math.abs(t - 40000)).toBeLessThan(200); expect([...acts]).toEqual([1, 2, 3]); expect(p.report().haul).toBe(0);
  });
  it.each(VENUE_IDS.map((v) => [v] as const))('%s: somebody who knows the job comes out with something', (v) => { const best = Math.max(...[1, 2, 3].map((i) => drive(occasion(v), 'practised', `s${i}`).score)); expect(best).toBeGreaterThan(0.4); });
});
describe('the mouse', () => {
  it('walks you there', () => { const p = start('house') as SneakPlay; const me = p.s.thieves[0]!; const x = me.x + 90; p.step({ ...still, click: { x, y: me.y, brisk: false } }, 1000 / 60); run(p, 2500); expect(Math.abs(me.x - x)).toBeLessThan(14); });
  it('follows somebody down a street, and hides behind a paper', () => {
    const p = start('mugging') as TailPlay; const x = p.s.you.x; p.step({ ...still, click: { x: x + 100, y: 560, brisk: false } }, 1000 / 60); run(p, 1500); expect(p.s.you.x).toBeGreaterThan(x + 80);
    p.step({ ...still, click: { x: p.s.you.x, y: p.s.you.y - 32, brisk: false } }, 1000 / 60); expect(p.s.you.paperMs).toBeGreaterThan(0);
  });
  it('has a quiet word with whoever you point at', () => { const p = start('robbery') as HoldupPlay; const hero = p.s.souls.find((q) => q.kind === 'hero')!; hero.trouble = 'rush'; hero.dare = 0; p.step({ ...still, click: { x: hero.x, y: hero.y - 30, brisk: false } }, 1000 / 60); run(p, 4000); expect(p.s.tally.calmed).toBe(1); });
});
describe('the tail', () => {
  it('turns round after giving you a moment’s notice, and a newspaper is worth having', () => {
    const fear = (paper: boolean): number => { const p = start('mugging') as TailPlay; p.s.you.x = p.s.mark.x - 200; p.s.mark.next = 1; let told = 0; for (let i = 0; i < 150; i++) { const tell = p.s.mark.mood === 'tell'; if (tell) told++; p.step({ ...still, alt: paper && told === 20 && tell }, 1000 / 60); } expect(told).toBeGreaterThan(30); return p.s.mark.fear; };
    expect(fear(true)).toBeLessThan(fear(false) * 0.5);
  });
  it('is over in a second and not forgotten: they stop, and the street comes', () => {
    const p = start('mugging') as TailPlay; p.s.you.x = p.s.mark.x - 20; p.s.you.y = p.s.mark.y; p.step({ ...still, use: true }, 1000 / 60); expect(p.s.mark.mood).toBe('robbed'); expect(p.s.law.on).toBe(true); expect(p.s.got).toBeLessThan(1); // under a lamp, so seen
    expect(p.s.alley).toBeGreaterThan(0); expect(p.s.bins).toHaveLength(3); expect(p.s.bins.every((b) => b.y < FRONT)).toBe(true);
  });
});
describe('the hold-up', () => {
  it('goes wrong by itself if nobody is spoken to', () => { const p = start('robbery') as HoldupPlay; run(p, 59000); expect(p.s.alarm).toBe(true); expect(p.report().spotted).toBe(true); });
  it('lets a quiet word stop a hand on its way to the button', () => { const p = start('robbery') as HoldupPlay; const c = p.s.souls[1]!; c.trouble = 'button'; c.dare = 0.8; p.s.you.x = c.x; p.s.you.y = 352; expect(352 - c.y).toBeLessThan(NEAR); p.step({ ...still, use: true }, 1000 / 60); expect(c.trouble).toBe('none'); });
  it('counts nothing carried by somebody still inside', () => { const p = start('robbery', 40) as HoldupPlay; run(p, 41000); expect(p.report().haul).toBe(0); expect(p.report().caught).toBe(true); });
});
