/**
 * Named NPC memory across decades. The people who were there at the start do not stay scenery: loyalty and resentment
 * accumulate, and a life of heat and neglected favours turns old friends into witnesses. The inner circle reads as
 * loyalty versus snitch risk, so the player can see who is drifting before the statement is signed.
 */
import { log } from '../engine/events';
import { addMoney, clamp, isAlive, playerAge, type Sim } from '../engine/sim';
import { multiply, neg } from '../engine/money';
import { paths } from '../paths/paths';
import type { Npc } from '../engine/state';
import { recordLeverage, syncContacts } from './contacts';

export function loyaltyOf(npc: Npc): number {
  return npc.loyalty ?? clamp(Math.round(50 + npc.relationship * 0.4 - npc.grudge * 1.5 + npc.favour * 2), 0, 100);
}

export function snitchRiskOf(sim: Sim, npc: Npc): number {
  return npc.snitchRisk ?? baseSnitchRisk(sim, npc);
}

/** What loyalty, grudges, the heat and how they feel about you say right now, before neglect or a favour moves it. */
export function baseSnitchRisk(sim: Sim, npc: Npc): number {
  const crime = paths(sim).crime;
  const heat = crime.active ? crime.heat : 0;
  return clamp(Math.round((100 - loyaltyOf(npc)) * 0.7 + npc.grudge * 1.2 + heat * 0.15 - npc.relationship * 0.2), 0, 100);
}

export function arcOf(npc: Npc): NonNullable<Npc['arc']> | 'drifting' {
  const loyalty = loyaltyOf(npc);
  const risk = npc.snitchRisk ?? 0;
  if (risk >= 65) return 'informant';
  if (npc.grudge >= 50) return 'rival';
  if (loyalty >= 75) return 'lieutenant';
  if (loyalty >= 60) return 'ally';
  return 'drifting';
}

export function arcLabel(arc: ReturnType<typeof arcOf>): string {
  return arc === 'informant' ? 'talking to someone' : arc === 'rival' ? 'a rival now' : arc === 'lieutenant' ? 'trusted lieutenant' : arc === 'ally' ? 'solid ally' : 'drifting';
}

/** The people the memory system follows: family, partners, old friends, bosses and crew. */
export function innerCircle(sim: Sim): Npc[] {
  const crewIds = new Set((paths(sim).crime.crew ?? []).map((member) => member.npcId));
  return Object.values(sim.state.npcs)
    .filter((npc) => isAlive(npc) && (npc.relation !== undefined || ['friend', 'partner', 'spouse', 'ex_partner'].includes(npc.bond) || crewIds.has(npc.id) || npc.isBoss || npc.relationship >= 25 || npc.grudge >= 25 || npc.arc !== undefined))
    .sort((a, b) => snitchRiskOf(sim, b) - snitchRiskOf(sim, a) || loyaltyOf(b) - loyaltyOf(a))
    .slice(0, 8);
}

export function investInNpc(sim: Sim, npcId: string): string {
  const npc = sim.state.npcs[npcId];
  if (!npc || !isAlive(npc)) return 'They are not around to invest in.';
  const cost = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 1);
  if (sim.state.player.money.units < cost.units) return 'That favour costs a week of average pay. You do not have it.';
  if (playerAge(sim) < 16) return 'You are too young for this kind of favour.';
  addMoney(sim, neg(cost));
  npc.loyalty = clamp(loyaltyOf(npc) + 14, 0, 100);
  npc.relationship = clamp(npc.relationship + 8, -100, 100);
  npc.favour = clamp(npc.favour + 1, 0, 20);
  npc.snitchRisk = Math.max(0, snitchRiskOf(sim, npc) - 10);
  npc.lastMemoryDay = sim.state.day;
  recordLeverage(sim, npc.id, 'favour', 1, 'Time bought and remembered', 'invest');
  syncContacts(sim);
  log(sim, { kind: 'system', title: `Time bought with ${npc.firstName}`, text: 'A favour, a loan, a weekend paid for. It is not friendship, but it is remembered as one.', significance: 2, npcIds: [npc.id], eventId: 'npc_invest' });
  return `${npc.firstName} remembers this. Loyalty rises; the chance they talk falls.`;
}

/** Save migration: older saves stored snitch risk that only ever climbed. Reset each stored value to today's base. */
export function resetStoredSnitchRisk(sim: Sim): void {
  if (sim.state.snitchRiskMigrated) return;
  for (const npc of Object.values(sim.state.npcs)) {
    if (npc.snitchRisk !== undefined) npc.snitchRisk = baseSnitchRisk(sim, npc);
  }
  sim.state.snitchRiskMigrated = true;
}

/** Twice-yearly drift: loyalty hardens, resentment ferments, and heat gives the nervous somewhere to talk. */
export function tickNpcMemory(sim: Sim): void {
  const state = sim.state;
  state.crossLinks ??= { applied: [], seen: {} };
  const last = state.crossLinks.seen['npc_memory'] ?? 0;
  if (state.day - last < 180) return;
  state.crossLinks.seen['npc_memory'] = state.day;
  const crime = paths(sim).crime;
  for (const npc of innerCircle(sim)) {
    const drift =
      npc.relationship >= 60 ? 3
        : npc.relationship >= 25 ? 1
          : npc.grudge >= 40 ? -4
            : npc.relationship < 0 ? -2 : 0;
    npc.loyalty = clamp(loyaltyOf(npc) + drift, 0, 100);
    const neglected = npc.lastMemoryDay === undefined ? sim.state.day - npc.metDay > 365 * 4 : sim.state.day - npc.lastMemoryDay > 365 * 4;
    // Re-read from where things stand, then nudge: the old value only ever climbed (+4 for every half-year of
    // neglect, compounding), so a devoted mother who never shared a new memory ended up labelled an informant.
    let risk = baseSnitchRisk(sim, npc);
    if (neglected) risk += 8;
    if (crime.active && crime.heat > 40) risk += 6;
    if (npc.relationship >= 50) risk -= 5;
    npc.snitchRisk = clamp(risk, 0, 100);
    npc.arc = arcOf(npc) === 'drifting' ? undefined : (arcOf(npc) as Npc['arc']);
  }
  syncContacts(sim);
  const informant = innerCircle(sim).find((npc) => npc.snitchRisk !== undefined && npc.snitchRisk >= 65 && npc.relationship < 30);
  if (informant && crime.active && crime.heat >= 25 && sim.rng.events.chance(0.22)) {
    informant.arc = 'informant';
    crime.heat = clamp(crime.heat + 15, 0, 100);
    sim.state.player.flags.push('crew_informant');
    log(sim, {
      kind: 'system',
      title: `${informant.firstName} is talking`,
      text: 'A statement is given in a room with no windows. The first name in it is yours; the rest are people who trusted you to notice this sooner.',
      significance: 4,
      npcIds: [informant.id],
      eventId: 'crew_informant',
    });
  }
}
