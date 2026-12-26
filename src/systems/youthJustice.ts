/**
 * Youth justice (playtest A-PT-03): under-18s go to a youth court with an appropriate adult, get youth disposals,
 * small fines (or fines their parents pay), and their records spend on a shorter schedule.
 * ASSUMED: content/justice has no youth rules yet (asked of Agent C in HANDOFF.md); the defaults here are the
 * smallest fit until sourced entries with rule `youth_record_spending` / `youth_disposal` land.
 */
import { isoFromDay, yearOfDay } from '../engine/calendar';
import { playerAge, type Sim } from '../engine/sim';
import type { JusticeCase } from '../engine/state';
import { openCases } from '../engine/justiceLedger';
import { crimeOfIncident, evidenceStrength } from './investigation';
import { byRegion, justiceJurisdictionOf } from '../world/countries';
import { justiceRulesAt } from '../world/historicalRuntime';

/** Readable name for an offence recorded as a case or operation id. */
export const OFFENCE_NAMES: Record<string, string> = {
  shoplift: 'shoplifting',
  mugging: 'robbery',
  fence: 'handling stolen goods',
  deal: 'dealing',
  burglary: 'burglary',
  car_theft: 'taking a vehicle without consent',
  fraud: 'fraud',
  armed_robbery: 'armed robbery',
  heist: 'conspiracy to rob',
  protection: 'blackmail',
  smuggling: 'smuggling',
  supply_line: 'conspiracy to supply',
  knife_possession: 'carrying a knife',
  knife_attack: 'wounding',
  conspiracy_to_supply: 'conspiracy to supply',
  murder: 'murder',
  abuse_at_home: 'abuse of a partner',
  assault: 'assault',
  syndicate: 'organised crime',
  gang_conflict: 'violent disorder',
  joint_enterprise: 'joint enterprise',
  weapon_possession: 'carrying a weapon',
  drug_offence: 'drug offences',
};

/** Any recorded crime type in words fit to print. */
export const offenceWords = (type: string): string => OFFENCE_NAMES[type] ?? type.replace(/_/g, ' ');

/** The open file the player is charged on, else the oldest with their name on it. */
export function facingCase(sim: Sim, caseId?: string): JusticeCase | undefined {
  const mine = openCases(sim).filter((item) => item.perpetratorIds.includes(sim.state.player.id));
  return mine.find((item) => item.caseId === caseId) ?? mine.find((item) => item.status === 'charged') ?? mine[0];
}

export function isYouth(sim: Sim): boolean {
  return playerAge(sim) < 18;
}

/** What the strongest open incident with the player's name on it would be charged as. */
export function crimeOnFile(sim: Sim): string | undefined {
  const mine = (sim.state.incidents ?? []).filter((x) => x.offenderIds.includes(sim.state.player.id) && x.evidence.length > 0 && ['reported', 'investigating', 'charged'].includes(x.status));
  const worst = [...mine].sort((a, b) => evidenceStrength(b) - evidenceStrength(a))[0];
  return worst && crimeOfIncident(worst);
}

/** The offence the player is facing, named from the open case (or the last recorded case). */
export function offenceName(sim: Sim, caseId?: string): string {
  const s = sim.state;
  const open = facingCase(sim, caseId);
  const any = open ?? [...(s.justiceLedger ?? [])].reverse().find((item) => item.perpetratorIds.includes(s.player.id));
  // Saves from before every charge had a case file hold one literally called "the offence".
  const type = any && any.crimeType !== 'the offence' ? any.crimeType : crimeOnFile(sim);
  if (!type) return 'the offence';
  return offenceWords(type);
}

export function youthCourtName(sim: Sim): string {
  return byRegion(sim.state.region, { uk: 'Youth Court', us: 'Family Court', de: 'Jugendgericht (youth court)' });
}

/** The disposal name by seriousness, with region wording. */
export function youthDisposalName(sim: Sim, months: number): string {
  if (months <= 4) return byRegion(sim.state.region, { uk: 'referral order', us: 'community supervision', de: 'youth supervision order' });
  if (months <= 12) return byRegion(sim.state.region, { uk: 'youth rehabilitation order', us: 'intensive juvenile supervision', de: 'youth supervision order with conditions' });
  return byRegion(sim.state.region, { uk: 'detention and training order', us: 'juvenile detention order', de: 'youth custody order' });
}

function justiceRules(sim: Sim) {
  return justiceRulesAt(sim.content.justice, sim.state.country, isoFromDay(sim.state.day), justiceJurisdictionOf(sim.state.country));
}

/** Months before a youth record is spent: a sourced youth rule if the pack has one, else 12 (ASSUMED). */
export function youthSpentMonths(sim: Sim): number {
  const rule = justiceRules(sim)
    .filter((r) => (r.rule === 'record_spending' || r.rule === 'rehabilitation') && r.id.includes('youth'))
    .reduce((best, r) => Math.max(best, r.effects.recordSpentAfterMonths ?? 0), 0);
  return rule > 0 ? rule : 12;
}

/** Months before an adult record is spent under the active pack (record_spending / rehabilitation). */
export function adultSpentMonths(sim: Sim): number {
  return justiceRules(sim)
    .filter((r) => r.rule === 'record_spending' || r.rule === 'rehabilitation')
    .reduce((best, r) => Math.max(best, r.effects.recordSpentAfterMonths ?? 0), 0);
}

/** Months a conviction takes to spend: youth schedule for youth cases, the pack's adult period otherwise. */
export function recordSpentMonths(sim: Sim, item: JusticeCase): number {
  if (item.youth) return youthSpentMonths(sim);
  return adultSpentMonths(sim) || 60;
}

export function recordSpentNow(sim: Sim, item: JusticeCase): boolean {
  const months = recordSpentMonths(sim, item);
  return months > 0 && (yearOfDay(sim.state.day) - item.year) * 12 >= months;
}
