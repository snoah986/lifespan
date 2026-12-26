/**
 * Education → career and path pipelines (DECISIONS.md #69). Reads the school record (schooling.ts) and says which
 * jobs it opens, why, and at what starting level. It also gives the upper-tier paths their education hooks:
 *  - careers with `opens` need at least one matching route (major, track, focus, club, sports level);
 *  - a good degree (First / 2:1, summa / magna) or two internships start graduate jobs one level up; so does an
 *    apprenticeship for a trade, and being scouted for a pro sports contract;
 *  - sport, clubs, majors and a school record nudge the crime, fame, military and intelligence entry odds;
 *  - moving between stages can bring a sports scholarship or a recruiter's letter.
 * Pure: reads state only, writes only through log / correspondence / money helpers.
 */
import { addCorrespondence, correspondenceKind } from './desk';
import { log } from './events';
import { multiply } from './money';
import { addMoney, playerAge, type Sim } from './sim';
import { CLUBS, MAJORS, SPORTS, SPORT_LEVELS, SUBJECT_FOCUS, TRACKS, schooling } from './schooling';
import { CAREERS, type CareerDef } from '../data/careers';
import type { PathId } from '../paths/types';
import type { SchoolLife } from './state';
import { recordSpentNow } from '../systems/youthJustice';
import { byRegion } from '../world/countries';
import { yearOfDay } from './calendar';

export interface CareerDoor {
  career: CareerDef;
  /** Education requirements met (always true for jobs without an `opens` pipeline). */
  open: boolean;
  /** Why it is open, or what would open it. */
  reasons: string[];
  startLevel: 0 | 1;
}

const GOOD_HONOURS = /First|Upper second|summa|magna|sehr gut|^gut /;

/** Jobs that vet applicants and will not take anyone with a conviction. */
export const RECORD_BARRED = new Set(['lawyer', 'doctor', 'teacher', 'nurse', 'analyst', 'police_officer', 'prison_officer', 'social_worker', 'midwife', 'pharmacist', 'dentist', 'care_worker', 'accountant', 'airline_pilot']);

function bestSport(sc: SchoolLife | undefined): { id: string; level: number } | undefined {
  if (!sc) return undefined;
  let best: { id: string; level: number } | undefined;
  for (const [id, r] of Object.entries(sc.sports)) if (!best || r.level > best.level) best = { id, level: r.level };
  return best;
}

/**
 * A current conviction closes a vetted profession. Once every recorded conviction has spent under the era's
 * rehabilitation rules, the old flag no longer keeps the door shut; legacy saves without case dates stay barred.
 */
export function unspentRecord(sim: Sim): boolean {
  const cases = (sim.state.justiceLedger ?? []).filter((item) =>
    item.perpetratorIds.includes(sim.state.player.id) && ['convicted', 'paroled'].includes(item.status),
  );
  return sim.state.player.flags.includes('criminal_record') && (cases.length === 0 || cases.some((item) => !recordSpentNow(sim, item)));
}

/** Which routes open this career for the player, and the starting level. */
export function careerDoor(sim: Sim, c: CareerDef): CareerDoor {
  const sc = sim.state.player.schooling;
  const region = sim.state.region;
  const reasons: string[] = [];
  const o = c.opens;
  let open = !o;
  if (o) {
    if (sc?.major && o.majors?.includes(sc.major)) reasons.push(`${MAJORS[sc.major]!.label} degree`);
    if (sc?.track && o.tracks?.includes(sc.track)) reasons.push(TRACKS[sc.track]![region]);
    if (sc?.focus && o.focus?.includes(sc.focus)) reasons.push(`${SUBJECT_FOCUS[sc.focus]!.label} at school`);
    for (const club of o.clubs ?? []) if (sc?.clubs[club] !== undefined) reasons.push(CLUBS[club]!.label);
    const sport = bestSport(sc);
    if (o.sportLevel !== undefined && sport && sport.level >= o.sportLevel) reasons.push(`${SPORTS[sport.id]?.[region] ?? sport.id}: ${SPORT_LEVELS[sport.level]!.toLowerCase()}`);
    open = reasons.length > 0;
    if (!open) {
      const routes = [
        ...(o.majors ?? []).map((m) => `a ${MAJORS[m]!.label.toLowerCase()} degree`),
        ...(o.tracks ?? []).map((t) => TRACKS[t]![region].toLowerCase()),
        ...(o.focus ?? []).map((f) => SUBJECT_FOCUS[f]!.label.toLowerCase()),
        ...(o.clubs ?? []).map((k) => CLUBS[k]!.label.toLowerCase()),
        ...(o.sportLevel !== undefined ? [`${SPORT_LEVELS[o.sportLevel]!.toLowerCase()} sport`] : []),
      ];
      reasons.push(`Needs ${routes.join(', or ')}`);
    }
  }
  if (open && RECORD_BARRED.has(c.id) && unspentRecord(sim)) {
    open = false;
    reasons.splice(0, reasons.length, 'Closed by a criminal record');
  }
  let startLevel: 0 | 1 = 0;
  if (open && sc) {
    if (c.qualification === 3 && sc.honours && GOOD_HONOURS.test(sc.honours)) {
      startLevel = 1;
      reasons.push(sim.state.region === 'de' ? `a degree graded ${sc.honours}` : `${sc.honours} degree`);
    } else if (c.qualification >= 2 && sc.internships >= 2) {
      startLevel = 1;
      reasons.push(`${sc.internships} internships`);
    }
    if (c.opens?.tracks && sc.track === 'apprenticeship') {
      startLevel = 1;
      if (!reasons.includes(TRACKS.apprenticeship![region])) reasons.push('Apprenticeship');
    }
    if (c.opens?.sportLevel !== undefined && (bestSport(sc)?.level ?? 0) >= 5) startLevel = 1;
  }
  return { career: c, open, reasons, startLevel };
}

/** Every career with its door (open or not), for the Job Market view. */
export function careerDoors(sim: Sim): CareerDoor[] {
  return CAREERS.map((c) => careerDoor(sim, c));
}

/** Education's push on the upper-tier paths: an odds bonus (0–0.15) and the reasons, for hints. */
export function pathEducationBoost(sim: Sim, path: PathId): { bonus: number; reasons: string[] } {
  const sc = sim.state.player.schooling;
  const p = sim.state.player;
  const reasons: string[] = [];
  let bonus = 0;
  const add = (b: number, why: string) => {
    bonus += b;
    reasons.push(why);
  };
  const sport = bestSport(sc);
  switch (path) {
    case 'crime':
      if (p.flags.includes('teen_hustler')) add(0.06, 'you were dealing in the playground');
      if (p.flags.includes('expelled')) add(0.05, 'expelled from school');
      if ((sc?.record.truancies ?? 0) >= 3) add(0.03, 'known on the streets when you should have been at school');
      break;
    case 'fame':
      if (sport && sport.level >= 4) add(0.08, `a name in ${SPORTS[sport.id]?.[sim.state.region] ?? sport.id}`);
      if (sc?.clubs.drama !== undefined || sc?.clubs.music !== undefined) add(0.04, 'years on the school stage');
      if (sc?.major === 'media') add(0.04, 'a media degree');
      break;
    case 'military':
      if (sc?.honours) add(0.06, 'a degree');
      if (sport && sport.level >= 3) add(0.05, 'a sportsman’s fitness');
      if (sc?.track === 'apprenticeship' || sc?.track === 'vocational') add(0.03, 'a trade the forces can use');
      break;
    case 'intelligence':
      if (sc?.focus === 'languages') add(0.05, 'languages');
      if (sc?.major === 'law' || sc?.major === 'politics') add(0.05, `a ${MAJORS[sc.major]!.label.toLowerCase()} degree`);
      if (sc?.honours && GOOD_HONOURS.test(sc.honours)) add(0.05, 'a very good degree');
      break;
  }
  return { bonus: Math.min(0.15, bonus), reasons };
}

/**
 * Called after an education stage change (game.ts): a sports scholarship on the way into university, an offer from
 * a club for a scouted school leaver, and a recruiter's letter for anyone leaving school early.
 */
export function onEducationTransition(sim: Sim, before: { stage: string }): void {
  const s = sim.state;
  const ed = s.player.education;
  if (before.stage === ed.stage || !s.player.schooling) return;
  const sc = schooling(sim);
  const sport = bestSport(sc);
  const sportName = sport ? (SPORTS[sport.id]?.[s.region] ?? sport.id) : '';
  if (ed.stage === 'university' && sport && sport.level >= 4) {
    const award = multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), 12);
    addMoney(sim, award);
    if (!s.player.flags.includes('sports_scholarship')) s.player.flags.push('sports_scholarship');
    log(sim, { kind: 'milestone', title: 'Sports scholarship', text: `A ${sportName.toLowerCase()} scholarship pays towards university.`, significance: 3, eventId: 'school_scholarship' });
    addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Director of Sport', subject: 'Scholarship award', body: `We are delighted to offer you a sports scholarship for ${sportName.toLowerCase()}. Training starts in the first week of term.` });
  }
  if (ed.stage === 'finished' && sport && sport.level >= 4 && playerAge(sim) <= 23) {
    addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Club scout', subject: 'A trial', body: `We have watched you play ${sportName.toLowerCase()}. Our academy would like to offer you a trial. You will find us among the job adverts.` });
  }
  if (ed.stage === 'finished' && ed.level <= 1 && playerAge(sim) <= 18) {
    const forces = byRegion(s.region, { uk: 'Armed Forces Careers Office', us: 'Armed Forces Recruiting Station', de: yearOfDay(s.day) < 2013 ? 'Kreiswehrersatzamt (district recruiting office)' : 'Bundeswehr careers centre (Karrierecenter)' });
    addCorrespondence(sim, { kind: correspondenceKind(sim), sender: forces, subject: 'Your future', body: 'Leaving school? A trade, a wage and the world, paid for. Call in at your nearest office (Career tab: Other lives).' });
  }
}
