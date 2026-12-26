/**
 * Justice as it was, by country and year (docs/CRIME_REDESIGN.md §7): which court, what a judge had to give, what a
 * search looked like, what counted as proof. Reads the `justice_extensions` packs; the numbers are theirs.
 *
 * Two rules hold everywhere. Nobody is charged without evidence that exists in the save, and nobody is convicted
 * without evidence or a plea.
 *
 * Pure.
 */
import { searchFactor, sentenceFactor, statuteOf } from './statutes';
import { formatDate, yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { openCases, setCaseStatus } from '../engine/justiceLedger';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { JusticeCase } from '../engine/state';
import type { CourtCase, Incident } from '../contracts/incidents';
import type { JusticeExtensionsPack } from '../contracts/crime';
import { byCountry, byRegion } from '../world/countries';
import { areaNow } from '../world/areas';
import { evidenceFromClues, evidenceStrength, incidentKindForCrime, MIN_EVIDENCE_STRENGTH } from './investigation';

export type JusticeRule = JusticeExtensionsPack['rules'][number];

export function justiceRule(sim: Sim, kind: JusticeRule['kind'], pick?: (r: JusticeRule) => boolean): JusticeRule | undefined {
  const year = yearOfDay(sim.state.day);
  return sim.content.justiceExtensions.find((p) => p.country === sim.state.country)?.rules.find((r) => r.kind === kind && year >= r.from && year <= (r.to ?? 9_999) && (!pick || pick(r)));
}

// ---------------------------------------------------------------------------------------------------------------------
// Which court

/** Whether the case goes to the children's court. New York tried sixteen-year-olds as adults until 2018; German courts may
 * treat 18 to 20 as youths (JGG §105), which here turns on how settled the life looks. */
export function triedAsYouth(sim: Sim): boolean {
  const age = playerAge(sim);
  const s = sim.state;
  if (age >= 18) return age <= 20 && byCountry(s.country, { UK: false, US: false, DE: true }) && Boolean(justiceRule(sim, 'youth_court')) && !s.player.job && (s.player.paths.crime.convictions ?? 0) < 2;
  return age < byCountry(s.country, { UK: 18, US: justiceRule(sim, 'raise_the_age') ? 18 : 16, DE: 18 });
}

export function youthCourt(sim: Sim): string {
  const label = justiceRule(sim, 'youth_court')?.label;
  if (label) return label.replace(/^(\w+) court$/, (m) => m.replace(/\b\w/g, (x) => x.toUpperCase()));
  return byRegion(sim.state.region, { uk: 'Juvenile Court', us: 'Children’s Court', de: 'Jugendgericht (youth court)' });
}

/** Who sits beside a child, in words, or nothing in the years nobody had to. */
export function besideYou(sim: Sim): string {
  if (playerAge(sim) >= 18) return '';
  const rule = justiceRule(sim, 'appropriate_adult');
  if (!rule) return byCountry(sim.state.country, { UK: '', US: 'a parent', DE: '' });
  return byCountry(sim.state.country, { UK: `an ${rule.label}`, US: `an ${rule.label}`, DE: 'somebody from the youth court service' });
}

/** What the youth court gives, by weight and year. */
export function youthDisposal(sim: Sim, months: number): string {
  const named = (id: string) => justiceRule(sim, 'youth_disposal', (r) => r.id.includes(id))?.label;
  const custody = months > 12;
  return byCountry(sim.state.country, {
    UK: custody ? named('detention') ?? 'period of youth custody' : months <= 4 ? named('referral') ?? 'supervision order' : named('rehab') ?? 'supervision order with conditions',
    US: custody ? 'juvenile placement order' : months <= 4 ? 'term of community supervision' : named('youthful') ?? 'intensive supervision order',
    DE: custody ? named('jugendstrafe') ?? 'youth custody order' : months <= 4 ? named('educational') ?? 'set of instructions' : named('jugendarrest') ?? 'youth supervision order',
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Evidence

export interface CaseBasis { strength: number; item?: JusticeCase; incidents: Incident[] }

const STALE_YEARS = 12;

/** What the police could actually put in front of a court about the player today. */
export function evidenceAgainst(sim: Sim): CaseBasis {
  const me = sim.state.player.id;
  const incidents = (sim.state.incidents ?? []).filter((x) => x.offenderIds.includes(me) && x.evidence.length > 0 && sim.state.day - x.day < STALE_YEARS * 365 && ['reported', 'investigating', 'charged'].includes(x.status));
  const mine = openCases(sim).filter((x) => x.perpetratorIds.includes(me));
  const weight = (x: JusticeCase) => evidenceFromClues(x.forensicClues, x.witnessIds).reduce((n, e) => n + e.strength, 0);
  const item = [...mine].sort((a, b) => weight(b) - weight(a))[0];
  const fromCase = item ? weight(item) : 0;
  const fromIncident = incidents.reduce((best, x) => Math.max(best, evidenceStrength(x)), 0);
  return { strength: Math.min(160, Math.max(fromCase, fromIncident)), item: fromCase > 0 || !incidents.length ? item : mine.find((x) => x.status === 'charged') ?? item, incidents };
}

/** What it is about, so nobody is ever charged without knowing which night they mean. */
export function aboutCharge(sim: Sim, item?: JusticeCase): string {
  const kind = item && incidentKindForCrime(item.crimeType);
  const list = evidenceAgainst(sim).incidents.filter((x) => x.actionId !== 'arrest');
  const x = [...list].sort((a, b) => Number(b.kind === kind) - Number(a.kind === kind) || evidenceStrength(b) - evidenceStrength(a))[0];
  if (x && (!kind || x.kind === kind)) return ` It is about ${formatDate(x.day, sim.state.region)}. ${x.summary}${x.evidence[0]?.note ? ` ${x.evidence[0].note}` : ''}`;
  return item && item.year !== yearOfDay(sim.state.day) ? ` It goes back to ${item.year}.` : '';
}

/** Enough to charge on. */
export const canCharge = (basis: CaseBasis): boolean => basis.strength >= MIN_EVIDENCE_STRENGTH;

/** The chance of walking out, from the evidence and the lawyer; with nothing on the file the case cannot stand. */
export function acquittalOdds(sim: Sim, basis: CaseBasis, lawyer: number, manner: number): number {
  if (!canCharge(basis)) return 1;
  let odds = 0.52 - basis.strength / 260 + lawyer + manner;
  if (basis.item && ['joint_enterprise', 'gang_conflict'].includes(basis.item.crimeType)) odds -= (justiceRule(sim, 'joint_enterprise')?.convictionChangeBp ?? 0) / 10_000;
  if ((sim.state.player.paths.crime.rank ?? 0) >= 4) odds -= (justiceRule(sim, 'rico')?.convictionChangeBp ?? 0) / 10_000;
  return clamp(odds, 0.03, 0.9);
}

/** Case closed: what was used does not come back as a second charge, on this file or on the paper that went with it. */
export function closeIncidents(sim: Sim, basis: CaseBasis, tried?: JusticeCase): void {
  const spare = openCases(sim).filter((c) => c !== tried && c.perpetratorIds.includes(sim.state.player.id));
  for (const x of basis.incidents) {
    // Something the police had not put to you is off their desk, not forgiven: it can come back years later (echoes/coldCases.ts).
    const heard = x.status === 'charged' || (tried !== undefined && tried.year === yearOfDay(x.day) && incidentKindForCrime(tried.crimeType) === x.kind);
    if (!heard) (sim.state.echoes ??= { cold: [], returns: 0 }).loose = [...(sim.state.echoes.loose ?? []), x.id].slice(-40);
    x.status = 'closed';
    const at = spare.findIndex((c) => c.year === yearOfDay(x.day) && incidentKindForCrime(c.crimeType) === x.kind);
    if (at >= 0) setCaseStatus(sim, spare.splice(at, 1)[0]!.caseId, 'settled');
  }
  // Everything else already charged is heard with it, except what is too grave to be anybody's afterthought.
  for (const c of spare) if (c.status === 'charged' && (!HEARD_ALONE.has(c.crimeType) || c.crimeType === tried?.crimeType)) setCaseStatus(sim, c.caseId, 'settled');
  for (const k of chargesWaiting(sim)) {
    const c = (sim.state.justiceLedger ?? []).find((y) => y.caseId === k.justiceCaseId);
    const x = sim.state.incidents?.find((y) => y.id === k.incidentId);
    if (c && c !== tried && c.status === 'charged') continue;
    k.status = 'closed';
    if (x) x.status = 'closed';
  }
}

const HEARD_ALONE = new Set(['armed_robbery', 'heist', 'knife_attack', 'murder', 'manslaughter', 'conspiracy_to_supply', 'trafficking', 'organised_criminal_enterprise']);

/** Court files with the player's name on that nobody has heard yet. */
export const chargesWaiting = (sim: Sim): CourtCase[] =>
  (sim.state.courtCases ?? []).filter((k) => (k.status === 'filed' || k.status === 'pre_trial') && k.defendantIds.some((id) => id === 'player' || id === sim.state.player.id));

/** A charge does not wait for ever: on its day it is heard, or it is dropped. True when they should come for you now. */
export function hearingDay(sim: Sim): boolean {
  const due = chargesWaiting(sim).filter((k) => (k.hearingDay ?? k.filedDay + 60) <= sim.state.day);
  if (!due.length) return false;
  if (canCharge(evidenceAgainst(sim))) return true;
  for (const k of due) {
    k.status = 'closed';
    k.ruling = 'Discontinued: not enough evidence.';
    const c = openCases(sim).find((y) => y.caseId === k.justiceCaseId);
    if (c) setCaseStatus(sim, c.caseId, 'unsolved');
    const x = sim.state.incidents?.find((y) => y.id === k.incidentId);
    if (x) x.status = 'investigating';
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------------
// Sentence

const DRUG = new Set(['deal', 'supply_line', 'smuggling', 'trafficking', 'conspiracy_to_supply']);
const GRAVE = new Set(['armed_robbery', 'gang_conflict', 'joint_enterprise', 'knife_attack', 'murder']);
/** The packs give the real statutory floors for serious quantities; an ordinary player's case is the small end of them. */
const SMALL_CASE = 0.5;

/** Apply what the law of the day made a judge do. Returns months and, for each rule that bit, a sentence saying so. */
export function lawfulSentence(sim: Sim, months: number, crimeType: string, youth: boolean): { months: number; notes: string[] } {
  const c = sim.state.player.paths.crime;
  const notes: string[] = [];
  let m = months;
  const floor = (min: number, note: string) => { if (min > m) { m = min; notes.push(note); } };
  if (crimeType === 'knife_possession') {
    const earlier = sim.state.streets?.knife?.convictions.length ?? 0;
    const age = playerAge(sim);
    const rule = justiceRule(sim, 'knife_minimum_term', (r) => r.under18 === age < 18);
    if (rule && earlier >= 1 && age >= 16) floor(rule.minimumTermMonths ?? 0, `It is a second conviction for a knife, and the law gives the judge a minimum: ${rule.minimumTermMonths} months.`);
  }
  if (!youth && DRUG.has(crimeType) && c.rank >= 2) {
    const rule = justiceRule(sim, 'drug_sentencing');
    if (rule?.minimumTermMonths) floor(Math.round(rule.minimumTermMonths * SMALL_CASE), `The ${rule.label} take the decision out of the judge’s hands.`);
  }
  if (!youth && crimeType === 'supply_line') {
    const rule = justiceRule(sim, 'modern_slavery');
    if (rule?.minimumTermMonths) floor(rule.minimumTermMonths, 'Because the runners were children, it is charged as modern slavery as well as supply.');
  }
  if (!youth && c.rank >= 4) {
    const rule = justiceRule(sim, 'rico');
    if (rule?.minimumTermMonths) floor(rule.minimumTermMonths, `They charge the organisation, not the act: ${rule.label}, and you ran it.`);
  }
  if (!youth && GRAVE.has(crimeType) && (c.convictions ?? 0) >= 2) {
    const rule = justiceRule(sim, 'three_strikes');
    if (rule?.minimumTermMonths) floor(rule.minimumTermMonths, `With your record the ${rule.label} rule applies.`);
  }
  // The player's own laws come last, because they came after the judge's.
  if (!youth && DRUG.has(crimeType)) {
    const law = statuteOf(sim.state, 'drugs');
    if (law === 'legal' && m > 0) { m = Math.min(m, 3); notes.push('Selling is legal now. What is left is selling without a licence, and that is worth three months at most.'); }
    if (law === 'harsh') floor(120, 'Ten years for dealing. The law gives the judge no say in it.');
  }
  const terms = sentenceFactor(sim.state);
  if (terms !== 1) { m *= terms; notes.push(terms < 1 ? 'The new law halves it.' : 'The new law very nearly doubles it.'); }
  return { months: m, notes };
}

/** Where the proceeds can be taken back (Germany from 2017), how much of the clean money goes with the stash. */
export const confiscationShare = (sim: Sim): number => (justiceRule(sim, 'asset_confiscation') ? 0.15 : 0);

// ---------------------------------------------------------------------------------------------------------------------
// The street

/** Chance a month of being stopped and searched. Being young and out in a watched place is what does it. */
export function searchChance(sim: Sim, extra = 0): number {
  const age = playerAge(sim);
  if (age < 12 || age > 45) return 0;
  const area = areaNow(sim, sim.state.player.neighbourhood);
  const rate = (justiceRule(sim, 'stop_and_search')?.searchRateBp ?? justiceRule(sim, 'clan_policing')?.searchRateBp ?? 350) / 10_000;
  const young = age <= 25 ? 1 : age <= 32 ? 0.4 : 0.12;
  return clamp(rate * 0.18 * young * ((area?.policingBp ?? 4_000) / 5_000) * (0.4 + (area?.violenceBp ?? 2_000) / 5_000) * searchFactor(sim.state) + extra, 0, 0.4);
}

/** A child found running for a crew: a victim where the law has a word for it. */
export const childFoundAs = (sim: Sim): 'victim' | 'offender' => (justiceRule(sim, 'modern_slavery') ? 'victim' : 'offender');

/** The knock that comes to nothing: asked, released, nothing on the file. */
export function noteQuestioned(sim: Sim): void {
  log(sim, { kind: 'system', title: 'Released without charge', text: 'Asked about things they could not prove, and let go before breakfast.', significance: 2, eventId: 'path_questioned' });
}

/** What came for you at six in the morning, by year. */
export const policeCar = (sim: Sim): string => {
  const y = yearOfDay(sim.state.day);
  return byRegion(sim.state.region, { uk: y < 1970 ? 'a Black Maria' : y < 1990 ? 'a panda car' : y < 2050 ? 'a marked van' : 'a quiet white van', us: y < 2050 ? 'a squad car' : 'a quiet white car', de: y < 2006 ? 'a green and white patrol car' : 'a blue and silver patrol car' });
};
