/**
 * Reappearance engine + consequence selection (Master Context pillar 2; DESIGN.md §6.3–6.5).
 *
 * Periodically scans the memory log, weights every NPC the player has history with by severity, time elapsed and
 * domain alignment, then looks for a `karma` or `nemesis` content event whose first role can be played by that NPC.
 *
 * Slow by design: a memory can't come back until a minimum delay has passed (longer for heavier memories), and
 * the chance peaks years later. Nothing resurfaces within a few in-game weeks (AGENTS.md invariant 5).
 */
import { yearsBetween } from '../engine/calendar';
import type { EventDef, MemoryDomain } from '../engine/eventTypes';
import { MAX_NEMESES_PER_LIFE, castRoles, cardFromEvent, isEligible } from '../engine/events';
import { isAlive, check, type Sim } from '../engine/sim';
import type { Card, MemoryEntry, Npc } from '../engine/state';

/** Years before a memory of this severity can resurface. Severity 1 → 0.9y, 5 → 2.5y, 10 → 4.5y. */
export function minDelayYears(severity: number): number {
  return 0.5 + severity * 0.4;
}

/** How many times a memory can come back: once, or twice if it was serious. */
export function maxResurfacing(severity: number): number {
  return severity >= 5 ? 2 : 1;
}

/** Chance that a ready candidate actually produces a karma card when checked (weak histories rarely do). */
export function fireChance(weight: number): number {
  return Math.min(0.45, weight / 30);
}

/** Years before the same person can come back again. */
export const NPC_REAPPEARANCE_COOLDOWN_YEARS = 8;

/** Years that must pass between any two karma/nemesis cards, so consequence stays rare rather than constant. */
export const KARMA_GAP_YEARS = 7;


/** 0 before the minimum delay, ramps to 1 at twice the delay, then fades very slowly over decades. */
export function timeFactor(elapsedYears: number, severity: number): number {
  const d = minDelayYears(severity);
  if (elapsedYears < d) return 0;
  if (elapsedYears < 2 * d) return (elapsedYears - d) / d;
  return Math.max(0.25, 1 - (elapsedYears - 2 * d) / 40);
}

function activeDomains(sim: Sim): Set<MemoryDomain> {
  const p = sim.state.player;
  const out = new Set<MemoryDomain>(['social', 'family']);
  if (p.job) out.add('professional');
  const hasPartner = Object.values(sim.state.npcs).some((n) => (n.bond === 'partner' || n.bond === 'spouse') && isAlive(n));
  if (!hasPartner) out.add('romantic');
  if (p.money.units < 0n) out.add('financial');
  return out;
}

export interface KarmaCandidate {
  npc: Npc;
  weight: number;
  memories: MemoryEntry[];
}

export function karmaCandidates(sim: Sim): KarmaCandidate[] {
  const s = sim.state;
  const domains = activeDomains(sim);
  const byNpc = new Map<string, MemoryEntry[]>();
  for (const m of s.memory) (byNpc.get(m.npcId) ?? byNpc.set(m.npcId, []).get(m.npcId)!).push(m);
  const out: KarmaCandidate[] = [];
  for (const [npcId, memories] of byNpc) {
    const npc = s.npcs[npcId];
    if (!npc || !isAlive(npc)) continue;
    if (npc.lastReappeared !== undefined && yearsBetween(npc.lastReappeared, s.day) < NPC_REAPPEARANCE_COOLDOWN_YEARS) continue;
    let weight = 0;
    const ready: MemoryEntry[] = [];
    for (const m of memories) {
      if (m.resurfaced >= maxResurfacing(m.severity)) continue;
      const tf = timeFactor(yearsBetween(m.day, s.day), m.severity);
      if (tf === 0) continue;
      const domain = domains.has(m.domain) ? 1.5 : 1;
      const fatigue = 1 / (1 + m.resurfaced * 2);
      weight += m.severity * Math.abs(m.valence || 1) * tf * domain * fatigue;
      ready.push(m);
    }
    if (weight > 0) {
      weight += npc.favour * 0.5 + npc.grudge * 0.8 + (npc.nemesis ? 5 : 0);
      out.push({ npc, weight, memories: ready });
    }
  }
  return out;
}

/** True while the last karma card is too recent to allow another. */
function withinKarmaGap(sim: Sim): boolean {
  for (let i = sim.state.log.length - 1; i >= 0; i--) {
    const entry = sim.state.log[i]!;
    if (entry.kind === 'karma') return yearsBetween(entry.day, sim.state.day) < KARMA_GAP_YEARS;
  }
  return false;
}

/** Nemesis cards already produced this life. */
function nemesisCards(sim: Sim): number {
  let count = 0;
  for (const entry of sim.state.log) {
    if (entry.kind !== 'karma' || !entry.eventId) continue;
    if (sim.content.events.get(entry.eventId)?.category === 'nemesis') count++;
  }
  return count;
}

function karmaEvents(sim: Sim): EventDef[] {
  return [...sim.content.events.values()].filter((e) => (e.category === 'karma' || e.category === 'nemesis') && e.roles.length > 0);
}

/** Try to produce one karma card. Returns undefined if nothing plausible is ready. */
export function tryReappearance(sim: Sim): Card | undefined {
  if (withinKarmaGap(sim)) return undefined;
  const cands = karmaCandidates(sim);
  if (cands.length === 0) return undefined;
  const nemesisBudget = MAX_NEMESES_PER_LIFE - nemesisCards(sim);
  const events = karmaEvents(sim).filter((e) => isEligible(sim, e) && (e.category !== 'nemesis' || nemesisBudget > 0));
  if (events.length === 0) return undefined;

  for (let attempt = 0; attempt < 3; attempt++) {
    const cand = sim.rng.karma.weighted(cands.map((c) => ({ item: c, weight: c.weight })));
    if (!sim.rng.karma.chance(fireChance(cand.weight))) return undefined;
    const firstRole = (e: EventDef) => e.roles[0]!;
    const fitting = events.filter((e) => {
      const r = firstRole(e);
      const binds =
        (r.select === 'any_known' && sim.state.memory.some((m) => m.npcId === cand.npc.id)) ||
        (r.select === 'nemesis' && cand.npc.nemesis) ||
        (r.select === 'ally' && cand.npc.favour >= 3) ||
        (r.select === 'partner' && (cand.npc.bond === 'partner' || cand.npc.bond === 'spouse')) ||
        (r.select === 'ex_partner' && cand.npc.bond === 'ex_partner') ||
        (r.select === 'child' && cand.npc.relation === 'child');
      return binds && check(sim, r.when, { [r.id]: cand.npc.id });
    });
    if (fitting.length === 0) continue;
    const ev = sim.rng.karma.weighted(fitting.map((e) => ({ item: e, weight: e.weight })));
    const roles = castRoles(sim, ev, { [firstRole(ev).id]: cand.npc.id });
    if (!roles) continue;
    // The strongest ready memories are the "cause" of this reappearance (feeds the Chronicle causality web).
    // Everything ready for this NPC is spent by one reappearance, so the same person doesn't come back every year.
    const causes = [...cand.memories].sort((a, b) => b.severity - a.severity).slice(0, 3);
    for (const m of cand.memories) m.resurfaced++;
    cand.npc.lastReappeared = sim.state.day;
    sim.state.stats.karmaEvents++;
    return cardFromEvent(sim, ev, roles, 'karma', causes.map((m) => m.id));
  }
  return undefined;
}
