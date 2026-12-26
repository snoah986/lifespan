/**
 * Named NPC memory across decades. The people who were there at the start do not stay scenery: loyalty and resentment
 * accumulate, and a life of heat and neglected favours turns old friends into witnesses. The inner circle reads as
 * loyalty versus snitch risk, so the player can see who is drifting before the statement is signed.
 */
import { log } from '../engine/events';
import { addYears, type Day } from '../engine/calendar';
import { pace, tooSoon } from '../engine/pace';
import { createRng } from '../engine/rng';
import { ageOf, clamp, isAlive, playerAge, personSeed, type Sim } from '../engine/sim';
import { inPrison, paths } from '../paths/paths';
import { commitments, weekHours } from './week';
import type { Npc } from '../engine/state';
import { whyAway } from './ordinary/lives';
import { overheard } from './ordinary/talk';
import { syncContacts } from './contacts';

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

/** The people the memory system follows: family, partners, old friends, bosses and crew. */
export function innerCircle(sim: Sim): Npc[] {
  const crewIds = new Set((paths(sim).crime.crew ?? []).map((member) => member.npcId));
  return Object.values(sim.state.npcs)
    .filter((npc) => isAlive(npc) && (npc.relation !== undefined || ['friend', 'partner', 'spouse', 'ex_partner'].includes(npc.bond) || crewIds.has(npc.id) || npc.isBoss || npc.relationship >= 25 || npc.grudge >= 25 || npc.arc !== undefined))
    .sort((a, b) => snitchRiskOf(sim, b) - snitchRiskOf(sim, a) || loyaltyOf(b) - loyaltyOf(a))
    .slice(0, 8);
}

/** People who know what you do for a living when it is a crime: the crew, and whoever shares your bed. */
export function knowsYourCrimes(sim: Sim, npc: Npc): boolean {
  const crime = paths(sim).crime;
  return Boolean(crime.active) && ((crime.crew ?? []).some((m) => m.npcId === npc.id) || npc.bond === 'spouse' || npc.bond === 'partner' || npc.arc === 'informant');
}

/** The last day the two of you are known to have been in the same room. */
export function lastSeen(sim: Sim, npc: Npc): Day {
  let day = Math.max(npc.metDay, npc.lastMemoryDay ?? npc.metDay);
  // The people you grew up with were there every day until you left: home at eighteen, school at sixteen.
  const together = npc.relation && npc.relation !== 'child' && npc.relation !== 'grandparent' ? 18 : npc.context === 'school' ? 16 : 0;
  if (together) day = Math.max(day, Math.min(sim.state.day, addYears(sim.state.player.birthDay, together)));
  if (npc.relation === 'child') day = Math.max(day, Math.min(sim.state.day, addYears(npc.birthDay, 18)));
  for (const m of sim.state.memory) if (m.npcId === npc.id && m.day > day) day = m.day;
  for (const e of sim.state.log) if (e.day > day && e.npcIds?.includes(npc.id)) day = e.day;
  return npc.deathDay === undefined ? day : Math.min(day, npc.deathDay);
}

/** A child under your roof, or the people whose roof it is. */
export function livesWithYou(sim: Sim, npc: Npc): boolean {
  if (inPrison(sim)) return false;
  const age = playerAge(sim);
  if (npc.relation === 'child') return ageOf(npc, sim.state.day) < 18;
  if (npc.relation === 'mother' || npc.relation === 'father' || npc.relation === 'sibling') return age < 18 && isAlive(npc);
  return npc.bond === 'spouse';
}

/** An afternoon with somebody takes hours a full week does not have: about one person a month for every eight free. */
export function visitsLeft(sim: Sim): number {
  const room = clamp(Math.floor((weekHours(sim) - commitments(sim).reduce((sum, c) => sum + c.hours, 0)) / 8), 1, 4);
  const now = Object.entries(sim.state.paced ?? {}).filter(([key, day]) => key.startsWith('visit:') && sim.state.day - day < 28).length;
  return Math.max(0, room - now);
}

export function visitBlocker(sim: Sim, npc: Npc): string | undefined {
  if (inPrison(sim)) return 'They would have to come to you.';
  const away = whyAway(sim.state, npc.id);
  if (away) return away;
  return tooSoon(sim, `visit:${npc.id}`) ? 'You saw them this month.' : visitsLeft(sim) === 0 ? 'Your month is full.' : undefined;
}

const TOGETHER = {
  young: ['You swap things, lose things and get called in when the lights come on.', 'You spend the afternoon at their house, where the biscuits are better.'],
  family: ['Sunday, and the good plates. You stay an hour longer than you meant to.', 'You fix a shelf together and talk about nothing, which is the point.'],
  friend: ['Two drinks turn into four hours. Nobody looks at the time.', 'You walk the long way round, because the talking is not finished.'],
  cold: ['It is stiff at first. By the end one of you has made a joke, and the other one let it land.', 'You both say it has been too long, and one of you means it.'],
} as const;

/** Spend an afternoon together. It costs hours, not money, and it is what keeps people. */
export function spendTime(sim: Sim, npcId: string): string {
  const npc = sim.state.npcs[npcId];
  if (!npc || !isAlive(npc)) return 'You go to where they are buried, and stay a while.';
  const why = visitBlocker(sim, npc);
  if (why) return why;
  pace(sim, `visit:${npc.id}`);
  const before = npc.relationship;
  npc.relationship = clamp(before + (before >= 60 ? 2 : before >= 0 ? 5 : 4), -100, 100);
  npc.loyalty = clamp(loyaltyOf(npc) + 5, 0, 100);
  npc.snitchRisk = Math.max(0, snitchRiskOf(sim, npc) - 6);
  npc.lastMemoryDay = sim.state.day;
  sim.state.player.stress = clamp(sim.state.player.stress - 2, 0, 100);
  const kind = before < 0 ? 'cold' : playerAge(sim) < 13 ? 'young' : npc.relation ? 'family' : 'friend';
  const said = overheard(sim, npcId);
  return `${createRng(`${sim.state.seed}:visit:${personSeed(npc)}:${sim.state.day}`, 'text').pick([...TOGETHER[kind]])}${said ? ` ${said}` : ''}`;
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
