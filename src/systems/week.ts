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
import { careerById } from '../data/careers';
import { TERM_DAYS } from '../engine/calendar';
import { log } from '../engine/events';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { Intensity } from '../minigames/types';
import type { NotableCareerId } from '../notable/types';

export type CommitmentKind =
  | 'school' | 'club' | 'band' | 'team' | 'earning' | 'football' | 'course'
  | 'job' | 'military' | 'intelligence' | 'law' | 'founder' | 'studio' | 'finance' | 'politics' | 'fame' | 'crime' | 'royalty' | 'business';

export interface Commitment {
  /** Unique in a week: the kind, or `club:<id>`. */
  id: string;
  kind: CommitmentKind;
  label: string;
  hours: number;
}

/** Hours a week each new commitment asks for when it starts. */
export const START_HOURS = {
  club: 2, band: 5, team: 4, earning: 6, football: 6, course: 8,
  job: 40, military: 50, intelligence: 45, law: 45, founder: 45, studio: 30, finance: 50, politics: 15, fame: 6, crime: 15, royalty: 20, business: 10,
} as const satisfies Record<Exclude<CommitmentKind, 'school'>, number>;

export const JOB_HOURS: Record<Intensity, number> = { minimal: 28, standard: 40, intense: 52 };
const FOOTBALL_HOURS = [6, 8, 14, 16, 40] as const;
const STAGE_HOURS = { primary: 28, secondary: 33, sixth_form: 30, university: 28 } as const;
const EFFORT_HOURS = { coasting: -5, steady: 0, cramming: 8 } as const;

/** Which part of the week a notable career's hours belong to (it shares them with the system behind it). */
const NOTABLE_KIND: Record<NotableCareerId, Exclude<CommitmentKind, 'school' | 'club'>> = {
  footballer: 'football', service: 'military', politician: 'politics', lawyer: 'law', founder: 'founder',
  studio: 'studio', royalty: 'royalty', syndicate: 'crime', finance: 'finance',
};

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
  const track = (id: NotableCareerId) => Boolean(s.notable?.tracks?.[id]?.active);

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
  if (f) add('football', f.club, FOOTBALL_HOURS[f.tier] + (f.doubleUp && inSchool(sim) ? 4 : 0));
  else if (track('footballer')) add('football', 'Football', FOOTBALL_HOURS[4]);

  const law = Boolean(s.law?.active) || track('lawyer');
  // A professional's contract is paid through the athlete job; the hours are the football's.
  const pro = p.job?.careerId === 'athlete' && f?.tier === 4;
  if (p.job && !pro && !(law && p.job.careerId === 'lawyer')) {
    const career = careerById(p.job.careerId);
    add('job', career?.titles[p.job.level] ?? 'Your job', JOB_HOURS[p.job.intensity]);
  }
  if (law) add('law', 'Your law practice', START_HOURS.law);
  // One uniform at a time: the older path, the newer service record and the notable track are the same job.
  if (p.paths.intelligence.active || (s.service?.active && s.service.branch === 'intel')) add('intelligence', 'Intelligence work', START_HOURS.intelligence);
  else if (p.paths.military.active || s.service?.active || track('service')) add('military', 'The armed forces', START_HOURS.military);
  if (s.venture?.active || track('founder')) add('founder', s.venture?.active ? s.venture.name : 'Your start-up', START_HOURS.founder);
  if (track('finance')) add('finance', 'The trading floor', START_HOURS.finance);
  const pol = s.politics;
  if (pol?.office || pol?.campaign || pol?.party || track('politician')) {
    const base = pol?.office ? 25 : track('politician') ? 15 : 0;
    add('politics', 'Politics', Math.min(45, base + (pol?.campaign ? 15 : 0) + (pol?.party ? 5 : 0)));
  }
  if (s.studio?.active || track('studio')) add('studio', s.studio?.active ? s.studio.name : 'Music and film', START_HOURS.studio);
  // A professional's fame is the football itself; a studio career's is the studio.
  else if (p.paths.fame.active && !(f && f.tier === 4) && !track('politician')) add('fame', 'Public life', START_HOURS.fame + p.paths.fame.rank * 6);
  if (p.paths.crime.active) add('crime', 'The street', START_HOURS.crime + p.paths.crime.rank * 3);
  if (s.royalty?.active) add('royalty', 'Royal duties', playerAge(sim) >= 18 ? START_HOURS.royalty : 3);
  const firms = (s.business?.companies ?? []).filter((c) => c.playerManaged && c.status === 'operating').length;
  if (firms > 0) add('business', firms === 1 ? 'Your business' : `Your ${firms} businesses`, Math.min(30, firms * START_HOURS.business));

  return out.sort((a, b) => b.hours - a.hours || a.id.localeCompare(b.id));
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

/** The same question for a notable career. */
export function roomForNotable(sim: Sim, id: NotableCareerId): string | undefined {
  const kind = NOTABLE_KIND[id];
  return roomFor(sim, kind, kind === 'football' ? { hours: FOOTBALL_HOURS[4] } : {});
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
const FIXED: readonly CommitmentKind[] = ['school', 'team', 'earning', 'royalty', 'business'];

export function canDrop(sim: Sim, c: Commitment): boolean {
  if (FIXED.includes(c.kind)) return false;
  // A party stays yours; only the office, the campaign and the career can be put down.
  if (c.kind === 'politics') return Boolean(sim.state.politics?.office || sim.state.politics?.campaign || sim.state.notable?.tracks?.politician?.active);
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
  const endTrack = (track: NotableCareerId) => {
    const t = s.notable?.tracks?.[track];
    if (t) t.active = false;
  };
  let text: string;
  switch (c.kind) {
    case 'club':
    case 'band': {
      const sc = p.schooling!;
      (sc.clubsLeft ??= {})[c.kind === 'band' ? 'band' : c.id.slice('club:'.length)] = s.day;
      // A club is not a chapter of a life: no entry in the life story.
      return `You stop going to ${c.label === 'The band' ? 'band practice' : c.label.toLowerCase()}. What you learned stays with you.`;
    }
    case 'course':
      p.schooling!.adultCourse = undefined;
      text = `You give up ${c.label}. The fee is not refunded.`;
      break;
    case 'job':
      p.job = undefined;
      text = `You hand in your notice as ${c.label.toLowerCase()}, work it, and give back the key.`;
      break;
    case 'law':
      if (s.law) s.law.active = false;
      if (p.job?.careerId === 'lawyer') p.job = undefined;
      endTrack('lawyer');
      text = 'You give up your practice. Somebody else inherits the files.';
      break;
    case 'founder':
      if (s.venture?.active) {
        s.venture.active = false;
        s.venture.status = 'exited';
      }
      endTrack('founder');
      text = 'You wind up the company and return the laptops.';
      break;
    case 'studio':
      if (s.studio) s.studio.active = false;
      endTrack('studio');
      text = 'You close the doors and let the roster go.';
      break;
    case 'finance':
      endTrack('finance');
      text = 'You leave the floor with a box and a good coat.';
      break;
    case 'politics':
      endTrack('politician');
      text = 'You step back from politics. Your diary goes quiet by the weekend.';
      break;
    case 'military':
    case 'intelligence':
      if (s.service) s.service.active = false;
      endTrack('service');
      text = 'You leave the service and hand in the pass.';
      break;
    case 'football':
      endTrack('footballer');
      text = 'You stop playing.';
      break;
    default:
      return undefined;
  }
  log(sim, { kind: 'milestone', title: `Left: ${c.label}`, text, significance: 3, eventId: `week_drop_${c.kind}` });
  return text;
}

/** Leaving the public side of a career ends the notable track that sat on top of it. */
export function endTracksOf(sim: Sim, kind: CommitmentKind): void {
  for (const [id, k] of Object.entries(NOTABLE_KIND)) {
    const t = k === kind ? sim.state.notable?.tracks?.[id as NotableCareerId] : undefined;
    if (t) t.active = false;
  }
}

/** The monthly price of an over-full week: tiredness first, then the things you are doing badly. */
export function weekTick(sim: Sim): void {
  const { total, used, over } = weekView(sim);
  if (!over || total === 0) return;
  const s = sim.state;
  const p = s.player;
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
