/**
 * Deep crime (DECISIONS.md #70): operation types, crew, bribed contacts, front businesses, lawyers and pleas,
 * and prison life. Builds on the crime path in paths.ts. Its actions are listed alongside the original ones.
 *
 *  - Operations: shoplifting → fencing → dealing → burglary → car theft → fraud / scams → armed robbery → heist →
 *    protection → smuggling → syndicate. Each unlocks by rank, skills, crew roles or contacts, and has its own odds,
 *    take, heat and danger. Each is playable as a minigame session (sessions.ts) and auto-resolves otherwise.
 *  - Crew (driver, muscle, fixer, lookout, hacker) are real NPCs with loyalty. Disloyal crew talk after an arrest.
 *    You can go solo for bigger shares, or move to another crew.
 *  - Bribed contacts: police (arrests less likely, heat cools faster), court (shorter sentences), customs (smuggling).
 *  - Front businesses make laundering cleaner and bring a little legitimate income; a hot front can be raided.
 *  - Arrest is now two steps: choose a lawyer (duty / good / top), then plead, deal, fight or lean on a witness.
 *    In prison: keep your head down, join a faction, study, appeal; parole is heard halfway through.
 * Pure: no DOM or React. Rolls use the `events` stream, people come from the `npc` stream.
 */
import { addYears, ymdFromDay, yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { add, multiply, money, sub, zero } from '../engine/money';
import { birthDayForAge, clamp, createNpc, playerAge, write, type Sim } from '../engine/sim';
import { openCases, recordCrimeCase } from '../engine/justiceLedger';
import { evidenceFromClues, fileIncident, incidentKindForCrime, modelMugging } from '../systems/investigation';
import { applyCrimeShock, type CrimeShockKind } from '../systems/economy';
import type { AttributeId } from '../engine/attributes';
import type { Card } from '../engine/state';
import { leavePath, nudge } from './effects';
import { offenceName } from '../systems/youthJustice';
import { besideYou, evidenceAgainst, policeCar, triedAsYouth, youthCourt } from '../systems/localJustice';
import { afterOperation, crewRecruit, placeFor, streetNeeds } from './street';
import { addToStash, awe, card, cash, crimeHeat, heatOf, imprison, letter, paths, pay, progress, roll, skill, yieldOf, type ActionDef, type PathPerformance } from './paths';
import type { ContactKind, CrewMember, CrewRole, PathState } from './types';
import {
  CORRUPTION_OFFERS,
  CRIME_TIERS,
  ENDGAME_OPTIONS,
  FACTIONS,
  PREP_BEATS,
  SUPPLY_ROUTES,
  clearPrep,
  corruptionOffers,
  crimeTier,
  delegationCapacity,
  endgameOptions,
  ensureScale,
  factionDiplomacy,
  doctrineOf,
  factionsOf,
  heatStage,
  launderingRate,
  localBribeAvailable,
  opsecOf,
  poachOdds,
  rivalName,
  prepBonus,
  prepLevel,
  taskforceForms,
  taskforceRisk,
  type DoctrineId,
  type EndgameId,
  type PrepBeat,
  type SupplyRoute,
} from './crimeScale';
import { byRegion, type Region } from '../world/countries';

const MAX_CREW = 5;
const MAX_FRONTS = 3;
const CONTACT_YEARS = 2;

const ROLE_LABEL: Record<CrewRole, string> = { driver: 'driver', muscle: 'muscle', fixer: 'fixer', lookout: 'lookout', hacker: 'hacker' };

export const crewOf = (c: PathState): CrewMember[] => (c.solo ? [] : (c.crew ?? []));
const hasRole = (c: PathState, role: CrewRole) => crewOf(c).some((m) => m.role === role);
const hasContact = (sim: Sim, kind: ContactKind) => (paths(sim).crime.contacts ?? []).some((k) => k.kind === kind && k.until > sim.state.day);

/** Arrests are less likely with a police contact on the payroll (paths.ts tickCrime). */
export function arrestShield(sim: Sim): number {
  return hasContact(sim, 'police') ? 0.5 : 1;
}

// ---------------------------------------------------------------------------------------------------------------------
// Operations

interface OpDef {
  id: string;
  label: (sim: Sim) => string;
  hint: string;
  rank: number;
  /** Requirement beyond rank (crew, contacts, skill); returns why not. */
  needs?: (sim: Sim, c: PathState) => string | undefined;
  odds: number;
  /** Take as a range of weeks of average earnings. */
  take: [number, number];
  heat: number;
  standing: number;
  /** Chance of someone (maybe you) getting hurt. */
  danger?: number;
  attrs: AttributeId[];
}

export const OPERATIONS: readonly OpDef[] = [
  { id: 'shoplift', label: () => 'Shoplifting', hint: 'Department stores, quick hands, a big coat.', rank: 0, odds: 0.8, take: [0.15, 0.5], heat: 3, standing: 8, attrs: ['coordination', 'courage'] },
  { id: 'mugging', label: () => 'Mugging', hint: 'A late walk home, a wallet or a phone, and a few seconds that ruin someone’s week.', rank: 0, odds: 0.82, take: [0.15, 0.45], heat: 4, standing: 8, danger: 0.03, attrs: ['courage', 'coordination'] },
  { id: 'fence', label: () => 'Fence stolen goods', hint: 'Buy hot, sell warm. Needs a stash to work with.', rank: 0, needs: (_s, c) => ((c.stash?.units ?? 0n) > 0n ? undefined : 'Nothing to fence yet.'), odds: 0.82, take: [0.3, 0.9], heat: 4, standing: 10, attrs: ['charisma', 'networking'] },
  { id: 'deal', label: () => 'Deal on the street', hint: 'Small bags, regular customers, a corner that is yours until it isn’t.', rank: 1, odds: 0.75, take: [0.6, 1.6], heat: 9, standing: 14, danger: 0.04, attrs: ['networking', 'courage'] },
  { id: 'burglary', label: () => 'Burglary', hint: 'Empty houses, open windows, a van round the back.', rank: 1, odds: 0.7, take: [0.8, 2.2], heat: 11, standing: 15, attrs: ['coordination', 'analytical'] },
  { id: 'car_theft', label: () => 'Steal cars to order', hint: 'Needs a driver in the crew, or quick hands of your own.', rank: 1, needs: (sim, c) => (hasRole(c, 'driver') || sim.state.player.attributes.coordination >= 13 ? undefined : 'Needs a driver, or better coordination.'), odds: 0.7, take: [1, 2.6], heat: 11, standing: 15, attrs: ['coordination', 'courage'] },
  { id: 'fraud', label: (sim) => (yearOfDay(sim.state.day) >= 1995 ? 'Run an online scam' : 'Cheque and card fraud'), hint: 'Paper, patience and other people’s trust. Needs a head for detail or a fixer.', rank: 2, needs: (sim, c) => (hasRole(c, 'fixer') || hasRole(c, 'hacker') || sim.state.player.attributes.analytical >= 12 ? undefined : 'Needs a fixer, or a sharper head for figures.'), odds: 0.72, take: [2, 6], heat: 8, standing: 18, attrs: ['analytical', 'manipulation'] },
  { id: 'armed_robbery', label: () => 'Armed robbery', hint: 'A bank, a post office, a security van. Needs muscle and a driver. People get hurt.', rank: 3, needs: (_s, c) => (hasRole(c, 'muscle') && hasRole(c, 'driver') ? undefined : 'Needs muscle and a driver in the crew.'), odds: 0.62, take: [4, 10], heat: 26, standing: 24, danger: 0.12, attrs: ['courage', 'stressTolerance'] },
  { id: 'heist', label: () => 'Plan a heist', hint: 'Months of planning for one night. Needs three in the crew, one of them a fixer.', rank: 3, needs: (_s, c) => (crewOf(c).length >= 3 && hasRole(c, 'fixer') ? undefined : 'Needs a crew of three, including a fixer.'), odds: 0.58, take: [8, 25], heat: 30, standing: 30, danger: 0.06, attrs: ['analytical', 'assertiveness', 'coordination'] },
  { id: 'protection', label: () => 'Run a protection racket', hint: 'Shops pay so nothing happens to their windows. Steady money for a year. Needs muscle.', rank: 3, needs: (_s, c) => (hasRole(c, 'muscle') ? undefined : 'Needs muscle in the crew.'), odds: 0.7, take: [2, 5], heat: 16, standing: 20, danger: 0.05, attrs: ['assertiveness', 'manipulation'] },
  { id: 'smuggling', label: () => 'Smuggle through the docks', hint: 'Containers, lorries, a customs officer looking the other way. Needs a customs or port contact.', rank: 4, needs: (sim) => (hasContact(sim, 'customs') || hasContact(sim, 'port') ? undefined : 'Needs a customs or port contact on the payroll.'), odds: 0.66, take: [10, 30], heat: 18, standing: 26, attrs: ['networking', 'analytical'] },
  { id: 'supply_line', label: (sim) => (yearOfDay(sim.state.day) >= 2008 ? 'Run a line out of town' : 'Supply the next town'), hint: 'The phone rings somewhere smaller than here. Somebody younger than you gets on the train. You will tell yourself they offered.', rank: 2, needs: (sim) => streetNeeds(sim, 'supply_line'), odds: 0.7, take: [2.5, 6], heat: 17, standing: 20, danger: 0.03, attrs: ['networking', 'assertiveness'] },
  { id: 'syndicate', label: () => 'Syndicate business', hint: 'Other people’s crews, your percentage. The work of a boss.', rank: 5, odds: 0.7, take: [20, 60], heat: 20, standing: 20, attrs: ['assertiveness', 'networking', 'manipulation'] },
];

const OP_SHOCKS: Readonly<Partial<Record<string, CrimeShockKind>>> = {
  fraud: 'fraud',
  armed_robbery: 'robbery',
  heist: 'heist',
  protection: 'protection',
  smuggling: 'smuggling',
  syndicate: 'syndicate',
};

function operationOdds(sim: Sim, op: OpDef, done: number): number {
  const c = paths(sim).crime;
  const crewBonus = crewOf(c).length * 0.02 + (hasRole(c, 'lookout') ? 0.04 : 0);
  const degreeBonus = op.id === 'fraud' && sim.state.player.education.level >= 3 ? 0.08 : 0;
  return op.odds + skill(sim, op.attrs) * 0.2 + degreeBonus + Math.min(0.1, done * 0.01) + crewBonus - c.heat / 300 - (c.solo && op.rank >= 3 ? 0.1 : 0);
}

/** What a job risks, for the crime page to put into words. */
export function operationRisk(sim: Sim, actionId: string): { heat: number; odds: number; danger?: number } | undefined {
  const op = OPERATIONS.find((o) => `crime_op_${o.id}` === actionId);
  return op && { heat: op.heat, odds: operationOdds(sim, op, paths(sim).crime.expertise?.[op.id] ?? 0), danger: op.danger };
}

/** An outsider's way in is paper, not corners: fraud opens to them a rung earlier. */
const opRank = (sim: Sim, op: OpDef): number => (op.id === 'fraud' && sim.state.streets?.route === 'outsider' ? 1 : op.rank);

function runOperation(sim: Sim, op: OpDef, perf?: PathPerformance): Card[] {
  const c = paths(sim).crime;
  c.operations++;
  const done = ((c.expertise ??= {})[op.id] = (c.expertise[op.id] ?? 0) + 1);
  const odds = operationOdds(sim, op, done);
  const name = op.label(sim);
  const place = placeFor(sim, op.id);
  if (op.danger && sim.rng.events.chance(op.danger)) {
    const p = sim.state.player;
    p.health = clamp(p.health - 12, 0, 100);
    log(sim, { kind: 'system', title: 'Hurt on a job', text: `${name}: somebody had more fight in them than expected.`, significance: 3, eventId: 'crime_injury' });
  }
  if (roll(sim, odds, perf)) {
    const weeks = op.take[0] + sim.rng.events.next() * (op.take[1] - op.take[0]);
    const take = multiply(awe(sim), weeks * yieldOf(perf) * (c.solo ? 1.3 : 1));
    addToStash(sim, c, take);
    const clueFound = sim.rng.events.chance(0.55);
    const caseFile = recordCrimeCase(sim, { crimeType: op.id, stolenAmount: take.units, perpetratorIds: [sim.state.player.id, ...crewOf(c).map((m) => m.npcId)], forensicClues: clueFound ? ['trace evidence', `${sim.state.city}_scene`] : [], witnessIds: [] });
    if (op.id === 'mugging') {
      modelMugging(sim, {
        offenderIds: caseFile.perpetratorIds,
        summary: `A robbery reported near ${place.label}: a wallet${yearOfDay(sim.state.day) >= 1995 ? ' and phone' : ''} taken on the street.`,
      });
    } else {
      const evidence = evidenceFromClues(caseFile.forensicClues, caseFile.witnessIds);
      if (op.id === 'fraud') evidence.push({ kind: 'financial', strength: 50, heldBy: 'police', note: 'A money trail through accounts the scheme did not explain.' });
      fileIncident(
        sim,
        {
          kind: incidentKindForCrime(op.id),
          place: { where: sim.state.city, neighbourhood: place.district, country: sim.state.country },
          offenderIds: caseFile.perpetratorIds,
          evidence,
          severity: op.rank >= 3 ? 4 : 2,
          summary: `${name}, ${place.label}: reported to police.`,
          jurisdiction: 'police',
        },
        { actionId: 'crime_operation' },
      );
    }
    c.successes++;
    const street = afterOperation(sim, op.id, place, true);
    nudge(c, { standing: progress(c, op.standing), heat: crimeHeat(sim, op.heat, perf) });
    const shockKind = OP_SHOCKS[op.id];
    if (shockKind) applyCrimeShock(sim, shockKind, { actor: { type: 'player' }, origin: 'player_choice', label: name });
    if (op.id === 'protection') c.racket = { weekly: multiply(awe(sim), 0.3 + c.rank * 0.1), until: addYears(sim.state.day, 1) };
    for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty + 3, 0, 100);
    return [card(sim, 'path_crime', name, `${place.label.charAt(0).toUpperCase()}${place.label.slice(1)}. It comes off. Your end is ${cash(sim, take)}, in the stash until it can be cleaned.${op.id === 'protection' ? ' The shops on the parade will be paying every week from now on.' : ''}${street}`, { significance: op.rank >= 3 ? 4 : 2 })];
  }
  c.setbacks++;
  afterOperation(sim, op.id, place, false);
  // Somebody saw a face: that is a case, and now there is something to charge on.
  if (sim.rng.events.chance(0.6)) {
    const seen = recordCrimeCase(sim, { crimeType: op.id, perpetratorIds: [sim.state.player.id], forensicClues: ['a statement with a description in it'], witnessIds: [] });
    fileIncident(sim, { kind: incidentKindForCrime(op.id), place: { where: sim.state.city, neighbourhood: place.district, country: sim.state.country }, offenderIds: [sim.state.player.id], evidence: evidenceFromClues(seen.forensicClues), severity: op.rank >= 3 ? 4 : 2, summary: `${name}, ${place.label}: attempted, and seen.`, jurisdiction: 'police' }, { actionId: op.id === 'mugging' ? 'modelled_mugging' : 'crime_operation' });
  }
  nudge(c, { standing: -Math.round(op.standing / 3), heat: crimeHeat(sim, op.heat * 1.8, perf) });
  for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty - 5, 0, 100);
  return [card(sim, 'path_crime', `${name}: it went wrong`, `${place.label.charAt(0).toUpperCase()}${place.label.slice(1)}. Someone was early, someone was late, and someone saw your face. You get away with nothing but a description.`, { significance: op.rank >= 3 ? 4 : 2 })];
}

// ---------------------------------------------------------------------------------------------------------------------
// Crew, contacts, fronts

function recruitRole(sim: Sim, c: PathState): CrewRole {
  const order: CrewRole[] = ['driver', 'muscle', 'lookout', 'fixer', ...(yearOfDay(sim.state.day) >= 1990 ? (['hacker'] as CrewRole[]) : [])];
  return order.find((r) => !hasRole(c, r)) ?? sim.rng.events.pick(order);
}

function contactToBuy(sim: Sim): ContactKind {
  if (!hasContact(sim, 'police')) return 'police';
  if (!hasContact(sim, 'court')) return 'court';
  return 'customs';
}

const CONTACT_LABEL: Record<ContactKind, (region: Region) => string> = {
  police: (r) => (byRegion(r, { uk: 'a detective sergeant', us: 'a precinct detective', de: 'a Kripo detective' })),
  court: (r) => (byRegion(r, { uk: 'a clerk at the Crown Court', us: 'a court clerk', de: 'a clerk at the Moabit criminal court' })),
  customs: (r) => (byRegion(r, { uk: 'a customs officer at Tilbury', us: 'a customs inspector at Port Newark', de: 'a customs officer at the airport' })),
  port: (r) => (byRegion(r, { uk: 'a port official at the docks', us: 'a port authority official', de: 'a freight official at the inland port' })),
  detective: (r) => (byRegion(r, { uk: 'a detective on the taskforce', us: 'a detective working the case', de: 'a detective on the special commission' })),
  politician: (r) => (byRegion(r, { uk: 'a compromised councillor', us: 'a bought city official', de: 'a compromised district councillor' })),
};

const FRONT_KINDS = ['launderette', 'minicab office', 'café', 'scrap yard', 'bar', 'car wash'] as const;

function frontCost(sim: Sim) {
  return multiply(awe(sim), 20);
}

/** The Crime tab's top strip: tier, heat stage, cash split, headcount and the scale block. */
export function crimeStatus(sim: Sim) {
  const c = paths(sim).crime;
  const tier = crimeTier(c);
  const stage = heatStage(c);
  return {
    tier,
    stage,
    heat: c.heat,
    taskforce: Boolean(c.crimeScale?.taskforce),
    rank: c.rank,
    headcount: crewOf(c).length,
    lieutenants: c.crimeScale?.lieutenants ?? 0,
    squads: c.crimeScale?.squads ?? 0,
    capacity: delegationCapacity(c),
    doctrine: doctrineOf(c),
    turf: c.crimeScale?.turf ?? 0,
    dirty: c.stash ?? zero(sim.state.player.money.currency),
    clean: sim.state.player.money,
    laundering: launderingRate(c),
    factions: factionsOf(c, sim.state.day),
    opsec: opsecOf(c),
    prep: prepLevel(c),
    prepBonus: prepBonus(c),
    raidRisk: taskforceRisk(c),
    safehouses: c.crimeScale?.safehouses ?? 0,
    supply: c.crimeScale?.supply ?? { route: 'local' as SupplyRoute, quality: 70 },
    pendingScore: c.pendingScore,
  };
}

/** Odds of a big score coming off, prep included. Shown on the card and used by the action. */
export function bigScoreOdds(sim: Sim): number {
  const c = paths(sim).crime;
  const odds = 0.4 + c.rank * 0.05 + prepBonus(c) + skill(sim, ['analytical', 'coordination', 'assertiveness']) * 0.15 + crewOf(c).length * 0.02 - c.heat / 400;
  return Math.max(0.05, Math.min(0.95, odds));
}

export function bigScoreTake(sim: Sim): ReturnType<typeof multiply> {
  const c = paths(sim).crime;
  return multiply(awe(sim), 6 + c.rank * 4 + prepLevel(c) * 2);
}

/** The mid-score call: the job is going well, and how you finish it decides the money and the heat. */
export function bigScoreCard(sim: Sim): Card {
  const c = paths(sim).crime;
  const tier = crimeTier(c);
  const take = bigScoreTake(sim);
  c.pendingScore = { opId: 'big_score', take, heat: 12 + c.rank * 3 };
  return {
    ...card(sim, 'path_score_call', `Inside the ${tier.label.toLowerCase()} score`, write(sim, `It is going well. The take on the table is about ${cash(sim, take)}, and the clock is running. How do you finish it?`), { significance: 4, interrupt: 'danger' }),
    choices: [
      { id: 'quiet', label: 'Go quiet', hint: 'Leave with less and leave nothing behind. Lowest heat.' },
      { id: 'push', label: 'Push for the extra', hint: 'About a third more money. More heat, and it can still turn.' },
      { id: 'back_mate', label: 'Back your mate', hint: 'Get everyone out safely. The crew will remember it.' },
      { id: 'bolt', label: 'Bolt early', hint: 'Half the take, almost no heat.' },
    ],
  };
}

/** Applies the mid-score call. Called by paths.ts when the player answers the card. */
export function resolveScoreCall(sim: Sim, choiceId: string): string {
  const c = paths(sim).crime;
  const pending = c.pendingScore;
  c.pendingScore = undefined;
  if (!pending) return 'The moment passes. Whatever was on the table is gone.';
  const base = pending.take;
  let take = base;
  let heat = pending.heat;
  let text: string;
  switch (choiceId) {
    case 'quiet':
      take = multiply(base, 0.85);
      heat = Math.round(pending.heat * 0.5);
      text = 'You take the safe cut, wipe the surfaces and walk out with your hands in your pockets. Nobody follows you.';
      break;
    case 'push': {
      const extra = roll(sim, 0.55 + skill(sim, ['courage', 'coordination']) * 0.2);
      take = multiply(base, extra ? 1.35 : 0.9);
      heat = Math.round(pending.heat * 1.5);
      text = extra
        ? 'You go back for the rest. It is heavier than you planned and worth it: the extra is in the bag before the first alarm.'
        : 'You go back for the rest, and a door that should have been open is not. You get out with less than you had, and a camera has a good look at your coat.';
      break;
    }
    case 'back_mate':
      take = multiply(base, 0.8);
      heat = Math.round(pending.heat * 0.7);
      for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty + 10, 0, 100);
      text = 'You go back for the one who is not moving. Everyone gets out, and everyone knows who came back.';
      break;
    case 'bolt':
    default:
      take = multiply(base, 0.5);
      heat = Math.round(pending.heat * 0.25);
      text = 'You take what is already in your hands and go. Behind you, somebody shouts your name once.';
      break;
  }
  addToStash(sim, c, take);
  nudge(c, { heat: crimeHeat(sim, heat), standing: progress(c, 8 + crimeTier(c).index * 3) });
  clearPrep(c);
  log(sim, { kind: 'system', title: 'A score closed', text: `${cash(sim, take)} in the stash.`, significance: 3, eventId: 'crime_score' });
  applyCrimeShock(sim, 'big_score', { actor: { type: 'player' }, origin: 'player_choice', label: 'A big score' });
  return `${text} ${cash(sim, take)} goes into the stash.`;
}

/** Ending the life: legit, exile, evidence, coup or succession. Real effects on business, fame and career. */
export function crimeEndgame(sim: Sim, id: EndgameId): Card[] {
  const s = sim.state;
  const c = paths(sim).crime;
  const scale = (c.crimeScale ??= {
    doctrine: 'balanced', lieutenants: 0, squads: 0, turf: 20, safehouses: 0,
    opsec: { burners: 0, encryption: 0, sweeps: 0 }, supply: { route: 'local', quality: 70 }, factions: {},
  });
  scale.endgame = id;
  (scale.legacy ??= []).push(ENDGAME_OPTIONS.find((o) => o.id === id)?.label ?? id);
  const tag = (flag: string) => { if (!s.player.flags.includes(flag)) s.player.flags.push(flag); };
  if (id === 'legit') {
    c.crew = [];
    c.solo = true;
    c.heat = 0;
    c.stash = zero(s.player.money.currency);
    leavePath(sim, 'crime');
    tag('went_legit');
    s.player.happiness = clamp(s.player.happiness + 6, 0, 100);
    log(sim, { kind: 'milestone', title: 'Out of the life', text: 'The fronts stay open, the books stay clean and the phone stops ringing at night.', significance: 5, eventId: 'crime_legit' });
    return [card(sim, 'path_crime', 'Daylight', 'You sell what cannot be explained, keep what can, and let the firm become a firm. For a while you still check the mirrors.', { significance: 5 })];
  }
  if (id === 'exile') {
    c.crew = [];
    c.fronts = [];
    c.contacts = [];
    c.heat = 0;
    c.crimeScale!.turf = 0;
    leavePath(sim, 'crime');
    tag('exiled');
    log(sim, { kind: 'milestone', title: 'Gone abroad', text: 'A one-way ticket, a rented flat and a name nobody there can pronounce.', significance: 5, eventId: 'crime_exile' });
    return [card(sim, 'path_crime', 'The other side of the water', 'The crew are a story you tell in a bar where nobody knows the ending. The money is real; the rest is behind you.', { significance: 5 })];
  }
  if (id === 'evidence') {
    c.crew = [];
    c.heat = 10;
    c.convictions = 0;
    c.prison = undefined;
    c.busy = undefined;
    c.busyUntil = undefined;
    for (const f of factionsOf(c)) scale.factions[f.id] = -100;
    leavePath(sim, 'crime');
    tag('informer');
    s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) - 12, 0, 100);
    log(sim, { kind: 'milestone', title: 'State’s evidence', text: 'You give them the names, the routes and the dates. The file closes. The street does not forget.', significance: 5, eventId: 'crime_evidence' });
    return [card(sim, 'path_crime', 'A statement', 'You sit in a room with a solicitor and a detective and talk for six hours. Somewhere across the city, doors are already opening.', { significance: 5, interrupt: 'danger' })];
  }
  if (id === 'coup') {
    const loyal = (c.crew ?? []).filter((m) => m.loyalty >= 55).length;
    c.operations++;
    if (loyal === 0 || !roll(sim, 0.25 + loyal * 0.08)) {
      c.crew = [];
      c.crimeScale!.turf = Math.max(0, (c.crimeScale!.turf ?? 20) - 20);
      c.crimeScale!.lieutenants = 0;
      nudge(c, { heat: 18, standing: -20 });
      log(sim, { kind: 'system', title: 'The coup fails', text: 'The inner circle chooses the firm over you.', significance: 4, eventId: 'crime_coup_failed' });
      return [card(sim, 'path_crime', 'A short meeting', 'Two lieutenants, one door, and a decision you were not invited to. You leave with your life and not much else.', { significance: 4, interrupt: 'danger' })];
    }
    const payout = multiply(c.stash ?? zero(s.player.money.currency), 0.5);
    addToStash(sim, c, multiply(payout, -1));
    pay(sim, payout);
    c.crew = [];
    c.crimeScale!.lieutenants = 0;
    c.crimeScale!.squads = 0;
    leavePath(sim, 'crime');
    log(sim, { kind: 'milestone', title: 'Handed over', text: 'You name the next boss, take your share and watch the machine run without you.', significance: 5, eventId: 'crime_coup' });
    return [card(sim, 'path_crime', 'The handover', `You take ${cash(sim, payout)} and the title goes to someone who has earned it. The firm keeps working; you stop being the one it works for.`, { significance: 5 })];
  }
  // Succession: retire at the top and leave the machine to someone younger.
  c.crew = [];
  c.crimeScale!.lieutenants = 0;
  leavePath(sim, 'crime');
  s.player.retired = true;
  tag('crime_successor');
  s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) + 5, 0, 100);
  log(sim, { kind: 'milestone', title: 'A successor named', text: 'The firm has a new face and you have a chair by a window.', significance: 5, eventId: 'crime_succession' });
  return [card(sim, 'path_crime', 'The long view', 'You name a successor, keep a cut and spend the first quiet week of your adult life doing nothing at all.', { significance: 5 })];
}

/** Is a real crew behind this rival slot? (True for saves that have not named theirs yet.) */
const bound = (sim: Sim, id: string): boolean => { const r = paths(sim).crime.crimeScale?.rivals; return !r || Boolean(r[id]); };

export function crimeDeepActions(): ActionDef[] {
  const active = (sim: Sim) => paths(sim).crime.active;
  const ops: ActionDef[] = OPERATIONS.map((op) => ({
    id: `crime_op_${op.id}`,
    path: 'crime',
    group: 'Jobs',
    label: op.label,
    hint: op.hint,
    show: (sim: Sim) => active(sim) && paths(sim).crime.rank >= Math.max(0, opRank(sim, op) - 1),
    blocker: (sim: Sim) => (paths(sim).crime.rank < opRank(sim, op) ? `Needs standing as ${op.rank >= 4 ? 'a lieutenant' : op.rank >= 3 ? 'a fixer' : 'a regular'} first.` : op.needs?.(sim, paths(sim).crime)),
    run: (sim: Sim, perf?: PathPerformance) => runOperation(sim, op, perf),
  }));
  const people: ActionDef[] = [
    {
      id: 'crime_recruit',
      path: 'crime',
      group: 'Crew and contacts',
      free: true,
      label: () => 'Recruit to the crew',
      hint: 'Find someone you need: a driver, muscle, a lookout, a fixer. They want a cut, and loyalty is earned.',
      show: active,
      blocker: (sim) => (paths(sim).crime.solo ? 'You work alone now.' : (paths(sim).crime.crew?.length ?? 0) >= MAX_CREW ? 'The crew is as big as you can trust.' : paths(sim).crime.rank < 1 ? 'Nobody follows someone with no name yet.' : undefined),
      run: (sim) => {
        const c = paths(sim).crime;
        const role = recruitRole(sim, c);
        const rng = sim.rng.npc;
        // Your own people first; strangers only when there is nobody left on the wall.
        const npc = crewRecruit(sim) ?? createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(18, 45)), context: 'other', bond: 'acquaintance', occupation: `crew ${role}`, relationship: 20 });
        (c.crew ??= []).push({ npcId: npc.id, role, loyalty: 50 + Math.round(skill(sim, ['charisma', 'assertiveness']) * 20) });
        log(sim, { kind: 'system', title: 'New face in the crew', text: `${npc.firstName} ${npc.surname} comes in as ${ROLE_LABEL[role]}.`, significance: 2, npcIds: [npc.id], eventId: 'crime_crew' });
        return [card(sim, 'path_crime', 'A new face', `${npc.firstName} ${npc.surname} comes recommended as ${role === 'muscle' ? 'muscle' : `a ${ROLE_LABEL[role]}`}. You buy a drink, ask nothing directly, and shake on it.`, { significance: 2 })];
      },
    },
    {
      id: 'crime_pay_crew',
      path: 'crime',
      group: 'Crew and contacts',
      free: true,
      label: () => 'Pay the crew a bonus',
      hint: 'Money from the stash keeps people loyal. Loyal people do not talk.',
      show: (sim) => active(sim) && crewOf(paths(sim).crime).length > 0,
      blocker: (sim) => ((paths(sim).crime.stash?.units ?? 0n) > 0n ? undefined : 'Nothing in the stash to share.'),
      run: (sim) => {
        const c = paths(sim).crime;
        c.stash = multiply(c.stash!, 0.8);
        for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty + 20, 0, 100);
        nudge(c, { standing: 4 });
        return [card(sim, 'path_crime', 'Looking after your own', 'A fifth of the stash goes round in envelopes. Nobody says thank you. Everybody remembers.', { significance: 2 })];
      },
    },
    {
      id: 'crime_bribe',
      path: 'crime',
      group: 'Crew and contacts',
      free: true,
      label: (sim) => `Put ${CONTACT_LABEL[contactToBuy(sim)](sim.state.region)} on the payroll`,
      hint: 'Police: fewer arrests, heat cools faster. Court: shorter sentences. Customs: opens smuggling. Two years, then it needs renewing.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2,
      blocker: (sim) => {
        if (hasContact(sim, 'police') && hasContact(sim, 'court') && (paths(sim).crime.rank < 4 || hasContact(sim, 'customs'))) return 'Everyone worth paying is paid.';
        if (contactToBuy(sim) === 'police' && !localBribeAvailable(paths(sim).crime)) return 'Too hot for a local arrangement. You need real leverage now.';
        return sim.state.player.money.units >= multiply(awe(sim), 3 * (paths(sim).crime.rank + 1)).units ? undefined : 'Not enough money to make it worth their while.';
      },
      run: (sim, perf) => {
        const s = sim.state;
        const c = paths(sim).crime;
        const kind = contactToBuy(sim);
        const cost = multiply(awe(sim), 3 * (c.rank + 1));
        pay(sim, multiply(cost, -1));
        const rng = sim.rng.npc;
        const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(30, 55)), context: 'other', occupation: kind === 'police' ? 'police officer' : kind === 'court' ? 'court clerk' : 'customs officer' });
        if (!roll(sim, 0.8 + skill(sim, ['manipulation', 'charisma']) * 0.15, perf)) {
          nudge(c, { heat: 20 });
          return [card(sim, 'path_crime', 'The wrong person to ask', `${npc.firstName} ${npc.surname} takes the envelope, counts it, and reports it. ${cash(sim, cost)} gone, and a note on a file with your name on it.`, { significance: 3 })];
        }
        (c.contacts ??= []).push({ kind, npcId: npc.id, until: addYears(s.day, CONTACT_YEARS) });
        return [card(sim, 'path_crime', 'An understanding', `${npc.firstName} ${npc.surname} — ${CONTACT_LABEL[kind](s.region)} — agrees to be helpful, for ${cash(sim, cost)} and the promise of more.`, { significance: 3 })];
      },
    },
    {
      id: 'crime_buy_front',
      path: 'crime',
      group: 'Money',
      free: true,
      label: () => 'Buy a front business',
      hint: 'A cash business to pass money through. Laundering keeps more, and it turns a small, honest profit.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2,
      blocker: (sim) => ((paths(sim).crime.fronts?.length ?? 0) >= MAX_FRONTS ? 'Three fronts is as many as anyone can keep an eye on.' : sim.state.player.money.units >= frontCost(sim).units ? undefined : `Needs ${cash(sim, frontCost(sim))} in clean money.`),
      run: (sim) => {
        const c = paths(sim).crime;
        const kind = FRONT_KINDS[(c.fronts?.length ?? 0) % FRONT_KINDS.length]!;
        pay(sim, multiply(frontCost(sim), -1));
        (c.fronts ??= []).push({ kind, bought: sim.state.day });
        return [card(sim, 'path_crime', `A ${kind}`, `You buy a ${kind} with clean money and keep the previous owner’s name over the door. It will never be busy, and its books will always be beautiful.`, { significance: 3 })];
      },
    },
    {
      id: 'crime_switch_crew',
      path: 'crime',
      group: 'Crew and contacts',
      label: (sim) => (byRegion(sim.state.region, { uk: 'Move to another firm', us: 'Move to another crew', de: 'Move to another ring' })),
      hint: 'A fresh start with different people. You lose standing; you also lose the people who know too much.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1,
      run: (sim) => {
        const c = paths(sim).crime;
        for (const m of c.crew ?? []) {
          const npc = sim.state.npcs[m.npcId];
          if (npc) npc.grudge = clamp((npc.grudge ?? 0) + 2, 0, 10);
        }
        c.crew = [];
        c.solo = false;
        nudge(c, { standing: -15, heat: -10 });
        return [card(sim, 'path_crime', 'New people', 'You let it be known you are working with other people now. The old crew take it badly, in the way that people in your line of work take things badly.', { significance: 3 })];
      },
    },
    {
      id: 'crime_go_solo',
      path: 'crime',
      group: 'Crew and contacts',
      free: true,
      label: (sim) => (paths(sim).crime.solo ? 'Take on a crew again' : 'Go solo'),
      hint: 'Alone: a bigger share and nobody to inform on you, but the big jobs are harder. With a crew: the reverse.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1,
      run: (sim) => {
        const c = paths(sim).crime;
        c.solo = !c.solo;
        if (c.solo) c.crew = [];
        return [card(sim, 'path_crime', c.solo ? 'Alone' : 'Company', c.solo ? 'You stop answering certain calls. From now on, every job is yours alone: every penny, and every risk.' : 'You let it be known you are looking for good people again.', { significance: 2 })];
      },
    },
  ];
  // ---- Crime at scale (the Crime tab) -----------------------------------------------------------------------------
  const prep: ActionDef[] = PREP_BEATS.map((beat) => ({
    id: `crime_prep_${beat.id}`,
    path: 'crime' as const,
    group: 'Scores and ops',
    free: true,
    label: () => `Prepare: ${beat.label.toLowerCase()}`,
    hint: `${beat.hint} Three beats add up to +12% on a big score.`,
    show: (sim: Sim) => active(sim) && paths(sim).crime.rank >= 1 && !paths(sim).crime.busy,
    blocker: (sim: Sim) => {
      const c = paths(sim).crime;
      if ((c.prep?.[beat.id] ?? 0) >= 3) return 'That part is as ready as it will get.';
      if (beat.id === 'gear' && sim.state.player.money.units < multiply(awe(sim), 1.5).units) return `Gear costs ${cash(sim, multiply(awe(sim), 1.5))}.`;
      return undefined;
    },
    run: (sim: Sim) => {
      const c = paths(sim).crime;
      c.prep ??= { casing: 0, gear: 0, getaway: 0 };
      c.prep[beat.id as PrepBeat] = (c.prep[beat.id as PrepBeat] ?? 0) + 1;
      if (beat.id === 'gear') pay(sim, multiply(multiply(awe(sim), 1.5), -1));
      return [card(sim, 'path_crime', `Prepared: ${beat.label.toLowerCase()}`, `${beat.hint} One more thing off the list.`, { significance: 1 })];
    },
  }));
  const scores: ActionDef[] = [
    {
      id: 'crime_big_score',
      path: 'crime',
      group: 'Scores and ops',
      label: () => 'Run a big score',
      hint: 'A bigger job with prep behind it. If it goes well, you make the call mid-score: money, heat or the crew.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2 && !paths(sim).crime.pendingScore,
      blocker: (sim) => (crewOf(paths(sim).crime).length >= 2 ? undefined : 'Needs at least two in the crew.'),
      run: (sim, perf) => {
        const c = paths(sim).crime;
        if (!roll(sim, bigScoreOdds(sim), perf)) {
          clearPrep(c);
          nudge(c, { heat: 10 + c.rank * 2, standing: -6 });
          return [card(sim, 'path_crime', 'The score goes wrong early', 'A light comes on where no light should be. You leave the gear, keep your face down and lose the month.', { significance: 3 })];
        }
        return [bigScoreCard(sim)];
      },
    },
  ];
  const crewTurf: ActionDef[] = [
    {
      id: 'crime_fair_cut',
      path: 'crime',
      group: 'Crew and turf',
      label: () => 'Pay everyone a fair cut',
      hint: 'A tenth of the stash, shared evenly. Cheaper than being talked about.',
      show: (sim) => active(sim) && crewOf(paths(sim).crime).length > 0,
      blocker: (sim) => ((paths(sim).crime.stash?.units ?? 0n) > 0n ? undefined : 'Nothing in the stash to share.'),
      run: (sim) => {
        const c = paths(sim).crime;
        c.stash = multiply(c.stash!, 0.9);
        for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty + 8, 0, 100);
        return [card(sim, 'path_crime', 'A fair cut', 'The split is written on the back of a beer mat and nobody argues. Fair is cheaper than loyal.', { significance: 2 })];
      },
    },
    {
      id: 'crime_skim',
      path: 'crime',
      group: 'Crew and turf',
      label: () => 'Skim a little off the top',
      hint: 'Take more than your share. Nobody notices for a month; somebody always notices.',
      show: (sim) => active(sim) && crewOf(paths(sim).crime).length > 0,
      blocker: (sim) => ((paths(sim).crime.stash?.units ?? 0n) > 0n ? undefined : 'Nothing in the stash to skim.'),
      run: (sim) => {
        const c = paths(sim).crime;
        const cut = multiply(c.stash!, 0.1);
        c.stash = multiply(c.stash!, 0.88);
        pay(sim, cut);
        for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty - 10, 0, 100);
        return [card(sim, 'path_crime', 'A small correction', `${cash(sim, cut)} moves quietly into your own pocket. The crew say nothing. They count, though.`, { significance: 2 })];
      },
    },
    ...([
      ['tight', 'Tight grip'],
      ['balanced', 'Balanced autonomy'],
      ['hands_off', 'Hands-off, high cut'],
    ] as const).map(([id, label]): ActionDef => ({
      id: `crime_doctrine_${id}`,
      path: 'crime',
      group: 'Crew and turf',
      free: true,
      label: () => `Run the firm: ${label.toLowerCase()}`,
      hint: id === 'tight' ? 'You sign off everything: more control, less money.' : id === 'hands_off' ? 'They run it, you take a bigger cut: more money, less loyalty.' : 'Lieutenants run the day-to-day; you set the lines.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2,
      blocker: (sim) => (doctrineOf(paths(sim).crime) === id ? 'That is how the firm runs already.' : undefined),
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        scale.doctrine = id as DoctrineId;
        for (const m of c.crew ?? []) m.loyalty = clamp(m.loyalty + (id === 'tight' ? -2 : id === 'hands_off' ? -4 : 3), 0, 100);
        return [card(sim, 'path_crime', `The firm runs ${label.toLowerCase()}`, id === 'tight' ? 'Everything comes across your desk twice. Nothing moves without you, including the money.' : id === 'hands_off' ? 'The lieutenants run the weeks. You take the largest envelope and ask fewer questions.' : 'The lieutenants get a budget and a warning. The warning is the important part.', { significance: 2 })];
      },
    })),
    {
      id: 'crime_promote_lieutenant',
      path: 'crime',
      group: 'Crew and turf',
      free: true,
      label: () => 'Make someone a lieutenant',
      hint: 'An inner circle with squads under it. They carry the month and take a bigger share.',
      show: (sim) => active(sim) && (paths(sim).crime.crew?.length ?? 0) >= 3,
      blocker: (sim) => {
        const c = paths(sim).crime;
        const cap = delegationCapacity(c);
        if ((c.crimeScale?.lieutenants ?? 0) >= cap.lieutenants) return `${crimeTier(c).label} scale allows ${cap.lieutenants} lieutenant${cap.lieutenants === 1 ? '' : 's'}.`;
        return (c.crew ?? []).some((m) => !m.lieutenant && m.loyalty >= 50) ? undefined : 'Nobody in the crew has earned it yet.';
      },
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const pick = (c.crew ?? []).filter((m) => !m.lieutenant).sort((a, b) => b.loyalty - a.loyalty)[0]!;
        pick.lieutenant = true;
        pick.squadSize = 2 + c.rank;
        pick.nerve = Math.max(pick.nerve ?? 50, 55);
        scale.lieutenants = (scale.lieutenants ?? 0) + 1;
        scale.squads = (scale.squads ?? 0) + (2 + c.rank);
        const npc = sim.state.npcs[pick.npcId];
        return [card(sim, 'path_crime', 'An inner circle', `${npc ? `${npc.firstName} ${npc.surname}` : 'Your best person'} runs ${pick.squadSize} people now and answers only to you. The rest of the crew watch the promotion and recalculate.`, { significance: 3 })];
      },
    },
    {
      id: 'crime_faction_trade',
      path: 'crime',
      group: 'Crew and turf',
      label: () => 'Trade with another faction',
      hint: 'A lane, a van, a favour. Clean money and warmer relations.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1,
      blocker: (sim) => (factionsOf(paths(sim).crime, sim.state.day).some((f) => f.relation > -10 && f.diplomacy !== 'truce') ? undefined : 'Nobody will take your call.'),
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const friend = factionsOf(c, sim.state.day).filter((f) => f.relation > -10 && f.diplomacy !== 'truce').sort((a, b) => b.relation - a.relation)[0]!;
        const gain = multiply(awe(sim), 1.5 + sim.rng.events.next() * 2);
        pay(sim, gain);
        scale.factions[friend.id] = clamp(friend.relation + 12, -100, 100);
        return [card(sim, 'path_crime', `A word with ${friend.name}`, `A lane is shared, a van borrowed and ${cash(sim, gain)} changes hands. ${friend.name} end the month warmer towards you.`, { significance: 2 })];
      },
    },
    {
      id: 'crime_faction_poach',
      path: 'crime',
      group: 'Crew and turf',
      label: () => 'Poach a lieutenant',
      hint: 'Money and a better title. Their old firm will notice, and will not forget.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2 && crimeTier(paths(sim).crime).index >= 1,
      blocker: (sim) => (factionsOf(paths(sim).crime, sim.state.day).some((f) => f.relation > -40 && f.diplomacy !== 'truce') ? undefined : 'Nobody in the trade will meet you.'),
      run: (sim, perf) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const target = factionsOf(c, sim.state.day).filter((f) => f.diplomacy !== 'truce').sort((a, b) => b.relation - a.relation)[0]!;
        if (!roll(sim, poachOdds(target, c), perf)) {
          scale.factions[target.id] = clamp(target.relation - 15, -100, 100);
          nudge(c, { heat: 6 });
          return [card(sim, 'path_crime', 'A polite refusal', `${target.name} listen, take the drink, and pass the offer up the line. By Friday they know your name and your number.`, { significance: 2 })];
        }
        const rng = sim.rng.npc;
        const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(24, 50)), context: 'other', bond: 'acquaintance', occupation: 'lieutenant', relationship: 35 });
        (c.crew ??= []).push({ npcId: npc.id, role: 'fixer', loyalty: 60, nerve: 65, lieutenant: true, squadSize: 3 + c.rank });
        scale.lieutenants = (scale.lieutenants ?? 0) + 1;
        scale.squads = (scale.squads ?? 0) + (3 + c.rank);
        scale.factions[target.id] = clamp(target.relation - 25, -100, 100);
        nudge(c, { standing: 10, heat: 4 });
        return [card(sim, 'path_crime', 'A better offer', `${npc.firstName} ${npc.surname} comes over with ${3 + c.rank} people and a list of ${target.name}'s quiet routes. ${target.name} hear about it before lunch.`, { significance: 3 })];
      },
    },
    {
      id: 'crime_faction_pressure',
      path: 'crime',
      group: 'Crew and turf',
      label: () => 'Push a rival off a corner',
      hint: 'Turf is taken with people and nerve. Failure costs faces, and sometimes teeth.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1 && crimeTier(paths(sim).crime).index >= 1 && factionsOf(paths(sim).crime, sim.state.day).some((f) => f.diplomacy === 'cold_war' || f.diplomacy === 'open_war'),
      run: (sim, perf) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const target = factionsOf(c, sim.state.day).filter((f) => f.diplomacy === 'cold_war' || f.diplomacy === 'open_war').sort((a, b) => a.relation - b.relation)[0]!;
        const odds = 0.4 + crewOf(c).length * 0.05 + (scale.turf ?? 0) / 200 + c.rank * 0.03;
        if (roll(sim, odds, perf)) {
          scale.turf = clamp((scale.turf ?? 0) + 10, 0, 100);
          scale.factions[target.id] = clamp(target.relation - 28, -100, 100);
          delete scale.factionPacts?.[target.id];
          nudge(c, { heat: 10, standing: 8 });
          return [card(sim, 'path_crime', 'The corner is yours', `${target.name} give ground. The feud is now open, and the police, neighbours and crew all know it.`, { significance: 4 })];
        }
        scale.turf = clamp((scale.turf ?? 0) - 8, 0, 100);
        scale.factions[target.id] = clamp(target.relation - 24, -100, 100);
        delete scale.factionPacts?.[target.id];
        for (const m of c.crew ?? []) m.loyalty = clamp(m.loyalty - 8, 0, 100);
        nudge(c, { heat: 14 });
        sim.state.player.stress = clamp(sim.state.player.stress + 5, 0, 100);
        if (sim.rng.events.chance(0.35)) sim.state.player.health = clamp(sim.state.player.health - 7, 0, 100);
        return [card(sim, 'path_crime', 'Pushed back', `The push fails. ${crewOf(c).length ? 'One of your own is hurt' : 'You come away on your own, with nothing to show for it'}, the street is watching, and the police have another reason to ask questions.`, { significance: 4, interrupt: 'danger' })];
      },
    },
    {
      id: 'crime_faction_defend',
      path: 'crime',
      group: 'Crew and turf',
      label: () => 'Defend your turf',
      hint: 'Keep your people together when a rival pushes back. A win can cool the street; a loss brings more heat.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1 && factionsOf(paths(sim).crime, sim.state.day).some((f) => f.diplomacy === 'open_war'),
      run: (sim, perf) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const rival = factionsOf(c, sim.state.day).filter((f) => f.diplomacy === 'open_war').sort((a, b) => a.relation - b.relation)[0]!;
        if (roll(sim, 0.58 + crewOf(c).length * 0.025 + skill(sim, ['fitness', 'networking']) * 0.12, perf)) {
          scale.factions[rival.id] = clamp(rival.relation + 8, -100, 100);
          scale.turf = clamp((scale.turf ?? 0) + 4, 0, 100);
          nudge(c, { heat: -3, standing: 5 });
          return [card(sim, 'path_crime', 'Your crew hold the ground', 'The push is turned back. Your people stay together and neighbours see the street settle for now.', { significance: 3 })];
        }
        scale.factions[rival.id] = clamp(rival.relation - 8, -100, 100);
        scale.turf = clamp((scale.turf ?? 0) - 5, 0, 100);
        for (const member of crewOf(c)) member.loyalty = clamp(member.loyalty - 5, 0, 100);
        nudge(c, { heat: 8, standing: -3 });
        sim.state.player.stress = clamp(sim.state.player.stress + 4, 0, 100);
        if (sim.rng.health.chance(0.18)) sim.state.player.health = clamp(sim.state.player.health - 6, 0, 100);
        return [card(sim, 'path_crime', 'The rival takes ground', 'The crew are pushed back. People are shaken, the police are watching and keeping the peace will take more work.', { significance: 4, interrupt: 'danger' })];
      },
    },
    ...FACTIONS.flatMap((faction): ActionDef[] => [
    {
      id: `crime_faction_sitdown_${faction.id}`,
      path: 'crime',
      group: 'Crew and turf',
      label: (sim) => `Ask ${rivalName(paths(sim).crime, faction.id)} for a sit-down`,
      hint: 'Bring a trusted fixer, offer tribute or give up a little turf, and try to stop the feud for a year.',
      show: (sim) => active(sim) && bound(sim, faction.id) && paths(sim).crime.rank >= 1 && factionDiplomacy(paths(sim).crime, faction.id, sim.state.day) !== 'allied' && (paths(sim).crime.crimeScale?.factions[faction.id] ?? 0) < 0,
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 3).units ? undefined : `A sit-down needs ${cash(sim, multiply(awe(sim), 3))} for tribute and the fixer.`,
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const relation = scale.factions[faction.id] ?? 0;
        const trustedFixer = crewOf(c).some((member) => member.role === 'fixer' && member.loyalty >= 60);
        pay(sim, multiply(awe(sim), -3));
        if (roll(sim, 0.48 + relation / 500 + skill(sim, ['charisma', 'networking']) * 0.18 + (trustedFixer ? 0.12 : 0))) {
          scale.factions[faction.id] = clamp(relation + 38, -100, 100);
          scale.factionPacts![faction.id] = { kind: 'truce', until: addYears(sim.state.day, 1) };
          scale.turf = Math.max(0, (scale.turf ?? 20) - 4);
          nudge(c, { heat: -10 });
          return [card(sim, 'path_crime', 'A quiet table', `The tribute is paid and ${rivalName(c, faction.id)} agree to a year's truce. You give up a little ground; the crew gets a quieter stretch.`, { significance: 3 })];
        }
        scale.factions[faction.id] = clamp(relation - 12, -100, 100);
        nudge(c, { heat: 7 });
        for (const member of crewOf(c)) member.loyalty = clamp(member.loyalty - 3, 0, 100);
        return [card(sim, 'path_crime', 'The sit-down breaks up', `${rivalName(c, faction.id)} take the tribute and leave without a deal. Your own crew ask why they should trust the next promise.`, { significance: 3 })];
      },
    },
    {
      id: `crime_faction_alliance_${faction.id}`,
      path: 'crime', group: 'Crew and turf',
      label: (sim) => `Offer ${rivalName(paths(sim).crime, faction.id)} an alliance`,
      hint: 'A good relationship can turn into a two-year joint venture. More money, more people tied to the same case.',
      show: (sim) => active(sim) && bound(sim, faction.id) && paths(sim).crime.rank >= 1 && (paths(sim).crime.crimeScale?.factions[faction.id] ?? 0) >= 20 && factionDiplomacy(paths(sim).crime, faction.id, sim.state.day) !== 'allied',
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 4).units ? undefined : `Needs ${cash(sim, multiply(awe(sim), 4))} for the first shared score.`,
      run: (sim, perf) => {
        const c = paths(sim).crime; const scale = ensureScale(c); const relation = scale.factions[faction.id] ?? 0;
        pay(sim, multiply(awe(sim), -4));
        if (!roll(sim, 0.5 + relation / 400 + skill(sim, ['charisma', 'networking']) * 0.15, perf)) {
          scale.factions[faction.id] = clamp(relation - 14, -100, 100); nudge(c, { heat: 4 });
          return [card(sim, 'path_crime', 'The offer gets turned down', `${rivalName(c, faction.id)} take the money for the meeting and keep their own people. Trust slips, and the cash is gone.`, { significance: 2 })];
        }
        scale.factions[faction.id] = clamp(relation + 30, -100, 100);
        scale.factionPacts![faction.id] = { kind: 'alliance', until: addYears(sim.state.day, 2) };
        nudge(c, { standing: 5, heat: 3 });
        return [card(sim, 'path_crime', 'A deal between crews', `${rivalName(c, faction.id)} agree to work together for two years. The next shared score can pay well; everyone now shares the same risk.`, { significance: 3 })];
      },
    },
    {
      id: `crime_faction_joint_${faction.id}`,
      path: 'crime', group: 'Crew and turf',
      label: (sim) => `Run a joint score with ${rivalName(paths(sim).crime, faction.id)}`,
      hint: 'Share the take and the heat. If trust breaks, both crews may end up in the same case file.',
      show: (sim) => active(sim) && bound(sim, faction.id) && factionDiplomacy(paths(sim).crime, faction.id, sim.state.day) === 'allied',
      run: (sim, perf) => {
        const c = paths(sim).crime; const scale = ensureScale(c); const relation = scale.factions[faction.id] ?? 50;
        const gross = multiply(awe(sim), 8 + sim.rng.events.next() * 8);
        const betrayOdds = clamp(0.12 + c.heat / 400 + (100 - relation) / 300, 0.08, 0.5);
        if (!roll(sim, 0.72 + skill(sim, ['analytical', 'networking']) * 0.15, perf)) {
          scale.factions[faction.id] = clamp(relation - 24, -100, 100); delete scale.factionPacts?.[faction.id];
          nudge(c, { heat: 12, standing: -3 });
          return [card(sim, 'path_crime', 'The joint score falls apart', 'The crews miss their hand-off, blame each other and leave with nothing. The police hear enough to start asking around.', { significance: 4, interrupt: 'danger' })];
        }
        if (sim.rng.events.chance(betrayOdds)) {
          scale.factions[faction.id] = clamp(relation - 35, -100, 100); delete scale.factionPacts?.[faction.id];
          nudge(c, { heat: 14 });
          const witness = [...crewOf(c)].sort((a, b) => a.loyalty - b.loyalty)[0];
          if (!openCases(sim).some((caseFile) => caseFile.crimeType === 'joint_enterprise' && caseFile.perpetratorIds.includes(sim.state.player.id))) {
            recordCrimeCase(sim, { crimeType: 'joint_enterprise', perpetratorIds: [sim.state.player.id, ...crewOf(c).map((member) => member.npcId)], forensicClues: ['shared crew messages', 'money trail from a joint score'], witnessIds: witness && witness.loyalty < 45 ? [witness.npcId] : [] });
          }
          return [card(sim, 'path_crime', 'The alliance cracks', `${rivalName(c, faction.id)} take the best share and leave you with a paper trail. The crews are now rivals, and a shared case may follow.`, { significance: 5, interrupt: 'danger' })];
        }
        const shared = multiply(gross, 0.5); addToStash(sim, c, shared);
        scale.factions[faction.id] = clamp(relation + 5, -100, 100);
        nudge(c, { heat: 5, standing: 8 });
        if (sim.state.player.paths.fame.active) sim.state.player.paths.fame.doubleLifeExposure = clamp((sim.state.player.paths.fame.doubleLifeExposure ?? 0) + 6, 0, 100);
        return [card(sim, 'path_crime', 'A shared win', `The crews split the take. Your share adds ${cash(sim, shared)} to the stash. The partnership brings money, attention and more people who can talk.`, { significance: 3 })];
      },
    },
    ]),
  ];
  const supplyOps: ActionDef[] = [
    {
      id: 'crime_supply_route',
      path: 'crime',
      group: 'Supply and opsec',
      free: true,
      label: (sim) => (paths(sim).crime.crimeScale?.supply?.route === 'import' ? 'Move sourcing back to the city' : 'Open an import route'),
      hint: 'Import pays far more and brings customs, cranes and paperwork with it.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2,
      blocker: (sim) => (crimeTier(paths(sim).crime).index >= 2 ? undefined : 'Import needs organised scale: a syndicate, not a crew.'),
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const next: SupplyRoute = scale.supply.route === 'import' ? 'local' : 'import';
        scale.supply.route = next;
        nudge(c, { heat: next === 'import' ? 6 : -4 });
        return [card(sim, 'path_crime', next === 'import' ? 'The docks' : 'Back to the city', next === 'import' ? `A container arrives every six weeks with ${SUPPLY_ROUTES.import.label.toLowerCase()} paperwork and a margin nobody at the market can match. Customs have your plate number now.` : 'The containers stop. The lanes get smaller and quieter, and the margin with them.', { significance: 3 })];
      },
    },
    {
      id: 'crime_supply_cut',
      path: 'crime',
      group: 'Supply and opsec',
      label: () => 'Cut the product for margin',
      hint: 'More money per kilo, worse quality and more complaints. Cheap now, expensive later.',
      show: (sim) => active(sim) && crimeTier(paths(sim).crime).index >= 1,
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        scale.supply.quality = clamp(scale.supply.quality - 15, 5, 100);
        const gain = multiply(awe(sim), 2 + c.rank * 0.5);
        pay(sim, gain);
        nudge(c, { heat: 3 });
        return [card(sim, 'path_crime', 'A little more margin', `${cash(sim, gain)} extra this month. The regulars notice the difference before you do, and the hospital notices after.`, { significance: 2 })];
      },
    },
    {
      id: 'crime_supply_quality',
      path: 'crime',
      group: 'Supply and opsec',
      label: () => 'Pay for better product',
      hint: 'Clean supply costs money and keeps the repeat custom. Less blowback, less heat.',
      show: (sim) => active(sim) && crimeTier(paths(sim).crime).index >= 1,
      blocker: (sim) => (sim.state.player.money.units >= multiply(awe(sim), 3).units ? undefined : `Needs ${cash(sim, multiply(awe(sim), 3))} clean.`),
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        pay(sim, multiply(multiply(awe(sim), 3), -1));
        scale.supply.quality = clamp(scale.supply.quality + 15, 5, 100);
        nudge(c, { heat: -3 });
        return [card(sim, 'path_crime', 'Better stock', 'You pay over the odds for a cleaner supply and put the word out that the quality is back. It is.', { significance: 2 })];
      },
    },
    {
      id: 'crime_buy_safehouse',
      path: 'crime',
      group: 'Supply and opsec',
      label: () => 'Rent another safehouse',
      hint: 'A place for gear and people that is not your address. More safehouses, fewer raids that find anything.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2,
      blocker: (sim) => {
        const n = paths(sim).crime.crimeScale?.safehouses ?? 0;
        if (n >= 4) return 'Four places is already more than you can visit in a week.';
        const cost = multiply(awe(sim), 10 * (n + 1));
        return sim.state.player.money.units >= cost.units ? undefined : `Needs ${cash(sim, cost)} clean.`;
      },
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const cost = multiply(awe(sim), 10 * (scale.safehouses + 1));
        pay(sim, multiply(cost, -1));
        scale.safehouses += 1;
        return [card(sim, 'path_crime', 'A flat above a shop', `${cash(sim, cost)} up front, keys in a plant pot, and a landlord who does not ask. Gear goes in the back room.`, { significance: 2 })];
      },
    },
    {
      id: 'crime_opsec_burners',
      path: 'crime',
      group: 'Supply and opsec',
      label: () => 'Buy clean phones',
      hint: 'Burners and dead drops: plans stop living on one handset.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1,
      blocker: (sim) => (sim.state.player.money.units >= multiply(awe(sim), 0.8).units ? undefined : `Needs ${cash(sim, multiply(awe(sim), 0.8))} clean.`),
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        pay(sim, multiply(multiply(awe(sim), 0.8), -1));
        scale.opsec.burners = Math.min(6, scale.opsec.burners + 2);
        return [card(sim, 'path_crime', 'New numbers', 'Three handsets, three numbers, one kept in a locker at the leisure centre. The old ones go in a canal.', { significance: 1 })];
      },
    },
    {
      id: 'crime_opsec_sweep',
      path: 'crime',
      group: 'Supply and opsec',
      label: () => 'Sweep for bugs and tighten comms',
      hint: 'Encrypted comms and a proper sweep. A wiretap that hears nothing is worse than no wiretap.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1,
      blocker: (sim) => (sim.state.player.money.units >= multiply(awe(sim), 2).units ? undefined : `Needs ${cash(sim, multiply(awe(sim), 2))} clean.`),
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        pay(sim, multiply(multiply(awe(sim), 2), -1));
        scale.opsec.encryption = Math.min(5, scale.opsec.encryption + 1);
        scale.opsec.sweeps = Math.min(5, scale.opsec.sweeps + 1);
        nudge(c, { heat: -4 });
        return [card(sim, 'path_crime', 'Clean rooms', 'A man with a case and no conversation goes over the flat, the cars and the office above the café. He finds two things that should not be there.', { significance: 2 })];
      },
    },
    {
      id: 'crime_delegate',
      path: 'crime',
      group: 'Supply and opsec',
      label: () => 'Let the lieutenants run the month',
      hint: 'Squads work the lanes while you stay out of sight. Their loyalty and your doctrine decide what comes back.',
      show: (sim) => active(sim) && (paths(sim).crime.crimeScale?.lieutenants ?? 0) > 0 && crimeTier(paths(sim).crime).index >= 2,
      run: (sim) => {
        const c = paths(sim).crime;
        const scale = ensureScale(c);
        const doctrine = doctrineOf(c);
        const share = doctrine === 'tight' ? 0.9 : doctrine === 'hands_off' ? 1.2 : 1;
        const weeks = (scale.squads ?? 0) * (0.5 + (scale.turf ?? 0) / 100) * share;
        const take = multiply(awe(sim), weeks);
        addToStash(sim, c, take);
        for (const m of c.crew ?? []) if (m.lieutenant) m.loyalty = clamp(m.loyalty + (doctrine === 'hands_off' ? -4 : doctrine === 'tight' ? 0 : 4), 0, 100);
        nudge(c, { heat: 4, standing: 4 });
        return [card(sim, 'path_crime', 'The machine runs', `${scale.squads} people worked lanes you never saw. ${cash(sim, take)} comes back in a sports bag, minus what stuck to their fingers.`, { significance: 3 })];
      },
    },
  ];
  const heatStash: ActionDef[] = [
    ...CORRUPTION_OFFERS.map((offer): ActionDef => ({
      id: `crime_leverage_${offer.id}`,
      path: 'crime',
      group: 'Heat and stash',
      label: () => `Buy leverage: ${offer.label.toLowerCase()}`,
      hint: `${offer.effect} Takes money, time and dirt; can still fail under a taskforce.`,
      show: (sim) => active(sim) && paths(sim).crime.rank >= offer.minTier + 1,
      blocker: (sim) => {
        const c = paths(sim).crime;
        if ((c.contacts ?? []).some((k) => k.kind === offer.id && k.until > sim.state.day)) return 'That arrangement is already in place.';
        const current = corruptionOffers(c).find((o) => o.id === offer.id)!;
        if (!current.available) return current.reason;
        const cost = multiply(awe(sim), offer.costWeeks);
        return sim.state.player.money.units >= cost.units ? undefined : `Needs ${cash(sim, cost)} clean.`;
      },
      run: (sim) => {
        const c = paths(sim).crime;
        const current = corruptionOffers(c).find((o) => o.id === offer.id)!;
        const cost = multiply(awe(sim), offer.costWeeks);
        pay(sim, multiply(cost, -1));
        const rng = sim.rng.npc;
        const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(38, 60)), context: 'other', occupation: offer.label });
        if (!roll(sim, current.realOdds)) {
          nudge(c, { heat: 16 });
          if (!c.crimeScale) ensureScale(c);
          c.crimeScale!.taskforce = true;
          return [card(sim, 'path_crime', 'A leak', `${npc.firstName} ${npc.surname} takes the money, then takes a meeting with somebody senior. ${cash(sim, cost)} gone, and a taskforce with your name on the door.`, { significance: 4, interrupt: 'danger' })];
        }
        (c.contacts ??= []).push({ kind: offer.id, npcId: npc.id, until: addYears(sim.state.day, 4) });
        return [card(sim, 'path_crime', 'Leverage', `${npc.firstName} ${npc.surname} is now useful: ${offer.effect.toLowerCase()} It cost ${cash(sim, cost)} and a file of photographs nobody discusses again.`, { significance: 4 })];
      },
    })),
    ...ENDGAME_OPTIONS.map((option): ActionDef => ({
      id: `crime_end_${option.id}`,
      path: 'crime' as const,
      group: 'Heat and stash',
      label: () => `End it: ${option.label.toLowerCase()}`,
      hint: `${option.hint} ${option.effect}`,
      show: (sim: Sim) => active(sim) && crimeTier(paths(sim).crime).index >= option.minTier,
      blocker: (sim: Sim) => endgameOptions(paths(sim).crime).find((o) => o.id === option.id)?.reason,
      run: (sim: Sim) => crimeEndgame(sim, option.id),
    })),
  ];
  const prison: ActionDef[] = [
    {
      id: 'prison_head_down',
      path: 'crime',
      group: 'Prison',
      inPrison: true,
      label: () => 'Keep your head down',
      hint: 'Work in the laundry, stay out of trouble. Good behaviour counts at parole and can bring release forward.',
      show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim);
        pr.behaviour = clamp(pr.behaviour + 15, 0, 100);
        pr.wingRep = clamp(pr.wingRep + 3, 0, 100);
        pr.safety = clamp(pr.safety + 4, 0, 100);
        const s = sim.state;
        s.player.stress = clamp(s.player.stress - 5, 0, 100);
        const c = paths(sim).crime;
        if (pr.behaviour >= 80 && c.busyUntil && pr.sentenceMonths > pr.monthsServed + 1) {
          c.busyUntil = Math.max(s.day + 30, c.busyUntil - 30);
          pr.sentenceMonths = Math.max(pr.monthsServed + 1, pr.sentenceMonths - 1);
        }
        return [card(sim, 'path_prison', 'A steady month', 'You keep your head down, take the work on offer and give the officers nothing to write up. It is dull. Dull is useful here.', { significance: 1 })];
      },
    },
    ...(['workshop', 'kitchen', 'library'] as const).map((job): ActionDef => ({
      id: `prison_work_${job}`,
      path: 'crime',
      group: 'Routine & rehabilitation',
      inPrison: true,
      label: () => `Work in the ${job}`,
      hint: 'A prison job pays a small amount into your commissary and helps establish a good conduct record.',
      show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim);
        const payRate = job === 'workshop' ? 0.16 : job === 'kitchen' ? 0.13 : 0.09;
        const pay = multiply(awe(sim), payRate);
        pr.commissary = add(pr.commissary ?? zero(pay.currency), pay);
        pr.prisonJob = job;
        pr.behaviour = clamp(pr.behaviour + 5, 0, 100);
        pr.wingRep = clamp(pr.wingRep + 2, 0, 100);
        pr.safety = clamp(pr.safety + 1, 0, 100);
        if (job === 'library') pr.educationCredits = (pr.educationCredits ?? 0) + 10;
        return [card(sim, 'path_prison', `A place on the ${job}`, `A small wage goes to your canteen account. The workday has a shape to it now, and the record says you turned up.`, { significance: 1 })];
      },
    })),
    {
      id: 'prison_course', path: 'crime', group: 'Routine & rehabilitation', inPrison: true,
      label: () => 'Take a vocational course',
      hint: 'Build credits towards a recognised workshop, literacy or Open University certificate.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); pr.educationCredits = (pr.educationCredits ?? 0) + 35;
        pr.behaviour = clamp(pr.behaviour + 5, 0, 100);
        const completed = (pr.educationCredits ?? 0) >= 100;
        if (completed) {
          pr.educationCredits = (pr.educationCredits ?? 0) - 100;
          const certificate = byRegion(sim.state.region, { uk: 'Prison vocational certificate', us: 'Prison education certificate', de: 'Prison vocational certificate' });
          (pr.certificates ??= []).push(certificate);
          sim.state.player.attributes.intelligence = clamp(sim.state.player.attributes.intelligence + 1, 1, 20);
        }
        return [card(sim, 'path_prison', completed ? 'A certificate earned' : 'The education block', completed ? 'You pass the course and a certificate goes into your file. The qualification is modest; finishing it is not.' : 'Lessons twice a week, a workbook that has already been through three wings, and a tutor who expects you back next Thursday.', { significance: completed ? 2 : 1 })];
      },
    },
    {
      id: 'prison_gym', path: 'crime', group: 'Routine & rehabilitation', inPrison: true,
      label: () => 'Train in the gym and yard', hint: 'Build fitness and release stress; overtraining carries an injury risk.', show: inPrisonNow,
      run: (sim) => {
        const p = sim.state.player; const pr = prisonOf(sim);
        p.attributes.fitness = clamp(p.attributes.fitness + 1, 1, 20);
        p.attributes.stamina = clamp(p.attributes.stamina + 1, 1, 20);
        p.health = clamp(p.health + 2, 0, 100); p.stress = clamp(p.stress - 4, 0, 100);
        if (sim.rng.health.chance(0.035)) { p.health = clamp(p.health - 7, 0, 100); pr.safety = clamp(pr.safety - 4, 0, 100); }
        return [card(sim, 'path_prison', 'Yard time', 'The yard is cold, the weights are uneven and the laps are honest. For half an hour, the walls are only walls.', { significance: 1 })];
      },
    },
    {
      id: 'prison_rehab', path: 'crime', group: 'Routine & rehabilitation', inPrison: true,
      label: () => 'Attend therapy or rehabilitation', hint: 'A programme takes time and asks you to be plain about what brought you here. It helps at parole.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); const p = sim.state.player;
        if (!(pr.rehabPrograms ??= []).includes('rehabilitation')) pr.rehabPrograms.push('rehabilitation');
        pr.behaviour = clamp(pr.behaviour + 8, 0, 100); pr.wingRep = clamp(pr.wingRep + 1, 0, 100);
        p.stress = clamp(p.stress - 8, 0, 100); p.happiness = clamp(p.happiness + 2, 0, 100);
        return [card(sim, 'path_prison', 'A programme kept', 'You sit in a circle of plastic chairs and say the thing you have spent years avoiding. It does not make the sentence shorter by itself. It changes what the board can see.', { significance: 2 })];
      },
    },
    {
      id: 'prison_alliance',
      path: 'crime',
      group: 'Prison',
      inPrison: true,
      label: () => 'Fall in with a yard faction',
      hint: 'Protection inside, and contacts for when you get out. The governor notices who you stand with.',
      show: (sim) => inPrisonNow(sim) && prisonOf(sim).alliance !== 'faction',
      run: (sim) => {
        const pr = prisonOf(sim);
        pr.alliance = 'faction';
        pr.behaviour = clamp(pr.behaviour - 15, 0, 100);
        pr.wingRep = clamp(pr.wingRep + 12, 0, 100); pr.prisonHeat = clamp(pr.prisonHeat + 8, 0, 100);
        nudge(paths(sim).crime, { standing: 12 });
        return [card(sim, 'path_prison', 'Friends inside', 'You sit at a particular table now. Nobody bothers you. Several people want favours, later.', { significance: 2 })];
      },
    },
    {
      id: 'prison_hustle', path: 'crime', group: 'Yard politics & hustles', inPrison: true,
      label: () => 'Move contraband', hint: 'Trade favours for a little canteen credit. Extra prison heat makes searches and trouble more likely.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); pr.contraband = clamp(pr.contraband + 1, 0, 5); pr.prisonHeat = clamp(pr.prisonHeat + 18, 0, 100);
        pr.wingRep = clamp(pr.wingRep + 4, 0, 100);
        const pay = multiply(awe(sim), 0.2); pr.commissary = add(pr.commissary ?? zero(pay.currency), pay);
        return [card(sim, 'path_prison', 'A quiet trade', 'A packet changes hands beneath a folded towel. The canteen account improves; so does the chance that somebody searches your cell.', { significance: 2 })];
      },
    },
    {
      id: 'prison_drone', path: 'crime', group: 'Yard politics & hustles', inPrison: true,
      label: () => 'Fly a contraband drone in',
      hint: 'A drone over the wall can land phones, tobacco and worse. Bigger profit than a towel hand-off, and a much bigger search risk.',
      show: inPrisonNow,
      run: (sim, perf) => {
        const pr = prisonOf(sim);
        const success = roll(sim, 0.38 + skill(sim, ['coordination', 'analytical']) * 0.16 + pr.wingRep / 600 - pr.prisonHeat / 500, perf);
        pr.prisonHeat = clamp(pr.prisonHeat + 20, 0, 100);
        if (success) {
          pr.contraband = clamp(pr.contraband + 2, 0, 5);
          pr.wingRep = clamp(pr.wingRep + 8, 0, 100);
          const pay = multiply(awe(sim), 0.45);
          pr.commissary = add(pr.commissary ?? zero(pay.currency), pay);
          return [card(sim, 'path_prison', 'The drone lands', 'It comes in low over the exercise yard, hesitates once against the wire and drops the payload into a waiting laundry bag. Nobody looks up. Everybody saw.', { significance: 3 })];
        }
        pr.behaviour = clamp(pr.behaviour - 8, 0, 100);
        pr.safety = clamp(pr.safety - 8, 0, 100);
        pr.behaviourRecord.infractions++;
        pr.behaviourRecord.solitaryDays += 3;
        return [card(sim, 'path_prison', 'The drone comes down early', 'It clips the netting and lands in the middle of the yard in front of two officers. Nobody claims it. The search that follows takes the cell apart, and three days go into segregation.', { significance: 4, interrupt: 'danger' })];
      },
    },
    {
      id: 'prison_protection', path: 'crime', group: 'Yard politics & hustles', inPrison: true,
      label: () => 'Collect protection money', hint: 'A risky racket earns commissary credit and increases heat, resentment and the chance of a confrontation.', show: (sim) => inPrisonNow(sim) && (prisonOf(sim).alliance === 'faction' || paths(sim).crime.rank >= 2),
      run: (sim) => {
        const pr = prisonOf(sim); const pay = multiply(awe(sim), 0.35);
        pr.commissary = add(pr.commissary ?? zero(pay.currency), pay); pr.prisonHeat = clamp(pr.prisonHeat + 22, 0, 100);
        pr.safety = clamp(pr.safety - 5, 0, 100); pr.behaviour = clamp(pr.behaviour - 5, 0, 100);
        return [card(sim, 'path_prison', 'A debt called in', 'The money arrives in small denominations. One of the people who paid watches you leave. It will not end there.', { significance: 3, interrupt: 'danger' })];
      },
    },
    {
      id: 'prison_confrontation', path: 'crime', group: 'Yard politics & hustles', inPrison: true,
      label: () => 'Answer a yard challenge', hint: 'Stand your ground or let it pass. A poor outcome can mean injury, solitary and more time.', show: inPrisonNow,
      run: (sim, perf) => {
        const pr = prisonOf(sim); const success = roll(sim, 0.42 + skill(sim, ['courage', 'assertiveness']) * 0.18 + pr.safety / 500, perf);
        pr.prisonHeat = clamp(pr.prisonHeat + 12, 0, 100);
        if (success) { pr.wingRep = clamp(pr.wingRep + 10, 0, 100); pr.safety = clamp(pr.safety - 4, 0, 100); return [card(sim, 'path_prison', 'The challenge passes', 'You answer without making a spectacle of it. People know where you stand. The wing gets quieter around you.', { significance: 3 })]; }
        sim.state.player.health = clamp(sim.state.player.health - 12, 0, 100); pr.safety = clamp(pr.safety - 15, 0, 100);
        pr.behaviourRecord.infractions++; pr.behaviour = clamp(pr.behaviour - 12, 0, 100); pr.behaviourRecord.solitaryDays += 7;
        extendSentence(sim, 1);
        return [card(sim, 'path_prison', 'The landing turns rough', 'The fight is over quickly. You spend a week in segregation, and the governor adds a month to the warrant.', { significance: 4, interrupt: 'danger' })];
      },
    },
    {
      id: 'prison_letter', path: 'crime', group: 'People & correspondence', inPrison: true,
      label: () => 'Write to someone outside', hint: 'Keep a family or partner relationship alive with a letter from the wing.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); const candidates = closeContacts(sim);
        const recipient = candidates.sort((a, b) => b.relationship - a.relationship)[0];
        if (recipient) {
          recipient.relationship = clamp(recipient.relationship + 3, -100, 100);
          pr.lastContactByNpc![recipient.id] = sim.state.day; pr.lettersSent = (pr.lettersSent ?? 0) + 1;
          letter(sim, `${recipient.firstName} ${recipient.surname}`, 'A letter from inside', 'The paper is thin and the words careful. They keep it on the mantelpiece for a while.');
        }
        sim.state.player.stress = clamp(sim.state.player.stress - 3, 0, 100);
        return [card(sim, 'path_prison', recipient ? 'A letter sent' : 'No address to write to', recipient ? `You write to ${recipient.firstName}. The envelope takes three days to leave the prison.` : 'There is nobody close enough to send a letter to just now.', { significance: 1 })];
      },
    },
    {
      id: 'prison_business_remote', path: 'crime', group: 'People & correspondence', inPrison: true,
      label: () => 'Set up remote business oversight', hint: 'Put an accountant or director in charge. The business runs below normal margins, but neglect and skimming risk fall.',
      show: (sim) => inPrisonNow(sim) && (sim.state.business?.companies ?? []).some((company) => company.playerManaged && company.status !== 'exited' && company.custodyOversight !== 'remote'),
      run: (sim) => {
        for (const company of sim.state.business?.companies ?? []) if (company.playerManaged && company.status !== 'exited') { company.custodyOversight = 'remote'; company.custodyManagerId = undefined; }
        return [card(sim, 'path_prison', 'Authority delegated', 'An accountant receives limited signing authority and weekly instructions. Every decision now takes longer, but someone is watching the books.', { significance: 2 })];
      },
    },
    {
      id: 'prison_business_manager', path: 'crime', group: 'People & correspondence', inPrison: true,
      label: () => 'Delegate to a company director', hint: 'An existing executive takes the running of your businesses. Their competence and loyalty determine how well they do.',
      show: (sim) => inPrisonNow(sim) && (sim.state.business?.companies ?? []).some((company) => company.playerManaged && company.status !== 'exited' && company.executives.length > 0 && company.custodyOversight !== 'manager'),
      run: (sim) => {
        for (const company of sim.state.business?.companies ?? []) {
          if (!company.playerManaged || company.status === 'exited' || company.executives.length === 0) continue;
          const manager = [...company.executives].sort((a, b) => (b.competence + b.loyalty) - (a.competence + a.loyalty))[0]!;
          company.custodyOversight = 'manager'; company.custodyManagerId = manager.npcId;
        }
        return [card(sim, 'path_prison', 'A director takes charge', 'A trusted director accepts day-to-day authority. The board is nervous; the staff have someone to ask.', { significance: 2 })];
      },
    },
    {
      id: 'prison_study',
      path: 'crime',
      group: 'Prison',
      inPrison: true,
      label: () => 'Take classes inside',
      hint: 'The prison education block: qualifications, reading, a trade. Counts at parole; helps on the outside.',
      show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim);
        pr.behaviour = clamp(pr.behaviour + 10, 0, 100);
        const a = sim.state.player.attributes;
        for (const id of ['intelligence', 'resilience', 'languageAptitude'] as const) if (sim.rng.events.chance(0.4)) a[id] = clamp(a[id] + 1, 1, 20);
        return [card(sim, 'path_prison', 'The education block', 'A teacher who volunteers on Tuesdays, a shelf of donated books, and two hours a week when the place feels like somewhere else.', { significance: 1 })];
      },
    },
    {
      id: 'prison_appeal',
      path: 'crime',
      group: 'Prison',
      inPrison: true,
      label: () => 'Appeal the conviction',
      hint: 'Once per sentence. A lawyer costs money; a good one might find something.',
      show: (sim) => inPrisonNow(sim) && !prisonOf(sim).appealed,
      blocker: (sim) => (sim.state.player.money.units >= multiply(awe(sim), 6).units ? undefined : 'You cannot afford a lawyer for an appeal.'),
      run: (sim, perf) => {
        const s = sim.state;
        const c = paths(sim).crime;
        const pr = prisonOf(sim);
        pr.appealed = true;
        const cost = multiply(awe(sim), 6);
        pay(sim, multiply(cost, -1));
        if (roll(sim, 0.18 + skill(sim, ['intelligence', 'publicSpeaking']) * 0.15, perf)) {
          c.busyUntil = s.day;
          c.convictions = Math.max(0, (c.convictions ?? 1) - 1);
          log(sim, { kind: 'milestone', title: 'Conviction quashed', text: 'The Court of Appeal found the conviction unsafe.', significance: 4, eventId: 'crime_appeal' });
          return [card(sim, 'path_prison', 'Unsafe', `Three judges, two hours, and the word “unsafe”. The conviction is quashed. ${cash(sim, cost)} well spent.`, { significance: 4 })];
        }
        return [card(sim, 'path_prison', 'Appeal dismissed', `The appeal is dismissed in a paragraph. ${cash(sim, cost)} gone, and the same ceiling to look at.`, { significance: 2 })];
      },
    },
    {
      id: 'prison_parole_prepare', path: 'crime', group: 'Legal & escape routes', inPrison: true,
      label: () => 'Prepare for the parole board', hint: 'Practise your account, gather certificates and show a sustained record of change.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); pr.parolePreparation = (pr.parolePreparation ?? 0) + 1;
        pr.behaviour = clamp(pr.behaviour + 4, 0, 100); sim.state.player.stress = clamp(sim.state.player.stress - 2, 0, 100);
        return [card(sim, 'path_prison', 'The file takes shape', 'You go over the dates, the course certificates and the things you should have said sooner. The board will have a fuller file now.', { significance: 2 })];
      },
    },
    {
      id: 'prison_escape', path: 'crime', group: 'Legal & escape routes', inPrison: true,
      label: () => 'Plan an escape', hint: 'A high-stakes attempt: failure adds time and heat; success makes you a fugitive with a warrant.', show: inPrisonNow,
      run: (sim, perf) => {
        const pr = prisonOf(sim); pr.escapeAttempts = (pr.escapeAttempts ?? 0) + 1;
        const success = roll(sim, 0.08 + skill(sim, ['analytical', 'coordination', 'courage']) * 0.12 - pr.prisonHeat / 300, perf);
        pr.prisonHeat = clamp(pr.prisonHeat + 25, 0, 100);
        if (success) {
          const crime = paths(sim).crime; crime.busy = undefined; crime.busyUntil = undefined; crime.heat = 100;
          if (!sim.state.player.flags.includes('fugitive')) sim.state.player.flags.push('fugitive');
          log(sim, { kind: 'milestone', title: 'Escape from custody', text: 'You are outside the walls, but the warrant is already circulating.', significance: 5, eventId: 'prison_escape' });
          return [card(sim, 'path_prison', 'Beyond the wall', 'For one hour there is only open air. Then the sirens start. You are out, but you are not free.', { significance: 5, interrupt: 'danger' })];
        }
        sim.state.player.health = clamp(sim.state.player.health - 8, 0, 100); pr.safety = clamp(pr.safety - 15, 0, 100);
        pr.behaviourRecord.infractions++; pr.behaviour = clamp(pr.behaviour - 15, 0, 100); pr.behaviourRecord.solitaryDays += 30;
        extendSentence(sim, 6);
        return [card(sim, 'path_prison', 'The plan is found', 'The bolt is where you left it. The door opens to officers. Thirty days in segregation, and six months added to the sentence.', { significance: 5, interrupt: 'danger' })];
      },
    },
    {
      id: 'licence_check_in', path: 'crime', group: 'Licence conditions', free: true,
      label: () => 'Check in with your supervising officer', hint: 'Confirm your address and report as required. Skipped appointments can become a licence breach.',
      show: (sim) => Boolean(paths(sim).crime.licence && paths(sim).crime.licence!.monthsRemaining > 0 && monthOrdinal(sim.state.day) > paths(sim).crime.licence!.lastCheckInMonth),
      run: (sim) => {
        const c = paths(sim).crime; const licence = c.licence!;
        licence.lastCheckInMonth = monthOrdinal(sim.state.day);
        licence.violations = Math.max(0, licence.violations - 1);
        nudge(c, { heat: -3 });
        licence.monthsRemaining = Math.max(0, licence.monthsRemaining - 1);
        if (licence.monthsRemaining === 0) {
          c.licence = undefined;
          if (!sim.state.player.flags.includes('licence_completed')) sim.state.player.flags.push('licence_completed');
          letter(sim, byRegion(sim.state.region, { uk: 'Probation Service', us: 'Division of Parole', de: 'Bewährungshilfe (probation service)' }), 'Licence completed', 'Your supervision period is complete. Keep this notice with your release papers.');
          return [card(sim, 'path_prison', 'Licence completed', 'The final appointment is shorter than the others. You leave with the conditions discharged and a copy of the record.', { significance: 3 })];
        }
        letter(sim, byRegion(sim.state.region, { uk: 'Probation Service', us: 'Division of Parole', de: 'Bewährungshilfe (probation service)' }), 'Check-in recorded', 'Your address and attendance were recorded. Keep to the curfew and report again next month.');
        return [card(sim, 'path_prison', 'Check-in recorded', 'The officer checks the address, asks the same question about work and makes a note of the answer. The appointment is over.', { significance: 1 })];
      },
    },
  ];
  return [...ops, ...people, ...prep, ...scores, ...crewTurf, ...supplyOps, ...heatStash, ...prison];
}

// ---------------------------------------------------------------------------------------------------------------------
// Prison

function inPrisonNow(sim: Sim): boolean {
  return paths(sim).crime.busy === 'prison' && (paths(sim).crime.busyUntil ?? 0) > sim.state.day;
}

function monthOrdinal(day: number): number { const { year, month } = ymdFromDay(day); return year * 12 + month - 1; }

function prisonOf(sim: Sim): NonNullable<PathState['prison']> {
  const c = paths(sim).crime;
  if (!c.prison) startPrison(sim);
  return c.prison!;
}

/** Called when a prison sentence starts (resolveTrial). */
export function startPrison(sim: Sim): void {
  const c = paths(sim).crime;
  const sentenceDays = Math.max(30, (c.busyUntil ?? sim.state.day) - sim.state.day);
  const sentenceMonths = Math.max(1, Math.round(sentenceDays / 30.4));
  const facilityCategory = sentenceMonths >= 60 ? 'high_security' : sentenceMonths >= 18 ? 'regional' : 'local';
  const securityTier = sentenceMonths >= 60 ? 4 : sentenceMonths >= 36 ? 3 : sentenceMonths >= 18 ? 2 : 1;
  c.prison = {
    facilityCategory, securityTier, sentenceMonths, monthsServed: 0, paroleEligibleMonth: sentenceMonths >= 6 ? Math.max(6, Math.floor(sentenceMonths / 2)) : sentenceMonths,
    wingRep: 50, prisonHeat: 10, safety: 70, behaviour: 50, behaviourRecord: { goodMonths: 0, infractions: 0, solitaryDays: 0 }, contraband: 0,
    licenceMonths: Math.max(6, Math.min(24, Math.ceil(sentenceMonths / 3))), startDay: sim.state.day, sentenceDays, alliance: 'none', commissary: zero(sim.state.player.money.currency),
    educationCredits: 0, certificates: [], rehabPrograms: [], visitors: [], visitorCount: 0, lettersSent: 0, lettersReceived: 0, lastContactByNpc: {}, escapeAttempts: 0, parolePreparation: 0, paroleApproved: false,
  };
  for (const company of sim.state.business?.companies ?? []) if (company.playerManaged && company.status !== 'exited') {
    const manager = [...company.executives].sort((a, b) => (b.competence + b.loyalty) - (a.competence + a.loyalty))[0];
    if (manager && manager.loyalty >= 65) { company.custodyOversight = 'manager'; company.custodyManagerId = manager.npcId; }
    else { company.custodyOversight = 'unmanaged'; company.custodyManagerId = undefined; }
  }
}

/** Monthly while inside: yard danger, and a parole hearing once halfway through. Returns a card if one is due. */
export function tickPrison(sim: Sim): Card | undefined {
  const s = sim.state;
  if (!inPrisonNow(sim)) return undefined;
  const pr = prisonOf(sim);
  const { year, month } = ymdFromDay(s.day); const monthIndex = year * 12 + month - 1;
  if (pr.lastTickMonth === monthIndex) return undefined;
  pr.lastTickMonth = monthIndex;
  const start = ymdFromDay(pr.startDay); pr.monthsServed = clamp((year - start.year) * 12 + month - start.month, 0, pr.sentenceMonths);
  if (pr.behaviour >= 60) pr.behaviourRecord.goodMonths++;
  pr.prisonHeat = clamp(pr.prisonHeat - 2, 0, 100);
  pr.safety = clamp(pr.safety + (pr.behaviour >= 65 ? 1 : -1), 0, 100);
  tickPrisonRelationships(sim, pr);
  if (pr.contraband > 0 && sim.rng.events.chance(0.06 + pr.prisonHeat / 500)) {
    pr.contraband = Math.max(0, pr.contraband - 1); pr.prisonHeat = clamp(pr.prisonHeat + 12, 0, 100);
    pr.behaviourRecord.infractions++; pr.behaviour = clamp(pr.behaviour - 7, 0, 100); pr.behaviourRecord.solitaryDays += 3;
    log(sim, { kind: 'system', title: 'A cell search', text: 'Officers find something you should not have had. The canteen account is untouched; the conduct record is not.', significance: 3, eventId: 'prison_search' });
    return card(sim, 'path_prison', 'A cell search', 'The mattress comes off the frame. The contraband is gone, and three days of association are gone with it.', { significance: 3, interrupt: 'danger' });
  }
  const danger = clamp(0.015 + pr.prisonHeat / 350 + (70 - pr.safety) / 500 - pr.wingRep / 1000, 0.01, 0.3);
  if (sim.rng.events.chance(danger)) {
    s.player.health = clamp(s.player.health - 9, 0, 100); pr.safety = clamp(pr.safety - 12, 0, 100);
    pr.behaviourRecord.infractions++; pr.behaviour = clamp(pr.behaviour - 8, 0, 100); pr.behaviourRecord.solitaryDays += 7;
    extendSentence(sim, 1);
    log(sim, { kind: 'system', title: 'Trouble on the landing', text: 'Caught alone on the landing.', significance: 3, eventId: 'prison_fight' });
    return card(sim, 'path_prison', 'On the landing', 'Somebody decides you have been looking at them. The landing turns loud, then quiet. You spend a week in segregation and the warrant grows by a month.', { significance: 4, interrupt: 'danger' });
  }
  const hearings = pr.paroleHearings ?? 0;
  if (pr.sentenceMonths >= 6 && pr.monthsServed >= pr.paroleEligibleMonth + hearings * 6 && pr.monthsServed < pr.sentenceMonths) {
    pr.paroleHeard = true;
    pr.lastParoleMonth = pr.monthsServed;
    return {
      ...card(sim, 'path_parole', 'Parole board', write(sim, 'Three people behind a table, your file in front of them, and twenty minutes to persuade them you are not the person in it.'), { significance: 4, interrupt: 'danger' }),
      choices: [
        { id: 'remorse', label: 'Show remorse', hint: 'Say what they need to hear. It counts for more with a good record inside.' },
        { id: 'silent', label: 'Say as little as possible', hint: 'Let the record speak for you.' },
      ],
    };
  }
  return undefined;
}

function extendSentence(sim: Sim, months: number): void {
  const c = paths(sim).crime; const pr = prisonOf(sim);
  pr.sentenceMonths += months; pr.sentenceDays += months * 30.4;
  c.busyUntil = (c.busyUntil ?? sim.state.day) + months * 30.4;
}

function closeContacts(sim: Sim) {
  return Object.values(sim.state.npcs).filter((npc) => npc.deathDay === undefined && npc.relationship >= 20 && (npc.relation !== undefined || npc.bond === 'partner' || npc.bond === 'spouse' || npc.bond === 'family'));
}

function tickPrisonRelationships(sim: Sim, pr: NonNullable<PathState['prison']>): void {
  const candidates = closeContacts(sim);
  pr.visitors = [];
  if (candidates.length === 0) return;
  const visitor = candidates.find((npc) => sim.rng.events.chance(clamp(0.08 + npc.relationship / 220, 0.08, 0.55)));
  if (visitor) {
    pr.visitors.push(visitor.id); pr.visitorCount = (pr.visitorCount ?? 0) + 1;
    visitor.relationship = clamp(visitor.relationship + 2, -100, 100); visitor.favour = clamp(visitor.favour + 1, 0, 20);
    (pr.lastContactByNpc ??= {})[visitor.id] = sim.state.day; pr.lettersReceived = (pr.lettersReceived ?? 0) + 1;
    letter(sim, `${visitor.firstName} ${visitor.surname}`, 'A visit booked', `${visitor.firstName} has arranged a visit. The prison officer says to arrive early and bring identification.`);
  }
  if (pr.monthsServed > 0 && pr.monthsServed % 6 === 0) {
    for (const npc of candidates) if (sim.state.day - (pr.lastContactByNpc?.[npc.id] ?? pr.startDay) >= 180) npc.relationship = clamp(npc.relationship - 2, -100, 100);
  }
}

export function startLicence(sim: Sim): void {
  const c = paths(sim).crime; const pr = c.prison;
  if (!pr) return;
  // Make the first report available immediately; later reports become available at each new month.
  c.licence = { monthsRemaining: Math.max(1, pr.licenceMonths), startDay: sim.state.day, violations: 0, lastCheckInMonth: monthOrdinal(sim.state.day) - 1 };
}

/**
 * Complete the custody-to-licence transition in one step. A granted hearing or a warrant expiry must never leave the
 * player shown as still locked up (or still "refused") until some later monthly tick: release clears custody now.
 */
export function releaseOnLicence(sim: Sim, paroleApproved: boolean): void {
  const s = sim.state;
  const c = paths(sim).crime;
  const leftover = c.prison?.contraband ?? 0;
  if (c.prison) c.prison.paroleApproved = paroleApproved;
  c.busy = undefined;
  c.busyUntil = undefined;
  c.defence = undefined;
  s.player.happiness = clamp(s.player.happiness + 10, 0, 100);
  startLicence(sim);
  const months = c.licence?.monthsRemaining ?? 0;
  letter(sim, byRegion(s.region, { uk: 'Probation Service', us: 'Division of Parole', de: 'Bewährungshilfe (probation service)' }), 'Conditions of release', `You are released on licence for ${months} months. Report to your supervising officer monthly, observe the 10 pm curfew, and notify us before changing address.`);
  if (leftover > 0) {
    if (c.prison) c.prison.contraband = 0;
    if (c.licence) c.licence.violations += 1;
    letter(sim, byRegion(s.region, { uk: 'Prison Service', us: 'Department of Corrections', de: 'JVA Tegel' }), 'A finding at the gate', `A search of your property at the gate finds ${leftover} item${leftover === 1 ? '' : 's'} of contraband left from inside. It is logged as a breach on your licence; your supervising officer will raise it at the first report.`);
    log(sim, { kind: 'system', title: 'Searched at the gate', text: `${leftover} item${leftover === 1 ? '' : 's'} of contraband found in your property. The licence now carries a violation.`, significance: 3, eventId: 'release_search' });
  } else {
    letter(sim, byRegion(s.region, { uk: 'Prison Service', us: 'Department of Corrections', de: 'JVA Tegel' }), 'Property returned', 'Your property is returned and signed for at the gate: the clothes you arrived in and whatever the office kept. Nothing is found that should not be there.');
  }
  const stash = c.stash ?? zero(s.player.money.currency);
  if (stash.units > 0n && sim.rng.events.chance(clamp(0.18 + leftover * 0.1 + c.heat / 400, 0.1, 0.8))) {
    const seized = multiply(stash, 0.35);
    c.stash = sub(stash, seized);
    letter(sim, byRegion(s.region, { uk: 'Police financial investigation', us: 'District attorney', de: 'Staatsanwaltschaft Berlin' }), 'Proceeds of crime', `A restraint order covers part of the money waiting for you: ${seized.units} in the smallest unit is seized pending explanation. The rest stays where it is, for now.`);
    log(sim, { kind: 'system', title: 'Stash restrained', text: `The release check seizes ${seized.units} in the smallest unit from the stash.`, significance: 3, eventId: 'release_stash_seized' });
  }
  log(sim, { kind: 'milestone', title: 'Released on licence', text: `Custody ended after ${c.prison?.monthsServed ?? 0} months. ${months} months of supervision remain.`, significance: 4, eventId: 'prison_release' });
}

/** A parole hearing played as a courtroom_trial (prison_parole) session: the board's decision comes from the module. */
export function resolveParoleSession(sim: Sim, granted: boolean): string {
  const s = sim.state;
  const c = paths(sim).crime;
  const pr = prisonOf(sim);
  pr.paroleHeard = true;
  pr.paroleHearings = (pr.paroleHearings ?? 0) + 1;
  if (!granted) {
    pr.paroleApproved = false;
    return 'Parole refused. You made your case and the panel wrote it all down; it was not, they say, quite enough. You may apply again in six months.';
  }
  releaseOnLicence(sim, true);
  letter(sim, byRegion(s.region, { uk: 'Parole Board', us: 'State Board of Parole', de: 'Strafvollstreckungskammer (sentence enforcement chamber)' }), 'Decision', 'The panel directs your release on licence. Your supervision conditions start today.');
  return 'Parole granted. You answered every question the panel put to you, and they believed most of it. You are out today, on licence.';
}

export function resolveParole(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const pr = prisonOf(sim);
  const odds = 0.12 + pr.behaviour / 200 + pr.behaviourRecord.goodMonths * 0.01 + (pr.certificates?.length ?? 0) * 0.04 + (pr.parolePreparation ?? 0) * 0.05 + (choiceId === 'remorse' ? 0.15 : 0) + (pr.alliance === 'faction' ? -0.1 : 0) - pr.prisonHeat / 400;
  pr.paroleHeard = true;
  if (sim.rng.events.chance(clamp(odds, 0.05, 0.9))) {
    pr.paroleHearings = (pr.paroleHearings ?? 0) + 1;
    releaseOnLicence(sim, true);
    letter(sim, byRegion(s.region, { uk: 'Parole Board', us: 'State Board of Parole', de: 'Strafvollstreckungskammer (sentence enforcement chamber)' }), 'Decision', 'The panel directs your release on licence. Conditions apply.');
    return 'Parole granted. You are out today, on licence, with conditions you will be reminded of often.';
  }
  pr.paroleApproved = false;
  pr.paroleHearings = (pr.paroleHearings ?? 0) + 1;
  return 'Parole refused. The panel is not satisfied that the risk you pose has reduced. Next time, perhaps.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Arrest: lawyer first, then the plea

export function arrestCard(sim: Sim): Card {
  const s = sim.state;
  const c = paths(sim).crime;
  const good = multiply(awe(sim), 4);
  const top = multiply(awe(sim), 15);
  const can = (m: ReturnType<typeof awe>) => s.player.money.units >= m.units;
  const offence = offenceName(sim);
  const youth = triedAsYouth(sim);
  const beside = besideYou(sim);
  const courtNote = `${youth ? ` ${playerAge(sim) < 18 ? 'Because of your age' : 'Because you are not yet settled in life, in the court’s words,'} the case goes to the ${youthCourt(sim)}.` : ''}${beside ? ` There will be ${beside} with you.` : ''}`;
  return {
    ...card(sim, 'path_arrest', `Charged: ${offence}`, write(sim, `A knock at six in the morning: two detectives, a warrant and ${policeCar(sim)} at the kerb. After a long day in an interview room you are charged with ${offence}.${courtNote}${c.rank >= 2 ? ' They know more about your business than you would like.' : ''} First, who is going to defend you?`), { significance: 4, interrupt: 'danger' }),
    choices: [
      { id: 'duty', label: byRegion(s.region, { uk: 'The duty solicitor', us: 'The public defender', de: 'A court-appointed defence lawyer' }), hint: 'Free, overworked, and meeting you for the first time this morning.' },
      ...(can(good) ? [{ id: 'brief', label: `A good ${byRegion(s.region, { uk: 'brief', us: 'lawyer', de: 'Anwalt' })} (${cash(sim, good)})`, hint: 'Better odds in court and a better deal on a plea.' }] : []),
      ...(can(top) ? [{ id: 'silk', label: `${byRegion(s.region, { uk: 'A top silk', us: 'A white-shoe defense team', de: 'A star defence lawyer' })} (${cash(sim, top)})`, hint: 'The best money can buy. Juries like them; prosecutors dread them.' }] : []),
    ],
  };
}

export function trialCard(sim: Sim): Card {
  const c = paths(sim).crime;
  const offence = offenceName(sim);
  const beside = besideYou(sim);
  const strength = evidenceAgainst(sim).strength;
  const held = strength >= 110 ? ' They have a great deal: things in bags, and people who saw.' : strength >= 60 ? ' They have something in a bag and somebody who will say so.' : strength >= 20 ? ' It is thinner than they are pretending.' : ' There is almost nothing in it.';
  const where = `${triedAsYouth(sim) ? ` The hearing is in the ${youthCourt(sim)}${beside ? `, with ${beside} beside you` : ''}.` : ''}${held}`;
  const choices: Card['choices'] = [
    { id: 'plead_guilty', label: 'Plead guilty', hint: 'A lighter sentence, and it is over sooner.' },
    { id: 'fight', label: 'Fight it in court', hint: 'Walk free, or go down for longer. A good lawyer helps.' },
  ];
  if (c.rank >= 2 || crewOf(c).length > 0) choices.push({ id: 'deal', label: 'Give them a name', hint: 'A much lighter sentence for information. The person you name will not forget.' });
  if (c.rank >= 3 || hasRole(c, 'muscle')) choices.push({ id: 'lean', label: 'Have a word with a witness', hint: 'People can be persuaded. It is noticed when they are.' });
  return { ...card(sim, 'path_trial', `The case against you: ${offence}`, `The papers are served, naming ${offence}.${where} Your lawyer reads them twice and asks how you would like to play it.`, { significance: 4, interrupt: 'danger' }), choices };
}

/** Lawyer chosen: pay, record it, and the disloyal talk. Returns text; the trial card follows (paths.ts queues it). */
export function resolveArrest(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const c = paths(sim).crime;
  const level: 0 | 1 | 2 = choiceId === 'silk' ? 2 : choiceId === 'brief' ? 1 : 0;
  if (level) pay(sim, multiply(awe(sim), level === 2 ? -15 : -4));
  c.defence = level;
  // Crew with little loyalty make statements: the charge gets heavier.
  const talkers = crewOf(c).filter((m) => m.loyalty < 35);
  if (talkers.length) {
    c.charge = (c.charge ?? c.heat) + 10 * talkers.length;
    for (const m of talkers) {
      const npc = s.npcs[m.npcId];
      if (npc) npc.grudge = clamp((npc.grudge ?? 0) + 3, 0, 10);
    }
    c.crew = crewOf(c).filter((m) => m.loyalty >= 35);
  }
  const who = level === 2 ? 'the best defence money can buy' : level === 1 ? 'a lawyer who returns your calls' : byRegion(s.region, { uk: 'the duty solicitor', us: 'the public defender', de: 'a court-appointed defence lawyer' });
  return `You go with ${who}.${talkers.length ? ` Worse: ${talkers.length === 1 ? 'someone in the crew has' : `${talkers.length} of the crew have`} made a statement.` : ''}`;
}

/** Monthly deep-crime upkeep: racket money, contacts lapsing, front income and raids, crew drift. */
export function tickCrimeDepth(sim: Sim): Card | undefined {
  const s = sim.state;
  const c = paths(sim).crime;
  if (c.busy === 'prison') return undefined;
  if (c.racket) {
    if (c.racket.until <= s.day || !c.active) c.racket = undefined;
    else addToStash(sim, c, multiply(c.racket.weekly, 4.3));
  }
  if (c.contacts?.length) c.contacts = c.contacts.filter((k) => k.until > s.day);
  const wars = c.active ? factionsOf(c, s.day).filter((faction) => faction.diplomacy === 'open_war') : [];
  if (wars.length && (c.crimeScale?.factionConflictLastDay === undefined || s.day - c.crimeScale.factionConflictLastDay >= 90)) {
    const scale = ensureScale(c);
    scale.factionConflictLastDay = s.day;
    if (sim.rng.events.chance(0.18 + Math.min(0.12, c.heat / 700))) {
      const rival = wars[0]!;
      nudge(c, { heat: 8, standing: -2 });
      s.player.stress = clamp(s.player.stress + 5, 0, 100);
      for (const member of crewOf(c)) member.loyalty = clamp(member.loyalty - 4, 0, 100);
      if (sim.rng.health.chance(0.12)) s.player.health = clamp(s.player.health - 6, 0, 100);
      const witness = [...crewOf(c)].sort((a, b) => a.loyalty - b.loyalty)[0];
      if (sim.rng.events.chance(0.22) && !openCases(sim).some((caseFile) => caseFile.crimeType === 'gang_conflict' && caseFile.perpetratorIds.includes(s.player.id))) {
        recordCrimeCase(sim, { crimeType: 'gang_conflict', perpetratorIds: [s.player.id, ...crewOf(c).map((member) => member.npcId)], forensicClues: ['A public feud drew attention', 'Witness accounts place the crews together'], witnessIds: witness && witness.loyalty < 45 ? [witness.npcId] : [] });
        return card(sim, 'path_crime', 'The feud reaches the case file', `${rival.name} strike back. Someone is hurt, police heat jumps and a new case links the crews. A witness may talk.`, { significance: 5, interrupt: 'danger' });
      }
      return card(sim, 'path_crime', 'A rough week on the street', `${rival.name} hit back. Your crew lose trust, stress climbs and the police take a closer look.`, { significance: 4, interrupt: 'danger' });
    }
  }
  // Clean businesses (fronts' respectable cousins) let the stash be washed through company books.
  c.cleanBusinesses = (s.business?.companies ?? []).filter((co) => co.playerManaged && co.status !== 'exited').length;
  // A taskforce forms when the heat stays high; it disbands only after a long quiet spell.
  if (c.crimeScale) {
    if (!c.crimeScale.taskforce && taskforceForms(c, sim.rng.events.next())) {
      c.crimeScale.taskforce = true;
      nudge(c, { heat: 5 });
      return card(sim, 'path_crime', 'A taskforce with your name on it', 'A superintendent gives a press conference about organised crime and a new unit gets a budget, a whiteboard and your photograph.', { significance: 4, interrupt: 'danger' });
    }
    if (c.crimeScale.taskforce && taskforceForms(c, sim.rng.events.next())) {
      c.crimeScale.taskforce = false;
      return card(sim, 'path_crime', 'The unit is stood down', 'The budget moves elsewhere, the whiteboard is wiped and the file goes in a drawer. For now.', { significance: 2 });
    }
  }
  for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty - 1, 0, 100);
  if (c.fronts?.length) {
    pay(sim, multiply(awe(sim), 0.25 * c.fronts.length));
    if (c.heat >= 60 && sim.rng.events.chance(0.04)) {
      const lost = c.fronts.shift()!;
      nudge(c, { heat: 10 });
      return card(sim, 'path_crime', 'Raided', `Uniforms at the ${lost.kind}, boxes of paperwork carried out to a van. Nothing leads back to you, quite, but the ${lost.kind} is finished.`, { significance: 3, interrupt: 'danger' });
    }
  }
  return undefined;
}

/** Laundering keeps more with fronts (paths.ts crime_launder). */
export function frontBonus(c: PathState): number {
  return Math.min(0.15, (c.fronts?.length ?? 0) * 0.05);
}

/** Court contact and lawyer shorten sentences; a lawyer improves acquittal odds (paths.ts resolveTrial). */
export function trialModifiers(sim: Sim): { acquittal: number; sentence: number } {
  const c = paths(sim).crime;
  const d = c.defence ?? 0;
  return { acquittal: d * 0.12, sentence: (1 - d * 0.1) * (hasContact(sim, 'court') ? 0.75 : 1) };
}

/** A name given to the police: the crew member (or a stranger) becomes an enemy. */
export function informOn(sim: Sim): string {
  const c = paths(sim).crime;
  const crew = crewOf(c);
  const target = crew.length ? crew[0]! : undefined;
  if (target) {
    const npc = sim.state.npcs[target.npcId];
    if (npc) npc.grudge = 10;
    c.crew = crew.slice(1);
    return npc ? `${npc.firstName} ${npc.surname}` : 'a former associate';
  }
  return 'someone higher up';
}
