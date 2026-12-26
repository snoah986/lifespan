/**
 * The week has limited time (owner request, Dec 2026). Everything a life is committed to — school, a club, a job, a
 * side career — takes hours, and a week only has so many. Hours are derived from the state that already exists, so
 * nothing here can drift out of step with the systems that own those commitments.
 *
 *  - Choosing something new needs room for it (`roomFor`); each system asks before it lets the player in.
 *  - Life can still push a week over (a promotion to the first team, a draft letter, an election win). Then the hours
 *    are not refused: they cost stress, grades and work every month until something is dropped (`weekTick`).
 *
 * No RNG and no money here.
 */
import { officeIsJob } from '../data/pay';
import { rulerTitle } from './lawmaking';
import { closeStudio } from './studio';
import { stepOf, stepTitle } from './lawLadder';
import { royalJobBlocker, worksForTheCrown } from './court';
import { officeById } from '../paths/politicsOffices';
import { rankTitle } from '../paths/types';
import { LOVES } from '../npc/lovesPool';
import { careerById } from '../data/careers';
import { regionTownIn } from '../world/regionTowns';
import { TERM_DAYS } from '../engine/calendar';
import { log } from '../engine/events';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { Intensity } from '../minigames/types';

const SIDE_NAME = { stall: 'Market stall', boot: 'Second-hand dealing', minicab: 'Driving a cab', baking: 'Baking', repairs: 'Repairs', garden: 'Gardening', invention: 'The invention' } as const;

export type CommitmentKind =
  | 'school' | 'club' | 'band' | 'team' | 'earning' | 'football' | 'sport' | 'football_post' | 'course'
  | 'job' | 'military' | 'intelligence' | 'law' | 'founder' | 'studio' | 'politics' | 'fame' | 'crime' | 'royalty' | 'business' | 'hustle' | 'pastime';

export interface Commitment {
  /** Unique in a week: the kind, or `club:<id>`. */
  id: string;
  kind: CommitmentKind;
  label: string;
  hours: number;
}

/** Hours a week each new commitment asks for when it starts. */
export const START_HOURS = {
  club: 2, band: 5, team: 4, earning: 6, football: 6, sport: 8, course: 8,
  job: 40, military: 50, intelligence: 45, law: 45, founder: 45, studio: 30, politics: 15, fame: 6, crime: 15, royalty: 20, business: 10, football_post: 40, hustle: 8, pastime: 3,
} as const satisfies Record<Exclude<CommitmentKind, 'school'>, number>;

export const JOB_HOURS: Record<Intensity, number> = { minimal: 28, standard: 40, intense: 52 };
const FOOTBALL_HOURS = [6, 8, 14, 16, 40] as const;
const STAGE_HOURS = { primary: 28, secondary: 33, sixth_form: 30, university: 28 } as const;
const EFFORT_HOURS = { coasting: -5, steady: 0, cramming: 8 } as const;

/** Hours a week there are to give, once sleep, meals and getting about are taken out. */
export function weekHours(sim: Sim): number {
  const age = playerAge(sim);
  return age < 5 ? 0 : age < 13 ? 40 : age < 18 ? 55 : 70;
}

function inSchool(sim: Sim): boolean {
  const stage = sim.state.player.education.stage;
  return stage !== 'none' && stage !== 'finished';
}

/** Everything taking up the player's week right now, biggest first. */
export function commitments(sim: Sim): Commitment[] {
  const s = sim.state;
  const p = s.player;
  const out: Commitment[] = [];
  // Inside, the week belongs to the prison.
  if (p.paths.crime.busy === 'prison' || s.ended) return out;
  const add = (kind: CommitmentKind, label: string, hours: number, id: string = kind) => out.push({ id, kind, label, hours });

  const sc = p.schooling;
  const stage = p.education.stage;
  if (stage !== 'none' && stage !== 'finished') {
    add('school', stage === 'university' ? 'University' : 'School', STAGE_HOURS[stage] + (stage === 'primary' ? 0 : EFFORT_HOURS[sc?.effort ?? 'steady']));
    if (sc) {
      for (const id of Object.keys(sc.clubs)) if (sc.clubsLeft?.[id] === undefined) add('club', CLUB_NAMES[id] ?? id.replace(/_/g, ' '), START_HOURS.club, `club:${id}`);
      if (sc.music && sc.clubsLeft?.band === undefined) add('band', 'The band', START_HOURS.band);
      if (sc.term.index === Math.floor(s.day / TERM_DAYS)) {
        if (sc.term.taken.includes('team')) add('team', 'School team', START_HOURS.team);
        if (sc.term.taken.includes('hustle')) add('earning', 'Earning money', START_HOURS.earning);
      }
    }
  }
  if (sc?.adultCourse) add('course', sc.adultCourse.label, START_HOURS.course);

  const f = p.football && !p.football.stopped ? p.football : undefined;
  // Top-division football that does not pay a living takes evenings and Saturdays, not the working week.
  if (f) add('football', f.club, FOOTBALL_HOURS[f.tier === 4 && f.me && !f.me.fullTime ? 2 : f.tier] + (f.doubleUp && inSchool(sim) ? 4 : 0));
  if (s.sport && s.sport.sportId !== 'football' && (s.sport.career?.stage !== 'retired' || s.sport.career.management)) {
    const hours = s.sport.career?.management || (s.sport.career?.stage === 'professional' && s.sport.isMainCareer) ? 40 : 8;
    add('sport', s.sport.career?.management?.clubName ?? s.sport.clubs[0]?.name ?? s.sport.sportId, hours);
  }
  const post = p.football?.stopped ? p.football.after?.manager : undefined;
  if (post?.contract) add('football_post', post.role === 'manager' ? 'Managing the club' : 'Coaching the under-18s', post.role === 'manager' ? 50 : 40);

  if (s.ordinary?.hustle) add('hustle', SIDE_NAME[s.ordinary.hustle.kind], START_HOURS.hustle);
  for (const t of s.ordinary?.inner?.time ?? []) add('pastime', LOVES[t.id].time?.label ?? LOVES[t.id].label, START_HOURS.pastime, `pastime:${t.id}`);
  const law = Boolean(s.law?.active);
  if (p.job && !(law && p.job.careerId === 'lawyer')) {
    const career = careerById(p.job.careerId);
    const hours = s.sport?.isMainCareer ? Math.min(28, JOB_HOURS[p.job.intensity]) : JOB_HOURS[p.job.intensity];
    const regionalHome = regionTownIn(s.city, p.neighbourhood);
    // Modelled return travel to a London job, five days a week. The fare is a separate weekly household cost.
    const commuteHours = regionalHome ? Math.ceil((regionalHome.centralMinutes * 10) / 60) : 0;
    add('job', `${career?.titles[p.job.level] ?? 'Your job'}${regionalHome ? ` · train from ${regionalHome.name}` : ''}`, hours + commuteHours);
  }
  if (law) add('law', 'Your law practice', p.job?.careerId === 'lawyer' ? JOB_HOURS[p.job.intensity] : START_HOURS.law);
  if (p.paths.intelligence.active) add('intelligence', 'Intelligence work', START_HOURS.intelligence);
  else if (p.paths.military.active) add('military', 'The armed forces', START_HOURS.military);
  if (s.venture?.active) add('founder', s.venture.name, START_HOURS.founder);
  const pol = s.politics;
  if (pol?.office || pol?.campaign || pol?.party || pol?.regime) {
    // A seat with a salary is the working week. A councillor's is evenings.
    const base = pol?.regime || officeIsJob(pol?.office?.officeId) ? 40 : pol?.office ? 15 : 0;
    add('politics', pol?.regime ? rulerTitle(s) : officeById(pol?.office?.officeId)?.title ?? 'Politics', Math.min(45, base + (pol?.campaign ? 15 : 0) + (pol?.party ? 5 : 0)));
  }
  if (s.studio?.active) add('studio', s.studio.name, START_HOURS.studio);
  // A professional's fame is the football itself; a studio career's is the studio.
  else if (p.paths.fame.active && !(f && f.tier === 4)) add('fame', 'Public life', START_HOURS.fame + p.paths.fame.rank * 6);
  if (p.paths.crime.active) add('crime', 'The street', START_HOURS.crime + p.paths.crime.rank * 3);
  if (worksForTheCrown(s)) add('royalty', 'Royal duties', playerAge(sim) >= 18 ? START_HOURS.royalty : 3);
  const firms = (s.business?.companies ?? []).filter((c) => c.playerManaged && !c.managementNpcId && c.status === 'operating').length;
  if (firms > 0) add('business', firms === 1 ? 'Your business' : `Your ${firms} businesses`, Math.min(30, firms * START_HOURS.business));

  return out.sort((a, b) => b.hours - a.hours || a.id.localeCompare(b.id));
}

/** The office that is this life's main work: a paid seat, or the country itself. It comes before any other job. */
export function mainOffice(s: Sim['state']): { title: string; ruler: boolean; since: number } | undefined {
  const p = s.politics;
  if (p?.regime) return { title: rulerTitle(s), ruler: true, since: p.regime.since };
  const office = officeIsJob(p?.office?.officeId) ? officeById(p!.office!.officeId) : undefined;
  return office && { title: office.title, ruler: false, since: p!.office!.from };
}

/** What a grown life without an ordinary job does with its days, for the line under the name (undefined = nothing). */
export function occupationLine(sim: Sim): string | undefined {
  const s = sim.state;
  const p = s.player;
  if (playerAge(sim) < 16) return undefined;
  const seat = mainOffice(s);
  if (seat) return seat.title;
  for (const c of commitments(sim)) {
    switch (c.kind) {
      case 'founder': return `Founder of ${c.label}`;
      case 'business': return 'Running your own business';
      case 'law': return s.law ? stepTitle(s, s.law.route ?? 'solicitor', stepOf(s.law)) : 'In legal practice';
      case 'military': return rankTitle('military', p.paths.military, s.region);
      case 'intelligence': return rankTitle('intelligence', p.paths.intelligence, s.region);
      case 'politics': { const office = officeById(s.politics?.office?.officeId); if (office) return office.title; break; }
      case 'studio': return `Running ${c.label}`;
      case 'fame': if (p.paths.fame.rank >= 1) return rankTitle('fame', p.paths.fame, s.region); break;
      case 'sport': if (c.hours >= 40) return 'In professional sport'; break;
      case 'football_post': return c.label;
      case 'royalty': return 'Working for the Crown';
      case 'hustle': return c.label;
      default: break;
    }
  }
  return undefined;
}

const CLUB_NAMES: Record<string, string> = {
  reading: 'Reading club', art: 'Art club', music: 'Music', drama: 'Drama', debate: 'Debating', chess: 'Chess club',
  student_paper: 'Student paper', politics: 'Political society', film: 'Film society',
};

export interface WeekView {
  total: number;
  used: number;
  /** Hours left; negative when the week is over-full. */
  free: number;
  over: boolean;
  items: Commitment[];
}

export function weekView(sim: Sim): WeekView {
  const items = commitments(sim);
  const total = weekHours(sim);
  const used = items.reduce((sum, c) => sum + c.hours, 0);
  return { total, used, free: total - used, over: used > total, items };
}

/**
 * Why there is no room for a new commitment (undefined = there is). Something already in the week needs no new hours,
 * and `replaces` names what it would take the place of (a new job replaces the old one).
 */
export function roomFor(sim: Sim, kind: Exclude<CommitmentKind, 'school'>, opts: { hours?: number; replaces?: CommitmentKind; id?: string } = {}): string | undefined {
  const palace = kind === 'job' ? royalJobBlocker(sim.state) : undefined;
  if (palace) return palace;
  const { items, free, total } = weekView(sim);
  // Before school there is no week to fill; age rules keep small children out of things.
  if (total === 0) return undefined;
  if (items.some((c) => c.id === (opts.id ?? kind))) return undefined;
  const hours = opts.hours ?? START_HOURS[kind];
  const freed = items.filter((c) => c.kind === opts.replaces).reduce((sum, c) => sum + c.hours, 0);
  const left = Math.max(0, free + freed);
  if (hours <= left) return undefined;
  return `No room in your week: this takes ${hours} hours and you have ${left === 0 ? 'none' : left} free. Drop something first.`;
}

/** Whether a study effort fits the week. */
export function effortRoom(sim: Sim, effort: string): string | undefined {
  if (effort !== 'cramming') return undefined;
  const extra = EFFORT_HOURS.cramming - EFFORT_HOURS[sim.state.player.schooling?.effort ?? 'steady'];
  return extra > Math.max(0, weekView(sim).free) ? `No room in your week: cramming takes ${extra} more hours.` : undefined;
}

/** Change how hard you work. More hours need room; fewer never do. Returns why not, if not. */
export function setJobIntensity(sim: Sim, intensity: Intensity): string | undefined {
  const job = sim.state.player.job;
  if (!job) return 'There is no job to change.';
  const extra = JOB_HOURS[intensity] - JOB_HOURS[job.intensity];
  const free = Math.max(0, weekView(sim).free);
  if (extra > free) return `No room in your week: that is ${extra} more hours and you have ${free === 0 ? 'none' : free} free.`;
  job.intensity = intensity;
  return undefined;
}

/** The path action that properly leaves these (it handles pensions, stash and notice). */
export const LEAVE_ACTION: Partial<Record<CommitmentKind, string>> = {
  crime: 'crime_go_straight', fame: 'fame_quit', military: 'military_leave', intelligence: 'intel_resign',
};

/** Commitments with no way out from here: school runs its course, and the rest are ended where they are run. */
const FIXED: readonly CommitmentKind[] = ['school', 'team', 'earning', 'royalty', 'business', 'football_post', 'hustle'];

export function canDrop(sim: Sim, c: Commitment): boolean {
  if (FIXED.includes(c.kind)) return false;
  // A party stays yours; only the office and the campaign can be put down.
  if (c.kind === 'politics') return Boolean(sim.state.politics?.office || sim.state.politics?.campaign);
  return true;
}

/**
 * Put down a commitment that needs no paperwork. Path careers and politics have their own way out, so `Game` runs
 * those first (see LEAVE_ACTION); this clears whatever is left.
 */
export function dropCommitment(sim: Sim, id: string): string | undefined {
  const c = commitments(sim).find((x) => x.id === id);
  if (!c || !canDrop(sim, c)) return undefined;
  const s = sim.state;
  const p = s.player;
  let text: string;
  switch (c.kind) {
    case 'club':
    case 'band': {
      const sc = p.schooling!;
      (sc.clubsLeft ??= {})[c.kind === 'band' ? 'band' : c.id.slice('club:'.length)] = s.day;
      // A club is not a chapter of a life: no entry in the life story.
      return `You stop going to ${c.label === 'The band' ? 'band practice' : c.label.toLowerCase()}. What you learned stays with you.`;
    }
    case 'pastime':
      s.ordinary!.inner!.time = s.ordinary!.inner!.time.filter((t) => `pastime:${t.id}` !== c.id);
      return `You let it go: ${c.label.toLowerCase()}. Nobody rings to ask where you are.`;
    case 'course':
      p.schooling!.adultCourse = undefined;
      text = `You give up ${c.label}. The fee is not refunded.`;
      break;
    case 'job':
      p.job = undefined;
      text = `You hand in your notice as ${c.label.toLowerCase()}, work it, and give back the key.`;
      break;
    case 'law':
      if (s.law) Object.assign(s.law, { active: false, employed: false });
      if (p.job?.careerId === 'lawyer') p.job = undefined;
      text = 'You give up your practice. Somebody else inherits the files.';
      break;
    case 'founder':
      if (s.venture?.active) {
        s.venture.active = false;
        s.venture.status = 'exited';
      }
      text = 'You wind up the company and return the laptops.';
      break;
    case 'studio':
      text = closeStudio(sim).text;
      break;
    case 'military':
    case 'intelligence':
      text = 'You leave the service and hand in the pass.';
      break;
    default:
      return undefined;
  }
  log(sim, { kind: 'milestone', title: `Left: ${c.label}`, text, significance: 3, eventId: `week_drop_${c.kind}` });
  return text;
}

/** The monthly price of an over-full week: tiredness first, then the things you are doing badly. */
export function weekTick(sim: Sim): void {
  const { total, used, over } = weekView(sim);
  if (total === 0) return;
  const s = sim.state;
  const p = s.player;
  if (p.job && regionTownIn(s.city, p.neighbourhood)) p.stress = clamp(p.stress + 0.25, 0, 100);
  if (!over) return;
  const excess = used - total;
  p.stress = clamp(p.stress + Math.min(5, 1 + Math.floor(excess / 10)), 0, 100);
  if (excess >= 20) p.health = clamp(p.health - 0.5, 0, 100);
  if (p.job) p.job.performance = clamp(p.job.performance - 0.02, 0, 1);
  if (p.schooling && inSchool(sim)) p.schooling.grades = clamp(p.schooling.grades - 1, 0, 100);
  // Said once a year, not once a month.
  const last = s.eventHistory.week_over?.at(-1);
  if (last === undefined || s.day - last >= 365) {
    (s.eventHistory.week_over ??= []).push(s.day);
    log(sim, { kind: 'event', title: 'Too much on', text: `Your weeks need ${used} hours and have ${total}. Something is being done badly, and it may be everything.`, significance: 2, eventId: 'week_over' });
  }
}
