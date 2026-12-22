/**
 * Going out at sixteen and seventeen: people your own age whom you already know from school, clubs and friends.
 * The pictures, a walk home, a first heartbreak. No app, no strangers, and nobody more than a year older or younger.
 */
import { log } from '../engine/events';
import { ageOf, clamp, playerAge, type Sim } from '../engine/sim';
import type { Npc } from '../engine/state';
import { partnerOf } from './dating';

const GAP_DAYS = 14;
const FROM = 16;

export const teenYears = (sim: Sim): boolean => playerAge(sim) >= FROM && playerAge(sim) < 18;

/** True while either of a couple is under 18: the grown-up side of a relationship stays shut. */
export function youngCouple(sim: Sim): boolean {
  const partner = partnerOf(sim);
  return playerAge(sim) < 18 || (partner !== undefined && ageOf(partner, sim.state.day) < 18);
}

/** People you know, your own age. */
export function teenCircle(sim: Sim): Npc[] {
  if (!teenYears(sim)) return [];
  const s = sim.state;
  return Object.values(s.npcs)
    .filter((n) => {
      const age = ageOf(n, s.day);
      return n.deathDay === undefined && !n.relation && age >= FROM && age < 18 && Math.abs(n.birthDay - s.player.birthDay) <= 366 && (n.bond === 'friend' || n.bond === 'acquaintance') && n.relationship >= 0 && !n.nemesis;
    })
    .sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id))
    .slice(0, 6);
}

export function teenBlocker(sim: Sim): string | undefined {
  if (!teenYears(sim)) return 'This is for sixteen and seventeen.';
  const partner = partnerOf(sim);
  if (partner) return `You are going out with ${partner.firstName}.`;
  const last = sim.state.teenLove?.lastAsk;
  if (last !== undefined && sim.state.day - last < GAP_DAYS) return 'You asked somebody only just now. Give it a fortnight.';
  return undefined;
}

export function askOut(sim: Sim, npcId: string): string {
  const why = teenBlocker(sim);
  if (why) return why;
  const npc = teenCircle(sim).find((n) => n.id === npcId);
  if (!npc) return 'They are not around.';
  const s = sim.state;
  const t = (s.teenLove ??= { outings: {} });
  t.lastAsk = s.day;
  const n = npc.firstName;
  if (!sim.rng.events.chance(clamp(0.3 + s.player.attributes.charisma / 60 + npc.relationship / 200, 0.1, 0.85))) {
    s.player.happiness = clamp(s.player.happiness - 1, 0, 100);
    return `“As friends?” says ${n}, kindly. You say of course, as friends, and walk home the long way.`;
  }
  npc.relationship = clamp(npc.relationship + 12, -100, 100);
  t.outings[npc.id] = (t.outings[npc.id] ?? 0) + 1;
  if (t.outings[npc.id]! < 2) return `The pictures on Saturday. You both reach for the popcorn at the same time and apologise for most of the film.`;
  npc.bond = 'partner';
  npc.context = 'romance';
  s.player.happiness = clamp(s.player.happiness + 6, 0, 100);
  log(sim, { kind: 'milestone', title: `Going out with ${n}`, text: `It was all round the school by registration.`, significance: 3, npcIds: [npc.id], eventId: 'teen_going_out' });
  return `You are going out with ${n}. It is all round the school by registration.`;
}

/** Time together while young: free, small and good for both. */
export function teenOuting(sim: Sim): string {
  const partner = partnerOf(sim);
  if (!partner || !youngCouple(sim)) return 'Not now.';
  const t = (sim.state.teenLove ??= { outings: {} });
  if (t.lastOuting !== undefined && sim.state.day - t.lastOuting < 7) return `You saw ${partner.firstName} this week.`;
  t.lastOuting = sim.state.day;
  partner.relationship = clamp(partner.relationship + 4, -100, 100);
  sim.state.player.stress = clamp(sim.state.player.stress - 2, 0, 100);
  return `Chips on a wall and nothing in particular to say. ${partner.firstName} walks you as far as the corner.`;
}
