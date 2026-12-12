/**
 * Careers & work for Milestone 1: job search cards, monthly work sessions (minigame or auto-resolve), promotion,
 * dismissal, retirement. Wages come from the economy (multiples of average weekly earnings).
 */
import { yearOfDay, yearsBetween } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { formatMoney, multiply } from '../engine/money';
import { birthDayForAge, clamp, createNpc, newId, playerAge, write, type Sim } from '../engine/sim';
import type { Card } from '../engine/state';
import { CAREERS, careerById, type CareerDef } from '../data/careers';
import {
  INTENSITY_RULES,
  MinigameInputSchema,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../minigames/types';
import { AUTO_RESOLVERS } from '../minigames/autoResolvers';
import { employerFor, mailDismissal, mailJobOffer, mailPromotion, mailRetirement } from './mail';

/** Auto-resolved sessions cap at 0.7, so a steady, average worker (~0.5) can still be promoted — just slowly. */
const PROMOTION_THRESHOLD = 0.45;
const PROMOTION_MIN_YEARS = 3;

/** Plugged in by the UI when a real minigame module is available; otherwise sessions are auto-resolved. */
export type MinigameRunner = (input: MinigameInput) => MinigameResult | undefined;

export function eligibleCareers(sim: Sim): CareerDef[] {
  const p = sim.state.player;
  const age = playerAge(sim);
  const year = yearOfDay(sim.state.day);
  return CAREERS.filter(
    (c) =>
      age >= c.minAge &&
      p.education.level >= c.qualification &&
      (c.years?.from === undefined || year >= c.years.from) &&
      (c.years?.to === undefined || year <= c.years.to),
  );
}

export function retirementAge(sim: Sim): number {
  const p = sim.state.player;
  const year = yearOfDay(sim.state.day);
  return p.sex === 'female' && year < 2010 ? 60 : 65;
}

export function canLookForWork(sim: Sim): boolean {
  const p = sim.state.player;
  const age = playerAge(sim);
  return !p.job && !p.retired && p.education.stage === 'finished' && age >= 15 && age < retirementAge(sim);
}

function wageText(sim: Sim, c: CareerDef, level: 0 | 1 | 2): string {
  const awe = sim.economy.averageWeeklyEarnings('UK', sim.state.day);
  return `${formatMoney(multiply(awe, c.wage[level]), { date: sim.state.day })} a week`;
}

export function jobSearchCard(sim: Sim): Card | undefined {
  const options = eligibleCareers(sim);
  if (options.length === 0) return undefined;
  const picks = [...options];
  // Show up to four adverts, shuffled.
  const shown: CareerDef[] = [];
  while (picks.length && shown.length < 4) shown.push(picks.splice(sim.rng.events.int(0, picks.length - 1), 1)[0]!);
  return systemCard(sim, 'job_search', {
    title: yearOfDay(sim.state.day) < 1995 ? 'Situations Vacant' : 'Job Adverts',
    body: write(sim, '{{@job_search_intro}}'),
    choices: [
      ...shown.map((c) => ({ id: `job:${c.id}`, label: `${c.titles[0]} — ${wageText(sim, c, 0)}`, hint: c.advert })),
      { id: 'wait', label: 'Keep looking' },
    ],
    category: 'work',
    interrupt: 'money',
  });
}

export function startJob(sim: Sim, careerId: string): string {
  const s = sim.state;
  const c = careerById(careerId);
  if (!c) return '';
  const employer = employerFor(sim, careerId);
  s.player.job = { careerId, level: 0, startDay: s.day, levelSince: s.day, performance: 0.5, mastery: 0, intensity: 'standard', monthsPoor: 0, employer };
  mailJobOffer(sim, careerId, employer);
  // A boss and a couple of colleagues — future karma.
  const rng = sim.rng.npc;
  createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(35, 58)), context: 'work', isBoss: true });
  for (let i = 0; i < 2; i++) createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(17, 55)), context: 'work' });
  log(sim, { kind: 'milestone', title: 'New job', text: `Started work as a ${c.titles[0].toLowerCase()}.`, significance: 3 });
  return write(sim, `{{@first_day_at_work}}`);
}

/** The minigame input for a work session in the player's current job (pure: no RNG, no state change). */
export function workInput(sim: Sim, sessionId: string): MinigameInput {
  const s = sim.state;
  const job = s.player.job;
  if (!job) throw new Error('workInput: the player has no job');
  const c = careerById(job.careerId)!;
  const decade = `${Math.floor(yearOfDay(s.day) / 10) * 10}s`;
  const attrs = Object.fromEntries(c.attributes.map((a) => [a, s.player.attributes[a]]));
  return MinigameInputSchema.parse({
    sessionId,
    archetype: c.archetype,
    skin: { id: `${c.skin}_${decade}`, jobId: c.id, label: c.titles[job.level], palette: decade },
    intensity: job.intensity,
    difficulty: clamp(0.25 + job.level * 0.2 + (job.intensity === 'intense' ? 0.1 : 0), 0, 1),
    year: yearOfDay(s.day),
    city: s.city,
    attributes: attrs,
    mastery: job.mastery,
    targetDurationSec: SHIFT_SECONDS,
  });
}

/** Length of a played shift (seconds). Short enough to play monthly without it becoming a chore. */
export const SHIFT_SECONDS = 75;

/** Practice from a session: each suggested gain is a chance of +1 to that (visible) attribute. */
function applyPractice(sim: Sim, result: MinigameResult): void {
  const a = sim.state.player.attributes;
  for (const [id, gain] of Object.entries(result.attributeGains) as [keyof typeof a, number][]) {
    if (gain > 0 && sim.rng.minigame.chance(gain * 0.25)) a[id] = clamp(a[id] + 1, 1, 20);
  }
}

/**
 * One work session. Priority: a shift the player played this month (banked on the job) → a runner-supplied result
 * (tests, future hosts) → the module's own auto-resolver → the generic stat-based auto-resolve. Auto-resolved
 * sessions are capped below a good player's score (DECISIONS.md #25).
 */
function workSession(sim: Sim, runner?: MinigameRunner): MinigameResult {
  const s = sim.state;
  const job = s.player.job!;
  const c = careerById(job.careerId)!;
  s.stats.minigameSessions++;
  const banked = job.bankedShift;
  if (banked) {
    job.bankedShift = undefined;
    s.stats.playedSessions++;
    applyPractice(sim, banked);
    return banked;
  }
  const input = workInput(sim, newId(sim, 'mg'));
  const played = runner?.(input);
  if (played) return played;
  const auto = AUTO_RESOLVERS[c.archetype];
  if (auto) return auto(input, sim.rng.minigame);
  return capAutoResolve(input, autoResolveScore(input, c.attributes, sim.rng.minigame), { masteryGain: 0.15 });
}

/** Monthly work tick. Returns any cards (promotion, dismissal). */
export function monthlyWork(sim: Sim, runner?: MinigameRunner): Card[] {
  const s = sim.state;
  const p = s.player;
  const job = p.job;
  if (!job) return [];
  const c = careerById(job.careerId)!;
  const rules = INTENSITY_RULES[job.intensity];
  const result = workSession(sim, runner);
  const weight = 0.25 * rules.rewardMultiplier;
  job.performance = clamp(job.performance * (1 - weight) + result.score * weight, 0, 1);
  job.mastery = clamp(job.mastery + result.masteryGain * rules.rewardMultiplier * (rules.masteryBonus ? 1.5 : 1), 0, 20);
  if (job.intensity === 'intense') p.stress = clamp(p.stress + 2, 0, 100);
  job.monthsPoor = job.performance < 0.3 ? job.monthsPoor + 1 : 0;

  const cards: Card[] = [];
  const yearsAtLevel = yearsBetween(job.levelSince, s.day);
  if (job.level < 2 && yearsAtLevel >= PROMOTION_MIN_YEARS && job.performance > PROMOTION_THRESHOLD && sim.rng.events.chance(0.02 + (job.performance - PROMOTION_THRESHOLD) * 0.3)) {
    job.level = (job.level + 1) as 0 | 1 | 2;
    job.levelSince = s.day;
    p.happiness = clamp(p.happiness + 8, 0, 100);
    mailPromotion(sim, c.titles[job.level], wageText(sim, c, job.level));
    cards.push(systemCard(sim, 'promotion', {
      title: 'Promotion',
      body: write(sim, `{{@promotion_line}} You are now ${c.titles[job.level].toLowerCase()}, on ${wageText(sim, c, job.level)}.`),
      category: 'work',
      interrupt: 'money',
      significance: 3,
    }));
  }
  if (job.monthsPoor >= 6 && sim.rng.events.chance(0.3)) {
    mailDismissal(sim);
    p.job = undefined;
    p.happiness = clamp(p.happiness - 12, 0, 100);
    p.stress = clamp(p.stress + 15, 0, 100);
    cards.push(systemCard(sim, 'dismissed', {
      title: 'Let Go',
      body: write(sim, '{{@dismissal_line}}'),
      category: 'work',
      interrupt: 'money',
      significance: 4,
    }));
  }
  return cards;
}

export function retire(sim: Sim): Card {
  const p = sim.state.player;
  const c = p.job && careerById(p.job.careerId);
  const title = c && p.job ? c.titles[p.job.level].toLowerCase() : '';
  const years = p.job ? yearsBetween(p.job.startDay, sim.state.day) : 0;
  p.job = undefined;
  p.retired = true;
  mailRetirement(sim);
  return systemCard(sim, 'retirement', {
    title: 'Retirement',
    body: c
      ? write(sim, `{{@retirement_line}} ${years} years in the job, the last of them as ${title}, and now the alarm clock can go in a drawer.`)
      : write(sim, '{{@retirement_line}}'),
    category: 'work',
    interrupt: 'money',
    significance: 4,
  });
}
