/**
 * Military and intelligence service: a ladder from the ranks to command, and operations that gather intelligence, build
 * leverage and cost cover.
 *
 * Ops roll on the isolated `service` stream. The payoff is not only rank: readiness feeds politics, intel feeds
 * statecraft, covert work raises world tension, and a blown cover becomes a leak. Loyalty and morale are the currency
 * of a commander.
 */
import { roomFor } from './week';
import { log } from '../engine/events';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { money, neg } from '../engine/money';
import { politicsOf } from '../paths/politics';
import type { GameState, ServiceBranch, ServiceState } from '../engine/state';

export const SERVICE_RANKS: Record<ServiceBranch, readonly string[]> = {
  army: ['Private', 'Corporal', 'Captain', 'Colonel', 'General'],
  navy: ['Ordinary seaman', 'Leading hand', 'Lieutenant', 'Commander', 'Admiral'],
  air_force: ['Aircraftman', 'Corporal', 'Flight lieutenant', 'Wing commander', 'Air marshal'],
  intel: ['Analyst', 'Case officer', 'Station chief', 'Spymaster', 'Director'],
};

export const SERVICE_BRANCH_LABELS: Record<ServiceBranch, string> = { army: 'Army', navy: 'Navy', air_force: 'Air Force', intel: 'Intelligence' };

export const SERVICE_OPS = [
  { id: 'training', label: 'Training rotation', hint: 'Readiness and morale; no risk.' },
  { id: 'deployment', label: 'Deployment', hint: 'Readiness, pay and a real chance of harm.' },
  { id: 'gathering', label: 'Gather intelligence', hint: 'Intel and leverage; cover is exposed.' },
  { id: 'covert', label: 'Covert operation', hint: 'Big intel and foreign pressure; cover and scandal at risk.' },
] as const;

export type ServiceOp = (typeof SERVICE_OPS)[number]['id'];

function weeksMoney(sim: Sim, weeks: number) {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return money(sim.state.player.money.currency, BigInt(Math.round(Number(awe.units) * weeks)));
}

function spend(sim: Sim, weeks: number): boolean {
  const cost = weeksMoney(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, neg(cost));
  return true;
}

export function serviceOf(sim: Sim): ServiceState | undefined {
  return sim.state.service;
}

export function serviceView(s: GameState): ServiceState | undefined {
  return s.service?.active ? s.service : undefined;
}

export function startService(sim: Sim, branch: ServiceBranch): { ok: boolean; text: string } {
  const s = sim.state;
  if (s.service?.active) return { ok: false, text: 'You are already serving.' };
  if (playerAge(sim) < 18) return { ok: false, text: 'Recruitment starts at 18.' };
  const full = roomFor(sim, branch === 'intel' ? 'intelligence' : 'military', { replaces: 'job' });
  if (full) return { ok: false, text: full };
  // A full-time posting takes the place of the day job.
  s.player.job = undefined;
  const state: ServiceState = { active: true, branch, rank: 0, loyalty: 60, morale: 62, intel: branch === 'intel' ? 25 : 10, cover: 100, ops: 0, deployments: 0, station: branch === 'intel' ? 'London station' : 'Home battalion' };
  s.service = state;
  log(sim, { kind: 'milestone', title: 'Service', text: `You join the ${SERVICE_BRANCH_LABELS[branch]} as a ${SERVICE_RANKS[branch][0]}.`, significance: 4, eventId: 'service_start' });
  return { ok: true, text: `You are in. ${SERVICE_RANKS[branch][0]}, ${state.station}.` };
}

export function runServiceOp(sim: Sim, op: ServiceOp): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const service = serviceOf(sim);
  if (!service?.active) return { ok: false, text: 'You are not serving.', tags: [] };
  const rng = sim.rng.service;
  const skill = (s.player.attributes.analytical + s.player.attributes.assertiveness + s.player.attributes.charisma) / 3;
  const tags: string[] = [];
  service.ops += 1;
  service.lastOpDay = s.day;
  if (op === 'training') {
    service.morale = clamp(service.morale + 5, 0, 100);
    service.loyalty = clamp(service.loyalty + 2, 0, 100);
    service.intel = clamp(service.intel + 2, 0, 100);
    return { ok: true, text: 'A rotation on the range and a week of lectures. Nobody shoots at you.', tags: ['Morale +5', 'Readiness +'] };
  }
  if (op === 'deployment') {
    if (!spend(sim, 0.5)) return { ok: false, text: 'The kit and the travel costs fall on you.', tags: [] };
    const success = rng.chance(clamp(0.45 + skill / 150 + service.loyalty / 400, 0.2, 0.9));
    service.deployments += 1;
    if (success) {
      service.intel = clamp(service.intel + 6, 0, 100);
      service.morale = clamp(service.morale + 4, 0, 100);
      politicsOf(sim).forces.readiness = clamp(politicsOf(sim).forces.readiness + 4, 0, 100);
      addMoney(sim, weeksMoney(sim, 1.2));
      tags.push('Readiness +4', 'Intel +6', 'Pay +1.2 weeks');
      return { ok: true, text: 'The deployment goes to plan. The plan was written by somebody who was not there.', tags };
    }
    service.morale = clamp(service.morale - 8, 0, 100);
    service.loyalty = clamp(service.loyalty - 3, 0, 100);
    s.player.health = clamp(s.player.health - 10, 1, 100);
    tags.push('Morale −8', 'Health −10');
    return { ok: true, text: 'The deployment goes wrong. You come back with a scar and a report nobody wants to sign.', tags };
  }
  if (op === 'gathering') {
    const success = rng.chance(clamp(0.4 + service.intel / 200 + skill / 180, 0.15, 0.92));
    service.cover = clamp(service.cover - rng.int(4, 12), 0, 100);
    if (success) {
      service.intel = clamp(service.intel + 8, 0, 100);
      tags.push('Intel +8', 'Cover −');
      return { ok: true, text: 'A source, a receipt and a photograph. The file gets thicker; the source gets nervous.', tags };
    }
    service.morale = clamp(service.morale - 3, 0, 100);
    tags.push('No intel', 'Cover −');
    return { ok: true, text: 'The meeting is watched. You leave with nothing and a face you will see again.', tags };
  }
  if (!spend(sim, 1.5)) return { ok: false, text: 'The operation needs money for a cut-out, a car and a flight.', tags: [] };
  const success = rng.chance(clamp(0.28 + service.intel / 220 + skill / 220 + service.loyalty / 500, 0.1, 0.85));
  service.cover = clamp(service.cover - rng.int(8, 20), 0, 100);
  politicsOf(sim).forces.readiness = clamp(politicsOf(sim).forces.readiness + 6, 0, 100);
  const world = (s.world ??= {});
  world.tension = clamp((world.tension ?? 20) + (success ? 6 : 10), 0, 100);
  if (success) {
    service.intel = clamp(service.intel + 14, 0, 100);
    tags.push('Intel +14', 'Tension +6', 'Cover −');
    return { ok: true, text: 'The operation lands. Somewhere a foreign ministry spends the morning denying something it did.', tags };
  }
  service.morale = clamp(service.morale - 10, 0, 100);
  politicsOf(sim).standing.scandal = clamp(politicsOf(sim).standing.scandal + 6, 0, 100);
  tags.push('Morale −10', 'Tension +10', 'Scandal +6');
  return { ok: true, text: 'The operation is blown. The official version is that nothing happened, which is itself a story.', tags };
}

export function promotionServiceReady(s: GameState): { ready: boolean; next: string; needs: string[] } {
  const service = s.service;
  if (!service) return { ready: false, next: '', needs: ['Join the service'] };
  const nextRank = Math.min(3, service.rank + 1);
  const opsBar = nextRank === 1 ? 4 : nextRank === 2 ? 9 : 16;
  const intelBar = nextRank === 1 ? 30 : nextRank === 2 ? 50 : 70;
  const needs: string[] = [];
  if (service.ops < opsBar) needs.push(`${opsBar - service.ops} more operations`);
  if (service.intel < intelBar) needs.push(`Intel ${intelBar}`);
  if (service.loyalty < 45) needs.push('Loyalty 45');
  return { ready: needs.length === 0 && service.rank < 3, next: SERVICE_RANKS[service.branch][nextRank]!, needs };
}

export function promoteService(sim: Sim): { ok: boolean; text: string } {
  const s = sim.state;
  const service = serviceOf(sim);
  if (!service) return { ok: false, text: 'You are not serving.' };
  const check = promotionServiceReady(s);
  if (!check.ready) return { ok: false, text: check.needs.join(', ') };
  service.rank = Math.min(3, service.rank + 1);
  service.loyalty = clamp(service.loyalty + 5, 0, 100);
  log(sim, { kind: 'milestone', title: `Promoted: ${SERVICE_RANKS[service.branch][service.rank]}`, text: 'The rank is on the shoulder and the decisions are on you.', significance: 4, eventId: 'service_promotion' });
  return { ok: true, text: `You are now ${SERVICE_RANKS[service.branch][service.rank]}.` };
}

/** A year of service: readiness, leaks, morale and the occasional forced retirement. */
export function serviceTick(sim: Sim): string[] {
  const s = sim.state;
  const service = serviceOf(sim);
  if (!service?.active) return [];
  const notes: string[] = [];
  service.morale = clamp(Math.round(service.morale + 3 - s.player.stress / 30), 0, 100);
  service.cover = clamp(service.cover + (service.cover < 40 ? 6 : 2), 0, 100);
  if (service.cover < 25 && sim.rng.service.chance(0.18)) {
    politicsOf(sim).standing.scandal = clamp(politicsOf(sim).standing.scandal + 8, 0, 100);
    service.cover = clamp(service.cover + 15, 0, 100);
    notes.push('A leak traces back to your section. The inquiry is internal, which is worse.');
  }
  if (playerAge(sim) >= 60 && sim.rng.service.chance(0.2)) {
    service.active = false;
    notes.push('You are retired from active service with a pension and a filing cabinet.');
    log(sim, { kind: 'milestone', title: 'Retired from service', text: 'The uniform goes in a wardrobe; the contacts do not.', significance: 4, eventId: 'service_retire' });
  }
  for (const note of notes) log(sim, { kind: 'system', title: 'Service', text: note, significance: 2, eventId: 'service_tick' });
  return notes;
}

export function serviceSummary(s: GameState): { rank: string; branch: string; loyalty: number; intel: number; cover: number; ops: number } | undefined {
  const service = serviceView(s);
  if (!service) return undefined;
  return { rank: SERVICE_RANKS[service.branch][service.rank]!, branch: SERVICE_BRANCH_LABELS[service.branch], loyalty: service.loyalty, intel: service.intel, cover: service.cover, ops: service.ops };
}
