/**
 * Politics: the ladder from a ward seat to a war room.
 *
 * The office ladders, the gates and the bill effects live in `politicsOffices.ts`; this module owns the state changes
 * and every roll. Player actions (an election, a cabinet appointment, a coup, a declaration of war) and the yearly
 * background beats all use the isolated `political` stream, so a headline or a reshuffle can never shift the result
 * of a crime roll or an event draw.
 */
import { officeIsJob } from '../data/pay';
import { boldness, bringIn, decreeNow, endRule, tableBlocker } from '../systems/lawmaking';
import { pressMercy, statuteById, statuteOf, statuteOption, type StatuteId } from '../systems/statutes';
import { roomFor } from '../systems/week';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { yearOfDay, type Day } from '../engine/calendar';
import { log } from '../engine/events';
import { birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import type {
  BillRecord,
  CampaignState,
  GameState,
  HeldOffice,
  PlayerOffice,
  PoliticalTerm,
  PoliticsForces,
  PoliticsStanding,
  PoliticsState,
  RegimeState,
  WarRecord,
} from '../engine/state';
import { estateValue } from '../engine/worth';
import { multiply, money } from '../engine/money';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { recordCrimeCase } from '../engine/justiceLedger';
import { fileIncident } from '../systems/investigation';
import { createWarCampaign, warCountry } from '../systems/war';
import { applyBillShock, applySanctionShock } from '../systems/economy';
import { imprison } from './paths';
import { crimeTier } from './crimeScale';
import { recordBribe } from './ventures';
import {
  POLICY_KEYS,
  billEffect,
  officeById,
  officeByTitle,
  officeGate,
  officeLadder,
  type BillArea,
  type BillDirection,
  type OfficeGate,
  type OfficePower,
  type PoliticalOffice,
  type PoliticsContext,
  type PoliticsCountry,
  type Portfolio,
} from './politicsOffices';
import { byRegion, byCountry, isNationalLeaderOffice } from '../world/countries';
import { electionRuleAt } from '../world/worldPacks';

// ---------------------------------------------------------------------------------------------------------------------
// State

export type ResolvedPolitics = PoliticsState & { standing: PoliticsStanding; forces: PoliticsForces; bills: BillRecord[] };

const DEFAULT_STANDING = (): PoliticsStanding => ({ credibility: 15, approval: 45, party: 25, scandal: 0, rivals: 0 });
const DEFAULT_FORCES = (): PoliticsForces => ({ troops: 40_000, readiness: 45, morale: 55, loyalty: 40, budgetWeeks: 6 });

/** A read-only, fully-populated view (the UI and the Chronicle use it). */
export function politicsState(s: GameState): ResolvedPolitics {
  const p = s.politics;
  return {
    ...(p ?? { bills: [] }),
    bills: p?.bills ?? [],
    standing: { ...DEFAULT_STANDING(), ...p?.standing },
    forces: { ...DEFAULT_FORCES(), ...p?.forces },
  };
}

/** The live state, defaulted in place so an old save gains the fields the first time politics touches it. */
export function politicsOf(sim: Sim): ResolvedPolitics {
  const s = sim.state;
  const p = (s.politics ??= { bills: [] });
  p.bills ??= [];
  p.standing = { ...DEFAULT_STANDING(), ...p.standing };
  p.forces = { ...DEFAULT_FORCES(), ...p.forces };
  return p as ResolvedPolitics;
}

export function politicsCountry(s: GameState): PoliticsCountry {
  return byCountry<PoliticsCountry>(s.country, { US: 'US', UK: 'UK', DE: 'DE' });
}

export function currentOffice(s: GameState): PoliticalOffice | undefined {
  return officeById(s.politics?.office?.officeId);
}

export function officePowers(s: GameState): OfficePower[] {
  const office = currentOffice(s);
  // Whoever rules has all of it, whatever small office they were holding on the day.
  if (s.politics?.regime) return ['executive', 'legislator', 'war', 'defence', 'home', 'treasury', 'foreign'];
  return office?.powers ?? [];
}

function rankOfAnchorOffice(id: string): number {
  if (isNationalLeaderOffice(id)) return 4;
  if (id === 'nyc_mayor' || id === 'london_mayor' || id === 'berlin_mayor') return 2;
  return 1;
}

/** The highest rung ever reached, from terms served and any office an event handed over. */
export function highestRankHeld(s: GameState): number {
  let rank = 0;
  for (const term of s.politics?.terms ?? []) rank = Math.max(rank, officeById(term.officeId)?.rank ?? 0);
  if (s.politics?.office) rank = Math.max(rank, officeById(s.politics.office.officeId)?.rank ?? 0);
  if (s.player.office) rank = Math.max(rank, rankOfAnchorOffice(s.player.office.office));
  return rank;
}

/** What a gate reads: rank reached, standing, media reach, campaign funds and street muscle. */
export function politicsContext(sim: Sim): PoliticsContext {
  const s = sim.state;
  const p = politicsState(s);
  const awe = sim.economy.averageWeeklyEarnings(s.country, s.day);
  const estate = sim.economy.convert(estateValue(sim), awe.currency, s.day);
  const weeks = Number(estate.units) / Math.max(1, Number(awe.units));
  const crime = s.player.paths.crime;
  return {
    country: politicsCountry(s),
    heldRank: highestRankHeld(s),
    standing: p.standing,
    weeks,
    media: Math.max(Math.round(s.player.paths.fame.clout ?? 0), Math.round(s.lifestyle?.clout ?? 0), ...((s.business?.companies ?? []).filter((company) => company.status !== 'exited' && company.sector === 'media').map((company) => Math.round(company.clout * 0.7))), 0),
    crimeTier: crimeTier(crime).index,
    crimeStanding: Math.min(100, crime.standing + (s.syndicate ? s.syndicate.lieutenants.length * 5 + s.syndicate.turf * 0.1 : 0)),
  };
}

/** The offices worth showing in the panel: everything up to one rung above where the player stands. */
export function officeChoices(sim: Sim): { gate: OfficeGate; office: PoliticalOffice }[] {
  const ctx = politicsContext(sim);
  const held = currentOffice(sim.state);
  return officeLadder(ctx.country)
    .filter((office) => office.rank <= ctx.heldRank + 1)
    .filter((office) => !held || (office.id !== held.id && canMoveTo(held, office)))
    .map((office) => {
      const gate = officeGate(office, ctx);
      const done = twoTerms(sim.state, office.id);
      return { office, gate: done ? { ...gate, open: false, blockers: [done, ...gate.blockers] } : gate };
    });
}

/**
 * Whether a sitting office holder can go for another office without resigning: any higher rung, or a sideways move
 * into another appointed post (a cabinet reshuffle). Losing the bid keeps the seat already held.
 */
function canMoveTo(held: PoliticalOffice, target: PoliticalOffice): boolean {
  return target.rank > held.rank || (target.rank === held.rank && target.entry === 'appointment' && held.entry === 'appointment');
}

// ---------------------------------------------------------------------------------------------------------------------
// Campaigns and elections

export interface CampaignInput {
  officeId: string;
  district?: string;
  party?: string;
  planks?: string[];
  funding?: 'grassroots' | 'union' | 'corporate' | 'self';
  groundGame?: number;
  media?: number;
}

export interface ElectionOutcome {
  won: boolean;
  support: number;
  odds: number;
  text: string;
}

function officeFor(campaign: CampaignState, country: PoliticsCountry): PoliticalOffice {
  const office = officeById(campaign.officeId) ?? officeByTitle(country, campaign.office);
  if (!office) throw new Error(`Unknown office: ${campaign.office}`);
  return office;
}

/** Support at the start of a campaign: the ground game and the money, filtered through standing and reach. */
export function campaignSupport(office: PoliticalOffice, input: CampaignInput, ctx: PoliticsContext): number {
  const ground = clamp(input.groundGame ?? 55, 0, 100);
  const media = clamp(input.media ?? 35, 0, 100);
  const funding = input.funding ?? 'grassroots';
  const fundingBonus = funding === 'grassroots' ? 6 : funding === 'union' ? 8 : funding === 'corporate' ? 4 : 2;
  return clamp(
    22 +
      ground * 0.22 +
      media * 0.16 +
      fundingBonus +
      ctx.standing.credibility * 0.14 +
      ctx.standing.party * 0.08 +
      ctx.standing.approval * 0.08 +
      Math.min(10, ctx.media / 10) +
      (office.rank === 0 ? 8 : 0) -
      ctx.standing.scandal * 0.1,
    5,
    92,
  );
}

/** Whether a campaign is for a national seat, which makes its debate a set-piece rather than a warm-up. */
export function campaignMajor(campaign: CampaignState): boolean {
  const office = officeById(campaign.officeId) ?? officeByTitle('UK', campaign.office) ?? officeByTitle('US', campaign.office);
  return (office?.tier ?? 'local') !== 'local';
}

export function electionOdds(office: PoliticalOffice, campaign: CampaignState, ctx: PoliticsContext): number {
  return clamp(
    0.28 +
      (campaign.support - 50) / 110 +
      ctx.standing.credibility / 400 +
      ctx.standing.party / 400 +
      (office.rank === 0 ? 0.2 : 0) -
      ctx.standing.scandal / 500,
    0.06,
    0.93,
  );
}

/** The age to stand is not always the age to vote: 21 in the UK until 2006, and the US Constitution's own ladder. */
export function standingAge(officeId: string, country: PoliticsCountry, year: number, votingAge: number): number {
  const federal: Record<string, number> = { us_congress: 25, us_senator: 30, us_president: 35 };
  return federal[officeId] ?? byCountry(country, { UK: year < 2007 ? 21 : 18, US: votingAge, DE: votingAge });
}

/**
 * Nobody is elected president of the United States more than twice (Twenty-second Amendment, ratified 27 February 1951).
 * Counted in years served, so an older save is held to it as well. Somebody who has set the constitution aside is not.
 */
export function twoTerms(s: GameState, officeId: string): string | undefined {
  if (officeId !== 'us_president' || yearOfDay(s.day) < 1951 || s.politics?.regime) return undefined;
  const days = (s.politics?.terms ?? []).filter((t) => t.officeId === officeId).reduce((sum, t) => sum + (t.to ?? s.day) - t.from, 0);
  return days > 6 * 365.25 ? 'You have been president twice. The constitution does not allow a third time.' : undefined;
}

function startCampaignNow(sim: Sim, input: CampaignInput): CampaignState {
  const s = sim.state;
  const p = politicsOf(sim);
  const office = officeById(input.officeId) ?? officeByTitle(politicsCountry(s), input.officeId);
  if (!office) throw new Error(`Unknown office: ${input.officeId}`);
  if (office.country !== politicsCountry(s)) throw new Error(`${office.title} is not a seat in this country.`);
  if (office.entry === 'appointment') throw new Error(`${office.title} is an appointment, not an election.`);
  const electionRule = electionRuleAt(sim.content.electionRules, s.country, yearOfDay(s.day));
  const oldEnough = standingAge(office.id, politicsCountry(s), yearOfDay(s.day), electionRule?.votingAge ?? 18);
  if (playerAge(sim) < oldEnough) throw new Error(`You must be ${oldEnough} to stand for this.`);
  const done = twoTerms(s, office.id);
  if (done) throw new Error(done);
  const party = p.office?.party ?? 'Independent';
  const held = currentOffice(s);
  if (held && !canMoveTo(held, office)) throw new Error(`You already sit as ${held.title}. Stand for something higher, or resign first.`);
  const ctx = politicsContext(sim);
  const gate = officeGate(office, ctx);
  if (!gate.open) throw new Error(`Not eligible for ${office.title}: ${gate.blockers.join(', ')}.`);
  const campaign: CampaignState = {
    office: office.title,
    officeId: office.id,
    district: input.district?.trim() || office.seat,
    planks: input.planks ?? [],
    funding: input.funding ?? 'grassroots',
    groundGame: clamp(input.groundGame ?? 55, 0, 100),
    media: clamp(input.media ?? 35, 0, 100),
    support: clamp(campaignSupport(office, input, ctx) + (electionRule?.system === 'proportional' || electionRule?.system === 'mixed_member_proportional' ? (p.standing.party - 50) / 12 : 0), 0, 100),
    party: input.party ?? party,
    startedDay: s.day,
  };
  p.campaign = campaign;
  log(sim, {
    kind: 'milestone',
    title: 'Campaign launched',
    text: `Standing for ${office.title} in ${campaign.district} on ${campaign.planks.join(', ') || 'a local platform'}.`,
    significance: 3,
    eventId: 'politics_campaign',
  });
  return campaign;
}

/** Put clean money behind an active campaign; large firms and media reach already count in office gates. */
function bankrollCampaignNow(sim: Sim, weeks = 20): string {
  const s = sim.state;
  const p = politicsOf(sim);
  if (!p.campaign) throw new Error('Start a campaign before adding donor money.');
  const amount = Math.max(5, Math.min(500, Math.round(weeks)));
  const base = sim.economy.averageWeeklyEarnings(s.country, s.day);
  const cost = sim.economy.convert(multiply(base, amount), s.player.money.currency, s.day);
  if (s.player.money.units < cost.units) throw new Error('You do not have enough clean money for that donation.');
  s.player.money = money(s.player.money.currency, s.player.money.units - cost.units);
  const lift = Math.min(18, Math.sqrt(amount) * 1.5);
  p.campaign.support = clamp(p.campaign.support + lift, 0, 100);
  p.campaign.funding = 'corporate';
  p.standing.scandal = clamp(p.standing.scandal + (s.player.paths.crime.heat >= 50 ? 5 : 1), 0, 100);
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: 'A wealthy backer steps in', text: 'The campaign gets more reach. Opponents start asking who expects a favour later.' });
  log(sim, { kind: 'milestone', title: 'Campaign backed by a major donor', text: `${amount} weeks of average pay buys more organisers and airtime, with a small rise in questions about influence.`, significance: 3, eventId: 'politics_big_donor' });
  return `Campaign support rises by about ${Math.round(lift)} points. The donor list is now a story of its own.`;
}

/** Risky institutional bribery, resolved on the isolated political stream and recorded in the shared case ledger. */
function bribeOfficialNow(sim: Sim, target: 'official' | 'judge' = 'official', weeks = 24): { ok: boolean; text: string } {
  const s = sim.state;
  const p = politicsOf(sim);
  if (!p.office && !p.campaign && !p.regime && !s.syndicate) return { ok: false, text: 'You need a live campaign, an office or a syndicate before trying to buy access.' };
  const amount = Math.max(12, Math.min(250, Math.round(weeks)));
  const cost = sim.economy.convert(multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), amount), s.player.money.currency, s.day);
  if (s.player.money.units < cost.units) return { ok: false, text: 'You do not have enough clean cash for the offer.' };
  s.player.money = money(s.player.money.currency, s.player.money.units - cost.units);
  const odds = clamp(0.3 + amount / 700 - s.player.paths.crime.heat / 400, 0.08, 0.72);
  if (sim.rng.political.chance(odds)) {
    p.standing.party = clamp(p.standing.party + 5, 0, 100);
    p.standing.approval = clamp(p.standing.approval - 2, 0, 100);
    p.standing.scandal = clamp(p.standing.scandal + 6, 0, 100);
    if (target === 'judge') s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + 4, 0, 100);
    recordBribe(sim, target);
    return {
      ok: true,
      text:
        target === 'judge'
          ? 'The judge takes the meeting. The next charge against you or your people can be thrown out, once.'
          : 'The official takes the meeting. Customs and inspectors look the other way, for now.',
    };
  }
  const record = recordCrimeCase(sim, { crimeType: `political bribe to ${target}`, perpetratorIds: [s.player.id], stolenAmount: cost.units, forensicClues: ['donor transfer', 'meeting record'], witnessIds: [] });
  record.status = 'investigating';
  const incident = fileIncident(
    sim,
    {
      kind: 'corruption',
      place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country },
      offenderIds: [s.player.id],
      evidence: [
        { kind: 'document', strength: 60, heldBy: 'police', note: 'A donor transfer connected to the offer.' },
        { kind: 'report', strength: 45, heldBy: 'police', note: 'A record of the meeting where the offer was made.' },
      ],
      severity: 3,
      summary: `An attempt to bribe a ${target === 'judge' ? 'judge' : 'public official'} was reported to investigators.`,
      jurisdiction: 'anti_corruption',
    },
    { actionId: 'politics.bribe_official' },
  );
  p.standing.scandal = clamp(p.standing.scandal + 15, 0, 100);
  s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + 12, 0, 100);
  addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Case desk', subject: 'A political payment is under review', body: 'A case file now tracks the payment and the people involved. The money is gone; the questions are not.' });
  log(sim, { kind: 'milestone', title: 'The offer is exposed', text: 'The official refuses. Investigators open a case around the payment.', significance: 5, eventId: 'politics_bribe_exposed', threads: [record.caseId, incident.id] });
  return { ok: false, text: 'The offer is exposed. A case is open, and your standing takes a hit.' };
}

/** Quiet funding for loyalists and street backers; it buys readiness and a larger paper trail. */
function fundCoupNow(sim: Sim, weeks = 40): string {
  const s = sim.state;
  if (!canAttemptCoup(sim)) throw new Error('You need an office or a crew with real reach before raising coup money.');
  const amount = Math.max(10, Math.min(300, Math.round(weeks)));
  const cost = sim.economy.convert(multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), amount), s.player.money.currency, s.day);
  if (s.player.money.units < cost.units) throw new Error('You do not have enough clean money to fund the backers.');
  s.player.money = money(s.player.money.currency, s.player.money.units - cost.units);
  const p = politicsOf(sim);
  p.forces.loyalty = clamp(p.forces.loyalty + Math.min(18, amount / 8), 0, 100);
  p.standing.scandal = clamp(p.standing.scandal + 5, 0, 100);
  s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + 4, 0, 100);
  log(sim, { kind: 'milestone', title: 'Backers take the money', text: 'Quiet payments help win over officers and street allies. The trail could bring a raid or counter-coup.', significance: 4, eventId: 'politics_coup_funding' });
  return `Backers are paid. Army loyalty rises to ${Math.round(p.forces.loyalty)}; scandal and police heat also rise.`;
}

function closeTerm(p: ResolvedPolitics, day: Day, officeId: string): void {
  const open = [...(p.terms ?? [])].reverse().find((term) => term.officeId === officeId && term.to === undefined);
  if (open) open.to = day;
}

/** Years between votes for a seat. Everything not listed runs its country's usual term. */
const TERM_YEARS: Record<string, number> = { us_state_rep: 2, us_congress: 2, us_senator: 6 };
const NATIONAL_TERM: Record<PoliticsCountry, number> = { UK: 5, US: 4, DE: 4 };
const termDays = (office: PoliticalOffice, sim?: Sim): number => {
  const years = TERM_YEARS[office.id] ?? (office.rank > 0 ? NATIONAL_TERM[office.country] : 4);
  const datedMaximum = sim ? electionRuleAt(sim.content.electionRules, sim.state.country, yearOfDay(sim.state.day))?.maxTermYears : undefined;
  return Math.round(Math.min(years, TERM_YEARS[office.id] === undefined ? (datedMaximum ?? years) : years) * 365.25);
};

/** The day the held seat is next fought, or undefined for appointments, regimes and people with no seat. */
export function nextVoteDay(s: GameState): Day | undefined {
  const held = s.politics?.office;
  const office = officeById(held?.officeId);
  if (!held || !office || office.entry !== 'election' || s.politics?.regime) return undefined;
  if (held.nextVote !== undefined) return held.nextVote;
  // Seats won before votes were kept count on in whole terms from the day they were won.
  const term = termDays(office);
  return held.from + term * (Math.floor(Math.max(0, s.day - held.from) / term) + 1);
}

/** How likely the voters are to keep the holder of a seat. */
export function holdOdds(s: GameState): number {
  const { approval, party, scandal } = politicsState(s).standing;
  return clamp(0.6 + (approval - 45) / 70 + (party - 40) / 500 - scandal / 220, 0.05, 0.96);
}

/** The seat is up. The voters keep you or they do not. */
function defendSeat(sim: Sim, office: PoliticalOffice): string {
  const s = sim.state;
  const p = politicsOf(sim);
  const held = p.office!;
  if (twoTerms(s, office.id)) {
    closeTerm(p, s.day, office.id);
    p.office = undefined;
    if (s.player.office && s.player.office.office === office.historyOffice) s.player.office = undefined;
    const text = 'Your eight years are up, and the constitution does not have a ninth. You leave a letter in the desk for the next one, and walk out to the helicopter, and salute somebody.';
    log(sim, { kind: 'milestone', title: `Two terms: ${office.title}`, text, significance: 5, eventId: 'politics_election' });
    return text;
  }
  if (sim.rng.political.chance(holdOdds(s))) {
    // Counted from the day it was due, so terms do not drift longer.
    held.nextVote = Math.max((held.nextVote ?? s.day) + termDays(office, sim), s.day + 1);
    p.standing.credibility = clamp(p.standing.credibility + 4, 0, 100);
    p.standing.party = clamp(p.standing.party + 3, 0, 100);
    const text = `The voters send you back as ${office.title}. The speech is short and the night is long.`;
    log(sim, { kind: 'milestone', title: `Re-elected: ${office.title}`, text, significance: 4, eventId: 'politics_election' });
    return text;
  }
  closeTerm(p, s.day, office.id);
  p.office = undefined;
  if (s.player.office && s.player.office.office === office.historyOffice) s.player.office = undefined;
  p.standing.credibility = clamp(p.standing.credibility - 3, 0, 100);
  p.standing.rivals += 1;
  const text = `The voters choose somebody else as ${office.title}. You thank the volunteers and clear your desk by Friday.`;
  log(sim, { kind: 'milestone', title: `Voted out: ${office.title}`, text, significance: 5, eventId: 'politics_election' });
  return text;
}

function installOffice(sim: Sim, office: PoliticalOffice, party: string): HeldOffice {
  const s = sim.state;
  const p = politicsOf(sim);
  if (p.office) closeTerm(p, s.day, p.office.officeId);
  const held: HeldOffice = {
    officeId: office.id,
    party,
    from: s.day,
    ...(office.portfolio ? { portfolio: office.portfolio } : {}),
    ...(office.entry === 'election' ? { nextVote: s.day + termDays(office, sim) } : {}),
  };
  p.office = held;
  // A paid seat is the day job. The old one is handed back.
  if (officeIsJob(office.id) && s.player.job) {
    s.player.job = undefined;
    log(sim, { kind: 'system', title: 'You hand in your notice', text: `${office.title} is a working week. Somebody else has your desk by Monday.`, significance: 2 });
  }
  (p.terms ??= []).push({ officeId: office.id, party, from: s.day });
  p.standing.credibility = clamp(p.standing.credibility + 4 + office.rank * 4, 0, 100);
  p.standing.approval = clamp(45 + (office.rank === 0 ? 8 : 0), 0, 100);
  p.standing.party = clamp(p.standing.party + (office.tier === 'cabinet' ? 8 : 4), 0, 100);
  p.standing.rivals = Math.max(0, p.standing.rivals - 1);
  if (office.powers.includes('defence')) p.forces.loyalty = clamp(p.forces.loyalty + 5, 0, 100);
  if (office.historyOffice) s.player.office = { office: office.historyOffice, party, from: s.day } satisfies PlayerOffice;
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: `${office.title}: ${party}`, text: `The count is in and the seat is yours. ${office.note}` });
  return held;
}

/** A contest already fought and won or lost. Rolls on the isolated `political` stream. */
function contestElectionNow(sim: Sim): ElectionOutcome {
  const s = sim.state;
  const p = politicsOf(sim);
  const campaign = p.campaign;
  if (!campaign) throw new Error('No campaign is running.');
  const office = officeFor(campaign, politicsCountry(s));
  const ctx = politicsContext(sim);
  const odds = electionOdds(office, campaign, ctx);
  const won = sim.rng.political.chance(odds);
  if (won) {
    installOffice(sim, office, campaign.party ?? 'Independent');
    p.campaign = undefined;
    p.standing.credibility = clamp(p.standing.credibility + 6 + office.rank * 3, 0, 100);
    p.standing.party = clamp(p.standing.party + 5, 0, 100);
    log(sim, { kind: 'milestone', title: `Elected: ${office.title}`, text: `A majority in ${campaign.district}. The ${office.seat} is yours.`, significance: 5, eventId: 'politics_election' });
    return { won: true, support: Math.round(campaign.support), odds, text: `You take ${campaign.district}. ${office.title} — ${office.note}` };
  }
  p.standing.credibility = clamp(p.standing.credibility - 2, 0, 100);
  p.standing.rivals += 1;
  p.campaign = undefined;
  log(sim, { kind: 'milestone', title: `Defeated: ${office.title}`, text: `The count in ${campaign.district} finishes against you. The winner thanks the volunteers.`, significance: 4, eventId: 'politics_election' });
  return { won: false, support: Math.round(campaign.support), odds, text: `${campaign.district} does not fall. The winner promises to work with you, which is what people say.` };
}

function abandonCampaignNow(sim: Sim): string {
  const p = politicsOf(sim);
  if (!p.campaign) return 'No campaign is running.';
  const district = p.campaign.district;
  p.campaign = undefined;
  p.standing.credibility = clamp(p.standing.credibility - 1, 0, 100);
  return `You stand down in ${district}. The volunteers find out by email.`;
}

export interface AppointmentOutcome {
  ok: boolean;
  odds: number;
  text: string;
}

/** A cabinet post or a junior ministry: the leader's reshuffle, not a ballot. */
function seekAppointmentNow(sim: Sim, officeId: string): AppointmentOutcome {
  const s = sim.state;
  const office = officeById(officeId);
  if (s.politics?.regime) throw new Error('You make the appointments now.');
  if (!office) throw new Error(`Unknown office: ${officeId}`);
  if (office.entry !== 'appointment') throw new Error(`${office.title} is fought at an election.`);
  const p = politicsOf(sim);
  const party = p.office?.party ?? 'Independent';
  const held = currentOffice(s);
  if (held && (held.id === office.id || !canMoveTo(held, office))) throw new Error(`You already sit as ${held.title}; that post is not a step up.`);
  const ctx = politicsContext(sim);
  const gate = officeGate(office, ctx);
  if (!gate.open) throw new Error(`Not eligible for ${office.title}: ${gate.blockers.join(', ')}.`);
  const odds = clamp(0.2 + ctx.standing.party / 140 + ctx.standing.credibility / 300 + (ctx.country === 'UK' ? 0.02 : 0), 0.05, 0.92);
  const ok = sim.rng.political.chance(odds);
  if (ok) {
    installOffice(sim, office, party);
    log(sim, { kind: 'milestone', title: `Appointed: ${office.title}`, text: `The reshuffle reaches you. ${office.note}`, significance: 5, eventId: 'politics_appointment' });
    return { ok: true, odds, text: `The call comes on a Sunday. You are ${office.title}.` };
  }
  p.standing.party = clamp(p.standing.party - 3, 0, 100);
  return { ok: false, odds, text: 'The reshuffle passes you over. Someone more useful, this week, gets the red box.' };
}

function resignOfficeNow(sim: Sim, reason = 'resigned'): string {
  const s = sim.state;
  const p = politicsOf(sim);
  if (p.regime) {
    endRule(sim, 'given');
    p.standing.approval = clamp(p.standing.approval + 12, 0, 100);
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp - 600, -5000, 5000);
    if (s.world?.sanctions) s.world.sanctions = s.world.sanctions.filter((x) => x.by !== 'United Nations');
    (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: 'Power handed back', text: 'There will be an election in the spring. It takes the country most of a day to believe it.' });
    log(sim, { kind: 'milestone', title: 'You give it back', text: 'You sign one last paper, and it is the one that says there will be no more of them. The guard at the door does not know whether to salute.', significance: 5, eventId: 'politics_resign' });
    return 'You give the country back. In return for going quietly, nobody comes after you for how you ran it. What you did before that is another matter.';
  }
  const office = currentOffice(s);
  if (!office) return 'You hold no office.';
  closeTerm(p, s.day, office.id);
  p.office = undefined;
  if (s.player.office && isNationalLeaderOffice(s.player.office.office)) s.player.office = undefined;
  p.standing.party = clamp(p.standing.party - (office.tier === 'cabinet' ? 6 : 3), 0, 100);
  log(sim, { kind: 'milestone', title: `Out of office: ${office.title}`, text: `You ${reason}. The boxes are packed by lunchtime and the phone stops by Friday.`, significance: 4, eventId: 'politics_resign' });
  return `You leave ${office.title}. The party keeps the seat; you keep the contacts.`;
}

/** Bills can be tabled from any office with a legislative vote. */
export function canLegislate(s: GameState): boolean {
  return officePowers(s).includes('legislator') || Boolean(s.politics?.regime);
}

export interface DraftBillInput {
  title: string;
  area: BillArea;
  direction: BillDirection;
  lobby?: string[];
  discipline?: number;
  /** A law from the statute book, in place of a nudge. */
  law?: { id: StatuteId; to: string };
}

/** Councillors move motions; bills belong to a parliament. */
function untitledBill(s: GameState): string {
  const council = ['uk_councillor', 'us_council'].includes(s.politics?.office?.officeId ?? '') || /council/i.test(officeById(s.politics?.office?.officeId ?? '')?.title ?? '');
  return council ? 'A council motion' : byRegion(s.region, { uk: 'A private member’s bill', us: 'A bill of your own', de: 'A bill of your own' });
}

function draftBillNow(sim: Sim, input: DraftBillInput): string {
  const s = sim.state;
  if (!canLegislate(s)) throw new Error('Only an office holder can table a bill.');
  const p = politicsOf(sim);
  if (input.law) {
    const office = currentOffice(s);
    const why = tableBlocker(s, input.law.id, input.law.to, office?.tier === 'local', office?.tier === 'executive');
    if (why) throw new Error(why);
  }
  const lobby = input.lobby ?? [];
  const bill: BillRecord = {
    id: `bill_${s.nextId++}`,
    title: input.title.trim() || untitledBill(s),
    area: input.area,
    direction: input.direction,
    clauses: [input.area, input.direction],
    ...(input.law ? { law: input.law } : {}),
    lobby,
    discipline: clamp(input.discipline ?? 60, 0, 100),
    approval: clamp(40 + lobby.length * 4 + (input.discipline ?? 60) / 8, 0, 95),
    status: 'draft',
    day: s.day,
  };
  if (input.law) {
    const doubter = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, sim.rng.npc.int(34, 68)), context: 'work', bond: 'acquaintance', occupation: currentOffice(s)?.tier === 'local' ? 'Councillor' : 'Politician' });
    doubter.tier = 'background';
    bill.doubterId = doubter.id;
  }
  p.bills.push(bill);
  return bill.id;
}

/** Groups that can be courted for a bill. Each one that likes the bill gives the whip more to work with. */
export const LOBBY_GROUPS = ['unions', 'business', 'press', 'police'] as const;
export type LobbyGroup = (typeof LOBBY_GROUPS)[number];
export const GROUP_NAME: Record<LobbyGroup, string> = { unions: 'The unions', business: 'Business owners', press: 'The newspapers', police: 'The police' };

const GROUP_WINNERS: Record<LobbyGroup, string[]> = {
  unions: ['unions, low earners and the public sector', 'patients, carers and health workers', 'renters and tenants'],
  business: ['business, investors and the donor list', 'landlords, developers and builders', 'taxpayers and donors'],
  press: ['homeowners, the tabloids and the police federation'],
  police: ['homeowners, the tabloids and the police federation'],
};

/** Whether a group likes what a bill does, so the page can say so before anybody spends a favour. */
export function groupBacks(group: string, area: BillArea, direction: BillDirection): boolean {
  const effect = billEffect(area, direction);
  return GROUP_WINNERS[group as LobbyGroup]?.includes(effect.winners) ?? false;
}

/** Court a group for a draft bill: favours owed now, a better whip count later. */
function lobbyGroupNow(sim: Sim, billId: string, group: LobbyGroup): { ok: boolean; text: string } {
  const s = sim.state;
  if (!canLegislate(s)) return { ok: false, text: 'Only somebody who has been elected can do that.' };
  const p = politicsOf(sim);
  const bill = p.bills.find((candidate) => candidate.id === billId);
  if (!bill || bill.status !== 'draft') return { ok: false, text: 'There is no vote coming up on that.' };
  if (bill.lobby.includes(group)) return { ok: false, text: 'You have asked them already.' };
  bill.lobby.push(group);
  const backs = groupBacks(group, bill.area, bill.direction);
  bill.approval = clamp(bill.approval + (backs ? 7 : -4), 0, 95);
  p.standing.party = clamp(p.standing.party - 2, 0, 100);
  if (group === 'press') p.standing.approval = clamp(p.standing.approval + 2, 0, 100);
  return {
    ok: true,
    text: backs
      ? `${GROUP_NAME[group]} say they are with you, and they say it loudly.`
      : `${GROUP_NAME[group]} listen politely, and then tell everybody they are against it.`,
  };
}

export type Persuasion = 'listen' | 'promise' | 'threaten';
export const PERSUASIONS: readonly { id: Persuasion; label: string; hint: string; tags: string[] }[] = [
  { id: 'listen', label: 'Listen to their worries', hint: 'Always helps a little. Costs you nothing but an evening.', tags: ['A few more votes'] },
  { id: 'promise', label: 'Promise something for their area', hint: 'A new road, a new school. The papers will hear about it.', tags: ['More votes', '−The voters'] },
  { id: 'threaten', label: 'Threaten their job', hint: 'It works a little more often than not. If it does not, you have made an enemy.', tags: ['A lot more votes', 'Or fewer, and a rival'] },
];

/** One talk with the doubter on your own side. How it goes moves the vote and what they think of you. */
function persuadeNow(sim: Sim, billId: string, how: Persuasion): { ok: boolean; text: string } {
  const p = politicsOf(sim);
  const bill = p.bills.find((candidate) => candidate.id === billId);
  if (!canLegislate(sim.state) || !bill || bill.status !== 'draft') return { ok: false, text: 'There is no vote coming up on that.' };
  if (bill.lobby.includes('backroom')) return { ok: false, text: 'You have had that talk already.' };
  bill.lobby.push('backroom');
  const who = bill.doubterId ? sim.state.npcs[bill.doubterId] : undefined;
  const name = who?.firstName ?? 'They';
  const feel = (n: number) => { if (who) who.relationship = clamp(who.relationship + n, -100, 100); };
  const votes = (n: number) => { bill.approval = clamp(bill.approval + n, 0, 95); };
  if (how === 'listen') {
    votes(10); feel(12);
    return { ok: true, text: `${name} talks for two hours, and you take notes. At the end of it you have a vote, and a couple of their friends.` };
  }
  if (how === 'promise') {
    votes(22); feel(8);
    p.standing.approval = clamp(p.standing.approval - 3, 0, 100);
    return { ok: true, text: `${name} is with you now, and brings others. The local paper prints what it cost.` };
  }
  if (sim.rng.political.chance(0.6)) {
    votes(34); feel(-25);
    if (who) who.grudge = clamp(who.grudge + 2, 0, 10);
    return { ok: true, text: `${name} goes white, and votes how you tell them to. So does everybody they told.` };
  }
  votes(-14); feel(-40);
  if (who) who.grudge = clamp(who.grudge + 4, 0, 10);
  p.standing.rivals += 1;
  return { ok: true, text: `${name} repeats every word of it to anyone who will listen. You have lost votes, and made an enemy.` };
}

/** How many in every hundred would vote for it today. It takes 51, and people do change their minds on the day. */
export const likelyVotes = (odds: number): number => clamp(Math.round(51 + (odds - 0.5) * 40), 5, 95);

/** How much of a bill's nominal effect actually lands, from its coalition and discipline. */
export function billWeight(bill: BillRecord): number {
  const affinity = LOBBY_GROUPS.filter((group) => bill.lobby.includes(group) && groupBacks(group, bill.area, bill.direction)).length;
  return clamp(0.55 + bill.discipline / 200 + bill.approval / 400 + affinity * 0.15 + (bill.lobby.includes('backroom') ? 0.08 : 0), 0.35, 1.9);
}

/** The live effects a bill would have, for the UI's mechanic tags. */
export function billTags(bill: { area: BillArea; direction: BillDirection; lobby?: string[]; discipline?: number; approval?: number }): string[] {
  const weight = billWeight({
    id: 'preview',
    title: '',
    area: bill.area,
    direction: bill.direction,
    clauses: [],
    lobby: bill.lobby ?? [],
    discipline: bill.discipline ?? 60,
    approval: bill.approval ?? 50,
    status: 'draft',
    day: 0,
  });
  const effect = billEffect(bill.area, bill.direction);
  return POLICY_KEYS.flatMap((key) => {
    const bp = effect.modifiers[key];
    if (!bp) return [];
    const pct = (bp * weight) / 100;
    const sign = pct > 0 ? '+' : '−';
    return [`${LABELS[key]} ${sign}${Math.abs(pct).toFixed(1)}%`];
  });
}

const LABELS: Record<keyof GameState['policyModifiers'], string> = {
  housingCostBp: 'Rent',
  incomeTaxBp: 'Tax',
  wageBp: 'Wages',
  employmentAccessBp: 'Jobs',
  housingAccessBp: 'Deposits',
  unrestBp: 'Unrest',
  policeHeatBp: 'Police heat',
  sentencingBp: 'Sentences',
  businessCostBp: 'Business costs',
  marketBp: 'Markets',
  healthBp: 'Health',
  welfareBp: 'Welfare',
};

function applyPolicy(sim: Sim, modifiers: Partial<GameState['policyModifiers']>, weight: number): void {
  const mods = sim.state.policyModifiers;
  for (const key of POLICY_KEYS) {
    const bp = modifiers[key];
    if (!bp) continue;
    mods[key] = clamp(mods[key] + Math.round(bp * weight), -5000, 5000);
  }
}

/** How a vote is carried: the whips, a deal with waverers, or a free vote. */
export type WhipMode = 'whip' | 'deal' | 'free';
export const WHIP_MODES: readonly { id: WhipMode; label: string; hint: string; tags: string[] }[] = [
  { id: 'whip', label: 'Tell your side to vote for it', hint: 'The usual way. If it loses, your own side blames you.', tags: ['Full effect', 'If it loses: −Your party, another rival'] },
  { id: 'deal', label: 'Buy the last few votes', hint: 'Favours for the ones who are still not sure. They are not cheap.', tags: ['Better chance', 'Watered down', 'Costs 40 weeks’ pay, or −Your party'] },
  { id: 'free', label: 'Let everybody choose', hint: 'Harder to win. Nobody blames you if it loses.', tags: ['Worse chance', 'If it wins: +The voters'] },
];
const DEAL_WEEKS = 40;

/** Chance a draft passes under a given whip mode, 0.05–0.95. */
export function whipOdds(sim: Sim, id: string, mode: WhipMode = 'whip'): number {
  const s = sim.state;
  const p = politicsState(s);
  const bill = p.bills.find((candidate) => candidate.id === id);
  if (!bill) return 0;
  // There is nobody left to vote against it.
  if (s.politics?.regime) return 1;
  const rank = currentOffice(s)?.rank ?? 0;
  const base =
    0.18 +
    bill.discipline / 220 +
    bill.approval / 260 +
    bill.lobby.length * 0.03 +
    rank * 0.04 +
    p.standing.party / 500 -
    p.standing.scandal / 400 -
    boldness(bill);
  return clamp(base + (mode === 'deal' ? 0.15 : mode === 'free' ? -0.12 : 0), 0.05, 0.95);
}

/** A law from the statute book has its votes. One of them ends the voting. */
function enactLaw(sim: Sim, law: { id: StatuteId; to: string }, p: ResolvedPolitics): true {
  const s = sim.state;
  if (law.id !== 'power') {
    bringIn(sim, law.id, law.to, 'vote');
    return true;
  }
  p.regime = { kind: 'dictatorship', since: s.day, martialLaw: false, purges: 0 };
  p.standing.approval = clamp(p.standing.approval - 8, 0, 100);
  s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 300, -5000, 5000);
  allianceList(s);
  sanction(sim, 'United Nations');
  (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: 'The last vote', text: 'They vote to stop voting. It passes with room to spare, and several of them clap.' });
  log(sim, { kind: 'milestone', title: 'Everything is yours', text: 'Emergency powers, with no end date in the bill. Somebody pointed that out during the debate, and was thanked for the contribution.', significance: 5, eventId: 'politics_coup' });
  return true;
}

/** Whip the vote. Returns whether the bill passed; the effects land in the same call. */
function whipBillNow(sim: Sim, id: string, mode: WhipMode = 'whip', causedBy?: string): boolean {
  const s = sim.state;
  const p = politicsOf(sim);
  const bill = p.bills.find((candidate) => candidate.id === id);
  if (!bill || bill.status !== 'draft') return false;
  const chance = whipOdds(sim, id, mode);
  bill.whip = mode;
  if (mode === 'deal') {
    const cost = sim.economy.convert(multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), DEAL_WEEKS), s.player.money.currency, s.day);
    if (s.player.money.units >= cost.units) s.player.money = money(s.player.money.currency, s.player.money.units - cost.units);
    else p.standing.party = clamp(p.standing.party - 6, 0, 100);
  }
  if (sim.rng.political.chance(chance)) {
    bill.status = 'passed';
    const effect = billEffect(bill.area, bill.direction);
    const weight = billWeight(bill) * (mode === 'deal' ? 0.75 : 1);
    if (!bill.law) applyPolicy(sim, effect.modifiers, weight);
    p.standing.approval = clamp(p.standing.approval + (bill.law ? 0 : Math.round(effect.approval * weight)) + (mode === 'free' ? 3 : 0), 0, 100);
    p.standing.party = clamp(p.standing.party + Math.round(effect.party * weight), 0, 100);
    p.standing.credibility = clamp(p.standing.credibility + 3, 0, 100);
    if (bill.law) return enactLaw(sim, bill.law, p);
    if (effect.heat !== 0) s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + Math.round(effect.heat * weight), 0, 100);
    const lawId = `political_${bill.id}`;
    if (!s.activeLaws.includes(lawId)) s.activeLaws.push(lawId);
    s.lawOverrides[lawId] = 'on';
    s.headlines ??= [];
    s.headlines.push({
      day: s.day,
      kind: 'divergence',
      title: `Bill passes: ${bill.title}`,
      text: `The ${bill.area} bill clears its final vote. Winners: ${effect.winners}. Losers: ${effect.losers}.`,
    });
    log(sim, {
      kind: 'milestone',
      title: `Bill passed: ${bill.title}`,
      text: `The coalition holds. ${effect.winners[0]!.toUpperCase()}${effect.winners.slice(1)} gain; ${effect.losers} have already started complaining.`,
      significance: 4,
      eventId: 'politics_bill',
    });
    applyBillShock(sim, bill.area, bill.direction, weight, {
      actor: { type: 'player' },
      origin: 'player_choice',
      label: `Bill passed: ${bill.title}`,
      ...(causedBy ? { causedBy } : {}),
    });
  } else {
    bill.status = 'failed';
    p.standing.approval = clamp(p.standing.approval - (mode === 'free' ? 1 : 2), 0, 100);
    if (mode !== 'free') {
      p.standing.party = clamp(p.standing.party - 3, 0, 100);
      p.standing.rivals += 1;
    }
    log(sim, {
      kind: 'milestone',
      title: `Bill defeated: ${bill.title}`,
      text:
        mode === 'free'
          ? 'Everybody votes how they like, and most of them say no. Nobody blames you, and nobody thanks you either.'
          : 'You counted the votes twice beforehand, and both times you were wrong. Your own side will want to know why.',
      significance: 4,
      eventId: 'politics_bill',
    });
  }
  return bill.status === 'passed';
}

// ---------------------------------------------------------------------------------------------------------------------
// Defence, coups and war

export type DefenceOrder = 'recruit' | 'domestic' | 'import' | 'readiness' | 'morale' | 'budget_up' | 'budget_down';

export interface DefenceOutcome {
  ok: boolean;
  text: string;
  tags: string[];
  reason?: string;
}

const clampForces = (forces: PoliticsForces): void => {
  forces.troops = Math.max(0, Math.round(forces.troops));
  forces.readiness = clamp(forces.readiness, 0, 100);
  forces.morale = clamp(forces.morale, 0, 100);
  forces.loyalty = clamp(forces.loyalty, 0, 100);
  forces.budgetWeeks = Math.max(1, Math.round(forces.budgetWeeks * 10) / 10);
};

/** The ministry carries out each kind of order once a month. */
export function defenceOrderBlocker(state: GameState, order: DefenceOrder): string | undefined {
  const last = state.politics?.forces?.ordered?.[order];
  return last !== undefined && state.day - last < 30 ? 'They are still carrying out the last one. Try next month.' : undefined;
}

/** Running the ministry: recruitment, equipment, readiness, morale and the budget line. */
function defenceOrderNow(sim: Sim, order: DefenceOrder): DefenceOutcome {
  const s = sim.state;
  if (!officePowers(s).includes('defence')) return { ok: false, text: 'You do not hold the defence portfolio.', tags: [], reason: 'No defence portfolio' };
  const busy = defenceOrderBlocker(s, order);
  if (busy) return { ok: false, text: busy, tags: [], reason: busy };
  const p = politicsOf(sim);
  const f = p.forces;
  (f.ordered ??= {})[order] = s.day;
  let text = '';
  switch (order) {
    case 'recruit':
      f.troops += 4000;
      f.budgetWeeks += 0.6;
      f.readiness = clamp(f.readiness - 2, 0, 100);
      f.loyalty = clamp(f.loyalty + 1, 0, 100);
      p.standing.approval = clamp(p.standing.approval + 1, 0, 100);
      s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp - 60, -5000, 5000);
      text = 'Four thousand more names on the establishment, and a recruitment advert in every regional paper.';
      break;
    case 'domestic':
      f.readiness = clamp(f.readiness + 6, 0, 100);
      f.budgetWeeks += 1.2;
      p.standing.approval = clamp(p.standing.approval + 2, 0, 100);
      p.standing.party = clamp(p.standing.party + 2, 0, 100);
      text = p.regime ? 'The order goes to a domestic yard: slower, dearer, and a ribbon for you to cut.' : 'The order goes to a domestic yard: slower, dearer, and a ribbon-cutting photograph in the constituency.';
      break;
    case 'import':
      f.readiness = clamp(f.readiness + 9, 0, 100);
      f.budgetWeeks += 0.6;
      p.standing.scandal = clamp(p.standing.scandal + 4, 0, 100);
      p.standing.approval = clamp(p.standing.approval - 2, 0, 100);
      s.headlines ??= [];
      s.headlines.push({ day: s.day, kind: 'divergence', title: 'Defence order goes abroad', text: 'A cheaper foreign supplier, a faster delivery, and questions about the offset deal.' });
      text = 'The kit arrives early and under budget. The questions about who brokered it arrive later.';
      break;
    case 'readiness':
      f.readiness = clamp(f.readiness + 5, 0, 100);
      f.morale = clamp(f.morale + 1, 0, 100);
      f.budgetWeeks += 0.3;
      text = 'Exercises, spares and fuel. Nothing photogenic; everything that decides whether the force works.';
      break;
    case 'morale':
      f.morale = clamp(f.morale + 8, 0, 100);
      f.loyalty = clamp(f.loyalty + 3, 0, 100);
      f.budgetWeeks += 0.5;
      p.standing.approval = clamp(p.standing.approval + 1, 0, 100);
      text = 'A tour of the bases, a pay review and an afternoon being photographed in a hangar.';
      break;
    case 'budget_up':
      f.budgetWeeks += 2;
      f.readiness = clamp(f.readiness + 1, 0, 100);
      p.standing.approval = clamp(p.standing.approval - 2, 0, 100);
      p.standing.party = clamp(p.standing.party - 1, 0, 100);
      text = 'More for defence means less for something else, and the something else has a minister too.';
      break;
    case 'budget_down':
      f.budgetWeeks -= 2;
      f.readiness = clamp(f.readiness - 3, 0, 100);
      f.morale = clamp(f.morale - 4, 0, 100);
      p.standing.approval = clamp(p.standing.approval + 2, 0, 100);
      s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 40, -5000, 5000);
      text = 'A peace dividend on paper. The chiefs exchange a look across the table.';
      break;
  }
  clampForces(f);
  log(sim, { kind: 'system', title: 'Defence ministry', text, significance: 2, eventId: 'politics_defence' });
  return {
    ok: true,
    text,
    tags: [`${Math.round(f.readiness)} readiness`, `${Math.round(f.morale)} morale`, `${f.budgetWeeks} wks budget`],
  };
}

/** How ready the generals and the street are to back a seizure of power. */
export function coupReadiness(sim: Sim): number {
  const p = politicsState(sim.state);
  const ctx = politicsContext(sim);
  const loyalty = p.forces.loyalty * 0.45;
  const muscle = ctx.crimeTier >= 2 ? Math.min(20, ctx.crimeStanding * 0.2) : 0;
  const unrest = Math.min(20, sim.state.policyModifiers.unrestBp / 150);
  const money = Math.min(15, ctx.weeks / 8);
  const party = p.standing.party * 0.15;
  const ownParty = p.party ? Math.min(20, p.party.members / 50 + p.party.press * 0.2) : 0;
  return Math.round(clamp(loyalty + muscle + ownParty + unrest + money + party, 0, 100));
}

export function canAttemptCoup(sim: Sim): boolean {
  const s = sim.state;
  const powers = officePowers(s);
  if (powers.includes('executive') || powers.includes('defence') || powers.includes('home')) return true;
  const own = s.politics?.party;
  if (own && (own.members >= 200 || (own.ideology === 'fascist' && own.members >= 100))) return true;
  const ctx = politicsContext(sim);
  return ctx.crimeTier >= 2 && ctx.crimeStanding >= 50;
}

export type CoupFate = 'dictatorship' | 'counter_coup' | 'prison' | 'exile' | 'none';

export interface CoupOutcome {
  attempted: boolean;
  won: boolean;
  readiness: number;
  fate: CoupFate;
  text: string;
}

function sanction(sim: Sim, by: string): void {
  const s = sim.state;
  const world = (s.world ??= {});
  world.sanctions ??= [];
  if (!world.sanctions.some((entry) => entry.by === by)) {
    world.sanctions.push({ by, since: s.day });
    applySanctionShock(sim, by);
  }
}

function allianceList(s: GameState): string[] {
  const world = (s.world ??= {});
  world.alliances ??= byCountry(s.country, { UK: ['NATO', 'United Nations', 'Commonwealth'], US: ['NATO', 'United Nations'], DE: ['NATO', 'United Nations', 'European Union'] });
  return world.alliances;
}

/** Seize emergency power: only with the army, the street or the money behind it. */
function stageCoupNow(sim: Sim): CoupOutcome {
  const s = sim.state;
  const p = politicsOf(sim);
  if (!canAttemptCoup(sim)) {
    return { attempted: false, won: false, readiness: coupReadiness(sim), fate: 'none', text: 'You have neither the office nor the muscle to try it.' };
  }
  const readiness = coupReadiness(sim);
  const odds = clamp(0.05 + readiness / 180, 0.05, 0.85);
  const won = sim.rng.political.chance(odds);
  if (won) {
    p.regime = { kind: 'dictatorship', since: s.day, martialLaw: false, purges: 0 };
    p.standing.approval = 42;
    p.standing.party = clamp(p.standing.party - 10, 0, 100);
    p.standing.rivals += 3;
    p.standing.scandal = clamp(p.standing.scandal + 10, 0, 100);
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 600, -5000, 5000);
    const world = (s.world ??= {});
    world.tension = clamp((world.tension ?? 20) + 20, 0, 100);
    allianceList(s);
    sanction(sim, 'United Nations');
    s.headlines ??= [];
    s.headlines.push({ day: s.day, kind: 'divergence', title: 'Emergency powers declared', text: 'The broadcast is at nine. By ten the armoured cars are outside the ministry and the constitution is a document in a drawer.' });
    log(sim, { kind: 'milestone', title: 'Emergency powers', text: 'The army stands behind you, the street stays quiet, and the first decree is already drafted.', significance: 5, eventId: 'politics_coup' });
    return { attempted: true, won: true, readiness, fate: 'dictatorship', text: 'The generals sign. The party is told rather than asked. You have the state.' };
  }
  const ctx = politicsContext(sim);
  const fate: CoupFate = ctx.crimeTier >= 3 && ctx.weeks >= 50 ? 'exile' : p.standing.scandal >= 45 || p.standing.approval < 25 ? 'prison' : 'counter_coup';
  if (p.office) closeTerm(p, s.day, p.office.officeId);
  p.office = undefined;
  if (s.player.office && isNationalLeaderOffice(s.player.office.office)) s.player.office = undefined;
  p.regime = undefined;
  p.standing.approval = clamp(p.standing.approval - 10, 0, 100);
  p.standing.scandal = clamp(p.standing.scandal + 25, 0, 100);
  p.standing.rivals += 2;
  s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 500, -5000, 5000);
  s.headlines ??= [];
  if (fate === 'prison') {
    s.headlines.push({ day: s.day, kind: 'divergence', title: 'Charged with treason', text: 'The plot fails by a single regiment. The trial is held quickly, and the sentence is measured in years.' });
    imprison(sim, 48);
    log(sim, { kind: 'milestone', title: 'The coup fails: charged', text: 'A colonel hesitates, then salutes the other way. By evening you are in a cell with a notebook and no pen.', significance: 5, eventId: 'politics_coup' });
    return { attempted: true, won: false, readiness, fate, text: 'The coup fails. You are arrested and charged with treason.' };
  }
  if (fate === 'exile') {
    s.player.flags.push('political_exile');
    s.headlines.push({ day: s.day, kind: 'divergence', title: 'A flight, one way', text: 'The plane leaves before the warrant is signed. The money was already elsewhere; the country is not.' });
    log(sim, { kind: 'milestone', title: 'The coup fails: exile', text: 'A friend with a plane and a place to land. You watch the capital from thirty thousand feet and do not go back.', significance: 5, eventId: 'politics_coup' });
    return { attempted: true, won: false, readiness, fate, text: 'The coup fails. You get out, and you do not come back.' };
  }
  s.headlines.push({ day: s.day, kind: 'divergence', title: 'The counter-coup', text: 'Loyal units hold the bridges. The putsch ends with a statement read by someone else in a better uniform.' });
  log(sim, { kind: 'milestone', title: 'The coup fails', text: 'A counter-coup, a purge of your people, and a resignation you did not choose to give.', significance: 5, eventId: 'politics_coup' });
  return { attempted: true, won: false, readiness, fate, text: 'The coup fails. Loyal units move before yours do, and you are out of office by morning.' };
}

export interface WarOutcome {
  ok: boolean;
  reason?: string;
  warId?: string;
  text: string;
}

/** Declare war: the executive's power, or the dictator's. */
function declareWarNow(sim: Sim, targetId: string): WarOutcome {
  const s = sim.state;
  const p = politicsOf(sim);
  const target = warCountry(targetId);
  if (!target) return { ok: false, reason: 'No such country.', text: 'No such country.' };
  if (!officePowers(s).includes('war')) return { ok: false, reason: 'No war powers.', text: 'You do not have the power to declare war.' };
  if (!p.regime && !(p.standing.party >= 50 && p.standing.approval >= 45)) {
    return { ok: false, reason: 'Parliament will not vote for it.', text: 'The House will not vote for it. The whips count the numbers and tell you not to ask.' };
  }
  const world = (s.world ??= {});
  world.wars ??= [];
  if (world.wars.some((war) => war.targetId === targetId && war.endedDay === undefined)) {
    return { ok: false, reason: 'Already at war.', text: `There is already a war on with ${target.name}.` };
  }
  const war: WarRecord = { id: `war_${s.nextId++}`, targetId, startedDay: s.day, weariness: 4, casualties: 0 as number };
  world.wars.push(war);
  world.tension = clamp((world.tension ?? 20) + 25 + Math.round(target.strength / 4), 0, 100);
  const allies = allianceList(s);
  // Nobody recalls an ambassador from themselves.
  const patron = target.patron === byCountry(s.country, { UK: '', US: 'the United States', DE: '' }) ? undefined : target.patron;
  if (patron) {
    const index = allies.findIndex((ally) => ally === patron);
    if (index >= 0) allies.splice(index, 1);
    sanction(sim, patron);
  }
  if (p.regime) sanction(sim, 'United Nations');
  s.policyModifiers.incomeTaxBp = clamp(s.policyModifiers.incomeTaxBp + 150, -5000, 5000);
  s.policyModifiers.wageBp = clamp(s.policyModifiers.wageBp + 100, -5000, 5000);
  s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 200, -5000, 5000);
  p.forces.budgetWeeks = Math.round((p.forces.budgetWeeks + 3) * 10) / 10;
  war.campaign = createWarCampaign(sim, target);
  p.standing.approval = clamp(p.standing.approval + 5, 0, 100);
  p.standing.party = clamp(p.standing.party + 3, 0, 100);
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: `War with ${target.name}`, text: p.regime ? 'No vote, no debate, no dissent worth the name. The columns move at dawn.' : 'The House votes. The country rallies, for now.' });
  log(sim, { kind: 'milestone', title: `War declared: ${target.name}`, text: `The order is signed. ${patron ? `${patron.replace(/^the /, 'The ')} has condemned it before you put the pen down.` : 'The first reports are of movement, not casualties.'}`, significance: 5, eventId: 'politics_war' });
  return { ok: true, warId: war.id, text: `The country is at war with ${target.name}.` };
}

/** A limited strike: no war, a message, and a rise in the temperature. */
function launchStrikeNow(sim: Sim, targetId: string): WarOutcome {
  const s = sim.state;
  const p = politicsOf(sim);
  const target = warCountry(targetId);
  if (!target) return { ok: false, text: 'No such country.' };
  if (!officePowers(s).includes('war')) return { ok: false, reason: 'No war powers.', text: 'You do not have the power to order an operation.' };
  if (p.forces.readiness < 35 && !p.regime) return { ok: false, reason: 'The forces are not ready.', text: 'The chiefs say the force is not ready. Readiness is the first thing a strike spends.' };
  const world = (s.world ??= {});
  world.tension = clamp((world.tension ?? 20) + 8, 0, 100);
  if (p.forces.readiness < 35) {
    // Nobody will tell a ruler that the force is not ready. They find out afterwards, from the names.
    const lost = 40 + sim.rng.political.int(0, 160);
    p.forces.troops = Math.max(0, p.forces.troops - lost);
    p.forces.loyalty = clamp(p.forces.loyalty - 8, 0, 100);
    p.standing.approval = clamp(p.standing.approval - 4, 0, 100);
    const text = `The chiefs say yes, sir, and look at each other. The force was not ready and it goes in anyway. ${lost} do not come back from ${target.name}.`;
    (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: `Strike on ${target.name} fails`, text: `${lost} dead. The statement calls it a rehearsal.` });
    log(sim, { kind: 'milestone', title: `A strike goes wrong: ${target.name}`, text, significance: 4, eventId: 'politics_strike' });
    return { ok: true, text };
  }
  p.forces.readiness = clamp(p.forces.readiness - 6, 0, 100);
  p.standing.approval = clamp(p.standing.approval + 2, 0, 100);
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: `Strike on ${target.name}`, text: 'The briefing is selective. The footage is excellent.' });
  log(sim, { kind: 'milestone', title: `Operation against ${target.name}`, text: 'A limited strike, a clear message, and a phone line that is now quieter than it was.', significance: 4, eventId: 'politics_strike' });
  return { ok: true, text: `The strike goes in. ${target.patron ? `${target.patron} calls for restraint.` : 'Nobody claims anything.'}` };
}

function endWarNow(sim: Sim, warId: string): WarOutcome {
  const s = sim.state;
  const p = politicsOf(sim);
  const war = s.world?.wars?.find((candidate) => candidate.id === warId && candidate.endedDay === undefined);
  if (!war) return { ok: false, text: 'No such war.' };
  const target = warCountry(war.targetId);
  war.endedDay = s.day;
  if (war.campaign) {
    war.campaign.phase = 'ended';
    if (!war.campaign.outcome) war.campaign.outcome = 'peace';
    if (!war.campaign.peaceTerms) war.campaign.peaceTerms = 'settlement';
  }
  const world = (s.world ??= {});
  world.tension = clamp((world.tension ?? 20) - 10, 0, 100);
  p.standing.approval = clamp(p.standing.approval - Math.round(war.weariness / 6), 0, 100);
  p.standing.credibility = clamp(p.standing.credibility + 2, 0, 100);
  s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp - 100, -5000, 5000);
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: `The war with ${target?.name ?? 'the enemy'} ends`, text: `${war.casualties.toLocaleString('en-GB')} dead, and a settlement nobody will call a victory.` });
  log(sim, { kind: 'milestone', title: 'War ended', text: `The guns stop. ${war.casualties.toLocaleString('en-GB')} names are read out over the following weeks.`, significance: 5, eventId: 'politics_war_end' });
  return { ok: true, text: `The war is over. The reckoning is not.` };
}

// ---------------------------------------------------------------------------------------------------------------------
// War powers through the shared action flow (engine/actions.ts): the reference migration for docs/WORLD_SYSTEMS.md.

function warHandler(run: (sim: Sim, id: string) => WarOutcome, done: string, title: (sim: Sim, id: string) => string, importance: number) {
  return (sim: Sim, request: { inputs: Record<string, string | number | boolean> }) => {
    const id = String(request.inputs.target ?? '');
    const result = run(sim, id);
    return {
      ok: result.ok,
      outcome: result.ok ? done : 'refused',
      text: result.text,
      ...(result.ok ? { inbox: { title: title(sim, id), text: result.text, tone: 'warning' as const, importance } } : {}),
      ...(result.warId ? { refs: { warIds: [result.warId] } } : {}),
      tags: result.ok ? ['politics', done] : ['politics', 'refused'],
      data: { ...(result.warId ? { warId: result.warId } : {}), ...(result.reason ? { reason: result.reason } : {}) },
    };
  };
}

const targetName = (id: string) => warCountry(id)?.name ?? 'the enemy';
registerActionHandler('politics', 'declare_war', warHandler(declareWarNow, 'war_declared', (_sim, id) => `War with ${targetName(id)}`, 5));
registerActionHandler('politics', 'launch_strike', warHandler(launchStrikeNow, 'strike_launched', (_sim, id) => `Strike on ${targetName(id)}`, 4));
registerActionHandler(
  'politics',
  'end_war',
  warHandler(endWarNow, 'war_ended', (sim, id) => `The war with ${targetName(sim.state.world?.wars?.find((w) => w.id === id)?.targetId ?? '')} ends`, 5),
);

function warAction(sim: Sim, kind: 'declare_war' | 'launch_strike' | 'end_war', target: string): WarOutcome {
  // Player orders from the Politics tab.
  const { outcome } = resolveAction(sim, { system: 'politics', kind, actor: { type: 'player' }, origin: 'player_choice', inputs: { target }, stream: 'political' });
  const data = outcome?.data ?? {};
  return {
    ok: outcome?.ok ?? false,
    ...(typeof data.reason === 'string' ? { reason: data.reason } : {}),
    ...(typeof data.warId === 'string' ? { warId: data.warId } : {}),
    text: outcome?.text ?? '',
  };
}

/** Declare war: the executive's power, or the dictator's. Resolves through the shared action flow. */
export const declareWar = (sim: Sim, targetId: string): WarOutcome => warAction(sim, 'declare_war', targetId);
/** A limited strike. Resolves through the shared action flow. */
export const launchStrike = (sim: Sim, targetId: string): WarOutcome => warAction(sim, 'launch_strike', targetId);
/** End a war. Resolves through the shared action flow. */
export const endWar = (sim: Sim, warId: string): WarOutcome => warAction(sim, 'end_war', warId);

function martialLawNow(sim: Sim, on: boolean): { ok: boolean; text: string } {
  const s = sim.state;
  const p = politicsOf(sim);
  if (!p.regime && !officePowers(s).includes('executive')) return { ok: false, text: 'Only an executive, or a dictator, can put troops on the streets.' };
  if (p.regime) p.regime.martialLaw = on;
  else {
    // An elected executive can do it once, as an emergency, and pays for it.
    p.standing.scandal = clamp(p.standing.scandal + 8, 0, 100);
  }
  if (on) {
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp - 600, -5000, 5000);
    p.standing.approval = clamp(p.standing.approval - 5, 0, 100);
    p.forces.loyalty = clamp(p.forces.loyalty - 3, 0, 100);
    s.player.paths.crime.heat = clamp(s.player.paths.crime.heat - 8, 0, 100);
  } else {
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 150, -5000, 5000);
    p.standing.approval = clamp(p.standing.approval + 2, 0, 100);
  }
  log(sim, { kind: 'milestone', title: on ? 'Martial law' : 'Martial law lifted', text: on ? 'Troops at the stations, a curfew, and a broadcast that uses the word “temporary”.' : 'The barriers come down. The complaints start before the last lorry leaves.', significance: 4, eventId: 'politics_martial' });
  return { ok: true, text: on ? 'The streets are quiet, in the way a held breath is quiet.' : 'The troops go back to barracks.' };
}

function purgeRivalsNow(sim: Sim): { ok: boolean; text: string } {
  const s = sim.state;
  const p = politicsOf(sim);
  if (!p.regime) return { ok: false, text: 'Only a dictatorship purges its rivals.' };
  p.regime.purges += 1;
  p.standing.rivals = Math.max(0, p.standing.rivals - 2);
  p.standing.party = clamp(p.standing.party - 8, 0, 100);
  p.standing.scandal = clamp(p.standing.scandal + 6, 0, 100);
  p.standing.approval = clamp(p.standing.approval - 3, 0, 100);
  s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 200, -5000, 5000);
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: 'A purge', text: 'Three names disappear from the state broadcaster’s graphics. Nobody asks where they went.' });
  log(sim, { kind: 'milestone', title: 'Rivals removed', text: 'The party is smaller, quieter and entirely yours.', significance: 4, eventId: 'politics_purge' });
  return { ok: true, text: 'Two rivals are removed. The silence afterwards is the point.' };
}

/** One year of political weather: approval drift, scandal, war weariness and the odd challenge. */
function tickPoliticsNow(sim: Sim): string[] {
  const s = sim.state;
  const p = politicsState(s);
  if (playerAge(sim) < 18) return [];
  const notes: string[] = [];
  if (!p.office && !p.campaign && !p.regime && !(p.bills ?? []).some((bill) => bill.status === 'draft')) return [];
  const live = politicsOf(sim);
  const rng = sim.rng.political;

  live.standing.approval = clamp(live.standing.approval + Math.round((45 - live.standing.approval) * 0.12), 0, 100);
  if (live.standing.scandal > 0) live.standing.scandal = Math.max(0, live.standing.scandal - 2 - pressMercy(s));

  const vote = nextVoteDay(s);
  const seat = currentOffice(s);
  if (vote !== undefined && seat && live.office) {
    if (s.day >= vote) notes.push(defendSeat(sim, seat));
    else live.office.nextVote = vote;
  }

  for (const war of s.world?.wars ?? []) {
    if (war.endedDay !== undefined) continue;
    const target = warCountry(war.targetId);
    war.weariness += 3 + Math.round((target?.strength ?? 40) / 20);
    const casualties = Math.round(live.forces.troops * 0.004);
    war.casualties += casualties;
    live.forces.troops = Math.max(0, live.forces.troops - casualties);
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + Math.round(war.weariness / 2), -5000, 5000);
    live.standing.approval = clamp(live.standing.approval - Math.max(1, Math.round(war.weariness / 25)), 0, 100);
    const world = (s.world ??= {});
    world.tension = clamp((world.tension ?? 20) + 2, 0, 100);
    notes.push(`The war costs ${casualties.toLocaleString('en-GB')} more names this year.`);
    if (war.weariness >= 80 && !live.regime) {
      // War-weariness forces the end: the world acts, not the player.
      resolveAction(sim, { system: 'politics', kind: 'end_war', actor: { type: 'system', name: 'war_weariness' }, origin: 'monthly_tick', inputs: { target: war.id }, stream: 'political' });
      notes.push('The war ends the way losing wars end: with a statement and a queue at the airport.');
    }
  }

  if (live.standing.scandal >= 50) {
    live.standing.approval = clamp(live.standing.approval - 6, 0, 100);
    live.standing.party = clamp(live.standing.party - 4, 0, 100);
    live.standing.scandal = Math.max(0, live.standing.scandal - 8);
    s.headlines ??= [];
    s.headlines.push({ day: s.day, kind: 'divergence', title: 'A story that will not die', text: 'The papers find the thread again. Two front pages, a statement, and a colleague who is suddenly unavailable for comment.' });
    notes.push('A scandal runs another week and another front page.');
  }

  if (live.standing.approval < 35 && live.standing.rivals > 0) {
    live.standing.party = clamp(live.standing.party - 2, 0, 100);
    notes.push('Your rivals in the party meet without you.');
  }

  if (live.regime) {
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 150, -5000, 5000);
    if (live.forces.loyalty < 30 && s.policyModifiers.unrestBp > 3500 && rng.chance(0.35)) {
      endRule(sim, 'fallen');
      live.standing.scandal = clamp(live.standing.scandal + 20, 0, 100);
      s.headlines ??= [];
      s.headlines.push({ day: s.day, kind: 'divergence', title: 'The regime falls', text: 'The garrison changes sides at breakfast. By lunch the broadcast is a different face reading a different statement.' });
      notes.push('The army turns. The regime is over.');
    }
  } else if (live.office) {
    const office = officeById(live.office.officeId);
    if (office && office.tier !== 'executive' && live.standing.approval < 18 && live.standing.party < 18 && rng.chance(0.35)) {
      closeTerm(live, s.day, live.office.officeId);
      live.office = undefined;
      s.headlines ??= [];
      s.headlines.push({ day: s.day, kind: 'divergence', title: `${office.title} lost`, text: 'A deselection vote, a short statement, and a car leaving the car park for the last time.' });
      notes.push(`You lose ${office.title} to a party that has stopped waiting for you.`);
      log(sim, { kind: 'milestone', title: `Out of office: ${office.title}`, text: 'The numbers were read out and yours were not among them.', significance: 4, eventId: 'politics_deselected' });
    }
  }

  for (const note of notes) log(sim, { kind: 'system', title: 'Politics', text: note, significance: 2, eventId: 'politics_tick' });
  return notes;
}

/** The bill currently being fought over, if any, for the panel's header. */
export function draftBills(s: GameState): BillRecord[] {
  return (s.politics?.bills ?? []).filter((bill) => bill.status === 'draft');
}

/** Country-correct name for the chamber, used in copy. */
export function chamberName(s: GameState): string {
  if (politicsCountry(s) === 'UK') return 'the Commons';
  return 'the House';
}

// ---------------------------------------------------------------------------------------------------------------------
// A-WS-02: every remaining politics action resolves through the shared action flow.

type PoliticsInputs = Record<string, string | number | boolean>;
const catchText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const inputText = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const inputNumber = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const inputBool = (value: unknown, fallback = false): boolean => (typeof value === 'boolean' ? value : fallback);

function playPolitics(sim: Sim, kind: string, inputs: PoliticsInputs = {}) {
  return resolveAction(sim, {
    system: 'politics',
    kind,
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs,
    stream: 'political',
  }).outcome;
}

function refusedHandler(error: unknown) {
  const text = catchText(error);
  return {
    ok: false,
    outcome: 'refused',
    text,
    inbox: { title: 'Politics request refused', text, tone: 'warning' as const, importance: 2 },
    tags: ['politics', 'refused'],
    data: { error: true },
  };
}

registerActionHandler('politics', 'start_campaign', (sim, request) => {
  const inputs = request.inputs;
  let planks: string[] | undefined;
  if (typeof inputs.planks === 'string' && inputs.planks.length > 0) {
    try {
      const parsed: unknown = JSON.parse(inputs.planks);
      if (Array.isArray(parsed)) planks = parsed.map((entry) => String(entry));
    } catch {
      planks = undefined;
    }
  }
  const rawFunding = inputText(inputs.funding, '');
  const funding = ['grassroots', 'union', 'corporate', 'self'].includes(rawFunding) ? (rawFunding as CampaignInput['funding']) : undefined;
  const input: CampaignInput = {
    officeId: inputText(inputs.officeId),
    ...(typeof inputs.district === 'string' ? { district: inputs.district } : {}),
    ...(typeof inputs.party === 'string' ? { party: inputs.party } : {}),
    ...(planks ? { planks } : {}),
    ...(funding ? { funding } : {}),
    ...(typeof inputs.groundGame === 'number' ? { groundGame: inputs.groundGame } : {}),
    ...(typeof inputs.media === 'number' ? { media: inputs.media } : {}),
  };
  try {
    const full = roomFor(sim, 'politics');
    if (full) throw new Error(full);
    const campaign = startCampaignNow(sim, input);
    const campaignOfficeId = campaign.officeId ?? '';
    const title = officeById(campaignOfficeId)?.title ?? campaign.office ?? 'the seat';
    const text = `You launch the campaign for ${title}. Support stands at ${Math.round(campaign.support)}.`;
    return {
      ok: true,
      outcome: 'campaign_started',
      text,
      inbox: { title: `Campaign: ${title}`, text, tone: 'neutral' as const, importance: 3 },
      tags: ['politics', 'campaign'],
      data: { officeId: campaignOfficeId, support: Math.round(campaign.support) },
    };
  } catch (error) {
    return refusedHandler(error);
  }
});

registerActionHandler('politics', 'bankroll_campaign', (sim, request) => {
  const weeks = inputNumber(request.inputs.weeks, 20);
  try {
    const text = bankrollCampaignNow(sim, weeks);
    return {
      ok: true,
      outcome: 'campaign_bankrolled',
      text,
      inbox: { title: 'Campaign bankrolled', text, tone: 'warning' as const, importance: 3 },
      tags: ['politics', 'campaign'],
      data: { weeks },
    };
  } catch (error) {
    return refusedHandler(error);
  }
});

registerActionHandler('politics', 'bribe_official', (sim, request) => {
  const target = inputText(request.inputs.target, 'official') === 'judge' ? 'judge' : 'official';
  const weeks = inputNumber(request.inputs.weeks, 24);
  const result = bribeOfficialNow(sim, target, weeks);
  const text = result.text;
  return {
    ok: result.ok,
    outcome: result.ok ? 'bribe_succeeded' : 'bribe_exposed',
    text,
    inbox: {
      title: result.ok ? 'The official takes the meeting' : 'A political payment is under review',
      text,
      tone: result.ok ? ('neutral' as const) : ('warning' as const),
      importance: result.ok ? 3 : 4,
    },
    tags: ['politics', result.ok ? 'bribe' : 'investigation'],
    data: { target, weeks, ok: result.ok },
  };
});

registerActionHandler('politics', 'fund_coup', (sim, request) => {
  const weeks = inputNumber(request.inputs.weeks, 40);
  try {
    const text = fundCoupNow(sim, weeks);
    return {
      ok: true,
      outcome: 'coup_funded',
      text,
      inbox: { title: 'Coup backers paid', text, tone: 'warning' as const, importance: 4 },
      tags: ['politics', 'coup'],
      data: { weeks },
    };
  } catch (error) {
    return refusedHandler(error);
  }
});

registerActionHandler('politics', 'contest_election', (sim) => {
  try {
    const result = contestElectionNow(sim);
    const text = result.text;
    return {
      ok: true,
      outcome: result.won ? 'election_won' : 'election_lost',
      text,
      inbox: {
        title: result.won ? 'Election won' : 'Election lost',
        text,
        tone: result.won ? ('good' as const) : ('warning' as const),
        importance: 4,
      },
      tags: ['politics', 'election'],
      data: { won: result.won, support: result.support, odds: result.odds },
    };
  } catch (error) {
    return refusedHandler(error);
  }
});

registerActionHandler('politics', 'abandon_campaign', (sim) => {
  const text = abandonCampaignNow(sim);
  return {
    ok: true,
    outcome: 'campaign_abandoned',
    text,
    inbox: { title: 'Campaign ended', text, tone: 'neutral' as const, importance: 2 },
    tags: ['politics', 'campaign'],
    data: {},
  };
});

registerActionHandler('politics', 'seek_appointment', (sim, request) => {
  const officeId = inputText(request.inputs.officeId);
  try {
    const result = seekAppointmentNow(sim, officeId);
    const text = result.text;
    return {
      ok: result.ok,
      outcome: result.ok ? 'appointed' : 'passed_over',
      text,
      inbox: {
        title: result.ok ? 'Appointment offered' : 'Passed over',
        text,
        tone: result.ok ? ('good' as const) : ('warning' as const),
        importance: result.ok ? 4 : 2,
      },
      tags: ['politics', 'appointment'],
      data: { officeId, ok: result.ok, odds: result.odds },
    };
  } catch (error) {
    return refusedHandler(error);
  }
});

registerActionHandler('politics', 'resign_office', (sim, request) => {
  const reason = inputText(request.inputs.reason, 'resigned');
  const text = resignOfficeNow(sim, reason);
  return {
    ok: true,
    outcome: 'resigned',
    text,
    inbox: { title: 'Out of office', text, tone: 'neutral' as const, importance: 3 },
    tags: ['politics', 'office'],
    data: { reason },
  };
});

registerActionHandler('politics', 'draft_bill', (sim, request) => {
  const inputs = request.inputs;
  let lobby: string[] | undefined;
  if (typeof inputs.lobby === 'string' && inputs.lobby.length > 0) {
    try {
      const parsed: unknown = JSON.parse(inputs.lobby);
      if (Array.isArray(parsed)) lobby = parsed.map((entry) => String(entry));
    } catch {
      lobby = undefined;
    }
  }
  const title = inputText(inputs.title);
  const input: DraftBillInput = {
    title,
    area: inputText(inputs.area) as DraftBillInput['area'],
    direction: inputText(inputs.direction) as DraftBillInput['direction'],
    ...(lobby ? { lobby } : {}),
    ...(typeof inputs.discipline === 'number' ? { discipline: inputs.discipline } : {}),
    ...(typeof inputs.lawId === 'string' && typeof inputs.lawTo === 'string' ? { law: { id: inputs.lawId as StatuteId, to: inputs.lawTo } } : {}),
  };
  try {
    const billId = draftBillNow(sim, input);
    const text = `Drafted: ${title || untitledBill(sim.state)}.`;
    return {
      ok: true,
      outcome: 'bill_drafted',
      text,
      inbox: { title: `Drafted: ${title || untitledBill(sim.state)}`, text, tone: 'neutral' as const, importance: 2 },
      tags: ['politics', 'bill'],
      data: { billId, title },
    };
  } catch (error) {
    return refusedHandler(error);
  }
});

registerActionHandler('politics', 'persuade', (sim, request) => {
  const result = persuadeNow(sim, inputText(request.inputs.billId), inputText(request.inputs.how) as Persuasion);
  return { ok: result.ok, outcome: result.ok ? 'persuaded' : 'refused', text: result.text, tags: ['politics', 'persuade'] };
});
/** Talk to the doubter on your own side about a law that is waiting for its vote. */
export function persuade(sim: Sim, billId: string, how: Persuasion): { ok: boolean; text: string } {
  const outcome = playPolitics(sim, 'persuade', { billId, how });
  return { ok: outcome?.ok ?? false, text: outcome?.text ?? '' };
}

registerActionHandler('politics', 'lobby_group', (sim, request) => {
  const billId = inputText(request.inputs.billId);
  const group = inputText(request.inputs.group) as LobbyGroup;
  const result = lobbyGroupNow(sim, billId, group);
  const text = result.text;
  return {
    ok: result.ok,
    outcome: result.ok ? 'lobbied' : 'refused',
    text,
    inbox: {
      title: result.ok ? `You asked for help: ${GROUP_NAME[group].toLowerCase()}` : 'Nobody to ask',
      text,
      tone: result.ok ? ('neutral' as const) : ('warning' as const),
      importance: 2,
    },
    tags: ['politics', 'bill', 'lobby'],
    data: { billId, group, ok: result.ok },
  };
});

registerActionHandler('politics', 'whip_bill', (sim, request) => {
  const billId = inputText(request.inputs.id) || inputText(request.inputs.billId);
  const rawMode = inputText(request.inputs.mode, 'whip');
  const mode: WhipMode = rawMode === 'deal' || rawMode === 'free' ? rawMode : 'whip';
  const bill = politicsState(sim.state).bills.find((candidate) => candidate.id === billId);
  const passed = whipBillNow(sim, billId, mode, request.id);
  const title = bill?.title ?? 'the bill';
  const text = passed ? `The bill clears its final vote: ${title}.` : `The bill is defeated: ${title}.`;
  return {
    ok: true,
    outcome: passed ? 'bill_passed' : 'bill_defeated',
    text,
    inbox: {
      title: passed ? `Bill passed: ${title}` : `Bill defeated: ${title}`,
      text,
      tone: passed ? ('good' as const) : ('warning' as const),
      importance: 3,
    },
    tags: ['politics', 'bill', mode],
    data: { billId, mode, passed },
  };
});

registerActionHandler('politics', 'defence_order', (sim, request) => {
  const order = inputText(request.inputs.order) as DefenceOrder;
  const result = defenceOrderNow(sim, order);
  const text = result.text;
  const tags = result.tags;
  return {
    ok: result.ok,
    outcome: result.ok ? 'defence_order' : 'refused',
    text,
    inbox: {
      title: result.ok ? 'Defence order' : 'Defence order refused',
      text,
      tone: result.ok ? ('neutral' as const) : ('warning' as const),
      importance: result.ok ? 3 : 2,
    },
    tags: result.ok ? ['politics', 'defence', order] : ['politics', 'refused'],
    data: { order, tagsJson: JSON.stringify(tags), ...(result.reason ? { reason: result.reason } : {}), ok: result.ok },
  };
});

registerActionHandler('politics', 'stage_coup', (sim) => {
  const result = stageCoupNow(sim);
  const text = result.text;
  return {
    ok: result.attempted,
    outcome: result.won ? 'coup_won' : result.attempted ? 'coup_failed' : 'cannot_attempt',
    text,
    inbox: {
      title: result.won ? 'Emergency powers' : result.attempted ? 'Coup failed' : 'Coup refused',
      text,
      tone: result.won ? ('bad' as const) : ('warning' as const),
      importance: result.attempted ? 5 : 2,
    },
    tags: ['politics', 'coup', result.fate],
    data: { attempted: result.attempted, won: result.won, readiness: result.readiness, fate: result.fate },
  };
});

registerActionHandler('politics', 'martial_law', (sim, request) => {
  const on = inputBool(request.inputs.on, true);
  const result = martialLawNow(sim, on);
  const text = result.text;
  return {
    ok: result.ok,
    outcome: result.ok ? (on ? 'martial_law_on' : 'martial_law_off') : 'refused',
    text,
    inbox: {
      title: on ? 'Martial law' : 'Martial law lifted',
      text,
      tone: result.ok ? ('warning' as const) : ('warning' as const),
      importance: result.ok ? 4 : 2,
    },
    tags: ['politics', on ? 'martial_law' : 'martial_law_lifted'],
    data: { on, ok: result.ok },
  };
});

registerActionHandler('politics', 'purge_rivals', (sim) => {
  const result = purgeRivalsNow(sim);
  const text = result.text;
  return {
    ok: result.ok,
    outcome: result.ok ? 'rivals_purged' : 'refused',
    text,
    inbox: {
      title: result.ok ? 'Rivals removed' : 'Purge refused',
      text,
      tone: result.ok ? ('bad' as const) : ('warning' as const),
      importance: result.ok ? 4 : 2,
    },
    tags: ['politics', 'purge'],
    data: { ok: result.ok },
  };
});

registerActionHandler('politics', 'tick', (sim) => {
  const notes = tickPoliticsNow(sim);
  return {
    ok: true,
    outcome: 'ticked',
    text: notes.length > 0 ? notes.join(' ') : 'Politics is quiet this year.',
    tags: ['politics', 'tick'],
    data: { notesJson: JSON.stringify(notes) },
  };
});

/** Launch a campaign through the shared action flow. */
export function startCampaign(sim: Sim, input: CampaignInput): CampaignState {
  const outcome = playPolitics(sim, 'start_campaign', {
    officeId: input.officeId,
    ...(input.district !== undefined ? { district: input.district } : {}),
    ...(input.party !== undefined ? { party: input.party } : {}),
    ...(input.planks ? { planks: JSON.stringify(input.planks) } : {}),
    ...(input.funding ? { funding: input.funding } : {}),
    ...(input.groundGame !== undefined ? { groundGame: input.groundGame } : {}),
    ...(input.media !== undefined ? { media: input.media } : {}),
  });
  if (!outcome?.ok) throw new Error(outcome?.text ?? 'Campaign failed.');
  return politicsOf(sim).campaign!;
}

/** Bankroll a campaign through the shared action flow. */
export function bankrollCampaign(sim: Sim, weeks = 20): string {
  const outcome = playPolitics(sim, 'bankroll_campaign', { weeks });
  if (!outcome?.ok) throw new Error(outcome?.text ?? 'Bankrolling failed.');
  return outcome.text ?? '';
}

/** Bribe an official or judge through the shared action flow. */
export function bribeOfficial(sim: Sim, target: 'official' | 'judge' = 'official', weeks = 24): { ok: boolean; text: string } {
  const outcome = playPolitics(sim, 'bribe_official', { target, weeks });
  return { ok: outcome?.ok ?? false, text: outcome?.text ?? '' };
}

/** Raise coup money through the shared action flow. */
export function fundCoup(sim: Sim, weeks = 40): string {
  const outcome = playPolitics(sim, 'fund_coup', { weeks });
  if (!outcome?.ok) throw new Error(outcome?.text ?? 'Coup funding failed.');
  return outcome.text ?? '';
}

/** Contest the current election through the shared action flow. */
export function contestElection(sim: Sim): ElectionOutcome {
  const outcome = playPolitics(sim, 'contest_election');
  if (!outcome?.ok) throw new Error(outcome?.text ?? 'Election failed.');
  const data = outcome.data ?? {};
  return {
    won: Boolean(data.won),
    support: Number(data.support ?? 0),
    odds: Number(data.odds ?? 0),
    text: outcome.text ?? '',
  };
}

/** Abandon a campaign through the shared action flow. */
export function abandonCampaign(sim: Sim): string {
  const outcome = playPolitics(sim, 'abandon_campaign');
  return outcome?.text ?? '';
}

/** Seek a cabinet appointment through the shared action flow. */
export function seekAppointment(sim: Sim, officeId: string): AppointmentOutcome {
  const outcome = playPolitics(sim, 'seek_appointment', { officeId });
  if (outcome?.data?.error === true) throw new Error(outcome?.text ?? 'Appointment failed.');
  return { ok: outcome?.ok ?? false, odds: Number(outcome?.data?.odds ?? 0), text: outcome?.text ?? '' };
}

/** Resign an office through the shared action flow. */
export function resignOffice(sim: Sim, reason = 'resigned'): string {
  const outcome = playPolitics(sim, 'resign_office', { reason });
  return outcome?.text ?? '';
}

/** Draft a bill through the shared action flow. */
export function draftBill(sim: Sim, input: DraftBillInput): string {
  const outcome = playPolitics(sim, 'draft_bill', {
    title: input.title,
    area: input.area,
    direction: input.direction,
    ...(input.lobby ? { lobby: JSON.stringify(input.lobby) } : {}),
    ...(input.discipline !== undefined ? { discipline: input.discipline } : {}),
    ...(input.law ? { lawId: input.law.id, lawTo: input.law.to } : {}),
  });
  if (!outcome?.ok) throw new Error(outcome?.text ?? 'Bill failed.');
  return String(outcome.data?.billId ?? '');
}

/** Put a law from the statute book before a vote. */
export function tableLaw(sim: Sim, id: StatuteId, to: string): string {
  const law = statuteById(id)!;
  const now = statuteOption(id, statuteOf(sim.state, id));
  const option = statuteOption(id, to);
  // Going back to how it was is argued for by whoever lost the first time.
  const shape = option?.area ? option : now;
  return draftBill(sim, { title: to === 'as_is' ? `Undo the ${law.bill}` : law.bill, area: shape?.area ?? 'economy', direction: shape?.direction ?? 'growth', law: { id, to } });
}

registerActionHandler('politics', 'decree', (sim, request) => {
  politicsOf(sim);
  const result = decreeNow(sim, inputText(request.inputs.id), inputText(request.inputs.to));
  return {
    ok: result.ok,
    outcome: result.ok ? 'decreed' : 'refused',
    text: result.text,
    tags: ['politics', result.ok ? 'decree' : 'refused'],
  };
});
/** Sign a law into force with no vote. Only for somebody who rules without a ballot. */
export function decree(sim: Sim, id: StatuteId, to: string): { ok: boolean; text: string } {
  const outcome = playPolitics(sim, 'decree', { id, to });
  return { ok: outcome?.ok ?? false, text: outcome?.text ?? '' };
}

/** Lobby a group for a bill through the shared action flow. */
export function lobbyGroup(sim: Sim, billId: string, group: LobbyGroup): { ok: boolean; text: string } {
  const outcome = playPolitics(sim, 'lobby_group', { billId, group });
  return { ok: outcome?.ok ?? false, text: outcome?.text ?? '' };
}

/** Whip a bill through the shared action flow. */
export function whipBill(sim: Sim, id: string, mode: WhipMode = 'whip'): boolean {
  const outcome = playPolitics(sim, 'whip_bill', { id, mode });
  return Boolean(outcome?.data?.passed);
}

/** Order the defence ministry through the shared action flow. */
export function defenceOrder(sim: Sim, order: DefenceOrder): DefenceOutcome {
  const outcome = playPolitics(sim, 'defence_order', { order });
  const data = outcome?.data ?? {};
  let tags: string[] = [];
  if (typeof data.tagsJson === 'string') {
    try {
      const parsed: unknown = JSON.parse(data.tagsJson);
      if (Array.isArray(parsed)) tags = parsed.map((entry) => String(entry));
    } catch {
      tags = [];
    }
  }
  return {
    ok: outcome?.ok ?? false,
    text: outcome?.text ?? '',
    tags,
    ...(typeof data.reason === 'string' ? { reason: data.reason } : {}),
  };
}

/** Attempt a coup through the shared action flow. */
export function stageCoup(sim: Sim): CoupOutcome {
  const outcome = playPolitics(sim, 'stage_coup');
  const data = outcome?.data ?? {};
  return {
    attempted: Boolean(data.attempted),
    won: Boolean(data.won),
    readiness: Number(data.readiness ?? 0),
    fate: (typeof data.fate === 'string' ? data.fate : 'none') as CoupFate,
    text: outcome?.text ?? '',
  };
}

/** Impose or lift martial law through the shared action flow. */
export function martialLaw(sim: Sim, on: boolean): { ok: boolean; text: string } {
  const outcome = playPolitics(sim, 'martial_law', { on });
  return { ok: outcome?.ok ?? false, text: outcome?.text ?? '' };
}

/** Purge rivals under a dictatorship through the shared action flow. */
export function purgeRivals(sim: Sim): { ok: boolean; text: string } {
  const outcome = playPolitics(sim, 'purge_rivals');
  return { ok: outcome?.ok ?? false, text: outcome?.text ?? '' };
}

/** One year of political weather, recorded in the action flow when there is politics to tick. */
export function tickPolitics(sim: Sim): string[] {
  if (playerAge(sim) < 18) return [];
  const p = politicsState(sim.state);
  if (!p.office && !p.campaign && !p.regime && !(p.bills ?? []).some((bill) => bill.status === 'draft')) return [];
  const { outcome } = resolveAction(sim, {
    system: 'politics',
    kind: 'tick',
    actor: { type: 'system', name: 'political weather' },
    origin: 'monthly_tick',
    inputs: {},
    stream: 'political',
  });
  const raw = outcome?.data?.notesJson;
  if (typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [];
  } catch {
    return [];
  }
}
