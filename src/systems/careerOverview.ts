/**
 * The job you have: how it is going in words, who you work with, one thing to do about it a month, your working life so
 * far, and cash-in-hand work between jobs. The monthly work itself is systems/career.ts.
 */
import { YEAR, pace, tooSoon } from '../engine/pace';
import { minimumAge, type AgeRuleId } from '../engine/ageRules';
import { ymdFromDay } from '../engine/calendar';
import { log } from '../engine/events';
import { multiply } from '../engine/money';
import { clamp, isAlive, playerAge, withArticle, type Sim } from '../engine/sim';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { createRng } from '../engine/rng';
import type { Npc } from '../engine/state';
import { rungOf } from '../data/bigJobs';
import { careerById } from '../data/careers';
import { offSick } from './doctor';
import { LEVEL_EXPERIENCE_YEARS, PROMOTION_MIN_YEARS, PROMOTION_THRESHOLD, peopleAtWork, workBoss } from './career';
import { awe, pay } from '../paths/paths';

/** How the work is going, and what stands between here and the next title. Sentences: the page shows no scores. */
export interface WorkStanding {
  doing: string;
  next: string;
  /** The month the yearly review falls in. */
  review: string;
}

export function workStanding(sim: Sim): WorkStanding | undefined {
  const s = sim.state;
  const job = s.player.job;
  const career = job && careerById(job.careerId);
  if (!job || !career) return undefined;
  const boss = workBoss(sim);
  const them = boss?.firstName ?? 'The people upstairs';
  const doing = job.performance >= 0.7
    ? `You are very good at this, and ${boss ? `${them} knows it` : 'they know it'}.`
    : job.performance > PROMOTION_THRESHOLD ? 'You do the job properly, and nobody has to check it.'
      : job.performance >= 0.3 ? `You are getting by. ${them} ${boss ? 'has' : 'have'} started checking your work.`
        : `It is going badly. ${job.monthsPoor >= 3 ? 'You could lose the job over it.' : 'People have noticed.'}`;
  let next: string;
  if (rungOf(s) !== undefined) next = 'How you rise is further down, on the ladder.';
  else if (job.level >= 2) next = 'There is no higher job than this one here.';
  else {
    const title = career.titles[(job.level + 1) as 1 | 2].toLowerCase();
    const trade = LEVEL_EXPERIENCE_YEARS[(job.level + 1) as 1 | 2] - (s.player.experience?.[job.careerId] ?? 0) / 12;
    const wait = Math.max(trade, PROMOTION_MIN_YEARS - (s.day - job.levelSince) / 365.25);
    next = wait > 0.1
      ? `They make nobody ${withArticle(title)} until they have done ${wait > 1.5 ? `about ${Math.round(wait)} more years` : wait > 0.75 ? 'another year' : 'a few more months'}.`
      : job.performance > PROMOTION_THRESHOLD ? `You are next in line to be ${withArticle(title)}. Now somebody has to leave.` : `You have done the years to be ${withArticle(title)}, but not the work.`;
  }
  return { doing, next, review: MONTH_NAMES[ymdFromDay(job.startDay).month - 1]! };
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const workmates = (sim: Sim): Npc[] => peopleAtWork(sim).filter((n) => !n.isBoss);

const TIMELINE_TITLES = ['New job', 'Promotion', 'Let Go', 'Retirement', 'Pay rise'];

/** Jobs, rises and exits, oldest first. */
export function workingLife(sim: Sim): { day: number; age: number; title: string; text: string }[] {
  return sim.state.log.filter((e) => TIMELINE_TITLES.includes(e.title)).map((e) => ({ day: e.day, age: e.age, title: e.title, text: e.text }));
}

export type CareerMove = 'overtime' | 'take_credit' | 'cover' | 'raise';

export const CAREER_MOVES: Record<CareerMove, { label: string; hint: string }> = {
  overtime: { label: 'Stay late', hint: 'The work gets noticed. So do you, at home, by not being there.' },
  take_credit: { label: 'Take the credit', hint: 'The boss remembers who presented it. So does whoever did it.' },
  cover: { label: 'Cover for a colleague', hint: 'They will owe you one. It costs you a little now.' },
  raise: { label: 'Ask for a raise', hint: 'Once a year. How you have been doing is most of the answer.' },
};

/** One move a month, and one pay talk a year (undefined = go ahead). */
export function careerMoveBlocker(sim: Sim, move: CareerMove): string | undefined {
  if (offSick(sim)) return 'You are off sick.';
  if (!sim.state.player.job) return 'There is no job to make that move in.';
  return (move === 'raise' ? tooSoon(sim, 'career_raise', YEAR) : undefined) ?? (tooSoon(sim, 'career_move') && 'You have had your one for this month.');
}

/**
 * One on-the-job power play. Changes the job and writes a receipt the Career tab and interviews read.
 * Returns the outcome text for the UI to show at once.
 */
function careerPowerMoveDirect(sim: Sim, move: CareerMove): string {
  const s = sim.state;
  const p = s.player;
  const job = p.job;
  if (!job) return 'There is no job to play politics in.';
  const soon = careerMoveBlocker(sim, move);
  if (soon) return soon;
  pace(sim, 'career_move');
  if (move === 'raise') pace(sim, 'career_raise', YEAR);
  const career = careerById(job.careerId);
  const role = career ? career.titles[job.level] : 'your job';
  const boss = workBoss(sim);
  const colleague = workmates(sim)[0];
  let text: string;
  switch (move) {
    case 'overtime':
      job.performance = clamp(job.performance + 0.07, 0, 1);
      job.mastery = clamp(job.mastery + 0.5, 0, 20);
      p.stress = clamp(p.stress + 6, 0, 100);
      p.health = clamp(p.health - 1, 0, 100);
      p.happiness = clamp(p.happiness - 2, 0, 100);
      text = `Three late finishes and a Saturday, and the work is on the boss's desk before anyone else's. You are ${withArticle(role)} who turns up; that is now a fact in the file.`;
      log(sim, { kind: 'system', title: 'Career move', text: 'Overtime: visible output, and a weekend gone.', significance: 2, eventId: 'career_overtime' });
      break;
    case 'take_credit':
      job.performance = clamp(job.performance + 0.05, 0, 1);
      if (boss) boss.relationship = clamp((boss.relationship ?? 0) + 8, -100, 100);
      if (colleague) colleague.relationship = clamp((colleague.relationship ?? 0) - 12, -100, 100);
      text = boss
        ? `${boss.firstName} ${boss.surname} hears your version first, and it is a good version. The colleague who did half of it says nothing, and files it away.`
        : 'You put your name on the work and say it plainly. It lands. Somewhere in the office, somebody notices whose name is missing.';
      log(sim, { kind: 'system', title: 'Career move', text: 'Took the credit for a team result.', significance: 3, eventId: 'career_take_credit' });
      break;
    case 'cover':
      job.performance = clamp(job.performance - 0.02, 0, 1);
      p.stress = clamp(p.stress + 2, 0, 100);
      if (colleague) colleague.relationship = clamp((colleague.relationship ?? 0) + 14, -100, 100);
      if (boss) boss.relationship = clamp((boss.relationship ?? 0) - 2, -100, 100);
      text = colleague
        ? `The mistake was not yours and you say so to the right person anyway. ${colleague.firstName} owes you now, and everyone in the room saw you do it.`
        : 'You take the hit for a mistake that was not yours. Nobody thanks you today. It will be remembered.';
      log(sim, { kind: 'system', title: 'Career move', text: 'Covered for a colleague; the record shows a near miss.', significance: 2, eventId: 'career_cover' });
      break;
    case 'raise':
    default: {
      const odds = 0.28 + job.performance * 0.4 + Math.min(0.2, job.mastery / 100) + (boss ? boss.relationship / 600 : 0);
      const privateRoll = createRng(`${s.seed}:work:raise:${job.startDay}:${s.day}`, 'events');
      if (privateRoll.chance(clamp(odds, 0.05, 0.9))) {
        job.raise = Math.min(0.3, (job.raise ?? 0) + 0.08);
        p.happiness = clamp(p.happiness + 5, 0, 100);
        text = `You ask for eight per cent and get it, on the condition that nobody hears about it. The payslip agrees from next month.`;
        log(sim, { kind: 'milestone', title: 'Pay rise', text: 'Eight per cent, agreed in a room with no witnesses.', significance: 3, eventId: 'career_raise' });
      } else {
        p.stress = clamp(p.stress + 4, 0, 100);
        if (boss) boss.relationship = clamp((boss.relationship ?? 0) - 3, -100, 100);
        text = 'You make the case, with numbers, in the right meeting. The answer is a sentence about budgets and a promise to look at it next year.';
        log(sim, { kind: 'system', title: 'Career move', text: 'Asked for a raise and was put off for a year.', significance: 2, eventId: 'career_raise_refused' });
      }
      break;
    }
  }
  return text;
}

registerActionHandler('life', 'career_move', (sim, request) => {
  const move = String(request.inputs.move ?? '') as CareerMove;
  if (!(['overtime', 'take_credit', 'cover', 'raise'] as string[]).includes(move)) {
    return { ok: false, outcome: 'unknown_move', text: 'That work choice is no longer available.' };
  }
  const blocked = careerMoveBlocker(sim, move);
  const text = careerPowerMoveDirect(sim, move);
  return {
    ok: !blocked,
    outcome: blocked ? 'blocked' : move,
    text,
    ...(!blocked ? { inbox: { title: 'At work', text, tone: 'neutral' as const, importance: 2 } } : {}),
  };
});

/** Work decisions go through the shared action record and Inbox. */
export function careerPowerMove(sim: Sim, move: CareerMove): string {
  const result = resolveAction(sim, {
    system: 'life', kind: 'career_move', actor: { type: 'player' }, origin: 'player_choice',
    inputs: { move }, stream: 'events',
  });
  return result.outcome?.text ?? '';
}

/** Quick gigs for the Job Market sub-tab: short, cash-in-hand work. Age-gated from the one age table. */
export interface QuickGig {
  id: 'shift' | 'labour' | 'delivery' | 'paper_round' | 'saturday_job';
  label: string;
  hint: string;
  /** As a multiple of average weekly earnings. */
  pay: number;
  energyCost: number;
  /** Which age rule gates it: youth gigs run below 16, adult gigs from 16. */
  ageRule: AgeRuleId;
}

export const QUICK_GIGS: readonly QuickGig[] = [
  { id: 'shift', label: 'Pick up an extra shift', hint: 'The same work, extra hours, paid at the normal rate.', pay: 0.35, energyCost: 3, ageRule: 'gig' },
  { id: 'labour', label: 'One day of labouring', hint: 'Cash at the end of the day. Hard on the back.', pay: 0.45, energyCost: 5, ageRule: 'gig' },
  { id: 'delivery', label: 'Deliveries on a bike', hint: 'Evening work, weather included.', pay: 0.3, energyCost: 3, ageRule: 'gig' },
  { id: 'paper_round', label: 'A paper round', hint: 'Up before school with a heavy bag. Pocket money, not a wage.', pay: 0.08, energyCost: 1, ageRule: 'youthGig' },
  { id: 'saturday_job', label: 'A Saturday job', hint: 'A few hours in a shop or a café. Saturday gone, cash in hand.', pay: 0.12, energyCost: 2, ageRule: 'youthGig' },
];

/** The gigs on offer now: youth gigs before 16, adult gigs from 16. The extra shift belongs to a job, not the market. */
export function quickGigsFor(sim: Sim): QuickGig[] {
  const age = playerAge(sim);
  return QUICK_GIGS.filter((g) => {
    if (g.id === 'shift') return false;
    const gate = minimumAge(sim, g.ageRule);
    if (age < gate) return false;
    return g.ageRule === 'youthGig' ? age < minimumAge(sim, 'gig') : true;
  });
}

/** Days between quick gigs: one day's cash-in-hand work a week. */
const GIG_COOLDOWN_DAYS = 7;

/** A quick gig between jobs (Job Market): cash now, stress and a thin line on the record. */
function takeQuickGigDirect(sim: Sim, id: QuickGig['id']): string {
  const gig = QUICK_GIGS.find((g) => g.id === id)!;
  const p = sim.state.player;
  const age = playerAge(sim);
  if (id === 'shift' && !p.job) return 'Extra shifts come with a job. Try a day of labouring instead.';
  if (p.job) return 'You already have a job. Extra hours happen through the career, not the market.';
  if (age < minimumAge(sim, 'youthGig')) return 'You are too young for paid work. School first.';
  if (age < minimumAge(sim, gig.ageRule)) return `That work opens at ${minimumAge(sim, gig.ageRule)}.`;
  if (gig.ageRule === 'youthGig' && age >= minimumAge(sim, 'gig')) return 'A paper round was a school thing. Adult work pays better.';
  const last = [...sim.state.log].reverse().find((entry) => entry.eventId === 'career_gig');
  if (last && sim.state.day - last.day < GIG_COOLDOWN_DAYS) return 'One day of cash-in-hand work a week. You have already done yours.';
  pay(sim, multiply(awe(sim), gig.pay));
  p.stress = clamp(p.stress + gig.energyCost, 0, 100);
  p.health = clamp(p.health - 1, 0, 100);
  (p.experience ??= {})['odd_jobs'] = (p.experience['odd_jobs'] ?? 0) + 1;
  log(sim, { kind: 'system', title: 'A day’s work', text: `${gig.label}: paid at the end, no questions and no pension.`, significance: 1, eventId: 'career_gig' });
  return `${gig.label}. The money is in your hand before you take your coat off.`;
}

registerActionHandler('life', 'quick_gig', (sim, request) => {
  const id = String(request.inputs.id ?? '') as QuickGig['id'];
  if (!QUICK_GIGS.some((gig) => gig.id === id)) return { ok: false, outcome: 'unknown_gig', text: 'That shift has gone.' };
  const before = sim.state.player.experience?.odd_jobs ?? 0;
  const text = takeQuickGigDirect(sim, id);
  const ok = (sim.state.player.experience?.odd_jobs ?? 0) > before;
  return { ok, outcome: ok ? 'worked' : 'blocked', text, ...(ok ? { inbox: { title: 'A day’s work', text, tone: 'neutral' as const, importance: 1 } } : {}) };
});

export function takeQuickGig(sim: Sim, id: QuickGig['id']): string {
  const result = resolveAction(sim, {
    system: 'life', kind: 'quick_gig', actor: { type: 'player' }, origin: 'player_choice',
    inputs: { id }, stream: 'events',
  });
  return result.outcome?.text ?? '';
}
