/**
 * World ↔ minigame bridges (DECISIONS.md #72). The session bridge (sessions.ts) covers path actions; this module covers
 * the persistent world ledgers that Freebuff's newer modules were built for:
 *
 * - Justice: open case files (state.justiceLedger) → heist_ops (detective_case) and courtroom_trial
 *   (criminal_defense, prosecution_brief, civil_regulatory, prison_parole). The structured court result
 *   (verdict, sentenceMultiplier, payoutMultiplier, reputationDelta) is applied to the case, the sentence, fines and
 *   settlements, and the player's public and professional reputation.
 * - Business: company financials and due-diligence clues → market_terminal (equities, venture_equity, memecoin);
 *   trading sessions, boardroom meetings, IPO roadshows, buyout negotiations and venture pitches write back into
 *   state.business.
 * - Fame & politics: scandal doorsteps and paparazzi → interrogation_vetting (press_sting); backroom lobbying →
 *   interrogation_vetting (backroom_lobby); election debates → live_arena (election_debate booking). Routine sessions
 *   run 35 s, major stakes 105 s.
 *
 * Every session can be played (the UI hosts the module) or auto-resolved here with the contract's capped score, so
 * playing is always better (DECISIONS.md #25). Auto rolls use the `minigame` stream only. Inputs carry names, ids and
 * money amounts; never hidden traits (AGENTS.md invariant 6).
 *
 * Pure: no DOM, React or PixiJS; modules are never imported — only the contract in src/minigames/types.ts.
 */
import { yearOfDay } from './calendar';
import { log } from './events';
import { openCases, setCaseStatus } from './justiceLedger';
import { add, formatMoney, money, multiply, type Money } from './money';
import { clamp, playerAge, type Sim } from './sim';
import type { VisibleAttributeId } from './attributes';
import type { BusinessCompany, Card, JusticeCase } from './state';
import { liveArenaFields, recordSession, stakeSeconds } from './sessions';
import { campaignMajor } from '../paths/politics';
import {
  MinigameInputSchema,
  autoResolveScore,
  capAutoResolve,
  gradeForScore,
  type MinigameArchetype,
  type MinigameInput,
  type MinigameResult,
  type MinigameVerdict,
} from '../minigames/types';
import { BUYOUT_BOARD, VENTURE_BOARD, buyoutListing, investPrivateVenture, ipo, marketPortfolioResult, marketResult, publicAssets } from '../world/business';
import { nudge } from '../paths/effects';
import { resolveParoleSession } from '../paths/crime';
import { awe, letter, pay, resolveTrialSession } from '../paths/paths';
import { byRegion, cityName, countryOfCity, type Region } from '../world/countries';

/** The financial regulator a settlement letter comes from. Germany: BaFin from 1 May 2002, before it the banking supervisor. */
function financialRegulator(sim: Sim): string {
  return byRegion(sim.state.region, {
    uk: 'Financial Conduct Authority',
    us: 'Securities and Exchange Commission',
    de: yearOfDay(sim.state.day) >= 2002 ? 'BaFin (Federal Financial Supervisory Authority)' : 'Federal Banking Supervisory Office',
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Specs

export type CaseMode = 'investigate' | 'defence' | 'prosecution' | 'civil';
export type MarketDeal = 'trade' | 'board' | 'ipo';

/** What a bridge session is about. Plain JSON, so an open session survives a save round-trip. */
export type BridgeSpec =
  | { kind: 'case'; caseId: string; mode: CaseMode }
  | { kind: 'market'; target: { kind: 'company' | 'asset'; id: string }; deal: MarketDeal }
  | { kind: 'buyout'; listingId: string }
  | { kind: 'venture'; listingId: string }
  | { kind: 'card'; eventId: string; choiceId: string }
  | { kind: 'debate' }
  | { kind: 'lobby'; billId: string };

interface CardSessionDef {
  archetype: MinigameArchetype;
  label: string;
  skin: string;
  jobId: Record<Region, string>;
  attributes: VisibleAttributeId[];
  major: boolean;
}

/** Card choices that can be played as a session. Chosen the ordinary way (or headlessly) they resolve as before. */
export const CARD_SESSIONS: Readonly<Record<string, Readonly<Record<string, CardSessionDef>>>> = {
  path_trial: {
    fight: { archetype: 'courtroom_trial', label: 'The trial', skin: 'criminal_defense', jobId: { uk: 'crown_defence_barrister', us: 'sdny_defense', de: 'de_defence_lawyer' }, attributes: ['publicSpeaking', 'intelligence', 'stressTolerance'], major: true },
  },
  path_parole: {
    remorse: { archetype: 'courtroom_trial', label: 'The parole board', skin: 'prison_parole', jobId: { uk: 'parole_board', us: 'parole_board', de: 'parole_board' }, attributes: ['empathy', 'publicSpeaking', 'stressTolerance'], major: false },
  },
  path_scandal: {
    apologise: { archetype: 'interrogation_vetting', label: 'The press conference', skin: 'press_sting', jobId: { uk: 'tabloid_doorstep', us: 'tabloid_doorstep', de: 'tabloid_doorstep' }, attributes: ['publicSpeaking', 'charisma', 'stressTolerance'], major: true },
  },
  path_paparazzi: {
    smile: { archetype: 'interrogation_vetting', label: 'The doorstep', skin: 'press_ambush', jobId: { uk: 'tabloid_doorstep', us: 'tabloid_doorstep', de: 'tabloid_doorstep' }, attributes: ['charisma', 'stressTolerance', 'humour'], major: false },
  },
};

export function cardSessionDef(eventId: string, choiceId: string): CardSessionDef | undefined {
  return CARD_SESSIONS[eventId]?.[choiceId];
}

const CASE_ATTRS: Record<CaseMode, VisibleAttributeId[]> = {
  investigate: ['analytical', 'memory', 'courage'],
  defence: ['publicSpeaking', 'intelligence', 'stressTolerance'],
  prosecution: ['publicSpeaking', 'analytical', 'assertiveness'],
  civil: ['analytical', 'intelligence', 'publicSpeaking'],
};
const MARKET_ATTRS: VisibleAttributeId[] = ['mathAptitude', 'analytical', 'stressTolerance'];
const DEAL_ATTRS: VisibleAttributeId[] = ['analytical', 'charisma', 'assertiveness'];
const DEBATE_ATTRS: VisibleAttributeId[] = ['publicSpeaking', 'charisma', 'humour'];
const LOBBY_ATTRS: VisibleAttributeId[] = ['networking', 'charisma', 'assertiveness'];

/** White-collar crimes go to the regulator's tribunal rather than the criminal court. */
const CIVIL_CRIME = /fraud|launder|insider|tax|regulat|embezzl|books/;

// ---------------------------------------------------------------------------------------------------------------------
// Helpers

const decadeOf = (sim: Sim) => Math.floor(yearOfDay(sim.state.day) / 10) * 10;

/** Whole pounds or dollars as a plain number, for module display only (never used for gameplay money). */
export function majorUnits(m: Money): number {
  const per = m.currency === 'GBP' ? 4800n : 100n;
  const whole = m.units / per;
  const cap = BigInt(Number.MAX_SAFE_INTEGER);
  return Number(whole > cap ? cap : whole < -cap ? -cap : whole);
}

function caseById(sim: Sim, caseId: string): JusticeCase | undefined {
  return (sim.state.justiceLedger ?? []).find((c) => c.caseId === caseId);
}

function personName(sim: Sim, id: string): string {
  const s = sim.state;
  if (id === s.player.id) return `${s.player.firstName} ${s.player.surname}`;
  const n = s.npcs[id];
  return n ? `${n.firstName} ${n.surname}` : id;
}

const playerIsSuspect = (sim: Sim, c: JusticeCase) => c.perpetratorIds.includes(sim.state.player.id);

function caseIsMajor(sim: Sim, c: JusticeCase): boolean {
  const year = multiply(awe(sim), 52);
  return /heist|armed|syndicate|smuggl|murder|robbery/.test(c.crimeType) || (c.stolenAmount.currency === year.currency && c.stolenAmount.units >= year.units);
}

function averageLoyalty(c: BusinessCompany): number {
  return c.executives.length ? c.executives.reduce((a, x) => a + x.loyalty, 0) / c.executives.length : 50;
}

/** The facts a careful buyer would turn up, phrased the way an analyst's notes would put them. */
export function dueDiligenceClues(c: BusinessCompany): string[] {
  const clues: string[] = [];
  if (c.debt.units * 2n > c.valuation.units) clues.push('heavy leverage against the valuation');
  if (c.auditHeat >= 50) clues.push('open questions from the regulator');
  if (c.staffMorale < 40) clues.push('staff turnover and an unhappy floor');
  if (c.reputation < 40) clues.push('a damaged brand');
  if (c.status === 'distressed') clues.push('covenants close to breach');
  if (c.marginBp < 600) clues.push('thin operating margins');
  if (c.executives.some((x) => x.scandalRisk >= 60)) clues.push('an executive with a past');
  if (c.quarterlyRevenue.units > c.quarterlyCosts.units * 2n) clues.push('unusually strong cash generation');
  if (c.public && c.publicFloatPct < 10) clues.push('a thin public float');
  return clues.length ? clues : ['clean books on first reading'];
}

function sectorRegime(sim: Sim, sector: string): string {
  const year = yearOfDay(sim.state.day);
  if (year >= 2007 && year <= 2009) return sector === 'property' || sector === 'finance' ? 'credit crunch: forced sellers' : 'credit crunch';
  if (year >= 1997 && year <= 2000 && (sector === 'tech' || sector === 'media')) return 'dot-com boom';
  if (year >= 2001 && year <= 2002 && sector === 'tech') return 'dot-com bust';
  if (year >= 1973 && year <= 1975) return 'oil shock and stagflation';
  if (year >= 2020 && year <= 2021 && sector === 'hospitality') return 'lockdown';
  if (year >= 2021 && year <= 2023) return 'inflationary';
  if (year >= 1986 && year <= 1987 && sector === 'finance') return 'big bang';
  return 'historical cycle';
}

function baseInput(
  sim: Sim,
  o: { sessionId: string; archetype: MinigameArchetype; skin: string; jobId: string; label: string; attributes: VisibleAttributeId[]; seconds: number; difficulty: number; mastery?: number; params?: Record<string, unknown>; context?: Record<string, unknown> },
): MinigameInput {
  const s = sim.state;
  const decade = decadeOf(sim);
  return MinigameInputSchema.parse({
    sessionId: o.sessionId,
    archetype: o.archetype,
    skin: { id: `${o.skin}_${decade}s`, jobId: o.jobId, label: o.label, palette: s.city === 'new_york' ? `nyc_${decade}s` : `${decade}s` },
    intensity: 'standard',
    difficulty: clamp(o.difficulty, 0, 1),
    year: yearOfDay(s.day),
    city: s.city,
    attributes: Object.fromEntries(o.attributes.map((a) => [a, s.player.attributes[a]])),
    mastery: clamp(o.mastery ?? 0, 0, 20),
    targetDurationSec: o.seconds,
    params: o.params ?? {},
    ...(o.context ? { context: o.context } : {}),
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Availability

/** Why a bridge session can't start now (undefined = it can). */
export function bridgeUnavailable(sim: Sim, spec: BridgeSpec): string | undefined {
  const s = sim.state;
  switch (spec.kind) {
    case 'case': {
      const c = caseById(sim, spec.caseId);
      if (!c) return 'No such case file.';
      const mine = playerIsSuspect(sim, c);
      if ((spec.mode === 'investigate' || spec.mode === 'prosecution') && playerAge(sim) < 18) return 'Too young to work a case.';
      if ((spec.mode === 'investigate' || spec.mode === 'prosecution') && s.player.paths.crime.busy === 'prison') return 'Not from a cell.';
      if (spec.mode === 'investigate') return mine ? 'You cannot investigate yourself.' : c.status === 'unsolved' || c.status === 'investigating' ? undefined : 'The investigation is closed.';
      if (spec.mode === 'prosecution') return mine ? 'You cannot prosecute yourself.' : c.status === 'charged' ? undefined : 'Nobody has been charged.';
      if (c.status !== 'charged') return 'There is no hearing listed.';
      if (!mine) return 'This is not your case to defend.';
      if (s.queue.some((q) => q.eventId === 'path_trial' || q.eventId === 'path_arrest')) return 'Your trial is already listed: answer the court first.';
      if (spec.mode === 'civil' && !CIVIL_CRIME.test(c.crimeType)) return 'This is a criminal matter.';
      return undefined;
    }
    case 'market': {
      if (spec.target.kind === 'asset') return publicAssets(sim).some((a) => a.id === spec.target.id) ? undefined : 'No such market.';
      const c = s.business?.companies.find((x) => x.id === spec.target.id);
      if (!c) return 'No such company.';
      if (spec.deal === 'ipo' && c.public) return 'Already listed.';
      if (spec.deal !== 'trade' && !c.playerManaged) return 'You do not run this company.';
      return undefined;
    }
    case 'buyout':
      return BUYOUT_BOARD.some((x) => x.id === spec.listingId) ? undefined : 'No such listing.';
    case 'venture':
      return VENTURE_BOARD.some((x) => x.id === spec.listingId) ? undefined : 'No such round.';
    case 'card': {
      const card = s.queue[0];
      if (!card || card.eventId !== spec.eventId || card.outcome || !card.choices.some((c) => c.id === spec.choiceId)) return 'That moment has passed.';
      return cardSessionDef(spec.eventId, spec.choiceId) ? undefined : 'Not playable.';
    }
    case 'debate': {
      const camp = s.politics?.campaign;
      if (!camp) return 'Launch a campaign first.';
      if (camp.debated !== undefined && s.day - camp.debated < 90) return 'One debate a season.';
      return undefined;
    }
    case 'lobby': {
      const b = s.politics?.bills.find((x) => x.id === spec.billId);
      if (!b || b.status !== 'draft') return 'No draft bill to lobby for.';
      return b.lobby.includes('backroom') ? 'You have already worked the back rooms on this one.' : undefined;
    }
  }
}

/** The module a spec is played with. */
export function bridgeArchetype(spec: BridgeSpec): MinigameArchetype {
  switch (spec.kind) {
    case 'case':
      return spec.mode === 'investigate' ? 'heist_ops' : 'courtroom_trial';
    case 'market':
    case 'buyout':
    case 'venture':
      return 'market_terminal';
    case 'card':
      return cardSessionDef(spec.eventId, spec.choiceId)?.archetype ?? 'interrogation_vetting';
    case 'debate':
      return 'live_arena';
    case 'lobby':
      return 'interrogation_vetting';
  }
}

export function bridgeLabel(spec: BridgeSpec): string {
  switch (spec.kind) {
    case 'case':
      return { investigate: 'The investigation', defence: 'Your trial', prosecution: 'The prosecution', civil: 'The tribunal' }[spec.mode];
    case 'market':
      return spec.deal === 'ipo' ? 'The IPO roadshow' : spec.deal === 'board' ? 'The board meeting' : 'The market session';
    case 'buyout':
      return 'The buyout';
    case 'venture':
      return 'The venture round';
    case 'card':
      return cardSessionDef(spec.eventId, spec.choiceId)?.label ?? 'The moment';
    case 'debate':
      return 'The debate';
    case 'lobby':
      return 'The back rooms';
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Inputs

/** Build the module input for a bridge session. Throws if the spec can't start now. */
export function bridgeSessionInput(sim: Sim, spec: BridgeSpec, sessionId: string): MinigameInput {
  const why = bridgeUnavailable(sim, spec);
  if (why) throw new Error(why);
  const s = sim.state;
  const label = bridgeLabel(spec);
  switch (spec.kind) {
    case 'case': {
      const c = caseById(sim, spec.caseId)!;
      const crime = s.player.paths.crime;
      const context = {
        caseId: c.caseId,
        caseLabel: `${c.crimeType.replace(/_/g, ' ')}, ${cityName(c.city)} ${c.year}`,
        crimeType: c.crimeType,
        suspectId: c.perpetratorIds[0] ?? 'unknown',
        suspectName: personName(sim, c.perpetratorIds[0] ?? ''),
        witnessIds: c.witnessIds,
        witnesses: c.witnessIds.map((id) => personName(sim, id)),
        forensicClues: c.forensicClues,
        stolenAmount: majorUnits(c.stolenAmount),
        currency: c.stolenAmount.currency,
        city: c.city,
        year: c.year,
        crew: c.perpetratorIds.map((id) => personName(sim, id)),
        status: c.status,
      };
      const major = caseIsMajor(sim, c);
      const evidence = c.forensicClues.length + c.witnessIds.length;
      if (spec.mode === 'investigate') {
        return baseInput(sim, { sessionId, archetype: 'heist_ops', skin: 'detective_case', jobId: byRegion(sim.state.region, { uk: 'met_detective', us: 'nypd_detective', de: 'kripo_detective' }), label, attributes: CASE_ATTRS.investigate, seconds: stakeSeconds(major), difficulty: 0.55 - evidence * 0.05 + (major ? 0.1 : 0), params: { caseId: c.caseId, mode: 'investigate' }, context });
      }
      if (spec.mode === 'prosecution') {
        return baseInput(sim, { sessionId, archetype: 'courtroom_trial', skin: 'prosecution_brief', jobId: byRegion(sim.state.region, { uk: 'crown_prosecution', us: 'district_attorney', de: 'de_public_prosecutor' }), label, attributes: CASE_ATTRS.prosecution, seconds: stakeSeconds(major), difficulty: 0.5 - evidence * 0.04, params: { caseId: c.caseId, mode: 'prosecution' }, context });
      }
      const civil = spec.mode === 'civil';
      return baseInput(sim, {
        sessionId,
        archetype: 'courtroom_trial',
        skin: civil ? 'civil_regulatory' : 'criminal_defense',
        jobId: civil ? (byRegion(sim.state.region, { uk: 'fca_enforcement', us: 'sec_enforcement', de: 'bafin_enforcement' })) : byRegion(sim.state.region, { uk: 'crown_defence_barrister', us: 'sdny_defense', de: 'de_defence_lawyer' }),
        label,
        attributes: CASE_ATTRS[spec.mode],
        seconds: stakeSeconds(major || !civil),
        difficulty: 0.35 + evidence * 0.04 + (crime.convictions ?? 0) * 0.05 - (crime.defence ?? 0) * 0.08,
        mastery: crime.mastery,
        params: { caseId: c.caseId, mode: spec.mode, defence: crime.defence ?? 0 },
        context,
      });
    }
    case 'market': {
      const company = spec.target.kind === 'company' ? s.business?.companies.find((c) => c.id === spec.target.id) : undefined;
      const asset = spec.target.kind === 'asset' ? publicAssets(sim).find((x) => x.id === spec.target.id) : undefined;
      const sector = company?.sector ?? asset!.sector;
      const skin = sector === 'memecoin' ? 'memecoin' : spec.deal === 'ipo' ? 'equities' : spec.deal === 'board' || (company && !company.public) ? 'venture_equity' : 'equities';
      const jobId = sector === 'memecoin' ? 'token_trader' : spec.deal === 'ipo' ? 'ipo_broker' : spec.deal === 'board' ? 'boardroom_founder' : company && !company.public ? 'private_equity_stake' : 'listed_treasury';
      const financials = company
        ? {
            companyId: company.id,
            companyName: company.name,
            sector,
            valuation: majorUnits(company.valuation),
            revenue: majorUnits(company.quarterlyRevenue),
            costs: majorUnits(company.quarterlyCosts),
            debt: majorUnits(company.debt),
            cashReserves: majorUnits(company.treasury),
            sharePrice: majorUnits(company.sharePrice),
            ticker: company.ticker,
            equityPct: company.equityPct,
            publicFloatPct: company.publicFloatPct,
            reputation: Math.round(company.reputation),
            partnerTrust: Math.round(averageLoyalty(company)),
            regime: sectorRegime(sim, sector),
            dueDiligence: dueDiligenceClues(company),
            currency: company.valuation.currency,
          }
        : {
            assetId: asset!.id,
            companyName: asset!.name,
            sector,
            valuation: majorUnits(asset!.price),
            sharePrice: majorUnits(asset!.price),
            ticker: asset!.ticker,
            volatility: asset!.volatility,
            cashReserves: majorUnits(s.player.money),
            regime: sectorRegime(sim, sector),
            dueDiligence: [asset!.volatility >= 0.4 ? 'thin liquidity and anonymous holders' : 'a deep, liquid market'],
            currency: asset!.currency,
          };
      const difficulty = 0.35 + (company?.auditHeat ?? 0) / 300 + (asset?.volatility ?? 0) + (company?.status === 'distressed' ? 0.1 : 0);
      return baseInput(sim, { sessionId, archetype: 'market_terminal', skin, jobId, label: `${financials.companyName}: ${label.toLowerCase()}`, attributes: MARKET_ATTRS, seconds: stakeSeconds(spec.deal !== 'trade'), difficulty: Math.min(0.85, difficulty), params: { ...financials, deal: spec.deal, newsContext: `${sector}: ${financials.regime}; ${financials.dueDiligence.join('; ')}` }, context: financials });
    }
    case 'buyout': {
      const l = BUYOUT_BOARD.find((x) => x.id === spec.listingId)!;
      const asking = multiply(awe(sim), l.weeks);
      const ctx = { listingId: l.id, companyName: l.name, sector: l.sector, valuation: majorUnits(asking), units: l.units, staff: l.staff, reputation: l.reputation, regime: sectorRegime(sim, l.sector), dueDiligence: [`${l.staff} staff transfer with the business`, l.reputation >= 70 ? 'a loyal local following' : 'a patchy local reputation'], partnerTrust: 50, currency: asking.currency };
      return baseInput(sim, { sessionId, archetype: 'market_terminal', skin: 'venture_equity', jobId: 'buyout_desk', label: `${l.name}: the buyout`, attributes: DEAL_ATTRS, seconds: stakeSeconds(l.weeks >= 70), difficulty: 0.4, params: { ...ctx, deal: 'buyout' }, context: ctx });
    }
    case 'venture': {
      const l = VENTURE_BOARD.find((x) => x.id === spec.listingId)!;
      const valuation = multiply(sim.economy.averageWeeklyEarnings(countryOfCity(l.city), s.day), l.weeks);
      const ctx = { listingId: l.id, companyName: l.name, sector: l.sector, valuation: majorUnits(valuation), regime: sectorRegime(sim, l.sector), dueDiligence: ['founder-led, pre-profit', 'a term sheet with liquidation preferences'], partnerTrust: 55, city: l.city, currency: valuation.currency };
      return baseInput(sim, { sessionId, archetype: 'market_terminal', skin: 'venture_equity', jobId: 'venture_founder', label: `${l.name}: the round`, attributes: DEAL_ATTRS, seconds: stakeSeconds(false), difficulty: 0.45, params: { ...ctx, deal: 'venture' }, context: ctx });
    }
    case 'card': {
      const def = cardSessionDef(spec.eventId, spec.choiceId)!;
      const crime = s.player.paths.crime;
      const fame = s.player.paths.fame;
      const linked = (s.justiceLedger ?? []).find((c) => playerIsSuspect(sim, c) && (spec.eventId === 'path_parole' ? c.status === 'convicted' : c.status === 'charged'));
      const context = linked
        ? { caseId: linked.caseId, suspectId: s.player.id, suspectName: personName(sim, s.player.id), witnessIds: linked.witnessIds, forensicClues: linked.forensicClues, stolenAmount: majorUnits(linked.stolenAmount), city: linked.city, year: linked.year, crimeType: linked.crimeType }
        : { suspectId: s.player.id, suspectName: personName(sim, s.player.id), city: s.city, year: yearOfDay(s.day) };
      const standing = { clout: Math.round(fame.clout ?? 0), reputation: Math.round(fame.reputation ?? 50), pressHeat: Math.round(fame.heat) };
      const press = def.archetype === 'interrogation_vetting';
      const difficulty = press ? 0.3 + fame.heat / 200 : spec.eventId === 'path_parole' ? 0.6 - (crime.prison?.behaviour ?? 50) / 200 : 0.35 + (crime.charge ?? crime.heat) / 200 + (crime.convictions ?? 0) * 0.05 - (crime.defence ?? 0) * 0.08;
      return baseInput(sim, { sessionId, archetype: def.archetype, skin: def.skin, jobId: def.jobId[sim.state.region], label: def.label, attributes: def.attributes, seconds: stakeSeconds(def.major), difficulty, mastery: press ? fame.mastery : crime.mastery, params: { card: spec.eventId, choice: spec.choiceId, stakes: def.major ? 'major' : 'routine' }, context: { ...context, ...standing } });
    }
    case 'debate': {
      const camp = s.politics!.campaign!;
      const major = campaignMajor(camp);
      const ctx = { office: camp.office, district: camp.district, constituency: camp.district, planks: camp.planks, policyPlanks: camp.planks, support: Math.round(camp.support), reputation: Math.round(camp.support), city: s.city, year: yearOfDay(s.day) };
      const arena = liveArenaFields('election_debate', 0, major).params;
      return baseInput(sim, { sessionId, archetype: 'live_arena', skin: 'election_debate', jobId: 'campaign_debate', label: `${camp.office}: the debate`, attributes: DEBATE_ATTRS, seconds: stakeSeconds(major), difficulty: 0.35 + (major ? 0.15 : 0) + (camp.support < 30 ? 0.1 : 0), params: { ...ctx, ...arena }, context: ctx });
    }
    case 'lobby': {
      const b = s.politics!.bills.find((x) => x.id === spec.billId)!;
      const major = b.area === 'economy';
      const camp = s.politics!.campaign;
      const ctx = { billId: b.id, title: b.title, clauses: b.clauses, billClauses: b.clauses, coalition: b.lobby, approval: b.approval, discipline: b.discipline, clout: Math.round(b.discipline), reputation: Math.round(camp?.support ?? 50), ...(camp ? { constituency: camp.district } : {}), city: s.city, year: yearOfDay(s.day) };
      return baseInput(sim, { sessionId, archetype: 'interrogation_vetting', skin: 'backroom_lobby', jobId: 'party_whip', label: `${b.title}: the back rooms`, attributes: LOBBY_ATTRS, seconds: stakeSeconds(major), difficulty: 0.55 - b.approval / 250, params: { ...ctx, stakes: major ? 'major' : 'routine' }, context: ctx });
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Auto-resolve

/** The verdict an engine-resolved court session reaches, from its capped score. */
function autoVerdict(spec: BridgeSpec, score: number): MinigameVerdict | undefined {
  if (spec.kind === 'card' && spec.eventId === 'path_parole') return score >= 0.5 ? 'paroled' : 'denied';
  if (spec.kind === 'card' && spec.eventId === 'path_trial') return score >= 0.52 ? 'acquitted' : score >= 0.36 ? 'settled' : 'convicted';
  if (spec.kind !== 'case' || spec.mode === 'investigate') return undefined;
  if (spec.mode === 'prosecution') return score >= 0.48 ? 'convicted' : score >= 0.34 ? 'settled' : 'acquitted';
  if (spec.mode === 'civil') return score >= 0.58 ? 'acquitted' : score >= 0.32 ? 'settled' : 'convicted';
  return score >= 0.52 ? 'acquitted' : score >= 0.36 ? 'settled' : 'convicted';
}

/** Resolve a bridge session without playing: the contract's capped stat score, from the `minigame` stream. */
export function autoBridgeResult(sim: Sim, spec: BridgeSpec, sessionId = `auto-${spec.kind}-${sim.state.day}`): MinigameResult {
  const input = bridgeSessionInput(sim, spec, sessionId);
  const attrs = Object.keys(input.attributes) as VisibleAttributeId[];
  const score = autoResolveScore(input, attrs, sim.rng.minigame);
  const verdict = autoVerdict(spec, score);
  const win = score >= 0.5;
  return capAutoResolve(input, score, {
    masteryGain: 0.1,
    ...(verdict
      ? {
          verdict,
          sentenceMultiplier: verdict === 'convicted' ? 1.3 - score * 0.6 : verdict === 'settled' ? 0.55 : verdict === 'paroled' ? 0.25 : verdict === 'denied' ? 1.05 : 0,
          payoutMultiplier: win ? 0.85 + score * 0.25 : 0.2 + score * 0.2,
          reputationDelta: (score - 0.5) * 0.6,
        }
      : {}),
    metrics: { returnPct: Math.round((score - 0.45) * 30), positionCount: 2, success: score >= 0.34 ? 1 : 0 },
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Applying results

/** reputationDelta (−1…1) reaches whichever reputation the player actually has. */
export function applyReputation(sim: Sim, delta: number): void {
  const p = sim.state.player;
  if (!Number.isFinite(delta) || delta === 0) return;
  if (p.paths.fame.active) p.paths.fame.reputation = clamp(Math.round((p.paths.fame.reputation ?? 50) + delta * 20), 0, 100);
  if (p.job) p.job.performance = clamp(p.job.performance + delta * 0.2, 0, 1);
  const camp = sim.state.politics?.campaign;
  if (camp) camp.support = clamp(camp.support + delta * 5, 0, 95);
}

function verdictOf(result: MinigameResult, fallback: MinigameVerdict): MinigameVerdict {
  return result.verdict ?? fallback;
}

function fine(sim: Sim, c: JusticeCase, weeks: number, multiplier: number): Money {
  const scaled = multiply(awe(sim), weeks * clamp(multiplier, 0.1, 5));
  const stolen = c.stolenAmount.currency === scaled.currency ? multiply(c.stolenAmount, 0.5 * clamp(multiplier, 0.1, 5)) : money(scaled.currency, 0n);
  return stolen.units > scaled.units ? stolen : scaled;
}

const cashText = (sim: Sim, m: Money) => formatMoney(m, { date: sim.state.day });

function applyCase(sim: Sim, spec: Extract<BridgeSpec, { kind: 'case' }>, r: MinigameResult): string {
  const s = sim.state;
  const c = caseById(sim, spec.caseId)!;
  applyReputation(sim, r.reputationDelta ?? (r.score - 0.5) * 0.4);
  if (spec.mode === 'investigate') {
    const solved = (r.metrics.caseOpened ?? r.metrics.success ?? (r.score >= 0.34 ? 1 : 0)) > 0 || r.score >= 0.6;
    if (!solved) {
      if (c.status === 'unsolved') setCaseStatus(sim, c.caseId, 'investigating');
      return 'The trail goes cold for now. The file stays open on your desk.';
    }
    const clue = r.incidents.find((x) => !c.forensicClues.includes(x) && x !== 'busted');
    if (clue) c.forensicClues.push(clue.replace(/_/g, ' '));
    if (c.status === 'unsolved') {
      setCaseStatus(sim, c.caseId, 'investigating');
      return 'The pieces start to fit. You have a suspect, and the suspect does not yet know it.';
    }
    setCaseStatus(sim, c.caseId, 'charged');
    for (const id of c.perpetratorIds) {
      const npc = s.npcs[id];
      if (npc) npc.grudge = clamp((npc.grudge ?? 0) + 2, 0, 10);
    }
    log(sim, { kind: 'milestone', title: 'Charges brought', text: `The ${c.crimeType.replace(/_/g, ' ')} file goes to the prosecutors with a name on it.`, significance: 3, eventId: 'case_charged' });
    return 'Warrant, arrest, interview, charge. The file goes upstairs with your name on the front of it.';
  }
  if (spec.mode === 'prosecution') {
    const v = verdictOf(r, r.score >= 0.5 ? 'convicted' : 'acquitted');
    if (v === 'convicted') {
      const years = Math.max(1, Math.round(2 * clamp(r.sentenceMultiplier ?? 1, 0.25, 5)));
      setCaseStatus(sim, c.caseId, 'convicted', { sentenceYears: years, recordIds: [`record_${c.caseId}`] });
      for (const id of c.perpetratorIds) {
        const npc = s.npcs[id];
        if (npc) npc.grudge = clamp((npc.grudge ?? 0) + 3, 0, 10);
      }
      return `Guilty. The judge passes a sentence of ${years} year${years === 1 ? '' : 's'}, and somebody in the public gallery looks at you for a long time.`;
    }
    if (v === 'settled') {
      setCaseStatus(sim, c.caseId, 'settled', { sentenceYears: 0 });
      return 'The defence offers a plea to a lesser charge and you take it. Not the headline you wanted, but a result.';
    }
    setCaseStatus(sim, c.caseId, 'acquitted');
    return 'Not guilty. The defendant walks out past you without a glance.';
  }
  if (spec.mode === 'civil') {
    const v = verdictOf(r, r.score >= 0.5 ? 'acquitted' : 'settled');
    if (v === 'acquitted') {
      setCaseStatus(sim, c.caseId, 'acquitted');
      return 'The tribunal finds the case not made out. Your lawyers send a bill that suggests they think otherwise.';
    }
    const amount = fine(sim, c, v === 'settled' ? 8 : 20, v === 'settled' ? (r.payoutMultiplier ?? 1) : (r.sentenceMultiplier ?? 1));
    pay(sim, multiply(amount, -1));
    if (v === 'settled') {
      setCaseStatus(sim, c.caseId, 'settled');
      c.settlement = amount;
      letter(sim, financialRegulator(sim), 'Settlement', `You agreed to pay ${cashText(sim, amount)} without admitting liability.`);
      return `You settle for ${cashText(sim, amount)}, neither admitting nor denying anything. Your solicitor calls it a win.`;
    }
    setCaseStatus(sim, c.caseId, 'convicted', { sentenceYears: 0, recordIds: [`record_${c.caseId}`] });
    c.settlement = amount;
    letter(sim, financialRegulator(sim), 'Final notice', `A penalty of ${cashText(sim, amount)} has been imposed, and the finding will be published.`);
    return `The finding goes against you: a penalty of ${cashText(sim, amount)}, and your name in the regulator's final notices.`;
  }
  // Criminal defence from the case file: the same sentencing as the trial card.
  const v = verdictOf(r, r.score >= 0.5 ? 'acquitted' : 'convicted');
  s.player.paths.crime.charge ??= Math.round(s.player.paths.crime.heat);
  return resolveTrialSession(sim, { verdict: v === 'acquitted' ? 'acquitted' : v === 'settled' || v === 'paroled' ? 'settled' : 'convicted', sentenceMultiplier: r.sentenceMultiplier ?? 1 }, c.forensicClues.length > 0 || c.witnessIds.length > 0);
}

function applyMarket(sim: Sim, spec: Extract<BridgeSpec, { kind: 'market' }>, r: MinigameResult): string {
  const s = sim.state;
  const metrics = { ...r.metrics };
  if (spec.target.kind === 'asset') {
    const pnl = marketPortfolioResult(sim, spec.target.id, { score: r.score, metrics });
    return `Market session closed at ${r.grade}: ${pnl.units >= 0n ? 'up' : 'down'} ${cashText(sim, pnl.units >= 0n ? pnl : multiply(pnl, -1))}.`;
  }
  const c = s.business!.companies.find((x) => x.id === spec.target.id)!;
  if (spec.deal === 'trade') {
    marketResult(sim, c.id, { score: r.score, metrics });
    return `Market session closed at ${r.grade}; treasury, valuation and share price repriced.`;
  }
  if (spec.deal === 'board') {
    marketResult(sim, c.id, { score: r.score, metrics });
    for (const x of c.executives) x.loyalty = clamp(Math.round(x.loyalty + (r.score - 0.5) * 20), 0, 100);
    c.staffMorale = clamp(c.staffMorale + (r.score - 0.5) * 10, 0, 100);
    log(sim, { kind: 'milestone', title: `${c.name}: board meeting`, text: r.score >= 0.5 ? 'The board backs your plan.' : 'The board pushes back, and minutes it.', significance: 2, eventId: 'business_board' });
    return r.score >= 0.5 ? 'The board backs the plan, and the directors leave the room more loyal than they came in.' : 'The board pushes back. The minutes record your plan as "noted", which everyone knows means "no".';
  }
  // IPO roadshow: a weak book means the listing is pulled; a strong one prices high and sells more.
  if (r.score < 0.35) {
    c.auditHeat = clamp(c.auditHeat + 4, 0, 100);
    c.reputation = clamp(c.reputation - 4, 0, 100);
    log(sim, { kind: 'milestone', title: `${c.name}: listing pulled`, text: 'The book never covered, and the IPO was postponed.', significance: 3, eventId: 'business_ipo_pulled' });
    return 'The book never covers. The banks advise you to "postpone", and the financial pages enjoy the word.';
  }
  const sold = Math.round(10 + r.score * 20);
  ipo(sim, c.id, sold);
  const factor = 0.8 + r.score * 0.4;
  c.valuation = multiply(c.valuation, factor);
  c.sharePrice = money(c.sharePrice.currency, multiply(c.sharePrice, factor).units || 1n);
  for (const p of s.business!.positions) if (p.companyId === c.id) p.currentValue = multiply(c.sharePrice, p.shares);
  return `${c.name} floats as ${c.ticker}: ${sold}% sold, priced ${factor >= 1 ? 'above' : 'below'} the range.`;
}

function applyBuyout(sim: Sim, spec: Extract<BridgeSpec, { kind: 'buyout' }>, r: MinigameResult): string {
  const s = sim.state;
  if (r.score < 0.25) return 'The seller will not move on price, and you walk away. There will be other businesses.';
  const before = s.player.money;
  const c = buyoutListing(sim, spec.listingId as (typeof BUYOUT_BOARD)[number]['id']);
  const paid = money(before.currency, before.units - s.player.money.units);
  const discount = clamp((r.score - 0.5) * 0.3, -0.05, 0.15);
  const adjustment = multiply(paid, discount);
  if (adjustment.units > 0n) s.player.money = add(s.player.money, adjustment);
  else if (adjustment.units < 0n && s.player.money.units >= -adjustment.units) s.player.money = add(s.player.money, adjustment);
  c.staffMorale = clamp(c.staffMorale + (r.score - 0.5) * 20, 0, 100);
  return adjustment.units > 0n ? `Deal done, and ${cashText(sim, adjustment)} knocked off the asking price.` : adjustment.units < 0n ? 'Deal done, though the seller squeezed a little more out of you at the end.' : 'Deal done at the asking price.';
}

function applyVenture(sim: Sim, spec: Extract<BridgeSpec, { kind: 'venture' }>, r: MinigameResult): string {
  if (r.score < 0.25) return 'The founders take money from someone else. Your term sheet goes in a drawer.';
  const stake = Math.round(2 + r.score * 8);
  investPrivateVenture(sim, spec.listingId as (typeof VENTURE_BOARD)[number]['id'], stake);
  return `You come away with ${stake}% of the company and a seat at the quarterly update.`;
}

function applyCard(sim: Sim, spec: Extract<BridgeSpec, { kind: 'card' }>, r: MinigameResult): string {
  const s = sim.state;
  const f = s.player.paths.fame;
  if (spec.eventId === 'path_trial') {
    applyReputation(sim, r.reputationDelta ?? 0);
    const v = verdictOf(r, r.score >= 0.52 ? 'acquitted' : 'convicted');
    const linked = openCases(sim).find((item) => item.perpetratorIds.includes(s.player.id));
    const evidence = Boolean(linked && (linked.forensicClues.length > 0 || linked.witnessIds.length > 0));
    return resolveTrialSession(sim, { verdict: v === 'acquitted' ? 'acquitted' : v === 'settled' || v === 'paroled' ? 'settled' : 'convicted', sentenceMultiplier: r.sentenceMultiplier ?? 1 }, evidence);
  }
  if (spec.eventId === 'path_parole') {
    // The board's own win marker is authoritative. A played session can end with a stale "denied" verdict label (the
    // clock running out after the panel has already come down on your side, for one), and that must never turn a won
    // hearing into a refusal that leaves the player locked up.
    const boardWon = (r.metrics.won ?? 0) > 0 || r.incidents.includes('verdict_won');
    const granted = boardWon || verdictOf(r, r.score >= 0.5 ? 'paroled' : 'denied') === 'paroled';
    const text = resolveParoleSession(sim, granted);
    if (granted) {
      const linked = (s.justiceLedger ?? []).find((c) => playerIsSuspect(sim, c) && c.status === 'convicted');
      if (linked) setCaseStatus(sim, linked.caseId, 'paroled');
    }
    return text;
  }
  const exposed = r.incidents.includes('exposed') || (r.metrics.cleared ?? 1) === 0;
  if (spec.eventId === 'path_scandal') {
    nudge(f, { reputation: Math.round((r.score - 0.5) * 24 + 3 - (exposed ? 8 : 0)), heat: -Math.round(10 + r.score * 25), standing: -Math.round(12 * (1 - r.score)) });
    applyReputation(sim, (r.reputationDelta ?? 0) * 0.5);
    if (exposed) return 'One question too many, one answer too quick. The clip runs on every bulletin, and the apology becomes the story.';
    return r.score >= 0.6 ? 'You take every question and give nothing away you did not mean to. By the weekend the story has run out of road.' : 'You get through it. It is not quite enough for your critics and slightly too much for your friends.';
  }
  // path_paparazzi
  nudge(f, { heat: -Math.round(r.score * 6), reputation: exposed ? -4 : r.score >= 0.5 ? 2 : -1 });
  f.clout = clamp((f.clout ?? 0) + 2, 0, 100);
  return exposed ? 'Somebody gets the shot they wanted: you, mid-sentence, looking like the headline. Page three.' : r.score >= 0.5 ? 'A smile, a line for the cameras, into the car. Tomorrow you look like someone with nothing to hide.' : 'You get past them, just. The picture is unflattering but nobody will remember it by Thursday.';
}

function applyDebate(sim: Sim, r: MinigameResult): string {
  const camp = sim.state.politics!.campaign!;
  camp.debated = sim.state.day;
  const walkout = r.incidents.includes('walkout') || (r.metrics.finale ?? 1) === 0;
  const delta = (r.score - 0.5) * 16 - (walkout ? 6 : 0);
  camp.support = clamp(camp.support + delta, 0, 95);
  if (camp.media !== undefined) camp.media = clamp(camp.media + Math.round(delta), 0, 100);
  log(sim, { kind: 'milestone', title: 'The debate', text: delta >= 0 ? `A good night on the platform in ${camp.district}.` : `A bad night on the platform in ${camp.district}.`, significance: 3, eventId: 'politics_debate' });
  return walkout ? 'You lose the thread, then the room. The clip of you looking for your notes is played for days.' : delta >= 4 ? 'You land the line of the night and the polls move. Your opponent spends the next week explaining.' : delta >= 0 ? 'A steady night. Nobody remembers a word, which in a debate is not the worst outcome.' : 'Your opponent has the better night, and the local paper says so.';
}

function applyLobby(sim: Sim, spec: Extract<BridgeSpec, { kind: 'lobby' }>, r: MinigameResult): string {
  const b = sim.state.politics!.bills.find((x) => x.id === spec.billId)!;
  const exposed = r.incidents.includes('exposed') || (r.metrics.cleared ?? 1) === 0;
  b.lobby.push('backroom');
  b.approval = clamp(b.approval + Math.round((r.score - 0.5) * 30) - (exposed ? 10 : 0), 0, 95);
  b.discipline = clamp(b.discipline + Math.round(r.score * 15), 0, 100);
  if (exposed) applyReputation(sim, -0.3);
  return exposed ? 'Word gets out about what was promised in which corridor. Two waverers go public against you.' : r.score >= 0.6 ? 'Drinks, a quiet word, a favour noted in someone else’s book. The whips count the numbers again and look pleased.' : 'A few minds changed, a few not. The count is about where it was.';
}

/** Apply a validated session result to the world. Returns the outcome text. */
export function applyBridgeResult(sim: Sim, spec: BridgeSpec, result: MinigameResult): string {
  let text: string;
  switch (spec.kind) {
    case 'case':
      text = applyCase(sim, spec, result);
      break;
    case 'market':
      text = applyMarket(sim, spec, result);
      break;
    case 'buyout':
      text = applyBuyout(sim, spec, result);
      break;
    case 'venture':
      text = applyVenture(sim, spec, result);
      break;
    case 'card':
      text = applyCard(sim, spec, result);
      break;
    case 'debate':
      text = applyDebate(sim, result);
      break;
    case 'lobby':
      text = applyLobby(sim, spec, result);
      break;
  }
  const score = clamp(result.score, 0, 1);
  recordSession(sim, { kind: 'path', ref: `bridge_${spec.kind}`, label: bridgeLabel(spec), archetype: result.archetype, score, grade: gradeForScore(score), played: !result.autoResolved, completed: result.completed });
  return text;
}

/** Answer a card through a played or auto-resolved session: the card gets its outcome like an ordinary choice. */
export function resolveCardWithSession(sim: Sim, card: Card, spec: Extract<BridgeSpec, { kind: 'card' }>, result: MinigameResult): string {
  const text = applyBridgeResult(sim, spec, result);
  card.outcome = { choiceId: spec.choiceId, text };
  return text;
}
