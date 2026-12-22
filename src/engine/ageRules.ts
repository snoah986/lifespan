/**
 * One table of minimum ages per thing (playtest A-PT-02): crime tiers, vices, cars, finance, business, jobs,
 * gigs and school leaving. Every engine gate reads from here, and screens should call `minimumAge` /
 * `ageRuleReason` instead of writing their own numbers.
 *
 * ASSUMED: country differences are the smallest choice that fits the playtest (car: UK 17, US 16, DE 18) and the
 * laws pack has no sourced driving-age entries yet (asked of Agent C in HANDOFF.md). Content can supply the
 * participation age through a law tagged `raising_participation_age` (read in systems/education.ts).
 */
import { yearOfDay } from './calendar';
import { playerAge, type Sim } from './sim';

export const AGE_RULES = {
  /** The age at which an older one starts being kind to a child: grooming, never a career (paths/belonging.ts). */
  crimeApproach: 11,
  /** Street entry: "The trade" starts at 14. */
  crime: 14,
  /** A crew of more than one. */
  crimeCrew: 16,
  /** Organised crime (the syndicate track and front businesses). */
  crimeOrganised: 18,
  /** Running or bankrolling a full syndicate, and fraud schemes ("Over 21s only"). */
  crimeSyndicate: 21,
  vices: 18,
  car: 17,
  carFinance: 18,
  finance: 18,
  business: 18,
  jobs: 15,
  gig: 16,
  youthGig: 13,
  leavingSchool: 16,
} as const;

export type AgeRuleId = keyof typeof AGE_RULES;

/** Minimum age for one thing, in the player's country and era. */
export function minimumAge(sim: Sim, rule: AgeRuleId): number {
  switch (rule) {
    case 'car':
      return sim.state.country === 'US' ? 16 : sim.state.country === 'DE' ? 18 : 17;
    case 'vices':
      return 18;
    case 'carFinance':
    case 'finance':
    case 'business':
      return 18;
    case 'jobs':
      // Work can start at the leaving age of the year: 15 before the leaving age was raised, 16 after.
      return Math.max(AGE_RULES.jobs, yearOfDay(sim.state.day) >= 1973 ? AGE_RULES.leavingSchool : AGE_RULES.jobs);
    default:
      return AGE_RULES[rule];
  }
}

/** Why the player cannot do this yet, or undefined. Same wording the screens use. */
export function ageRuleReason(sim: Sim, rule: AgeRuleId): string | undefined {
  const min = minimumAge(sim, rule);
  return playerAge(sim) < min ? `Opens at ${min}.` : undefined;
}

/** True when the player is old enough for this rule (screens use it to hide or grey out a control). */
export function meetsAgeRule(sim: Sim, rule: AgeRuleId): boolean {
  return playerAge(sim) >= minimumAge(sim, rule);
}
