import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import { CAUGHT_CAP, buildResult, createJob, incidentsFrom, scoreOf, worth, type Report } from './logic';
import { occasion } from './testFixtures';

const good: Report = { haul: 1, unseen: 1, clean: true, caught: false, tried: true, noise: 10, spotted: false, alarm: false, hurt: false };
describe('what a job comes to', () => {
  it('is all of it for a full bag nobody saw go', () => { expect(scoreOf(good)).toBe(1); expect(incidentsFrom(good)).toEqual(['clean_getaway']); });
  it('is not much for standing outside all night', () => expect(scoreOf({ ...good, haul: 0, tried: false })).toBeLessThan(0.2));
  it('is capped if you are still in there, or if a shot was fired', () => { expect(scoreOf({ ...good, caught: true })).toBe(CAUGHT_CAP); expect(scoreOf({ ...good, spoiled: true })).toBe(CAUGHT_CAP); });
  it('names only what happened', () => { expect(incidentsFrom({ ...good, spotted: true, alarm: true, caught: true, hurt: true })).toEqual(['alarm_tripped', 'spotted_by_witness', 'caught_inside', 'escape_injury']); expect(incidentsFrom({ ...good, haul: 0.4 })).toEqual([]); });
  it('counts the money the engine said was there', () => {
    const input = occasion('house', { context: { stolenAmount: 4000 } }); expect(worth(input, 0.5)).toBe(2000); const r = buildResult(input, createJob(input), { ...good, haul: 0.5 }); expect(r.metrics.loot).toBe(2000); expect(MinigameResultSchema.safeParse(r).success).toBe(true);
  });
  it('gives steadier hands and quieter feet to those who have them', () => { const at = (n: number) => createJob(occasion('house', { attributes: { coordination: n, stressTolerance: n } })); expect(at(18).feet).toBeGreaterThan(at(4).feet); expect(at(18).hands).toBeGreaterThan(at(4).hands); });
});
