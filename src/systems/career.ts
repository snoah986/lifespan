/**
 * Careers & work for Milestone 1: job search cards, monthly work sessions (minigame or auto-resolve), promotion,
 * dismissal, retirement. Wages come from the economy (multiples of average weekly earnings).
 */
import { lawfulRetirement } from './statutes';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { createRng } from '../engine/rng';
import { athleteJobIsFootball, footballBarsJobs } from './footballPay';
import { roomFor } from './week';
import { yearOfDay, yearsBetween } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { formatMoney, multiply } from '../engine/money';
import { addMoney, payFor, birthDayForAge, clamp, createNpc, newId, playerAge, write, type Sim, withArticle } from '../engine/sim';
import type { Card, Npc } from '../engine/state';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { pathOccupied } from '../paths/paths';
import { neighbourhoodProfile } from '../world/neighbourhoods';
import { areaNow } from '../world/areas';
import { cityEconomyOf } from './economy';
import { CAREERS, careerById, type CareerDef } from '../data/careers';
import { careerDoor } from '../engine/pipelines';
import type { VisibleAttributeId } from '../engine/attributes';
import { credentialCareerAccess } from '../world/migration';
import { closeEmployment, employmentStarted, finishNoticeIfDue } from './workLife';
import { streetInjuryStopsWork } from './injuries';
import { healthConditionStopsWork } from './healthConditions';
import {
  INTENSITY_RULES,
  MinigameInputSchema,
  MinigameResultSchema,
  type Intensity,
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../minigames/types';

/** Auto-resolved sessions cap at 0.7, so a steady, average worker (~0.5) can still be promoted — just slowly. */
export const PROMOTION_THRESHOLD = 0.45;
export const PROMOTION_MIN_YEARS = 3;
/** Years of relevant experience each rung asks for: of applicants (jobMarket.ts) and of anyone promoted onto it. */
export const LEVEL_EXPERIENCE_YEARS = [0, 2, 6] as const;

/** Plugged in by the UI when a real minigame module is available; otherwise sessions are auto-resolved. */
export type MinigameRunner = (input: MinigameInput) => MinigameResult | undefined;

export function eligibleCareers(sim: Sim): CareerDef[] {
  const p = sim.state.player;
  const age = playerAge(sim);
  const year = yearOfDay(sim.state.day);
  return CAREERS.filter(
    (c) =>
      age >= c.minAge &&
      !(c.id === 'athlete' && athleteJobIsFootball(sim.state)) &&
      p.education.level >= c.qualification &&
      (c.years?.from === undefined || year >= c.years.from) &&
      (c.years?.to === undefined || year <= c.years.to) &&
      credentialCareerAccess(sim, c.id).allowed &&
      // Education pipelines (src/engine/pipelines.ts): some jobs need a matching degree, track, club or sport.
      careerDoor(sim, c).open,
  );
}

export function retirementAge(sim: Sim): number {
  const law = lawfulRetirement(sim.state);
  if (law !== undefined) return law;
  const p = sim.state.player;
  const year = yearOfDay(sim.state.day);
  return p.sex === 'female' && year < 2010 ? 60 : 65;
}

export function canLookForWork(sim: Sim): boolean {
  const p = sim.state.player;
  const age = playerAge(sim);
  return !p.job && !p.retired && !footballBarsJobs(sim.state) && !pathOccupied(sim) && !roomFor(sim, 'job') && p.education.stage === 'finished' && age >= 15 && age < retirementAge(sim);
}

function wageText(sim: Sim, c: CareerDef, level: 0 | 1 | 2): string {
  return `${formatMoney(payFor(sim, c.id, level), { date: sim.state.day })} a week`;
}

export function jobSearchCard(sim: Sim): Card | undefined {
  const options = eligibleCareers(sim);
  if (options.length === 0) return undefined;
  // Jobs the player's education specifically opened are shown first (up to two), then up to four in all, shuffled.
  const opened = options.filter((c) => c.opens);
  const shown: CareerDef[] = [];
  while (opened.length && shown.length < 2) shown.push(opened.splice(sim.rng.events.int(0, opened.length - 1), 1)[0]!);
  const picks = options.filter((c) => !shown.includes(c));
  while (picks.length && shown.length < 4) shown.push(picks.splice(sim.rng.events.int(0, picks.length - 1), 1)[0]!);
  return systemCard(sim, 'job_search', {
    title: yearOfDay(sim.state.day) < 1995 ? 'Situations Vacant' : 'Job Adverts',
    body: write(sim, '{{@job_search_intro}}'),
    choices: [
      ...shown.map((c) => {
        const door = careerDoor(sim, c);
        const why = c.opens || door.startLevel ? ` (${door.reasons.join('; ')})` : '';
        return { id: `job:${c.id}`, label: `${c.titles[door.startLevel]} — ${wageText(sim, c, door.startLevel)}`, hint: `${c.advert}${why}` };
      }),
      { id: 'wait', label: 'Keep looking' },
    ],
    category: 'work',
    interrupt: 'money',
  });
}

export function startJob(sim: Sim, careerId: string, atLevel?: 0 | 1 | 2, workplace?: string): string {
  const s = sim.state;
  const c = careerById(careerId);
  if (!c) return '';
  if (s.player.job) closeEmployment(sim, 'resigned');
  const level = atLevel ?? careerDoor(sim, c).startLevel;
  s.player.job = { careerId, level, ...(workplace ? { workplace } : {}), startDay: s.day, levelSince: s.day, performance: 0.5, mastery: 0, intensity: 'standard', monthsPoor: 0, reviews: 0 };
  // A boss and a couple of colleagues — future karma.
  const rng = sim.rng.npc;
  const boss = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(35, 58)), context: 'work', isBoss: true, occupation: 'Team supervisor' });
  const colleagueTitles = ['Shift lead', 'Senior colleague'];
  for (let i = 0; i < 2; i++) createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(17, 55)), context: 'work', occupation: colleagueTitles[i] });
  employmentStarted(sim, careerId, boss.id);
  log(sim, { kind: 'milestone', title: 'New job', text: `Started work as ${withArticle(c.titles[level].toLowerCase())}.`, significance: 3 });
  addCorrespondence(sim, { kind: correspondenceKind(sim, 'job_notice'), sender: 'Personnel office', subject: 'Appointment confirmed', body: `Your appointment as ${c.titles[level].toLowerCase()} is confirmed. Your first day is today.` });
  return write(sim, `{{@first_day_at_work}}`);
}

/** Suggested session length per intensity (seconds). */
const SHIFT_SECONDS: Record<Intensity, number> = { minimal: 30, standard: 75, intense: 150 };

/** The minigame input for one work session in the player's current job (visible attributes only). */
export function workInput(sim: Sim, sessionId: string = newId(sim, 'mg')): MinigameInput {
  const s = sim.state;
  const job = s.player.job!;
  const c = careerById(job.careerId)!;
  const attrs = Object.fromEntries(c.attributes.map((a) => [a, s.player.attributes[a]]));
  return MinigameInputSchema.parse({
    sessionId,
    archetype: c.archetype,
    skin: { id: `${c.skin}_${Math.floor(yearOfDay(s.day) / 10) * 10}s`, jobId: c.id, label: c.titles[job.level], palette: `${Math.floor(yearOfDay(s.day) / 10) * 10}s` },
    intensity: job.intensity,
    difficulty: clamp(0.25 + job.level * 0.2, 0, 1),
    year: yearOfDay(s.day),
    city: s.city,
    attributes: attrs,
    mastery: job.mastery,
    targetDurationSec: SHIFT_SECONDS[job.intensity],
  });
}

/** Score for an abandoned shift: what you'd done so far counts, but walking off the line is noticed. */
const ABANDON_FACTOR = 0.5;

/** The people you work with now: whoever came with this job. Older workmates live in Your circle. */
export const peopleAtWork = (sim: Sim): Npc[] => Object.values(sim.state.npcs).filter((n) => n.context === 'work' && n.deathDay === undefined && n.metDay >= (sim.state.player.job?.startDay ?? 0));
export const workBoss = (sim: Sim): Npc | undefined => peopleAtWork(sim).find((n) => n.isBoss) ?? Object.values(sim.state.npcs).find((n) => n.isBoss && n.context === 'work' && n.deathDay === undefined);

/** One month's work. Played shifts take priority; then a runner (tests/tools); otherwise auto-resolve (capped). */
function workSession(sim: Sim, runner?: MinigameRunner): { score: number; masteryGain: number } {
  const s = sim.state;
  const job = s.player.job!;
  const c = careerById(job.careerId)!;
  s.stats.minigameSessions++;
  const played = job.playedShifts ?? [];
  if (played.length > 0) {
    job.playedShifts = [];
    const score = played.reduce((t, r) => t + (r.completed ? r.score : r.score * ABANDON_FACTOR), 0) / played.length;
    const masteryGain = Math.min(1, played.reduce((t, r) => t + r.masteryGain, 0));
    return { score, masteryGain };
  }
  const input = workInput(sim);
  if (runner) {
    const result = runner(input) ?? capAutoResolve(input, autoResolveScore(input, c.attributes, sim.rng.minigame), { masteryGain: 0.15 });
    return { score: result.score, masteryGain: result.masteryGain };
  }
  return { score: routineShiftScore(sim, sim.rng.minigame.next()), masteryGain: 0.15 };
}

/** Visible attributes that stand for showing up and doing the job properly, month after month. */
const WORK_ETHIC: readonly VisibleAttributeId[] = ['ambition', 'resilience', 'stamina', 'stressTolerance'];

/**
 * Routine work, resolved on the record: the job's own attributes, work ethic, mastery and years in the trade.
 * Steady competent work clears the promotion bar without playing anything; "Take charge" (a played shift) is how
 * you push past the routine cap of 0.7. One draw from the minigame stream, as before, so other rolls don't shift.
 */
export function routineShiftScore(sim: Sim, roll: number): number {
  const p = sim.state.player;
  const job = p.job!;
  const c = careerById(job.careerId)!;
  const avg = (ids: readonly VisibleAttributeId[]) => ids.reduce((t, id) => t + (p.attributes[id] ?? 10), 0) / Math.max(1, ids.length);
  const base = (avg(c.attributes) - 1) / 19;
  const ethic = (avg(WORK_ETHIC) - 1) / 19;
  const years = Math.min(10, (p.experience?.[c.id] ?? 0) / 12) / 10;
  const difficulty = clamp(0.25 + job.level * 0.2, 0, 1);
  const raw = 0.3 + 0.35 * base + 0.12 * ethic + 0.15 * (job.mastery / 20) + 0.06 * years - 0.15 * difficulty + (roll - 0.5) * 0.1;
  return clamp(raw, 0, AUTO_RESOLVE_SCORE_CAP);
}

/** Start a shift the player will play: returns the input for the minigame module. */
export function beginShift(sim: Sim): MinigameInput | undefined {
  const job = sim.state.player.job;
  if (!job) return undefined;
  // Its own id (not from the shared id counter), so starting or cancelling a shift changes nothing else in the save.
  const input = workInput(sim, `shift-${sim.state.day}`);
  job.openSession = input.sessionId;
  return input;
}

/** Record a played shift. Validates the result against the contract and the open session. Returns a summary line. */
export function recordShift(sim: Sim, raw: unknown): string {
  const job = sim.state.player.job;
  if (!job) throw new Error('no job to record a shift for');
  const result = MinigameResultSchema.parse(raw);
  if (!job.openSession || result.sessionId !== job.openSession) throw new Error('result is not for the open shift');
  if (result.autoResolved) throw new Error('auto-resolved results are not played shifts');
  const c = careerById(job.careerId)!;
  if (result.archetype !== c.archetype) throw new Error(`expected a ${c.archetype} result`);
  job.openSession = undefined;
  (job.playedShifts ??= []).push({ score: result.score, masteryGain: result.masteryGain, completed: result.completed });
  const grade: Record<string, string> = { fail: 'A disaster', poor: 'A poor shift', fair: 'A fair shift', good: 'A good shift', excellent: 'An excellent shift' };
  return result.completed ? `${grade[result.grade]}. It will count towards this month's work.` : 'You walked off before the end. It will be noticed.';
}

/** A real workplace changes around the character: a known colleague can be promoted, or move on. */
function workplaceReview(sim: Sim, review: number): void {
  const job = sim.state.player.job;
  if (!job) return;
  const local = createRng(`${sim.state.seed}:work:team:${job.careerId}:${job.startDay}:${review}`, 'npc');
  if (!local.chance(0.16)) return;
  const colleagues = Object.values(sim.state.npcs).filter((n) => n.context === 'work' && !n.isBoss && n.deathDay === undefined && n.metDay >= job.startDay);
  if (!colleagues.length) return;
  const colleague = local.pick(colleagues);
  if (local.chance(0.48)) {
    const formerBoss = Object.values(sim.state.npcs).find((n) => n.context === 'work' && n.isBoss && n.deathDay === undefined && n.metDay >= job.startDay);
    if (formerBoss) {
      formerBoss.isBoss = false;
      formerBoss.context = 'other';
      formerBoss.occupation = 'moved to another team';
    }
    colleague.isBoss = true;
    colleague.occupation = 'Team supervisor';
    log(sim, { kind: 'milestone', title: 'A new supervisor', text: `${colleague.firstName} ${colleague.surname} is promoted to run the team. You know how they work, which may help.`, significance: 2, eventId: 'work_team_promotion', npcIds: [colleague.id, ...(formerBoss ? [formerBoss.id] : [])] });
  } else {
    colleague.context = 'other';
    colleague.occupation = 'left the team';
    log(sim, { kind: 'system', title: 'A colleague moves on', text: `${colleague.firstName} ${colleague.surname} takes a job somewhere else. Their chair is empty on Monday.`, significance: 1, eventId: 'workmate_moved_on', npcIds: [colleague.id] });
  }
}

/** The player quit mid-shift (module called onAbandon, or the host's hold-to-quit). Counts as a poor session. */
export function abandonShift(sim: Sim): string {
  const job = sim.state.player.job;
  if (!job?.openSession) return '';
  job.openSession = undefined;
  (job.playedShifts ??= []).push({ score: 0.4, masteryGain: 0, completed: false });
  return 'You walked off before the end. It will be noticed.';
}

export function cancelShift(sim: Sim): void {
  const job = sim.state.player.job;
  if (job) job.openSession = undefined;
}

/** Monthly work tick. Returns any cards (promotion, dismissal). */
function monthlyWorkDirect(sim: Sim, runner?: MinigameRunner): Card[] {
  const s = sim.state;
  const p = s.player;
  if (finishNoticeIfDue(sim)) return [];
  const job = p.job;
  if (!job) return [];
  // A serious street injury is not a poor-performance month. The job remains open, but the person cannot work while
  // recovering; finance uses sick pay for the same saved recovery window.
  if (streetInjuryStopsWork(sim) || healthConditionStopsWork(sim)) {
    job.openSession = undefined;
    return [];
  }
  const c = careerById(job.careerId)!;
  const rules = INTENSITY_RULES[job.intensity];
  // Saves from before experience was tracked: count the months already served in this job.
  const exp = (p.experience ??= { [c.id]: Math.max(0, Math.floor((s.day - job.startDay) / 30.44)) });
  exp[c.id] = (exp[c.id] ?? 0) + 1;
  const result = workSession(sim, runner);
  const weight = 0.25 * rules.rewardMultiplier;
  job.performance = clamp(job.performance * (1 - weight) + result.score * weight, 0, 1);
  job.mastery = clamp(job.mastery + result.masteryGain * rules.rewardMultiplier * (rules.masteryBonus ? 1.5 : 1), 0, 20);
  if (job.intensity === 'intense') p.stress = clamp(p.stress + 2, 0, 100);
  job.monthsPoor = job.performance < 0.3 ? job.monthsPoor + 1 : 0;

  // Annual appraisal folds a supervisor's relationship into the written review and promotion outlook.
  const yearsAtFirm = Math.floor(yearsBetween(job.startDay, s.day));
  if (yearsAtFirm > (job.reviews ?? 0)) {
    const reviewNumber = yearsAtFirm;
    job.reviews = yearsAtFirm;
    const boss = workBoss(sim);
    const officePolitics = boss ? Math.max(-0.1, Math.min(0.1, boss.relationship / 1000)) : 0;
    job.performance = clamp(job.performance + officePolitics, 0, 1);
    const review = job.performance >= 0.7 ? 'Your review praises reliable work and sound judgement.' : job.performance >= 0.45 ? 'Your review recognises steady work and asks you to keep building experience.' : 'Your review calls for improvement and clearer communication with the team.';
    addCorrespondence(sim, { kind: correspondenceKind(sim, 'job_notice'), sender: 'Personnel office', subject: `Annual review: ${c.titles[job.level]}`, body: review });
    workplaceReview(sim, reviewNumber);
  }

  const cards: Card[] = [];
  const yearsAtLevel = yearsBetween(job.levelSince, s.day);
  const boss = workBoss(sim);
  const politicsBonus = boss ? Math.max(-0.01, Math.min(0.02, boss.relationship / 5000)) : 0;
  const profile = neighbourhoodProfile(s.city, p.neighbourhood, yearOfDay(s.day), s.activeLaws, cityEconomyOf(sim), areaNow(sim, p.neighbourhood));
  const neighbourhoodOpportunity = profile.opportunityBp + Math.round(profile.transitBp / 2);
  const accessMultiplier = 1 + (sim.state.policyModifiers.employmentAccessBp + neighbourhoodOpportunity) / 10_000;
  const experienced = (exp[c.id] ?? 0) >= (LEVEL_EXPERIENCE_YEARS[Math.min(2, job.level + 1)] ?? 6) * 12;
  if (job.level < 2 && experienced && yearsAtLevel >= PROMOTION_MIN_YEARS && job.performance > PROMOTION_THRESHOLD && sim.rng.events.chance(Math.min(0.25, Math.max(0, (0.02 + (job.performance - PROMOTION_THRESHOLD) * 0.3 + politicsBonus) * accessMultiplier)))) {
    job.level = (job.level + 1) as 0 | 1 | 2;
    job.levelSince = s.day;
    p.happiness = clamp(p.happiness + 8, 0, 100);
    cards.push(systemCard(sim, 'promotion', {
      title: 'Promotion',
      body: write(sim, `{{@promotion_line}} You are now ${c.titles[job.level].toLowerCase()}, on ${wageText(sim, c, job.level)}.`),
      category: 'work',
      interrupt: 'money',
      significance: 3,
    }));
  }
  if (job.monthsPoor >= 6 && sim.rng.events.chance(0.3)) {
    closeEmployment(sim, 'dismissed');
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
  // Redundancy is a separate risk from poor work. It rises in a weak local labour market and uses a private roll.
  if (p.job && cityEconomyOf(sim).unemploymentBp > 700) {
    const local = createRng(`${s.seed}:work:redundancy:${p.job.careerId}:${p.job.startDay}:${s.day}`, 'events');
    const risk = Math.min(0.02, Math.max(0, (cityEconomyOf(sim).unemploymentBp - 700) / 10_000 * 0.006) * (1 - p.job.level * 0.16));
    if (local.chance(risk)) {
      const lost = p.job;
      const title = careerById(lost.careerId)?.titles[lost.level] ?? lost.careerId;
      closeEmployment(sim, 'laid_off');
      p.job = undefined;
      const severance = multiply(payFor(sim, lost.careerId, lost.level, lost.raise), 4);
      addMoney(sim, severance);
      const text = `The firm cuts posts after a quiet spell. You are made redundant as ${title.toLowerCase()}, with four weeks’ pay to help you get through the gap.`;
      log(sim, { kind: 'milestone', title: 'Made redundant', text, significance: 4, eventId: 'work_redundancy' });
      addCorrespondence(sim, { kind: correspondenceKind(sim, 'job_notice'), sender: 'Personnel office', subject: 'Redundancy and final pay', body: `Your post has been cut. Four weeks’ pay has been added to your final wages.` });
      cards.push(systemCard(sim, 'redundancy', { title: 'Made redundant', body: text, category: 'work', interrupt: 'money', significance: 4 }));
    }
  }
  return cards;
}

// Results are synchronous and kept outside the save; the resolver remains the single recorded route for monthly work.
const monthlyResults = new WeakMap<Sim, Card[]>();
const monthlyRunners = new WeakMap<Sim, MinigameRunner | undefined>();
registerActionHandler('life', 'monthly_work', (sim) => {
  const cards = monthlyWorkDirect(sim, monthlyRunners.get(sim));
  monthlyResults.set(sim, cards);
  return { ok: true, outcome: 'monthly_work_resolved' };
});
export function monthlyWork(sim: Sim, runner?: MinigameRunner): Card[] {
  monthlyRunners.set(sim, runner);
  resolveAction(sim, { system: 'life', kind: 'monthly_work', actor: { type: 'system', name: 'work' }, origin: 'monthly_tick', stream: 'minigame' });
  const result = monthlyResults.get(sim) ?? [];
  monthlyResults.delete(sim);
  monthlyRunners.delete(sim);
  return result;
}

export function retire(sim: Sim): Card {
  const p = sim.state.player;
  const c = p.job && careerById(p.job.careerId);
  const title = c && p.job ? c.titles[p.job.level].toLowerCase() : '';
  const years = p.job ? yearsBetween(p.job.startDay, sim.state.day) : 0;
  if (p.job) closeEmployment(sim, 'retired');
  p.job = undefined;
  p.retired = true;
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
