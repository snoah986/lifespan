/**
 * Early-life focus: which drawer tabs matter yet, and which cards are real turning points.
 *
 * - Tabs for adult or late-game systems stay tucked under "Later in life" until the life reaches them (an age), or
 *   until the system is already part of this life (a case, a company, a letter waiting) — never hidden once in use.
 * - While a child or teenager fast-forwards time, routine cards (an ordinary matchday with no scout watching) are
 *   played on the safe option and summarised; real turning points (a scout trial, an injury, being released, the
 *   leaving age, offers) stop the clock.
 *
 * Pure: reads state only.
 */
import { AGE_RULES } from './ageRules';
import { playerAge, type Sim } from './sim';
import type { Card, SchoolLife } from './state';

export type DrawerTab = 'people' | 'log' | 'family' | 'school' | 'career' | 'fame' | 'crime' | 'business' | 'property' | 'lifestyle' | 'politics' | 'crown' | 'law' | 'cases' | 'world' | 'desk' | 'settings';

export interface TabAccess {
  tab: DrawerTab;
  open: boolean;
  /** When it opens, in plain words ("At 16"), and the age itself. */
  when?: string;
  opensAt?: number;
  /** One line on what lives there. */
  what: string;
}

interface Rule {
  age: number;
  what: string;
  /** Already part of this life: open regardless of age. */
  inUse?: (sim: Sim) => boolean;
}

const RULES: Partial<Record<DrawerTab, Rule>> = {
  career: { age: 13, what: 'Saturday jobs, then a career ladder.', inUse: (sim) => Boolean(sim.state.player.job) },
  fame: { age: 13, what: 'Public life: deals, beefs and the spotlight.', inUse: (sim) => sim.state.player.paths.fame.active },
  crime: {
    age: AGE_RULES.crime,
    what: 'The streets round you, and who runs on them.',
    inUse: (sim) => {
      const p = sim.state.player;
      return Boolean(sim.state.streets?.grooming ?? sim.state.streets?.ties.some((t) => t.leftDay === undefined)) || p.paths.crime.active || p.paths.crime.heat > 0 || p.flags.includes('teen_hustler') || p.flags.includes('police_caution');
    },
  },
  business: { age: 16, what: 'Companies, shares and deals.', inUse: (sim) => (sim.state.business?.companies.some((c) => c.playerManaged) ?? false) },
  lifestyle: { age: 16, what: 'Nights out, travel and the stash.' },
  cases: { age: 16, what: 'Court cases and investigations.', inUse: (sim) => (sim.state.justiceLedger ?? []).some((c) => c.perpetratorIds.includes(sim.state.player.id) && (c.status === 'investigating' || c.status === 'charged')) },
  desk: { age: 16, what: 'Letters, bills and email.', inUse: (sim) => sim.state.inbox.some((m) => !m.read) },
  property: { age: 5, what: 'Your own room, and later your own front door.', inUse: (sim) => (sim.state.property?.owned.length ?? 0) > 0 },
  politics: {
    age: 18,
    what: 'Campaigns, bills and the back rooms.',
    inUse: (sim) => Boolean(sim.state.politics?.campaign ?? sim.state.politics?.office ?? sim.state.politics?.regime),
  },
  crown: { age: 16, what: 'The royal family, the line and the diary.', inUse: (sim) => Boolean(sim.state.royalty?.active) },
  law: { age: 18, what: 'The legal ladder and the case on your desk.', inUse: (sim) => Boolean(sim.state.law?.active) },
};

/** Every drawer tab with whether it is open yet. */
export function tabAccess(sim: Sim, tab: DrawerTab): TabAccess {
  const rule = RULES[tab];
  if (!rule) return { tab, open: true, what: '' };
  const open = playerAge(sim) >= rule.age || Boolean(rule.inUse?.(sim));
  return { tab, open, ...(open ? {} : { when: `At ${rule.age}`, opensAt: rule.age }), what: rule.what };
}

/** The tabs still tucked away, soonest first. */
export function laterInLife(sim: Sim): TabAccess[] {
  return (Object.keys(RULES) as DrawerTab[])
    .map((tab) => tabAccess(sim, tab))
    .filter((t) => !t.open)
    .sort((a, b) => RULES[a.tab]!.age - RULES[b.tab]!.age);
}

/** Family sub-sections that wait for adulthood. */
export function willOpen(sim: Sim): boolean {
  return playerAge(sim) >= 18;
}

/** Public Life's Deals & Empire room: adults, or a young star who already has deals or a club stake. */
export function dealsOpen(sim: Sim): boolean {
  const fame = sim.state.player.paths.fame;
  return playerAge(sim) >= 18 || (fame.contracts ?? []).some((d) => d.until > sim.state.day) || Boolean(fame.sportsClub);
}

// ---------------------------------------------------------------------------------------------------------------------
// Turning points

const TURNING_POINTS: Record<string, string> = {
  football_trial: 'Scout trial',
  football_pro: 'Pro contract',
  football_release: 'Released',
  football_injury: 'Injury',
  football_transfer: 'Transfer bid',
  football_bid: 'Transfer bid',
  football_terms: 'Personal terms',
  football_medical: 'Medical',
  football_free: 'Out of contract',
  football_retire: 'Last season',
  football_sacked: 'Sacked',
  football_contract: 'Contract talks',
  football_dropped: 'Dropped',
  leave_school: 'Leaving age',
  eleven_plus: 'Eleven-plus',
  a_levels: 'Results day',
  uni_offers: 'University offers',
};

/** A label when this card is a real turning point (shown on the card and when time stops). */
export function turningPoint(card: Card): string | undefined {
  if (card.eventId === 'football_matchday') return card.choices.some((c) => c.id === 'play_through') ? 'Matchday knock' : undefined;
  return TURNING_POINTS[card.eventId];
}

/**
 * A card fast-forward plays for a child or teenager instead of stopping: an ordinary matchday with nobody from a
 * club watching. Returns the choice it takes (the safe one), or undefined to stop as usual.
 */
export function routineYouthChoice(sim: Sim, card: Card): string | undefined {
  if (playerAge(sim) >= 18 || card.outcome) return undefined;
  if (card.eventId !== 'football_matchday') return undefined;
  if (!card.choices.some((c) => c.id === 'teamplay')) return undefined;
  if ((sim.state.player.football?.buzz ?? 0) >= 25) return undefined;
  return 'teamplay';
}

// ---------------------------------------------------------------------------------------------------------------------
// Hard gates: school, the street and the police pull on one another

/** Police heat at or above this blocks risky hustles and makes clubs and the school team look elsewhere. */
export const HOT_HEAT = 30;
/** A police caution keeps you off the team sheet and off scouts' lists for this long. */
export const CAUTION_DAYS = 365;
/** Grades below this get you benched from the school team (and worry an academy). */
export const FAILING_GRADES = 25;

export const policeHeat = (sim: Sim): number => sim.state.player.paths.crime.heat;

export function recentCaution(sim: Sim, sc: SchoolLife | undefined = sim.state.player.schooling): boolean {
  return sc?.lastCautionDay !== undefined && sim.state.day - sc.lastCautionDay < CAUTION_DAYS;
}

/** Why a club or scout won't look at you right now (police heat or a recent caution), or undefined. */
export function streetBar(sim: Sim): string | undefined {
  if (recentCaution(sim)) return 'Police caution on your record: clubs and coaches are steering clear for now.';
  if (policeHeat(sim) >= HOT_HEAT) return 'The police know your name: coaches are steering clear until it cools.';
  return undefined;
}

export interface StreetRecord {
  heat: number;
  cautions: number;
  conduct: number;
  truancies: number;
  hustles: number;
  /** What it is costing you right now, in one line each. */
  costs: string[];
}

/** The teenage street record the Crime tab shows before the trade proper. */
export function streetRecord(sim: Sim): StreetRecord | undefined {
  const sc = sim.state.player.schooling;
  const heat = policeHeat(sim);
  if (!sc && heat <= 0) return undefined;
  const r: StreetRecord = { heat, cautions: sc?.cautions ?? 0, conduct: sc?.conduct ?? 70, truancies: sc?.record.truancies ?? 0, hustles: sc?.streetHustles ?? 0, costs: [] };
  if (r.hustles === 0 && r.cautions === 0 && heat <= 0) return undefined;
  if (heat >= HOT_HEAT) r.costs.push('Too hot for risky hustles. Lie low a few months.');
  const bar = streetBar(sim);
  if (bar) r.costs.push('Off the school team and no scout trials while this lasts.');
  if (r.conduct < 40) r.costs.push('Conduct is low: one more incident risks exclusion.');
  return r;
}

// ---------------------------------------------------------------------------------------------------------------------
// Outcome tags

const COSTLY = /risk|heat|stress|caught|howler|record|\bends\b/i;

/** How a tag reads at a glance: a gain, a cost, or plain information. "+Police heat" is a cost, not a gain. */
export function tagTone(tag: string): 'good' | 'bad' | 'neutral' {
  const sign = tag[0];
  if (sign === '-') return COSTLY.test(tag) ? 'good' : 'bad';
  if (sign === '+') return COSTLY.test(tag) ? 'bad' : 'good';
  return COSTLY.test(tag) ? 'bad' : 'neutral';
}
