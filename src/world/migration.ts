import type { Sim } from '../engine/sim';
import { yearsBetween, yearOfDay } from '../engine/calendar';
import type { Country, MigrationRulesPack } from './historyTypes';
import type { MigrationRulesPack as MigrationPack } from './historyTypes';
import type { ImmigrationStatus } from '../engine/state';
import { playerCredentials } from './credentials';

export type MigrationRoute = 'student' | 'work' | 'family' | 'exceptional_ability';
/** `home`: a citizen going back to where they came from needs nobody's leave. */

function activeRule(packs: readonly MigrationPack[], destination: Country, year: number) {
  return packs.flatMap((pack) => pack.rules).find((rule) => rule.destination === destination && year >= rule.fromYear && (rule.toYear === undefined || year <= rule.toYear));
}

/** A job found over there from here: `job_abroad:<country>:<career>:<level>` among the player's flags. */
export const jobAbroad = (sim: Sim, destination: Country): { flag: string; careerId: string; level: 0 | 1 | 2 } | undefined => {
  const flag = sim.state.player.flags.find((f) => f.startsWith(`job_abroad:${destination}:`));
  const [, , careerId, level] = flag?.split(':') ?? [];
  return flag && careerId ? { flag, careerId, level: Number(level) as 0 | 1 | 2 } : undefined;
};

/** Enough behind you that nobody at the desk worries about you becoming a burden: eight years of ordinary pay. */
const ofMeans = (sim: Sim): boolean => sim.state.player.money.units >= sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day).units * 416n;

function routeFor(sim: Sim, destination: Country, allowed: readonly MigrationRoute[], familyRequiresMarriage: boolean, abilityThreshold: number): MigrationRoute | undefined {
  const p = sim.state.player;
  const familyTie = Object.values(sim.state.npcs).some((npc) => npc.bond === 'spouse' || (!familyRequiresMarriage && npc.bond === 'partner'));
  if (allowed.includes('family') && familyTie) return 'family';
  const sportsLevel = Math.max(0, ...Object.values(p.schooling?.sports ?? {}).map((sport) => sport.level));
  const fame = Math.max(p.paths.fame.reputation ?? 0, p.paths.fame.lane === 'sports' ? 75 : 0, sportsLevel >= 4 ? 75 : 0);
  if (allowed.includes('exceptional_ability') && fame >= abilityThreshold) return 'exceptional_ability';
  if (allowed.includes('student') && p.education.stage === 'university') return 'student';
  if (allowed.includes('work') && (p.job || jobAbroad(sim, destination))) return 'work';
  if (ofMeans(sim)) return 'exceptional_ability';
  return undefined;
}

export interface MigrationAssessment {
  eligible: boolean;
  reason: string;
  route?: MigrationRoute | 'home';
  ruleId?: string;
}

/** `ownMerit`: leave out the family route, for a player whose partner is from here and has nobody over there either. */
export function assessMigration(sim: Sim, destination: Country, ownMerit = false): MigrationAssessment {
  if (sim.state.immigration?.homeCountry === destination) return { eligible: true, reason: 'You are a citizen there.', route: 'home' };
  const year = yearOfDay(sim.state.day);
  const rule = activeRule(sim.content.migrationRules, destination, year);
  if (!rule) return { eligible: false, reason: 'Nobody is being let in this year.' };
  // A ruler thrown out this month is let in by somebody who would like them to be grateful.
  if (sim.state.ruler?.fallen) return { eligible: true, reason: 'They will have you, quietly.', route: 'exceptional_ability', ruleId: rule.id };
  const age = yearsBetween(sim.state.player.birthDay, sim.state.day);
  if (age < rule.minimumAge) return { eligible: false, reason: `You have to be ${rule.minimumAge}.`, ruleId: rule.id };
  const route = routeFor(sim, destination, ownMerit ? rule.routes.filter((r) => r !== 'family') : rule.routes, rule.familyRouteRequiresMarriage, rule.exceptionalAbilityThreshold);
  if (!route) return { eligible: false, reason: 'They will not have you without a job to go to, a place to study, or enough money to live on.', ruleId: rule.id };
  if (route === 'work' && rule.sponsorRequired && !sim.state.player.job && !jobAbroad(sim, destination)) return { eligible: false, reason: 'An employer has to vouch for you.', ruleId: rule.id };
  const convictions = sim.state.player.paths.crime.convictions ?? 0;
  const rehabilitation = sim.state.activeLaws.some((id) => id.includes('rehabilitation_offenders') || id.includes('clean_slate')) || sim.state.player.flags.includes('record_spent');
  if (convictions > 0 && !rehabilitation) return { eligible: false, reason: 'They will not let you in with your record.', ruleId: rule.id };
  return { eligible: true, reason: 'They will have you.', route, ruleId: rule.id };
}

export function establishMigration(sim: Sim, assessment: MigrationAssessment, destination: Country, homeCountry: Country): ImmigrationStatus | undefined {
  if (!assessment.eligible || !assessment.ruleId || !assessment.route || assessment.route === 'home') return undefined;
  const rule = sim.content.migrationRules.flatMap((pack) => pack.rules).find((candidate) => candidate.id === assessment.ruleId)!;
  const status: ImmigrationStatus = {
    routeId: rule.id,
    visaRoute: assessment.route,
    destination,
    enteredDay: sim.state.day,
    status: assessment.route === 'student' || rule.yearsToPermanentResidence > 0 ? 'temporary' : 'permanent',
    ...(assessment.route === 'student' || rule.yearsToPermanentResidence > 0 ? {} : { permanentResidentDay: sim.state.day }),
    dualCitizenship: rule.dualCitizenship,
    homeCountry,
  };
  sim.state.immigration = status;
  return status;
}

/** Advance a temporary visa to residence and citizenship when the selected era rule's clock is met. */
export function tickMigration(sim: Sim): void {
  const status = sim.state.immigration;
  if (!status || status.status === 'citizen') return;
  const rule = sim.content.migrationRules.flatMap((pack) => pack.rules).find((candidate) => candidate.id === status.routeId);
  if (!rule) return;
  if (status.status === 'temporary') {
    const elapsed = yearsBetween(status.enteredDay, sim.state.day);
    if (elapsed < rule.yearsToPermanentResidence) return;
    if (status.visaRoute === 'student' && (sim.state.player.education.stage !== 'finished' || !sim.state.player.job)) return;
    status.status = 'permanent';
    status.permanentResidentDay = sim.state.day;
  }
  const residentSince = status.permanentResidentDay ?? status.enteredDay;
  if (yearsBetween(residentSince, sim.state.day) >= rule.yearsToCitizenship) {
    status.status = 'citizen';
    status.citizenshipDay = sim.state.day;
  }
}

/** Recognition is explicit per profession; absence is never treated as automatic equivalence. */
export function credentialRecognition(packs: readonly MigrationRulesPack[], sourceCountry: Country, destination: Country, credential: string, career: string, year: number) {
  return packs.flatMap((pack) => pack.credentialEquivalences).find((entry) => entry.sourceCountry === sourceCountry && entry.destination === destination && entry.credential === credential && entry.career === career && entry.fromYear <= year);
}

/** Regulated tracks require a mapped source credential and any destination exam the equivalence rule demands. */
export function credentialCareerAccess(sim: Sim, career: string): { allowed: boolean; reason?: string } {
  const status = sim.state.immigration;
  if (!status || status.homeCountry === status.destination || !['nurse', 'teacher'].includes(career)) return { allowed: true };
  const credentials = new Set(playerCredentials(sim).filter((entry) => entry.country === status.homeCountry).map((entry) => entry.credential));
  const sourceMap = sim.content.qualifications.find((pack) => pack.country === status.homeCountry);
  const candidates = sourceMap?.mappings.filter((mapping) => credentials.has(mapping.credential) && mapping.careers.some((mapped) => mapped === career)) ?? [];
  if (candidates.length === 0) return { allowed: false, reason: 'A recognised source-country credential is required for this regulated profession.' };
  for (const candidate of candidates) {
    const equivalence = credentialRecognition(sim.content.migrationRules, status.homeCountry, status.destination, candidate.credential, career, yearOfDay(sim.state.day));
    if (equivalence?.accepted) return { allowed: true };
    if (equivalence?.localExamRequired && sim.state.player.flags.includes(`local_exam_passed_${career}`)) return { allowed: true };
  }
  return { allowed: false, reason: 'The foreign credential requires a destination-country licensing exam before this profession can be entered.' };
}

export function recordCredentialExam(sim: Sim, career: string, passed: boolean): void {
  const flag = `local_exam_passed_${career}`;
  sim.state.player.flags = sim.state.player.flags.filter((entry) => entry !== flag);
  if (passed) sim.state.player.flags.push(flag);
}
