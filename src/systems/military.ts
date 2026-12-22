/**
 * Military game (A-WS-06): Army, Navy, Air Force and Intelligence with country/era ranks and rules, postings,
 * promotion boards and command. Enlisting, serving an operation, requesting a posting and sitting a board all
 * resolve through the shared action flow and file Inbox entries; boards also run yearly from the monthly tick.
 */
import { pace, tooSoon } from '../engine/pace';
import { roomFor } from './week';
import { registerActionHandler, resolveAction, type ActionHandler } from '../engine/actions';
import { log } from '../engine/events';
import { clamp, newId, playerAge, type Sim } from '../engine/sim';
import type { GameState, ServiceBranch, ServiceState } from '../engine/state';
import type { ActionOutcome } from '../contracts/actions';
import { yearOfDay } from '../engine/calendar';
import { byRegion, type Region } from '../world/countries';
import { runServiceOp, type ServiceOp } from './service';

export const MILITARY_BRANCHES: readonly ServiceBranch[] = ['army', 'navy', 'air_force', 'intel'];
export const COMMAND_RANK = 4;

const RANKS_BY_REGION: Record<Region, Record<ServiceBranch, readonly string[]>> = {
  uk: {
    army: ['Private', 'Corporal', 'Captain', 'Colonel', 'General'],
    navy: ['Ordinary seaman', 'Leading hand', 'Lieutenant', 'Commander', 'Admiral'],
    air_force: ['Aircraftman', 'Corporal', 'Flight lieutenant', 'Wing commander', 'Air marshal'],
    intel: ['Analyst', 'Case officer', 'Station chief', 'Deputy director', 'Director'],
  },
  us: {
    army: ['Private', 'Sergeant', 'Captain', 'Colonel', 'General'],
    navy: ['Seaman recruit', 'Petty officer', 'Lieutenant', 'Commander', 'Admiral'],
    air_force: ['Airman basic', 'Staff sergeant', 'Captain', 'Colonel', 'General'],
    intel: ['Analyst', 'Case officer', 'Station chief', 'Deputy director', 'Director'],
  },
  de: {
    army: ['Schütze', 'Unteroffizier', 'Hauptmann', 'Oberst', 'General'],
    navy: ['Matrose', 'Maaten', 'Leutnant zur See', 'Fregattenkapitän', 'Admiral'],
    air_force: ['Flieger', 'Unteroffizier', 'Hauptmann', 'Oberst', 'General'],
    intel: ['Analytiker', 'Falloffizier', 'Stationschef', 'Abteilungsleiter', 'Präsident'],
  },
};

export const POSTINGS: Record<ServiceBranch, readonly { id: string; label: string; note: string }[]> = {
  army: [
    { id: 'home_depot', label: 'Home training depot', note: 'Drill, ranges and the promotion board.' },
    { id: 'north_command', label: 'Northern field command', note: 'Exercises in weather that builds character.' },
    { id: 'allied_brigade', label: 'Allied brigade', note: 'Coalition staff work and contacts.' },
  ],
  navy: [
    { id: 'home_squadron', label: 'Home squadron', note: 'Patrols close to shore.' },
    { id: 'carrier_group', label: 'Carrier task group', note: 'Long deployments and real responsibility.' },
    { id: 'northern_flotilla', label: 'Northern flotilla', note: 'Cold water, sonar and endurance.' },
  ],
  air_force: [
    { id: 'training_wing', label: 'Training wing', note: 'Instruction and flight hours.' },
    { id: 'tactical_wing', label: 'Tactical wing', note: 'Readiness at short notice.' },
    { id: 'airlift_group', label: 'Air mobility group', note: 'Logistics across the map.' },
  ],
  intel: [
    { id: 'london_station', label: 'London station', note: 'Analysis and agent handling at home.' },
    { id: 'berlin_station', label: 'Berlin station', note: 'The front line of the Cold War.' },
    { id: 'field_station', label: 'Field station', note: 'Reports from the highest-tension countries.' },
  ],
};

export function militaryEra(s: GameState): 'world_wars' | 'cold_war' | 'modern' {
  const year = yearOfDay(s.day);
  if (year < 1945) return 'world_wars';
  if (year < 1992) return 'cold_war';
  return 'modern';
}

export function militaryRanks(sim: Sim, branch: ServiceBranch): readonly string[] {
  const base = byRegion(sim.state.region, {
    uk: RANKS_BY_REGION.uk[branch],
    us: RANKS_BY_REGION.us[branch],
    de: RANKS_BY_REGION.de[branch],
  });
  if (branch === 'intel') return base;
  const era = militaryEra(sim.state);
  if (era === 'world_wars') return base.map((rank, index) => (index === 0 ? `${rank} (wartime)` : rank));
  return base;
}

export function militaryRules(sim: Sim): { era: string; region: Region; minAge: number; maxAge: number; boardEveryDays: number; commandRank: number } {
  const era = militaryEra(sim.state);
  return {
    era,
    region: sim.state.region,
    minAge: era === 'world_wars' ? 17 : 18,
    maxAge: 35,
    boardEveryDays: 365,
    commandRank: COMMAND_RANK,
  };
}

export function rankName(sim: Sim, branch: ServiceBranch, rank: number): string {
  const ranks = militaryRanks(sim, branch);
  return ranks[clamp(rank, 0, ranks.length - 1)]!;
}

export function militarySummary(sim: Sim): { branch: string; rank: string; rankIndex: number; posting: string; command: boolean; era: string } | undefined {
  const service = sim.state.service;
  if (!service?.active) return undefined;
  return {
    branch: service.branch,
    rank: rankName(sim, service.branch, service.rank),
    rankIndex: service.rank,
    posting: service.posting ?? service.station,
    command: Boolean(service.command),
    era: militaryEra(sim.state),
  };
}

export function isCommander(sim: Sim): boolean {
  return Boolean(sim.state.service?.active && sim.state.service.command);
}

function refuse(outcome: string, text: string): ActionOutcome {
  return {
    ok: false,
    outcome,
    text,
    inbox: { title: 'Military request refused', text, tone: 'warning', importance: 2 },
    tags: ['refused'],
  };
}

export function promotionBoardReady(sim: Sim): { ready: boolean; next: string; needs: string[] } {
  const s = sim.state;
  const service = s.service;
  if (!service?.active) return { ready: false, next: '', needs: ['Join the armed forces'] };
  if (service.rank >= COMMAND_RANK) return { ready: false, next: '', needs: ['Already in command'] };
  const nextRank = service.rank + 1;
  const opsBar = nextRank === 1 ? 3 : nextRank === 2 ? 7 : nextRank === 3 ? 12 : 18;
  const intelBar = 15 + nextRank * 12;
  const evaluationsBar = nextRank * 2;
  const needs: string[] = [];
  if (service.ops < opsBar) needs.push(`${opsBar - service.ops} more operations`);
  if ((service.evaluations ?? 0) < evaluationsBar) needs.push(`${evaluationsBar - (service.evaluations ?? 0)} more evaluations`);
  if (service.intel < intelBar) needs.push(`Intel ${intelBar}`);
  if (service.loyalty < 45) needs.push('Loyalty 45');
  const since = service.lastBoardDay ?? service.startDay ?? s.day;
  const wait = Math.max(0, 365 - (s.day - since));
  if (wait > 0) needs.push(`${wait} more days before the next board`);
  return { ready: needs.length === 0, next: rankName(sim, service.branch, nextRank), needs };
}

const enlistHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const branch = MILITARY_BRANCHES.includes(String(request.inputs.branch) as ServiceBranch)
    ? (String(request.inputs.branch) as ServiceBranch)
    : 'army';
  if (s.service?.active) return refuse('already_serving', 'You are already serving.');
  const rules = militaryRules(sim);
  const age = playerAge(sim);
  if (age < rules.minAge) return refuse('too_young', `Recruitment starts at ${rules.minAge} in this era.`);
  if (age > rules.maxAge) return refuse('too_old', `Recruitment closes at ${rules.maxAge}.`);
  const full = roomFor(sim, branch === 'intel' ? 'intelligence' : 'military', { replaces: 'job' });
  if (full) return refuse('no_time', full);
  // A full-time posting takes the place of the day job.
  s.player.job = undefined;
  const postings = POSTINGS[branch];
  const first = postings[0]!;
  const service: ServiceState = {
    active: true,
    branch,
    rank: 0,
    loyalty: 60,
    morale: 62,
    intel: branch === 'intel' ? 25 : 10,
    cover: 100,
    ops: 0,
    deployments: 0,
    station: first.label,
    postingId: first.id,
    posting: first.label,
    evaluations: 0,
    command: false,
    startDay: s.day,
    lastBoardDay: s.day,
  };
  s.service = service;
  const rank = rankName(sim, branch, 0);
  const text = `You enlist in the ${branch === 'air_force' ? 'Air Force' : branch === 'intel' ? 'Intelligence service' : branch === 'navy' ? 'Navy' : 'Army'} as a ${rank}, posted to ${first.label}.`;
  log(sim, { kind: 'milestone', title: 'Enlisted', text, significance: 4, eventId: 'military_enlist' });
  return {
    ok: true,
    outcome: 'enlisted',
    text,
    inbox: { title: `Enlisted: ${rank}`, text, tone: 'neutral', importance: 4 },
    refs: { places: [first.label] },
    tags: ['military', branch, 'enlisted'],
    data: { branch, postingId: first.id, rank },
  };
};

const operationHandler: ActionHandler = (sim, request): ActionOutcome => {
  const service = sim.state.service;
  const op = String(request.inputs.op ?? 'training') as ServiceOp;
  if (!service?.active) return refuse('not_serving', 'You are not serving.');
  if (!['training', 'deployment', 'gathering', 'covert'].includes(op)) return refuse('bad_operation', 'No such operation.');
  if (op === 'covert' && service.branch !== 'intel' && service.rank < 3) return refuse('not_authorised', 'Only intelligence or senior command runs covert operations.');
  const soon = tooSoon(sim, 'service_op');
  if (soon) return refuse('too_soon', soon);
  const result = runServiceOp(sim, op);
  if (!result.ok) return refuse('operation_refused', result.text);
  pace(sim, 'service_op');
  service.evaluations = (service.evaluations ?? 0) + 1;
  return {
    ok: true,
    outcome: 'operation_done',
    text: result.text,
    inbox: { title: `Service: ${op.replace(/_/g, ' ')}`, text: result.text, tone: result.tags.some((tag) => tag.includes('−')) ? 'warning' : 'neutral', importance: 2 },
    tags: ['military', op, ...result.tags],
    data: { op },
  };
};

const postingHandler: ActionHandler = (sim, request): ActionOutcome => {
  const service = sim.state.service;
  if (!service?.active) return refuse('not_serving', 'You are not serving.');
  const postingId = String(request.inputs.postingId ?? '');
  const posting = POSTINGS[service.branch].find((item) => item.id === postingId);
  if (!posting) return refuse('unknown_posting', 'That posting does not exist in your branch.');
  if (service.postingId === posting.id) return refuse('same_posting', 'You are already at that posting.');
  service.postingId = posting.id;
  service.posting = posting.label;
  service.station = posting.label;
  service.loyalty = clamp(service.loyalty + 2, 0, 100);
  service.morale = clamp(service.morale + 2, 0, 100);
  const text = `Posted to ${posting.label}. ${posting.note}`;
  log(sim, { kind: 'system', title: 'New posting', text, significance: 3, eventId: 'military_posting' });
  return {
    ok: true,
    outcome: 'posted',
    text,
    inbox: { title: `Posted: ${posting.label}`, text, tone: 'neutral', importance: 3 },
    refs: { places: [posting.label] },
    tags: ['military', 'posting'],
    data: { postingId: posting.id },
  };
};

const boardHandler: ActionHandler = (sim): ActionOutcome => {
  const s = sim.state;
  const service = s.service;
  if (!service?.active) return refuse('not_serving', 'You are not serving.');
  if (service.rank >= COMMAND_RANK) return refuse('already_command', 'You already hold command.');
  const check = promotionBoardReady(sim);
  const nextRank = service.rank + 1;
  const waiting = Math.max(0, 365 - (s.day - (service.lastBoardDay ?? service.startDay ?? s.day)));
  if (!check.ready && waiting > 0) return refuse('board_not_due', check.needs.join(', '));
  service.lastBoardDay = s.day;
  if (!check.ready) {
    service.loyalty = clamp(service.loyalty - 2, 0, 100);
    const text = `The promotion board passes you over. ${check.needs.join(', ')}.`;
    log(sim, { kind: 'system', title: 'Passed over', text, significance: 2, eventId: 'military_board' });
    return {
      ok: false,
      outcome: 'passed_over',
      text,
      inbox: { title: 'Passed over', text, tone: 'warning', importance: 3 },
      tags: ['military', 'promotion_board', 'passed_over'],
      data: { rank: service.rank },
    };
  }
  service.rank = nextRank;
  service.loyalty = clamp(service.loyalty + 5, 0, 100);
  const rank = rankName(sim, service.branch, service.rank);
  const command = service.rank >= COMMAND_RANK;
  if (command) service.command = true;
  const text = command
    ? `The board promotes you to ${rank}. You now hold command of the ${service.branch === 'air_force' ? 'Air Force' : service.branch === 'intel' ? 'Intelligence service' : service.branch === 'navy' ? 'Navy' : 'Army'} formation.`
    : `The promotion board approves your record: you are now a ${rank}.`;
  log(sim, { kind: 'milestone', title: command ? `Command: ${rank}` : `Promoted: ${rank}`, text, significance: command ? 5 : 4, eventId: 'military_promotion' });
  return {
    ok: true,
    outcome: command ? 'command_assumed' : 'promoted',
    text,
    inbox: { title: command ? `Command: ${rank}` : `Promoted: ${rank}`, text, tone: 'good', importance: command ? 5 : 4 },
    tags: ['military', 'promotion_board', command ? 'command' : 'promoted', rank],
    data: { rank: service.rank, command },
  };
};

registerActionHandler('military', 'enlist', enlistHandler);
registerActionHandler('military', 'operation', operationHandler);
registerActionHandler('military', 'request_posting', postingHandler);
registerActionHandler('military', 'promotion_board', boardHandler);

export function enlist(sim: Sim, branch: ServiceBranch) {
  return resolveAction(sim, {
    system: 'military',
    kind: 'enlist',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { branch },
    stream: 'service',
    refs: {},
  });
}

export function serveOperation(sim: Sim, op: ServiceOp) {
  return resolveAction(sim, {
    system: 'military',
    kind: 'operation',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { op },
    stream: 'service',
    refs: {},
  });
}

export function requestPosting(sim: Sim, postingId: string) {
  return resolveAction(sim, {
    system: 'military',
    kind: 'request_posting',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { postingId },
    stream: 'service',
    refs: { places: [] },
  });
}

export function runPromotionBoard(sim: Sim) {
  return resolveAction(sim, {
    system: 'military',
    kind: 'promotion_board',
    actor: { type: 'system', name: 'promotion board' },
    origin: 'monthly_tick',
    inputs: {},
    stream: 'service',
    refs: {},
  });
}

/** Monthly military tick: yearly automatic promotion board for a serving player. */
export function militaryTick(sim: Sim): void {
  const service = sim.state.service;
  if (!service?.active || service.rank >= COMMAND_RANK) return;
  const since = service.lastBoardDay ?? service.startDay ?? sim.state.day;
  if (sim.state.day - since >= 365) runPromotionBoard(sim);
}
