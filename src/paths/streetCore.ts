/**
 * Small things every street module needs: its own rolls, where the player lives below district level, and memories.
 * Pure. Street rolls never touch the shared streams: each is seeded by the save, a name and the month.
 */
import { yearOfDay } from '../engine/calendar';
import type { MemoryDomain } from '../engine/eventTypes';
import { createRng, type RandomStream } from '../engine/rng';
import { newId, playerAge, type Sim } from '../engine/sim';
import type { Npc } from '../engine/state';
import type { AreaFigures, Crew } from '../contracts/crime';
import { areaNow } from '../world/areas';
import { cellsOf, crewById, type TurfCell } from '../world/crews';
import { currentTie } from '../world/streets';
import type { StreetState } from '../world/streetState';

export const yearNow = (sim: Sim): number => yearOfDay(sim.state.day);

/** A stream for one street question this month. */
export function streetRoll(sim: Sim, key: string): RandomStream {
  return createRng(`${sim.state.seed}:street:${key}:${sim.state.streets?.ticks ?? 0}:${sim.state.day}`, 'world');
}

/** The patch the player's front door is on. A district has several; the door does not move while they live there. */
export function homeCell(sim: Sim, district: string = sim.state.player.neighbourhood): TurfCell | undefined {
  const cells = cellsOf(sim.content, sim.state.city).filter((c) => c.district === district);
  if (!cells.length) return undefined;
  return cells[createRng(`${sim.state.seed}:door:${sim.state.city}:${district}`, 'world').int(0, cells.length - 1)];
}

export function homeArea(sim: Sim): AreaFigures | undefined {
  return areaNow(sim, sim.state.player.neighbourhood);
}

/** The crew the player runs with now. */
export function myCrew(sim: Sim): Crew | undefined {
  return crewById(sim, currentTie(sim.state.streets)?.crewId);
}

export function remember(sim: Sim, npcId: string, interaction: string, valence: number, severity: number, domain: MemoryDomain = 'social'): void {
  sim.state.memory.push({ id: newId(sim, 'm'), npcId, day: sim.state.day, playerAge: playerAge(sim), interaction, domain, valence, severity, eventId: 'street', resurfaced: 0 });
}

/** True when this kind of thing last happened less than `days` ago; marks it when it is clear. */
export function clearOf(sim: Sim, st: StreetState, key: string, days: number): boolean {
  const last = st.last[key];
  return last === undefined || sim.state.day - last >= days;
}
export function mark(sim: Sim, st: StreetState, key: string): void {
  st.last[key] = sim.state.day;
}

export const fullName = (p: { firstName: string; surname: string }): string => `${p.firstName} ${p.surname}`;
export const heOf = (p: { sex: string }): string => (p.sex === 'female' ? 'she' : 'he');
export const himOf = (p: { sex: string }): string => (p.sex === 'female' ? 'her' : 'him');
export const hisOf = (p: { sex: string }): string => (p.sex === 'female' ? 'her' : 'his');

export const alive = (npc: Npc | undefined): npc is Npc => Boolean(npc && npc.deathDay === undefined);
export function parentOf(sim: Sim): Npc | undefined {
  return Object.values(sim.state.npcs).filter((n) => alive(n) && (n.relation === 'mother' || n.relation === 'father')).sort((a, b) => b.relationship - a.relationship)[0];
}
