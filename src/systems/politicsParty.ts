/**
 * Politics extensions (A-WS-10): found an own party (including far-right and fascist labels, modelled honestly),
 * grow it, contest elections or attempt a coup, then rule authoritatively with visible pressures and a random risk of
 * overthrow. All actions resolve through the shared action flow under the `politics` system and file Inbox entries.
 */
import { endRule } from './lawmaking';
import { statuteOf } from './statutes';
import { roomFor } from './week';
import { registerActionHandler, resolveAction, type ActionHandler } from '../engine/actions';
import { log } from '../engine/events';
import { money } from '../engine/money';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import type { ActionOutcome } from '../contracts/actions';
import type { AuthoritarianState, OwnPartyState, PartyAxes, PartyIdeology } from '../engine/state';
import { addHeadline } from '../engine/anchors';
import { contestElection, officeChoices, politicsOf, stageCoup, startCampaign } from '../paths/politics';

export const PARTY_IDEOLOGIES: readonly { id: PartyIdeology; label: string; axes: PartyAxes; note: string }[] = [
  { id: 'social_democratic', label: 'Social democratic', axes: { economy: -1, state: 1, nation: 0, liberty: 1 }, note: 'A mixed economy, a strong welfare state and elections.' },
  { id: 'liberal', label: 'Liberal', axes: { economy: 1, state: -1, nation: -1, liberty: 2 }, note: 'Markets, civil liberties and open borders.' },
  { id: 'conservative', label: 'Conservative', axes: { economy: 1, state: 1, nation: 1, liberty: 0 }, note: 'Tradition, property and a firm hand on order.' },
  { id: 'nationalist', label: 'Nationalist', axes: { economy: 0, state: 1, nation: 2, liberty: 0 }, note: 'The nation first, with a strong central state.' },
  { id: 'far_right', label: 'Far right', axes: { economy: 1, state: 2, nation: 2, liberty: -2 }, note: 'Authoritarian nationalism with open hostility to minorities.' },
  { id: 'fascist', label: 'Fascist', axes: { economy: 0, state: 2, nation: 2, liberty: -2 }, note: 'A revolutionary authoritarian nationalism that rejects democratic constraints.' },
  { id: 'socialist', label: 'Socialist', axes: { economy: -2, state: 2, nation: 0, liberty: 1 }, note: 'Public ownership and planning, decided democratically.' },
  { id: 'green', label: 'Green', axes: { economy: -1, state: 0, nation: -1, liberty: 2 }, note: 'Environment, local democracy and civil liberties.' },
  { id: 'regionalist', label: 'Regionalist', axes: { economy: 0, state: -1, nation: 1, liberty: 1 }, note: 'Power closer to home, with a distinct regional identity.' },
];

export const AUTHORITARIAN_CONTROLS = ['decrees', 'press', 'courts', 'police'] as const;
export type AuthoritarianControl = (typeof AUTHORITARIAN_CONTROLS)[number];

export function militaryMoney(sim: Sim, weeks: number) {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return money(sim.state.player.money.currency, BigInt(Math.round(Number(awe.units) * weeks)));
}

function spend(sim: Sim, weeks: number): boolean {
  const cost = militaryMoney(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, { ...cost, units: -cost.units });
  return true;
}

function ideologyFor(id: PartyIdeology) {
  return PARTY_IDEOLOGIES.find((entry) => entry.id === id);
}

function refuse(outcome: string, text: string): ActionOutcome {
  return {
    ok: false,
    outcome,
    text,
    inbox: { title: 'Party request refused', text, tone: 'warning', importance: 2 },
    tags: ['refused'],
  };
}

export function partyOf(sim: Sim): OwnPartyState | undefined {
  return sim.state.politics?.party;
}

function ensureAuthoritarian(sim: Sim): AuthoritarianState {
  const s = sim.state;
  const p = politicsOf(sim);
  p.authoritarian ??= {
    active: Boolean(p.regime),
    since: p.regime?.since ?? s.day,
    controls: { decrees: 0, press: 0, courts: 0, police: 0 },
    pressures: { unrest: 20, eliteSplit: 20, armyLoyalty: p.forces.loyalty, economy: 35, foreignPressure: 20 },
    risk: 10,
  };
  p.authoritarian.controls ??= { decrees: 0, press: 0, courts: 0, police: 0 };
  p.authoritarian.active = Boolean(p.regime);
  return p.authoritarian;
}

function refreshPressures(sim: Sim, auth: AuthoritarianState): void {
  const s = sim.state;
  const p = politicsOf(sim);
  // What the laws already do counts for as much as anything ordered on top of them (systems/statutes.ts).
  const signed = Object.values(s.statutes?.[s.country] ?? {}).filter((x) => x.by === 'decree').length;
  const c = {
    decrees: Math.max(auth.controls.decrees, Math.min(100, signed * 6)),
    press: Math.max(auth.controls.press, { licensed: 50, state: 100 }[statuteOf(s, 'press')] ?? 0),
    courts: auth.controls.courts,
    police: Math.max(auth.controls.police, statuteOf(s, 'police') === 'total' ? 100 : 0),
  };
  const unrest = clamp(Math.round(s.policyModifiers.unrestBp / 70 + c.decrees * 0.25 + c.police * 0.12 - c.courts * 0.08 + 10), 0, 100);
  const eliteSplit = clamp(Math.round(p.standing.rivals * 8 + (100 - p.forces.loyalty) * 0.3 + c.decrees * 0.18 - c.courts * 0.12), 0, 100);
  const armyLoyalty = clamp(Math.round(p.forces.loyalty + c.police * 0.08 - c.decrees * 0.05), 0, 100);
  const economy = clamp(Math.round(35 + (s.worldEconomy?.shocks.length ?? 0) * 2 + (s.policyModifiers.unrestBp > 500 ? 15 : 0) - p.forces.readiness * 0.08), 0, 100);
  const foreignPressure = clamp(Math.round((s.world?.tension ?? 20) * 0.55 + (s.world?.sanctions?.length ?? 0) * 12 + c.decrees * 0.1 + c.press * 0.08), 0, 100);
  auth.pressures = { unrest, eliteSplit, armyLoyalty, economy, foreignPressure };
  auth.risk = clamp(Math.round(unrest * 0.25 + eliteSplit * 0.25 + (100 - armyLoyalty) * 0.2 + economy * 0.15 + foreignPressure * 0.15 - (facedLately(sim, auth) ? FACED_RELIEF : 0)), 0, 100);
}

/** A new ruler has this long before the yearly check can end them. */
export const SETTLING_DAYS = 2 * 365;

/** Facing the crowd and keeping the chair quiets things for a year. */
const FACED_DAYS = 365;
const FACED_RELIEF = 12;
const facedLately = (sim: Sim, auth: AuthoritarianState): boolean => auth.faced !== undefined && sim.state.day - auth.faced < FACED_DAYS;

/** Why the ruler cannot face the crowd now (undefined = they can). */
export function faceRiskBlocker(sim: Sim): string | undefined {
  const p = sim.state.politics;
  if (!p?.regime) return 'You do not rule without a ballot.';
  if (p.authoritarian && facedLately(sim, p.authoritarian)) return 'You did this within the last year. Twice looks nervous.';
  return undefined;
}

export function authoritarianState(sim: Sim): { active: boolean; controls: AuthoritarianState['controls']; pressures: AuthoritarianState['pressures']; risk: number } | undefined {
  const s = sim.state;
  const p = s.politics;
  if (!p?.regime && !p?.authoritarian?.active) return undefined;
  const auth = ensureAuthoritarian(sim);
  refreshPressures(sim, auth);
  return { active: auth.active, controls: { ...auth.controls }, pressures: { ...auth.pressures }, risk: auth.risk };
}

const foundHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const p = politicsOf(sim);
  if (playerAge(sim) < 18) return refuse('too_young', 'You must be 18 to found a party.');
  if (p.party) return refuse('already_founded', `You already lead ${p.party.name}.`);
  const full = roomFor(sim, 'politics', { hours: 5 });
  if (full) return refuse('no_time', full);
  const name = String(request.inputs.name ?? '').trim().slice(0, 40);
  if (name.length < 2) return refuse('bad_name', 'Give the party a name of at least two letters.');
  const ideologyId = String(request.inputs.ideology ?? 'liberal') as PartyIdeology;
  const ideology = ideologyFor(ideologyId);
  if (!ideology) return refuse('bad_ideology', 'No such party ideology.');
  const axis = (key: keyof PartyAxes, fallback: number): number => {
    const raw = request.inputs[key];
    const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : fallback;
    return clamp(value, -2, 2);
  };
  const axes: PartyAxes = {
    economy: axis('economy', ideology.axes.economy),
    state: axis('state', ideology.axes.state),
    nation: axis('nation', ideology.axes.nation),
    liberty: axis('liberty', ideology.axes.liberty),
  };
  const party: OwnPartyState = {
    id: `party_${s.nextId++}`,
    name,
    ideology: ideology.id,
    label: ideology.label,
    axes,
    members: 50,
    fundsWeeks: 2,
    press: 5,
    seats: 0,
    foundedDay: s.day,
  };
  p.party = party;
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: `New party: ${name}`, text: `${ideology.label}. ${ideology.note}` });
  const text = `You found ${name} as a ${ideology.label.toLowerCase()} party. ${ideology.note}`;
  log(sim, { kind: 'milestone', title: `Party founded: ${name}`, text, significance: 5, eventId: 'politics_party_founded' });
  return {
    ok: true,
    outcome: 'party_founded',
    text,
    inbox: { title: `Party founded: ${name}`, text, tone: 'neutral', importance: 4 },
    tags: ['politics', 'party', 'founded', ideology.id],
    data: { partyId: party.id, ideology: party.ideology, label: party.label },
  };
};

const growHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const party = partyOf(sim);
  if (!party) return refuse('no_party', 'You do not lead a party.');
  const focus = String(request.inputs.focus ?? 'members');
  const attrs = s.player.attributes;
  if (focus === 'members') {
    party.members += clamp(Math.round(20 + attrs.charisma * 1.5 + attrs.assertiveness + attrs.publicSpeaking * 0.5), 15, 180);
  } else if (focus === 'funds') {
    if (!spend(sim, 0.5)) return refuse('no_money', 'Building a fund costs 0.5 weeks of income.');
    party.fundsWeeks += 3;
  } else if (focus === 'press') {
    party.press = clamp(party.press + Math.round(4 + attrs.charisma / 25 + attrs.publicSpeaking / 30), 0, 100);
  } else if (focus === 'seats') {
    if (party.members < 100) return refuse('not_ready', 'You need at least 100 members before contesting a seat locally.');
    if (party.press < 5) return refuse('not_ready', 'You need some press attention first.');
    if (party.fundsWeeks < 1) return refuse('no_funds', 'A local seat campaign needs one week of funds.');
    party.fundsWeeks -= 1;
    party.seats += 1;
  } else {
    return refuse('bad_focus', 'Choose members, funds, press or seats.');
  }
  const text = `${party.name}: ${party.members} members, ${party.press} press, ${party.fundsWeeks.toFixed(1)} weeks in funds, ${party.seats} seat(s).`;
  log(sim, { kind: 'system', title: `Party work: ${focus}`, text, significance: 2, eventId: 'politics_party_grow' });
  return {
    ok: true,
    outcome: 'party_grown',
    text,
    inbox: { title: `Party work: ${focus}`, text, tone: 'neutral', importance: 2 },
    tags: ['politics', 'party', focus],
    data: { focus, members: party.members, press: party.press, fundsWeeks: party.fundsWeeks, seats: party.seats },
  };
};

const electionHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const p = politicsOf(sim);
  const party = p.party;
  if (!party) return refuse('no_party', 'You do not lead a party.');
  if (playerAge(sim) < 18) return refuse('too_young', 'You must be 18 to stand for office.');
  if (p.regime) return refuse('no_elections', 'There are no elections. You saw to that.');
  if (p.office) return refuse('already_in_office', 'You already hold office. Stand for something higher through your party or resign first.');
  let officeId = String(request.inputs.officeId ?? '').trim();
  if (!officeId) {
    officeId = officeChoices(sim).find((choice) => choice.gate.open && choice.office.entry === 'election')?.office.id ?? '';
  }
  if (!officeId) return refuse('no_seat', 'No seat is open to you under the party gates.');
  let district = '';
  try {
    const campaign = startCampaign(sim, {
      officeId,
      party: party.name,
      planks: [`${party.label} platform`, 'Party members first'],
      funding: 'grassroots',
      groundGame: clamp(20 + party.members / 10, 0, 100),
      media: clamp(party.press * 3, 0, 100),
    });
    district = campaign.district;
    const bonus = clamp(party.members / 12 + party.press * 0.45 + party.seats * 2, 0, 55);
    campaign.support = clamp(campaign.support + bonus, 0, 95);
  } catch (error) {
    return refuse('not_eligible', error instanceof Error ? error.message : 'You cannot stand for that seat.');
  }
  const result = contestElection(sim);
  if (result.won) party.seats += 1;
  const title = result.won ? `Election won: ${party.name}` : `Election lost: ${party.name}`;
  const text = `${result.text} Party support was ${result.support} with odds of ${result.odds.toFixed(2)}.`;
  return {
    ok: true,
    outcome: result.won ? 'election_won' : 'election_lost',
    text,
    inbox: { title, text, tone: result.won ? 'good' : 'warning', importance: result.won ? 5 : 3 },
    refs: { places: district ? [district] : [] },
    tags: ['politics', 'party', 'election', result.won ? 'won' : 'lost', party.ideology],
    data: { won: result.won, support: result.support, odds: Number(result.odds.toFixed(3)), seats: party.seats, officeId },
  };
};

const coupHandler: ActionHandler = (sim): ActionOutcome => {
  const s = sim.state;
  const p = politicsOf(sim);
  const party = p.party;
  if (!party) return refuse('no_party', 'You need a party or a command behind you to attempt a coup.');
  if (p.regime) return refuse('already_in_power', 'You already rule without a ballot.');
  const result = stageCoup(sim);
  if (!result.attempted) return refuse('coup_not_possible', result.text);
  if (result.won) {
    const auth = ensureAuthoritarian(sim);
    auth.active = true;
    auth.since = s.day;
    refreshPressures(sim, auth);
    const text = `${result.text} Your party, ${party.name}, is now the only legal political force. Decrees, press, courts and police are yours to extend — and so are the pressures and the risk.`;
    return {
      ok: true,
      outcome: 'coup_won',
      text,
      inbox: { title: 'Emergency powers', text, tone: 'warning', importance: 5 },
      refs: { places: [] },
      tags: ['politics', 'party', 'coup', 'won', party.ideology],
      data: { won: true, fate: result.fate, risk: auth.risk, unrest: auth.pressures.unrest },
    };
  }
  return {
    ok: true,
    outcome: 'coup_lost',
    text: result.text,
    inbox: { title: 'Coup failed', text: result.text, tone: 'bad', importance: 5 },
    tags: ['politics', 'party', 'coup', 'lost', party.ideology],
    data: { won: false, fate: result.fate },
  };
};

const controlHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const p = politicsOf(sim);
  if (!p.regime) return refuse('not_authoritarian', 'You do not rule without a ballot.');
  const control = String(request.inputs.control ?? '') as AuthoritarianControl;
  if (!AUTHORITARIAN_CONTROLS.includes(control)) return refuse('bad_control', 'Choose decrees, press, courts or police.');
  const auth = ensureAuthoritarian(sim);
  auth.controls[control] = clamp(auth.controls[control] + 20, 0, 100);
  refreshPressures(sim, auth);
  const pr = auth.pressures;
  const text = `Control extended: ${control} ${auth.controls[control]}. Pressures: unrest ${pr.unrest}, elite split ${pr.eliteSplit}, army loyalty ${pr.armyLoyalty}, economy ${pr.economy}, foreign pressure ${pr.foreignPressure}. Risk of overthrow ${auth.risk}%.`;
  log(sim, { kind: 'system', title: `Authoritarian control: ${control}`, text, significance: 2, eventId: 'politics_authoritarian_control' });
  return {
    ok: true,
    outcome: 'control_extended',
    text,
    inbox: { title: `Authoritarian control: ${control}`, text, tone: 'warning', importance: 3 },
    tags: ['politics', 'authoritarian', control],
    data: {
      control,
      value: auth.controls[control],
      risk: auth.risk,
      unrest: pr.unrest,
      eliteSplit: pr.eliteSplit,
      armyLoyalty: pr.armyLoyalty,
      economy: pr.economy,
      foreignPressure: pr.foreignPressure,
    },
  };
};

const checkHandler: ActionHandler = (sim, request, rng): ActionOutcome => {
  const s = sim.state;
  const p = politicsOf(sim);
  if (!p.regime) return { ok: false, outcome: 'not_authoritarian', text: 'No authoritarian regime is in power.', tags: ['politics', 'authoritarian', 'none'] };
  const byChoice = request.origin === 'player_choice';
  const why = byChoice ? faceRiskBlocker(sim) : undefined;
  if (why) return refuse('too_soon', why);
  const auth = ensureAuthoritarian(sim);
  refreshPressures(sim, auth);
  // It takes people a while to get organised, unless you go out and ask them.
  const odds = byChoice || s.day - p.regime.since >= SETTLING_DAYS ? clamp(auth.risk / 400, 0.03, 0.35) : 0;
  const overthrown = rng.next() < odds;
  const pr = auth.pressures;
  if (overthrown) {
    endRule(sim, 'fallen');
    addHeadline(sim, {
      kind: 'divergence',
      title: 'The regime falls',
      text: `Street unrest, elite splits and foreign pressure bring the government down. Risk was ${auth.risk}%.`,
    });
    const text = `The regime is overthrown. Unrest ${pr.unrest}, elite split ${pr.eliteSplit}, army loyalty ${pr.armyLoyalty}, economy ${pr.economy}, foreign pressure ${pr.foreignPressure}.`;
    log(sim, { kind: 'milestone', title: 'Regime overthrown', text, significance: 5, eventId: 'politics_overthrown' });
    return {
      ok: true,
      outcome: 'overthrown',
      text,
      inbox: { title: 'Regime overthrown', text, tone: 'bad', importance: 5 },
      tags: ['politics', 'authoritarian', 'overthrown'],
      data: { risk: auth.risk, unrest: pr.unrest, eliteSplit: pr.eliteSplit, armyLoyalty: pr.armyLoyalty, economy: pr.economy, foreignPressure: pr.foreignPressure },
    };
  }
  if (byChoice) {
    auth.faced = s.day;
    refreshPressures(sim, auth);
    const text = 'You walk out in front of them with no script and no coat. Somebody shouts, then more people shout at the shouting. You are still in the chair, and for a year nobody will want to be first to try it.';
    log(sim, { kind: 'milestone', title: 'You faced the crowd', text, significance: 4, eventId: 'politics_faced' });
    return { ok: true, outcome: 'regime_survives', text, tags: ['politics', 'authoritarian', 'survives'], data: { risk: auth.risk } };
  }
  const text = `The regime survives. Pressures: unrest ${pr.unrest}, elite split ${pr.eliteSplit}, army loyalty ${pr.armyLoyalty}, economy ${pr.economy}, foreign pressure ${pr.foreignPressure}. Risk ${auth.risk}%.`;
  return {
    ok: true,
    outcome: 'regime_survives',
    text,
    ...(auth.risk >= 70 ? { inbox: { title: 'Authoritarian pressures rise', text, tone: 'warning' as const, importance: 4 } } : {}),
    tags: ['politics', 'authoritarian', 'survives'],
    data: { risk: auth.risk, unrest: pr.unrest, eliteSplit: pr.eliteSplit, armyLoyalty: pr.armyLoyalty, economy: pr.economy, foreignPressure: pr.foreignPressure },
  };
};

registerActionHandler('politics', 'found_party', foundHandler);
registerActionHandler('politics', 'grow_party', growHandler);
registerActionHandler('politics', 'contest_party_election', electionHandler);
registerActionHandler('politics', 'attempt_party_coup', coupHandler);
registerActionHandler('politics', 'authoritarian_control', controlHandler);
registerActionHandler('politics', 'authoritarian_check', checkHandler);

export function foundParty(sim: Sim, input: { name: string; ideology: PartyIdeology; economy?: number; state?: number; nation?: number; liberty?: number }) {
  return resolveAction(sim, {
    system: 'politics',
    kind: 'found_party',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: {
      name: input.name,
      ideology: input.ideology,
      ...(input.economy !== undefined ? { economy: input.economy } : {}),
      ...(input.state !== undefined ? { state: input.state } : {}),
      ...(input.nation !== undefined ? { nation: input.nation } : {}),
      ...(input.liberty !== undefined ? { liberty: input.liberty } : {}),
    },
    stream: 'political',
    refs: {},
  });
}

export function growParty(sim: Sim, focus: 'members' | 'funds' | 'press' | 'seats') {
  return resolveAction(sim, {
    system: 'politics',
    kind: 'grow_party',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { focus },
    stream: 'political',
    refs: {},
  });
}

export function contestPartyElection(sim: Sim, officeId?: string) {
  return resolveAction(sim, {
    system: 'politics',
    kind: 'contest_party_election',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { ...(officeId ? { officeId } : {}) },
    stream: 'political',
    refs: {},
  });
}

export function attemptPartyCoup(sim: Sim) {
  return resolveAction(sim, {
    system: 'politics',
    kind: 'attempt_party_coup',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: {},
    stream: 'political',
    refs: {},
  });
}

export function extendAuthoritarianControl(sim: Sim, control: AuthoritarianControl) {
  return resolveAction(sim, {
    system: 'politics',
    kind: 'authoritarian_control',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { control },
    stream: 'political',
    refs: {},
  });
}

/** Step out and settle it now: the same roll as the yearly check, by choice. Survive it and the risk drops for a year. */
export function faceTheRisk(sim: Sim) {
  return resolveAction(sim, {
    system: 'politics',
    kind: 'authoritarian_check',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: {},
    stream: 'political',
    refs: {},
  });
}

/** Yearly authoritarian weather check through the shared flow: refreshes visible pressures and rolls overthrow risk. */
export function authoritarianTick(sim: Sim): void {
  const s = sim.state;
  if (!s.politics?.regime && !s.politics?.authoritarian?.active) return;
  resolveAction(sim, {
    system: 'politics',
    kind: 'authoritarian_check',
    actor: { type: 'system', name: 'authoritarian pressures' },
    origin: 'monthly_tick',
    inputs: {},
    stream: 'political',
    refs: {},
  });
}
