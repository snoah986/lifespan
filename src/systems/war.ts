/**
 * War campaign (A-WS-08): a simplified theatre campaign with clear goals, monthly turns, supply, morale, weariness,
 * casualties, peace talks and peace deals. Politics decides entry, alliances and budget (existing politics actions and
 * forces budget); commanders plan campaigns. Every turn and order resolves through the shared action flow on the
 * `political` stream and writes an Inbox entry when something happens.
 */
import { commandsForces } from './uniform';
import { officeById } from '../paths/politicsOffices';
import { pace, tooSoon } from '../engine/pace';
import { registerActionHandler, resolveAction, type ActionHandler } from '../engine/actions';
import { log } from '../engine/events';
import { clamp, newId, type Sim } from '../engine/sim';
import type { GameState, WarCampaign, WarGoal, WarPlan, WarRecord, WarRegionState } from '../engine/state';
import type { ActionOutcome } from '../contracts/actions';
import { appendEconomyShock, applySanctionShock } from './economy';
import { activeSanctionsAt } from '../world/worldPacks';
import { yearOfDay } from '../engine/calendar';

export interface WarCountry {
  id: string;
  name: string;
  /** Relative military weight, 0–100. */
  strength: number;
  /** The power that will object loudest to an attack on it. */
  patron?: string;
  theatre: string;
  goal: WarGoal;
  regions: readonly string[];
}

/** Countries and theatres behind the war campaign. Replaces the old generic WAR_TARGETS list. */
export const WAR_COUNTRIES: readonly WarCountry[] = [
  {
    id: 'argentina',
    name: 'Argentina',
    strength: 38,
    theatre: 'South Atlantic',
    goal: 'take_region',
    regions: ['Outer islands', 'Sound approaches', 'Coastal airfield'],
  },
  {
    id: 'iraq',
    name: 'Iraq',
    strength: 30,
    patron: 'the United States',
    theatre: 'Desert theatre',
    goal: 'force_terms',
    regions: ['Border crossings', 'Supply corridor', 'Capital approaches'],
  },
  {
    id: 'gulf_state',
    name: 'a Gulf state',
    strength: 46,
    patron: 'the United States',
    theatre: 'Gulf theatre',
    goal: 'take_region',
    regions: ['Coastal plain', 'Air bases', 'Oil terminals'],
  },
  {
    id: 'balkan_state',
    name: 'a Balkan state',
    strength: 34,
    patron: 'NATO',
    theatre: 'Balkan theatre',
    goal: 'hold_regions',
    regions: ['Northern valley', 'Rail corridor', 'Border ridge'],
  },
  {
    id: 'continental_power',
    name: 'a continental power',
    strength: 72,
    patron: 'the European Union',
    theatre: 'Continental theatre',
    goal: 'force_terms',
    regions: ['Frontier plains', 'River crossings', 'Industrial basin'],
  },
  {
    id: 'pacific_power',
    name: 'a Pacific power',
    strength: 84,
    patron: 'the United Nations',
    theatre: 'Pacific theatre',
    goal: 'force_terms',
    regions: ['Outer islands', 'Sea lanes', 'Fleet anchorage'],
  },
  {
    id: 'korea',
    name: 'Korea',
    strength: 48,
    patron: 'the United Nations',
    theatre: 'Korean peninsula',
    goal: 'hold_regions',
    regions: ['Pusan perimeter', 'Central front', 'Northern approaches'],
  },
  {
    id: 'sinai',
    name: 'Egypt',
    strength: 42,
    patron: 'the United States',
    theatre: 'Sinai and canal',
    goal: 'take_region',
    regions: ['Canal zone', 'Sinai passes', 'Airfields'],
  },
];

export const WAR_PLAN_OPTIONS: readonly { id: WarPlan; label: string; hint: string; lawful: boolean }[] = [
  { id: 'attack', label: 'Attack', hint: 'Push on a contested region. Strong, but costs supply and lives.', lawful: true },
  { id: 'hold', label: 'Hold', hint: 'Dig in, rest and protect what you hold.', lawful: true },
  { id: 'supply', label: 'Supply', hint: 'Restore supply and morale. No ground gained this month.', lawful: true },
  { id: 'air', label: 'Air campaign', hint: 'Strike from the air: lower casualties, weaker ground effect.', lawful: true },
  { id: 'sea', label: 'Sea campaign', hint: 'Sea lanes and blockade: steady pressure on the enemy.', lawful: true },
  { id: 'target_civilians', label: 'Target civilians', hint: 'Unlawful: strikes on civilian areas. Creates a war-crime incident and diplomatic fallout.', lawful: false },
  { id: 'mistreat_prisoners', label: 'Mistreat prisoners', hint: 'Unlawful: abuse of prisoners. Creates a war-crime incident and diplomatic fallout.', lawful: false },
  { id: 'banned_weapons', label: 'Banned weapons', hint: 'Unlawful: use of banned weapons. Creates a war-crime incident and diplomatic fallout.', lawful: false },
];

const UNLAWFUL_PLANS: readonly WarPlan[] = ['target_civilians', 'mistreat_prisoners', 'banned_weapons'];
const OFFENSIVE_PLANS: readonly WarPlan[] = ['attack', 'air', 'sea'];

export function warCountry(id: string): WarCountry | undefined {
  return WAR_COUNTRIES.find((country) => country.id === id);
}

function targetOf(war: WarRecord): WarCountry {
  const found = warCountry(war.targetId);
  if (found) return found;
  const name = war.targetId.replace(/_/g, ' ');
  return { id: war.targetId, name, strength: 40, theatre: 'Frontier theatre', goal: 'force_terms', regions: ['Border region', 'Supply route', 'Approach road'] };
}

function politicsForces(sim: Sim): { troops: number; readiness: number; morale: number; loyalty: number; budgetWeeks: number } {
  const f = sim.state.politics?.forces;
  return {
    troops: f?.troops ?? 40_000,
    readiness: f?.readiness ?? 45,
    morale: f?.morale ?? 55,
    loyalty: f?.loyalty ?? 40,
    budgetWeeks: f?.budgetWeeks ?? 6,
  };
}

/** Politics entry sets the opening campaign from forces and budget; commanders then plan turns. */
export function createWarCampaign(sim: Sim, target: WarCountry, goalOverride?: WarGoal): WarCampaign {
  const f = politicsForces(sim);
  const targetCode: Record<string, string> = { argentina: 'ARG', iraq: 'IRQ', gulf_state: 'SAU', balkan_state: 'SRB', continental_power: 'RUS', pacific_power: 'PRK', korea: 'PRK', sinai: 'EGY', vietnam_war_1955: 'VNM', afghanistan_2001: 'AFG' };
  const code = targetCode[target.id];
  const sanctionsPressure = code
    ? activeSanctionsAt(sim.content.sanctionsRegimes, yearOfDay(sim.state.day)).filter((regime) => regime.target === code).reduce((sum, regime) => sum + regime.outputHitBp, 0)
    : 0;
  return {
    theatre: target.theatre,
    goal: goalOverride ?? target.goal,
    phase: 'opening',
    supply: clamp(Math.round(42 + f.budgetWeeks * 3 + f.readiness * 0.25), 30, 95),
    morale: clamp(Math.round(36 + f.morale * 0.3 + f.loyalty * 0.15), 30, 95),
    enemyStrength: clamp(target.strength - Math.min(15, Math.round(sanctionsPressure / 300)), 15, 100),
    playerStrength: clamp(Math.round(30 + f.readiness * 0.4 + f.morale * 0.15 + f.troops / 2500), 25, 95),
    regions: target.regions.map((name, index) => ({ id: `${target.id}_${index}`, name, control: 'contested' as const })),
    turn: 0,
    budgetWeeks: f.budgetWeeks,
  };
}

export function ensureWarCampaign(sim: Sim, war: WarRecord): WarCampaign {
  war.campaign ??= createWarCampaign(sim, targetOf(war));
  return war.campaign;
}

/** Start a new war campaign from history or tension (used by systems/warHistory.ts). */
export function startWarCampaign(sim: Sim, target: WarCountry, opts: { goal?: WarGoal } = {}): WarRecord {
  const s = sim.state;
  const world = (s.world ??= {});
  world.wars ??= [];
  const war: WarRecord = {
    id: `war_${s.nextId++}`,
    targetId: target.id,
    startedDay: s.day,
    weariness: 4,
    casualties: 0,
    campaign: createWarCampaign(sim, target, opts.goal),
  };
  world.wars.push(war);
  world.tension = clamp((world.tension ?? 20) + 8, 0, 100);
  return war;
}

export function warPlanOptions(): typeof WAR_PLAN_OPTIONS {
  return WAR_PLAN_OPTIONS;
}

export function canPlanWar(sim: Sim): boolean {
  const s = sim.state;
  return Boolean(commandsForces(s) || s.politics?.regime || s.politics?.office?.portfolio === 'defence');
}

export function warSummary(sim: Sim, warId: string): WarCampaign | undefined {
  const war = sim.state.world?.wars?.find((item) => item.id === warId);
  return war?.campaign;
}

function goalMet(campaign: WarCampaign): boolean {
  const taken = campaign.regions.filter((region) => region.control === 'taken').length;
  const lost = campaign.regions.filter((region) => region.control === 'lost').length;
  switch (campaign.goal) {
    case 'take_region':
      return taken >= 1;
    case 'hold_regions':
      return lost === 0 && campaign.turn >= 2;
    case 'defend_ally':
      return campaign.enemyStrength <= 25 || (lost === 0 && campaign.turn >= 2);
    case 'force_terms':
      return campaign.enemyStrength <= 30 || taken >= 2;
  }
}

function sanction(sim: Sim, by: string, actionId?: string): void {
  const s = sim.state;
  const world = (s.world ??= {});
  world.sanctions ??= [];
  if (!world.sanctions.some((entry) => entry.by === by)) {
    world.sanctions.push({ by, since: s.day });
    applySanctionShock(sim, by, { ...(actionId ? { causedBy: actionId } : {}) });
  }
}

function refuse(outcome: string, text: string): ActionOutcome {
  return {
    ok: false,
    outcome,
    text,
    inbox: { title: 'War council refused', text, tone: 'warning', importance: 2 },
    tags: ['refused'],
  };
}

function pushEconomyShock(sim: Sim, war: WarRecord, actionId: string): void {
  appendEconomyShock(
    sim,
    { scope: 'national', sector: 'defence', outputBp: -60, jobsBp: -15, confidence: -2, months: 6 },
    { actionId, announce: false },
  );
  void war;
}

const planHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const warId = String(request.inputs.warId ?? '');
  const plan = String(request.inputs.plan ?? '') as WarPlan;
  const war = s.world?.wars?.find((item) => item.id === warId && item.endedDay === undefined);
  if (!war) return refuse('missing_war', 'There is no active war.');
  if (!canPlanWar(sim)) return refuse('not_commander', 'Only a commander or the defence minister can plan the campaign.');
  const option = WAR_PLAN_OPTIONS.find((item) => item.id === plan);
  if (!option) return refuse('bad_plan', 'No such campaign plan.');
  const campaign = ensureWarCampaign(sim, war);
  if (campaign.phase === 'peace_talks') return refuse('peace_pending', 'Peace talks are open; a new plan can wait.');
  campaign.plan = plan;
  const text = option.lawful
    ? `The campaign plan is set to ${option.label.toLowerCase()}. ${option.hint}`
    : `The campaign plan calls for ${option.label.toLowerCase()}. This is an unlawful order and will create a war-crime incident if carried out.`;
  const country = targetOf(war);
  log(sim, { kind: 'system', title: `Campaign plan: ${option.label}`, text, significance: option.lawful ? 2 : 4, eventId: 'war_plan' });
  return {
    ok: true,
    outcome: option.lawful ? 'plan_set' : 'unlawful_plan_set',
    text,
    inbox: { title: `Campaign plan: ${option.label}`, text, tone: option.lawful ? 'neutral' : 'warning', importance: option.lawful ? 2 : 4 },
    refs: { warIds: [war.id], places: [country.name] },
    tags: ['war', 'plan', option.lawful ? 'lawful' : 'unlawful', plan],
    data: { warId: war.id, plan, lawful: option.lawful },
  };
};

const turnHandler: ActionHandler = (sim, request, rng): ActionOutcome => {
  const s = sim.state;
  const warId = String(request.inputs.warId ?? request.inputs.target ?? '');
  const war = s.world?.wars?.find((item) => item.id === warId && item.endedDay === undefined);
  if (!war) return refuse('missing_war', 'There is no active war.');
  const campaign = ensureWarCampaign(sim, war);
  if (campaign.phase === 'peace_talks' || campaign.phase === 'ended') {
    return { ok: false, outcome: 'peace_pending', text: 'The campaign is waiting on peace talks.', tags: ['war', 'waiting'] };
  }
  // A month of war takes a month, whoever gives the order.
  const soon = tooSoon(sim, `war:${war.id}`);
  if (soon) return refuse('too_soon', soon);
  pace(sim, `war:${war.id}`);
  const country = targetOf(war);
  const f = politicsForces(sim);
  // Politics decides the overall budget; a changed budget feeds directly into this month's supply and odds.
  campaign.budgetWeeks = f.budgetWeeks;
  const plan = campaign.plan ?? 'hold';
  const unlawful = UNLAWFUL_PLANS.includes(plan);
  const offensive = OFFENSIVE_PLANS.includes(plan);
  let supply = campaign.supply;
  let morale = campaign.morale;
  let enemy = campaign.enemyStrength;
  let player = campaign.playerStrength;
  const planBonus =
    plan === 'attack' ? 0.1 : plan === 'air' ? 0.08 : plan === 'sea' ? 0.06 : plan === 'hold' ? -0.04 : plan === 'supply' ? -0.02 : 0.12;
  let chance = 0.4 + planBonus + (player - enemy) / 180 + morale / 400 + supply / 500 + (campaign.budgetWeeks - 6) * 0.015;
  chance = clamp(chance, 0.08, 0.92);
  const success = rng.next() < chance;
  let casualtiesThisTurn = rng.int(30, 80) + (success ? 0 : rng.int(80, 220));
  if (plan === 'supply') {
    supply += 22;
    morale += 4;
  } else if (plan === 'hold') {
    supply -= 4;
    if (success) morale += 4;
    else {
      const next = campaign.regions.find((region) => region.control === 'contested');
      if (next) next.control = 'lost';
    }
  } else if (offensive) {
    supply -= plan === 'air' ? 7 : plan === 'sea' ? 6 : 10;
    if (success) {
      const next = campaign.regions.find((region) => region.control === 'contested');
      if (next) next.control = 'taken';
      enemy -= plan === 'air' ? 10 : plan === 'sea' ? 6 : 12;
      morale += 4;
    } else {
      morale -= 9;
      player -= 4;
    }
  } else if (plan === 'target_civilians' || plan === 'banned_weapons') {
    supply -= 8;
    enemy -= success ? 8 : 4;
    morale -= 3;
  } else if (plan === 'mistreat_prisoners') {
    supply -= 2;
    enemy -= 2;
    morale -= 4;
  }
  campaign.supply = clamp(Math.round(supply), 0, 100);
  campaign.morale = clamp(Math.round(morale), 0, 100);
  campaign.enemyStrength = clamp(Math.round(enemy), 0, 100);
  campaign.playerStrength = clamp(Math.round(player), 0, 100);
  campaign.turn += 1;
  war.casualties += casualtiesThisTurn;
  war.weariness = clamp(war.weariness + 4 + Math.round(casualtiesThisTurn / 150), 0, 100);
  const world = (s.world ??= {});
  world.tension = clamp((world.tension ?? 20) + (unlawful ? 10 : 2), 0, 100);
  pushEconomyShock(sim, war, request.id);
  const taken = campaign.regions.filter((region) => region.control === 'taken').length;
  const lost = campaign.regions.filter((region) => region.control === 'lost').length;

  const incidents: NonNullable<ActionOutcome['incidents']> = [];
  let inbox: ActionOutcome['inbox'];
  let outcome = success ? 'turn_won' : 'turn_lost';
  if (unlawful) {
    outcome = 'war_crime_ordered';
    incidents.push({
      kind: 'war_crime',
      place: { where: war.targetId, country: country.name },
      offenderIds: [s.player.id],
      victimIds: [],
      witnessIds: [],
      evidence: [
        { kind: 'document', strength: 55, heldBy: 'international court', note: 'Orders and radio logs from the operation.' },
        { kind: 'witness', strength: 45, heldBy: 'international court', note: 'Statements from people who saw the operation.' },
      ],
      severity: 5,
      summary: `An unlawful order was carried out in the war against ${country.name}: ${plan.replace(/_/g, ' ')}.`,
      jurisdiction: 'international',
    });
    sanction(sim, country.name, request.id);
    sanction(sim, 'United Nations', request.id);
    if (country.patron && world.alliances) world.alliances = world.alliances.filter((ally) => ally !== country.patron);
    const text = `Forces under your command carried out an unlawful order in ${country.name}. An international incident is opened, sanctions follow, and the war's aims are no cleaner for it.`;
    inbox = { title: `War crime incident: ${country.name}`, text, tone: 'bad', importance: 5 };
    log(sim, { kind: 'milestone', title: `War crime: ${country.name}`, text, significance: 5, eventId: 'war_crime' });
  }
  if (campaign.supply <= 0 || campaign.morale <= 0 || lost >= campaign.regions.length) {
    war.endedDay = s.day;
    campaign.phase = 'ended';
    campaign.outcome = 'defeat';
    outcome = 'war_lost';
    inbox = {
      title: `Defeat: ${country.name}`,
      text: `The campaign collapses. Supply and morale are gone, ${war.casualties.toLocaleString('en-GB')} casualties are on the record, and the government falls back on damage control.`,
      tone: 'bad',
      importance: 5,
    };
    log(sim, { kind: 'milestone', title: `Defeat in ${country.name}`, text: inbox.text, significance: 5, eventId: 'war_defeat' });
  } else if (goalMet(campaign) || campaign.enemyStrength <= 35 || war.weariness >= 55) {
    campaign.phase = 'peace_talks';
    campaign.talksSince = s.day;
    campaign.peaceOffered = true;
    if (!unlawful) {
      outcome = 'peace_talks_open';
      inbox = {
        title: `Peace talks open: ${country.name}`,
        text: `The campaign has reached a point where terms are possible. Supply ${campaign.supply}, morale ${campaign.morale}, enemy strength ${campaign.enemyStrength}, weariness ${Math.round(war.weariness)}. A peace deal can end the war before total defeat.`,
        tone: 'neutral',
        importance: 4,
      };
      log(sim, { kind: 'milestone', title: `Peace talks: ${country.name}`, text: inbox.text, significance: 4, eventId: 'war_peace_talks' });
    }
  } else {
    campaign.phase = campaign.enemyStrength < country.strength ? 'advance' : campaign.morale < 35 ? 'retreat' : 'stalemate';
  }
  if (inbox && outcome !== 'war_crime_ordered' && outcome !== 'war_lost' && !unlawful) {
    inbox = {
      ...inbox,
      text: `${inbox.text} ${success ? 'The month favours your forces.' : 'The month goes against your forces.'}`,
    };
  }
  return {
    ok: true,
    outcome,
    text: `Campaign turn ${campaign.turn} in ${country.theatre}: plan ${plan.replace(/_/g, ' ')}, ${success ? 'success' : 'setback'}. Supply ${campaign.supply}, morale ${campaign.morale}, enemy ${campaign.enemyStrength}, weariness ${Math.round(war.weariness)}, ${casualtiesThisTurn.toLocaleString('en-GB')} casualties this month.`,
    ...(inbox ? { inbox } : {}),
    ...(incidents.length ? { incidents } : {}),
    refs: { warIds: [war.id], places: [country.name] },
    tags: ['war', 'turn', plan, success ? 'success' : 'setback', ...(unlawful ? ['unlawful'] : [])],
    data: {
      warId: war.id,
      turn: campaign.turn,
      plan,
      success,
      supply: campaign.supply,
      morale: campaign.morale,
      enemyStrength: campaign.enemyStrength,
      weariness: Math.round(war.weariness),
      taken,
      lost,
      ...(campaign.peaceOffered ? { peaceOffered: true } : {}),
    },
  };
};

const peaceHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const warId = String(request.inputs.warId ?? request.inputs.target ?? '');
  const war = s.world?.wars?.find((item) => item.id === warId && item.endedDay === undefined);
  if (!war) return refuse('missing_war', 'There is no active war.');
  if (request.actor.type === 'player' && !canPlanWar(sim) && !s.politics?.office && !s.player.office) return refuse('not_yours', 'That is for the government to sign.');
  const campaign = ensureWarCampaign(sim, war);
  const country = targetOf(war);
  const terms = ['ceasefire', 'status_quo', 'victory'].includes(String(request.inputs.terms)) ? String(request.inputs.terms) : 'ceasefire';
  const met = goalMet(campaign);
  if (!(campaign.peaceOffered || war.weariness >= 45 || campaign.enemyStrength <= 40 || met)) {
    return refuse('no_peace_mandate', 'Neither side is ready for terms yet. Keep fighting or build more pressure.');
  }
  if (terms === 'victory' && !met) return refuse('terms_refused', 'The other side will not sign terms as a defeated power while its forces still stand.');
  war.endedDay = s.day;
  campaign.phase = 'ended';
  campaign.peaceOffered = false;
  campaign.peaceTerms = terms;
  campaign.outcome = terms === 'victory' ? 'victory' : terms === 'ceasefire' ? 'ceasefire' : 'peace';
  const world = (s.world ??= {});
  world.tension = clamp((world.tension ?? 20) - 8, 0, 100);
  const text =
    terms === 'victory'
      ? `Peace signed with ${country.name} on your terms. The campaign's goals are met, and the treaty says so.`
      : terms === 'status_quo'
        ? `Peace signed with ${country.name} on the lines held. Nobody calls it a victory; the guns stop.`
        : `A ceasefire is signed with ${country.name}. The war ends before total defeat and the terms stay in the world's record.`;
  log(sim, { kind: 'milestone', title: `Peace signed: ${country.name}`, text, significance: 5, eventId: 'war_peace_signed' });
  return {
    ok: true,
    outcome: 'peace_signed',
    text,
    inbox: { title: `Peace signed: ${country.name}`, text, tone: 'good', importance: 5 },
    refs: { warIds: [war.id], places: [country.name] },
    tags: ['war', 'peace', terms, campaign.outcome],
    data: { warId: war.id, terms, outcome: campaign.outcome, turn: campaign.turn },
  };
};

registerActionHandler('war', 'plan_campaign', planHandler);
registerActionHandler('war', 'resolve_turn', turnHandler);
registerActionHandler('war', 'peace_deal', peaceHandler);

export function planCampaign(sim: Sim, warId: string, plan: WarPlan) {
  return resolveAction(sim, {
    system: 'war',
    kind: 'plan_campaign',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { warId, plan },
    stream: 'political',
    refs: { warIds: [warId] },
  });
}

export function resolveWarTurn(sim: Sim, warId: string) {
  return resolveAction(sim, {
    system: 'war',
    kind: 'resolve_turn',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { warId },
    stream: 'political',
    refs: { warIds: [warId] },
  });
}

export function peaceDeal(sim: Sim, warId: string, terms: 'ceasefire' | 'status_quo' | 'victory' = 'ceasefire') {
  return resolveAction(sim, {
    system: 'war',
    kind: 'peace_deal',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { warId, terms },
    stream: 'political',
    refs: { warIds: [warId] },
  });
}

/** How long talks run before both sides sign a ceasefire by themselves. */
const TALKS_DAYS = 120;

const led = (s: GameState): boolean => Boolean(s.politics?.regime) || officeById(s.politics?.office?.officeId)?.tier === 'executive';

/** Monthly campaign tick: every active war resolves one turn through the shared action flow. */
export function warTick(sim: Sim): void {
  for (const war of sim.state.world?.wars ?? []) {
    if (war.endedDay !== undefined) continue;
    const campaign = ensureWarCampaign(sim, war);
    if (led(sim.state) && !UNLAWFUL_PLANS.includes(campaign.plan ?? 'hold')) {
      // Whoever runs the country runs it front by front (systems/fronts.ts), talks or no talks.
      resolveAction(sim, { system: 'war', kind: 'front_month', actor: { type: 'system', name: 'campaign headquarters' }, origin: 'monthly_tick', inputs: { warId: war.id }, stream: 'political' });
      continue;
    }
    if (campaign.phase === 'peace_talks') {
      // Talks end with or without the player: a few months, then a ceasefire.
      campaign.talksSince ??= sim.state.day;
      if (sim.state.day - campaign.talksSince >= TALKS_DAYS) resolveAction(sim, { system: 'war', kind: 'peace_deal', actor: { type: 'system', name: 'the negotiators' }, origin: 'monthly_tick', inputs: { warId: war.id, terms: 'ceasefire' }, stream: 'political', refs: { warIds: [war.id] } });
      continue;
    }
    if (campaign.phase === 'ended') continue;
    resolveAction(sim, {
      system: 'war',
      kind: 'resolve_turn',
      actor: { type: 'system', name: 'campaign headquarters' },
      origin: 'monthly_tick',
      inputs: { warId: war.id },
      stream: 'political',
    });
    // A leader's unlawful order is carried out once. It is not a standing one.
    if (led(sim.state)) delete campaign.plan;
  }
}

/** File a senior commander's readiness assessment into an active campaign before its next turn. */
export function commandResult(sim: Sim, warId: string) {
  registerActionHandler('war', 'command_result', (live, request): ActionOutcome => {
    const id = String(request.inputs.warId ?? '');
    const war = live.state.world?.wars?.find((item) => item.id === id && item.endedDay === undefined);
    if (!war) return refuse('missing_war', 'There is no active campaign to command.');
    if (!commandsForces(live.state)) return refuse('not_commander', 'This campaign board belongs to a senior serving officer.');
    const unit = live.state.uniform?.as === 'military' ? live.state.uniform.unitState : undefined;
    if (!unit) return refuse('no_readiness_report', 'The unit has not filed a readiness report.');
    const campaign = ensureWarCampaign(live, war);
    const marker = `war_command:${id}:${campaign.turn}`;
    if (unit.decisions.some((decision) => decision.id === marker)) return refuse('already_commanded', 'The unit has already filed its assessment for this turn.');
    const condition = Math.round((unit.readiness + unit.morale + unit.supplies + unit.discipline) / 4);
    const modifier = clamp(Math.round((condition - 50) / 10), -5, 5);
    campaign.playerStrength = clamp(campaign.playerStrength + modifier, 25, 95);
    const effect = modifier > 0 ? `adds ${modifier} points` : modifier < 0 ? `costs ${Math.abs(modifier)} points` : 'does not change';
    const text = `The unit's readiness report ${effect} to the forces' strength for this turn.`;
    unit.decisions.push({ day: live.state.day, id: marker, title: 'Command assessment filed', note: text });
    if (unit.decisions.length > 40) unit.decisions.splice(0, unit.decisions.length - 40);
    log(live, { kind: 'system', title: 'Command assessment filed', text, significance: 2, eventId: 'army_command_assessment' });
    return { ok: true, outcome: 'command_assessment_filed', text, inbox: { title: 'Command assessment filed', text, tone: 'neutral', importance: 2 }, refs: { warIds: [id] }, tags: ['war', 'command_assessment'], data: { warId: id, turn: campaign.turn, modifier } };
  });
  return resolveAction(sim, {
    system: 'war', kind: 'command_result', actor: { type: 'player' }, origin: 'player_choice',
    inputs: { warId }, stream: 'political', refs: { warIds: [warId] },
  });
}
