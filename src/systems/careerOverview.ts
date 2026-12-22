/**
 * The Career tab's model: promotion and poach meters, the side-path spotlight, the receipts/reputation ledger and the
 * four on-the-job power plays. Pure (except for the moves, which change the job and write to the log), so the UI reads
 * the same numbers the tests do.
 */
import { YEAR, pace, tooSoon } from '../engine/pace';
import { minimumAge, type AgeRuleId } from '../engine/ageRules';
import { yearOfDay, yearsBetween } from '../engine/calendar';
import { log } from '../engine/events';
import { multiply } from '../engine/money';
import { clamp, playerAge, type Sim } from '../engine/sim';
import { careerById } from '../data/careers';
import { LEVEL_EXPERIENCE_YEARS } from './career';
import { PATH_LABELS, rankTitle } from '../paths/types';
import { awe, pay } from '../paths/paths';

export interface CareerMeter {
  /** 0–100. */
  value: number;
  label: string;
  hint: string;
}

const READY = 75;

export function promotionMeter(sim: Sim): CareerMeter {
  const job = sim.state.player.job;
  if (!job) return { value: 0, label: 'No role', hint: 'Take a job and the meter starts moving.' };
  const months = sim.state.player.experience?.[job.careerId] ?? 0;
  const yearsAtLevel = yearsBetween(job.levelSince, sim.state.day);
  const nextRung = LEVEL_EXPERIENCE_YEARS[Math.min(2, job.level + 1)] ?? 6;
  const experienceShare = nextRung > 0 ? Math.min(1, months / (nextRung * 12)) : 1;
  const value = clamp(Math.round(job.performance * 65 + Math.min(1, yearsAtLevel / 3) * 20 + experienceShare * 15), 0, 100);
  const label = job.level >= 2 ? 'Top of the ladder' : value >= READY ? 'Ready now' : value >= 50 ? 'Building' : value >= 25 ? 'Early days' : 'Not yet';
  const hint = job.level >= 2
    ? 'You are at the top grade. A poach or a new employer is how you go higher.'
    : value >= READY
      ? 'Another good review and the next rung is yours.'
      : `Strong reviews and time in the role move it: ${Math.max(0, Math.ceil(nextRung - months / 12))} year(s) of experience still short.`;
  return { value, label, hint };
}

export function poachMeter(sim: Sim): CareerMeter {
  const job = sim.state.player.job;
  if (!job) return { value: 0, label: 'Not on the market', hint: 'Employers watch people who are already working.' };
  const mastery = Math.min(1, job.mastery / 20);
  const value = clamp(Math.round(mastery * 60 + job.performance * 30 + (job.level / 2) * 10), 0, 100);
  const label = value >= 70 ? 'Being watched' : value >= 40 ? 'On the radar' : 'Unknown';
  const hint = value >= 70
    ? 'Rivals and recruiters have your name. A move now would come with a better title.'
    : value >= 40
      ? 'Word is getting round. Keep the record clean and the offers will come.'
      : 'Do good, visible work and other employers start to notice.';
  return { value, label, hint };
}

export interface CareerSpotlight {
  id: 'military' | 'intelligence';
  name: string;
  title: string;
  heatLabel: string;
  heat: number;
  standing: number;
  deployments: number;
  missions: number;
  clearance?: number;
  cover?: 'none' | 'civilian' | 'deep';
  decorations: string[];
}

/** The one side path worth showing on Overview (crime and fame have their own tabs). */
export function careerSpotlight(sim: Sim): CareerSpotlight | undefined {
  const p = sim.state.player;
  for (const id of ['military', 'intelligence'] as const) {
    const path = p.paths[id];
    if (!path.active) continue;
    return {
      id,
      name: PATH_LABELS[id].name,
      title: rankTitle(id, path, sim.state.region),
      heatLabel: PATH_LABELS[id].heat,
      heat: path.heat,
      standing: path.standing,
      deployments: path.deployments ?? 0,
      missions: path.missions ?? 0,
      clearance: path.clearance,
      cover: path.cover,
      decorations: path.decorations ?? [],
    };
  }
  return undefined;
}

export interface CareerReceipt {
  day: number;
  age: number;
  title: string;
  text: string;
  eventId?: string;
}

export interface CareerReceipts {
  timeline: CareerReceipt[];
  turningPoints: CareerReceipt[];
  /** 0–100: what a prospective employer or a boss reads about you. */
  reputation: number;
  reputationWord: string;
  interviewNote: string;
  flags: string[];
}

const TIMELINE_TITLES = ['New job', 'Promotion', 'Let Go', 'Retirement'];

export function careerReceipts(sim: Sim): CareerReceipts {
  const logEntries = sim.state.log;
  const timeline = logEntries
    .filter((entry) => TIMELINE_TITLES.includes(entry.title))
    .slice(-24)
    .reverse()
    .map((entry) => ({ day: entry.day, age: entry.age, title: entry.title, text: entry.text }));
  const TURNING = ['career_', 'path_arrest', 'path_trial', 'justice_', 'crime_', 'fine_'];
  const turningPoints = logEntries
    .filter((entry) => {
      const id = entry.eventId ?? '';
      return TURNING.some((prefix) => id.startsWith(prefix)) || entry.title === 'A record follows you' || entry.title === 'Notice of sentence';
    })
    .slice(-14)
    .reverse()
    .map((entry) => ({ day: entry.day, age: entry.age, title: entry.title, text: entry.text, eventId: entry.eventId }));
  const promotions = timeline.filter((entry) => entry.title === 'Promotion').length;
  const sackings = timeline.filter((entry) => entry.title === 'Let Go').length;
  const raises = turningPoints.filter((entry) => entry.eventId === 'career_raise').length;
  const flags = sim.state.player.flags.filter((flag) => ['criminal_record', 'expelled', 'gross_misconduct', 'informer', 'went_legit'].includes(flag));
  const reputation = clamp(50 + promotions * 8 + raises * 5 - sackings * 18 - flags.length * 6, 0, 100);
  const reputationWord = reputation >= 75 ? 'Well thought of' : reputation >= 50 ? 'Solid' : reputation >= 30 ? 'Patchy' : 'A risk';
  const interviewNote = reputation >= 75
    ? 'Interviews open on your record: people arrive already wanting to hire you.'
    : flags.includes('criminal_record')
      ? 'A background check finds the record. Expect questions, and some doors quietly closing.'
      : sackings > 0
        ? 'A gap and an exit reason to explain. The story matters as much as the reason.'
        : 'A clean record and a short story. Nothing to explain away.';
  return { timeline, turningPoints, reputation, reputationWord, interviewNote, flags };
}

export type CareerMove = 'overtime' | 'take_credit' | 'cover' | 'raise';

export const CAREER_MOVES: Record<CareerMove, { label: string; hint: string }> = {
  overtime: { label: 'Work overtime and all-nighters', hint: 'More visible output, more stress, less sleep.' },
  take_credit: { label: 'Take the credit', hint: 'The boss remembers who presented it. The colleague remembers too.' },
  cover: { label: 'Cover for a colleague', hint: 'A favour banked. It costs you a little shine now.' },
  raise: { label: 'Push for a raise', hint: 'A meeting, a number and your record on the table.' },
};

/** One move a month, and one pay talk a year (undefined = go ahead). */
export function careerMoveBlocker(sim: Sim, move: CareerMove): string | undefined {
  return (move === 'raise' ? tooSoon(sim, 'career_raise', YEAR) : undefined) ?? tooSoon(sim, 'career_move');
}

/**
 * One on-the-job power play. Changes the job and writes a receipt the Career tab and interviews read.
 * Returns the outcome text for the UI to show at once.
 */
export function careerPowerMove(sim: Sim, move: CareerMove): string {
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
  const boss = Object.values(s.npcs).find((n) => n.isBoss && n.deathDay === undefined && n.context === 'work');
  const colleague = Object.values(s.npcs).find((n) => !n.isBoss && n.deathDay === undefined && n.context === 'work');
  let text: string;
  switch (move) {
    case 'overtime':
      job.performance = clamp(job.performance + 0.07, 0, 1);
      job.mastery = clamp(job.mastery + 0.5, 0, 20);
      p.stress = clamp(p.stress + 6, 0, 100);
      p.health = clamp(p.health - 1, 0, 100);
      p.happiness = clamp(p.happiness - 2, 0, 100);
      text = `Three late finishes and a Saturday, and the work is on the boss's desk before anyone else's. You are a ${role} who turns up; that is now a fact in the file.`;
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
      if (sim.rng.events.chance(clamp(odds, 0.05, 0.9))) {
        job.raise = Math.min(0.3, (job.raise ?? 0) + 0.08);
        p.happiness = clamp(p.happiness + 5, 0, 100);
        text = `You ask for eight per cent and get it, on the condition that nobody hears about it. The payslip agrees from next month.`;
        log(sim, { kind: 'milestone', title: 'Pay rise', text: 'Eight per cent, agreed in a room with no witnesses.', significance: 3, eventId: 'career_raise' });
      } else {
        p.stress = clamp(p.stress + 4, 0, 100);
        if (boss) boss.relationship = clamp((boss.relationship ?? 0) - 3, -100, 100);
        text = 'You make the case, with numbers, in the right meeting. The answer is a sentence about budgets and a promise to look at it in April.';
        log(sim, { kind: 'system', title: 'Career move', text: 'Asked for a raise and was put off until April.', significance: 2, eventId: 'career_raise_refused' });
      }
      break;
    }
  }
  return text;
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
export function takeQuickGig(sim: Sim, id: QuickGig['id']): string {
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

/** When the last receipt happened, for the timeline's "since" line. */
export function receiptYear(day: number): number {
  return yearOfDay(day);
}
