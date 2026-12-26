/**
 * Health, ageing and death (Milestone 1: simple but era-aware).
 * Annual mortality follows a Gompertz curve scaled by era (people die younger in 1950 than in 2010) and by the
 * person's health. Health drifts down with age, faster under stress, slower with fitness.
 */
import { yearOfDay } from '../engine/calendar';
import type { RandomStream } from '../engine/rng';
import { ageOf, clamp, isAlive, type Sim } from '../engine/sim';
import type { Person } from '../engine/state';
import { fateOf, kinYear, settleKin } from '../npc/heredity';
import { lovesYear, moodBase } from '../npc/loves';
import { baseAnnualMortality, causesAt } from './mortality';

export { baseAnnualMortality, eraFactor } from './mortality';

export function annualMortality(p: Person, year: number, age: number): number {
  const healthMod = clamp((110 - p.health) / 60, 0.4, 2.5);
  const constitution = 1.2 - (p.attributes.healthConstitution / 20) * 0.4;
  return Math.min(0.9, baseAnnualMortality(age, year) * healthMod * constitution);
}

export const pickCause = (rng: RandomStream, age: number, year: number): string => rng.weighted(causesAt(age, year));

/** Probability of dying within a step of `stepDays`. */
export function stepMortality(p: Person, year: number, age: number, stepDays: number): number {
  return withinStep(annualMortality(p, year, age), stepDays);
}
export function withinStep(q: number, stepDays: number): number {
  return 1 - Math.pow(1 - q, stepDays / 365.25);
}

/** Yearly health drift for anyone (player or NPC). */
export function ageHealth(p: Person, age: number, rng: RandomStream): void {
  if (age < 35) {
    p.health = clamp(p.health + rng.int(-1, 2), 0, 100);
  } else {
    const decline = (age - 30) / 25 + (p.stress > 60 ? 1 : 0) - p.attributes.fitness / 20;
    p.health = clamp(p.health - Math.max(0, Math.round(decline + rng.next() * 1.5)), 0, 100);
  }
  // Mood drifts back to their own middle, which is set by whether they get what makes them happy (npc/loves.ts).
  p.stress = clamp(Math.round(p.stress + (28 - p.stress) * 0.25), 0, 100);
  // Nobody stays elated for long under real strain.
  const settled = moodBase(p, age) - Math.max(0, p.stress - 50) * 0.6;
  p.happiness = clamp(Math.round(p.happiness + (settled - p.happiness) * 0.2), 0, 100);
}

/** Yearly tick for NPCs: age them and let some die. Returns the ones who died this year. */
export function tickNpcsYearly(sim: Sim): string[] {
  const s = sim.state;
  const year = yearOfDay(s.day);
  const died: string[] = [];
  settleKin(sim);
  for (const npc of Object.values(s.npcs)) {
    if (!isAlive(npc)) continue;
    const age = ageOf(npc, s.day);
    if (age < 0) continue;
    const without = lovesYear(s, npc, age);
    ageHealth(npc, age, sim.rng.npc);
    // Family falls ill, or does not, by what was handed down; everybody else dies by the table.
    kinYear(sim, npc, age, without);
    const fate = fateOf(sim, npc.id, annualMortality(npc, year, age), age, year);
    if (sim.rng.health.chance(fate.q)) {
      npc.deathDay = s.day;
      npc.deathCause = fate.said(sim.rng.health.weighted(fate.causes));
      npc.tier = 'frozen';
      died.push(npc.id);
    }
  }
  return died;
}

/** "in a road accident" → "road accident" (for infoboxes and statistics). */
export function causeLabel(cause: string): string {
  return cause.replace(/^(of|in|after|with) (an? )?/, '');
}
