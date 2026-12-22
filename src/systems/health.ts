/**
 * Health, ageing and death (Milestone 1: simple but era-aware).
 * Annual mortality follows a Gompertz curve scaled by era (people die younger in 1950 than in 2010) and by the
 * person's health. Health drifts down with age, faster under stress, slower with fitness.
 */
import { yearOfDay } from '../engine/calendar';
import type { RandomStream } from '../engine/rng';
import { ageOf, clamp, isAlive, type Sim } from '../engine/sim';
import type { Person } from '../engine/state';

/** Era multiplier on adult mortality: 1.5 in 1945 → 1.0 by 2000 → 0.85 by 2040. */
export function eraFactor(year: number): number {
  if (year <= 1945) return 1.5;
  if (year <= 2000) return 1.5 - ((year - 1945) / 55) * 0.5;
  return Math.max(0.85, 1 - ((year - 2000) / 40) * 0.15);
}

/** Annual probability of death at an age, before personal modifiers. */
export function baseAnnualMortality(age: number, year: number): number {
  if (age < 1) return year < 1960 ? 0.025 : year < 1990 ? 0.012 : 0.005;
  if (age < 15) return 0.0004;
  const gompertz = 0.00004 * Math.exp(0.092 * age);
  return Math.min(0.6, gompertz * eraFactor(year));
}

export function annualMortality(p: Person, year: number, age: number): number {
  const healthMod = clamp((110 - p.health) / 60, 0.4, 2.5);
  const constitution = 1.2 - (p.attributes.healthConstitution / 20) * 0.4;
  return Math.min(0.9, baseAnnualMortality(age, year) * healthMod * constitution);
}

/** Causes are written as the words after "died": "of cancer", "in a road accident". */
const CAUSES: { cause: string; minAge: number; weight: (age: number, year: number) => number }[] = [
  { cause: 'of heart disease', minAge: 30, weight: (a, y) => (a > 45 ? 3 : 0.5) * (y < 1990 ? 1.4 : 0.9) },
  { cause: 'of cancer', minAge: 25, weight: (a) => (a > 50 ? 3 : 1) },
  { cause: 'after a stroke', minAge: 40, weight: (a) => (a > 65 ? 2 : 0.6) },
  { cause: 'of pneumonia', minAge: 0, weight: (a, y) => (a > 75 ? 1.5 : 0.3) + (y < 1960 ? 0.5 : 0) },
  { cause: 'with dementia', minAge: 70, weight: (a) => (a > 80 ? 2 : 0.5) },
  { cause: 'in a road accident', minAge: 5, weight: (a) => (a < 30 ? 1.5 : 0.3) },
  { cause: 'after a fall at home', minAge: 0, weight: () => 0.3 },
  { cause: 'of complications after an illness', minAge: 0, weight: (a) => (a < 5 ? 3 : 0.4) },
];

export function pickCause(rng: RandomStream, age: number, year: number): string {
  const pool = CAUSES.filter((c) => age >= c.minAge).map((c) => ({ item: c.cause, weight: c.weight(age, year) }));
  return rng.weighted(pool);
}

/** Probability of dying within a step of `stepDays`. */
export function stepMortality(p: Person, year: number, age: number, stepDays: number): number {
  const q = annualMortality(p, year, age);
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
  // Mood regresses towards its baseline.
  p.stress = clamp(Math.round(p.stress + (28 - p.stress) * 0.25), 0, 100);
  // Nobody stays elated for long under real strain.
  const settled = 58 - Math.max(0, p.stress - 50) * 0.6;
  p.happiness = clamp(Math.round(p.happiness + (settled - p.happiness) * 0.2), 0, 100);
}

/** Yearly tick for NPCs: age them and let some die. Returns the ones who died this year. */
export function tickNpcsYearly(sim: Sim): string[] {
  const s = sim.state;
  const year = yearOfDay(s.day);
  const died: string[] = [];
  for (const npc of Object.values(s.npcs)) {
    if (!isAlive(npc)) continue;
    const age = ageOf(npc, s.day);
    if (age < 0) continue;
    ageHealth(npc, age, sim.rng.npc);
    if (sim.rng.health.chance(annualMortality(npc, year, age))) {
      npc.deathDay = s.day;
      npc.deathCause = pickCause(sim.rng.health, age, year);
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
