/**
 * Dating app (systems layer): filters for age, wealth and public status; a shortlist drawn from people who plausibly
 * move in the player's circles; liking, dating and proposing. Royalty and celebrity matches are gated by the life the
 * player actually has, so a famous or genuinely rich character sees a different app.
 */
import { log } from '../engine/events';
import { multiply, neg } from '../engine/money';
import { addMoney, ageOf, birthDayForAge, createNpc, playerAge, type Sim } from '../engine/sim';
import { addCorrespondence } from '../engine/desk';
import { marryIntoRoyalty } from './royalty';
import type { Npc, SocialStatus } from '../engine/state';

export interface DatingFilters {
  minAge: number;
  maxAge: number;
  minWealthWeeks: number;
  status: 'any' | SocialStatus;
}

export const DATING_DEFAULTS: DatingFilters = { minAge: 22, maxAge: 45, minWealthWeeks: 0, status: 'any' };

export const STATUS_LABEL: Record<SocialStatus, string> = {
  commoner: 'Everyday',
  comfortable: 'Comfortable',
  wealthy: 'Wealthy',
  celebrity: 'Famous',
  royalty: 'Royalty',
};

export function datingState(sim: Sim): NonNullable<Sim['state']['dating']> {
  return (sim.state.dating ??= { filters: { ...DATING_DEFAULTS }, candidates: [] });
}

export function setDatingFilters(sim: Sim, patch: Partial<DatingFilters>): DatingFilters {
  const dating = datingState(sim);
  dating.filters = { ...dating.filters, ...patch };
  return dating.filters;
}

function cashWeeks(sim: Sim): number {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return awe.units <= 0n ? 0 : Number(sim.state.player.money.units) / Number(awe.units);
}

function fameRank(sim: Sim): number {
  const fame = sim.state.player.paths.fame;
  return fame.active ? fame.rank : 0;
}

/** Which statuses are plausible for this life (royalty and celebrity need fame or real money). */
export function availableStatuses(sim: Sim): SocialStatus[] {
  const weeks = cashWeeks(sim);
  const rank = fameRank(sim);
  const out: SocialStatus[] = ['commoner', 'comfortable'];
  if (weeks >= 20 || rank >= 2) out.push('wealthy');
  if (weeks >= 60 || rank >= 3) out.push('celebrity');
  if (weeks >= 180 || rank >= 4) out.push('royalty');
  return out;
}

function wealthFor(status: SocialStatus, roll: number): number {
  switch (status) {
    case 'comfortable':
      return 3 + Math.round(roll * 8);
    case 'wealthy':
      return 12 + Math.round(roll * 28);
    case 'celebrity':
      return 40 + Math.round(roll * 80);
    case 'royalty':
      return 200 + Math.round(roll * 300);
    default:
      return Math.round(roll * 2);
  }
}

function occupationFor(status: SocialStatus): string {
  if (status === 'royalty') return 'minor royalty';
  if (status === 'celebrity') return 'in the public eye';
  if (status === 'wealthy') return 'family money';
  if (status === 'comfortable') return 'professional';
  return 'works for a living';
}

/** Rebuild the shortlist from the current filters. Returns why it might be empty. */
export function browseDating(sim: Sim, count = 4): { candidates: Npc[]; note?: string } {
  const dating = datingState(sim);
  const s = sim.state;
  const player = s.player;
  if (playerAge(sim) < 18) return { candidates: [], note: 'The app wants adults. Come back when you are 18.' };
  if (Object.values(s.npcs).some((npc) => npc.bond === 'spouse' && npc.deathDay === undefined)) return { candidates: [], note: 'You are married. The app stays closed.' };
  const filters = dating.filters;
  if (filters.minAge > filters.maxAge) return { candidates: [], note: 'The age range is backwards. Fix it and look again.' };
  const statuses = availableStatuses(sim);
  if (filters.status !== 'any' && !statuses.includes(filters.status)) {
    return { candidates: [], note: `Nobody ${STATUS_LABEL[filters.status].toLowerCase()} is in your circles yet. Fame or money opens that door.` };
  }
  const pool = filters.status === 'any' ? statuses : [filters.status];
  const rng = sim.rng.npc;
  const candidates: Npc[] = [];
  for (let i = 0; i < count; i++) {
    const status = pool[rng.int(0, pool.length - 1)]!;
    const age = rng.int(filters.minAge, filters.maxAge);
    const wealth = wealthFor(status, rng.next());
    if (wealth < filters.minWealthWeeks) {
      // Re-draw once for a wealthier match, then skip rather than show someone outside the filter.
      const retry = pool[rng.int(0, pool.length - 1)]!;
      const retryWealth = wealthFor(retry, Math.min(1, rng.next() + 0.35));
      if (retryWealth < filters.minWealthWeeks) continue;
      candidates.push(makeCandidate(sim, age, retry, retryWealth));
    } else {
      candidates.push(makeCandidate(sim, age, status, wealth));
    }
  }
  dating.candidates = candidates.map((npc) => npc.id);
  dating.lastBrowseDay = s.day;
  return {
    candidates,
    ...(candidates.length === 0 ? { note: 'Nothing matches those filters. Loosen one of them.' } : {}),
  };
}

function makeCandidate(sim: Sim, age: number, status: SocialStatus, wealthWeeks: number): Npc {
  const rng = sim.rng.npc;
  const npc = createNpc(sim, rng, {
    birthDay: birthDayForAge(sim, rng, age),
    context: 'romance',
    bond: 'acquaintance',
    relationship: 8,
    occupation: occupationFor(status),
  });
  npc.socialStatus = status;
  npc.wealthWeeks = wealthWeeks;
  return npc;
}

export function candidatesOf(sim: Sim): Npc[] {
  const dating = datingState(sim);
  return dating.candidates.map((id) => sim.state.npcs[id]).filter((npc): npc is Npc => Boolean(npc) && npc!.deathDay === undefined);
}

export function likeCandidate(sim: Sim, npcId: string): string {
  const npc = sim.state.npcs[npcId];
  if (!npc) return 'That profile is gone.';
  npc.relationship = Math.min(100, npc.relationship + 8);
  return `${npc.firstName} gets the notification. A reply arrives before you put the phone down.`;
}

export function askOnDate(sim: Sim, npcId: string): string {
  const s = sim.state;
  const npc = s.npcs[npcId];
  if (!npc) return 'That profile is gone.';
  const cost = multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day), 0.5);
  if (s.player.money.units < cost.units) return 'A date costs money you do not have this week.';
  addMoney(sim, neg(cost));
  datingState(sim).lastDateDay = s.day;
  const odds = 0.35 + npc.relationship / 200 + s.player.attributes.charisma / 60;
  if (sim.rng.events.chance(odds)) {
    npc.relationship = Math.min(100, npc.relationship + 18);
    s.player.happiness = Math.min(100, s.player.happiness + 4);
    log(sim, { kind: 'system', title: 'A good date', text: `An evening with ${npc.firstName} ${npc.surname}, and neither of you looks at the time.`, significance: 2, npcIds: [npc.id], eventId: 'dating_date' });
    return `The date goes well. ${npc.firstName} suggests another one before the bill arrives.`;
  }
  npc.relationship = Math.max(-100, npc.relationship - 5);
  return `${npc.firstName} is polite, checks the time twice and says they will text. The text does not come.`;
}

export function proposeTo(sim: Sim, npcId: string): string {
  const s = sim.state;
  const npc = s.npcs[npcId];
  if (!npc) return 'That person is not here.';
  if (npc.relationship < 55) return `${npc.firstName} is not ready for that question (${Math.round(npc.relationship)}% of 55%). Give it time.`;
  if (npc.socialStatus === 'royalty') return marryIntoRoyalty(sim, npcId, false).text;
  const ring = multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day), 1.2);
  if (s.player.money.units < ring.units) return 'A ring worth asking with costs money you do not have.';
  if (Object.values(s.npcs).some((other) => other.bond === 'spouse' && other.deathDay === undefined)) return 'You are already married.';
  addMoney(sim, neg(ring));
  npc.bond = 'spouse';
  npc.relationship = Math.min(100, npc.relationship + 10);
  s.partner ??= { living: 'separate', finances: 'separate', prenup: false, strain: 0, sharedHomeWeeks: 0, incomeWeeks: 0 };
  s.player.happiness = Math.min(100, s.player.happiness + 10);
  log(sim, { kind: 'milestone', title: 'Married', text: `Married ${npc.firstName} ${npc.surname}.`, significance: 5, npcIds: [npc.id], eventId: 'married' });
  addCorrespondence(sim, { kind: 'letter', sender: 'The register office', subject: 'Marriage certificate', body: 'The marriage has been recorded. Keep this certificate somewhere sensible.' });
  return `${npc.firstName} says yes. The ring fits, the date is set and the app is deleted before the wedding.`;
}

/** Kept for the UI's status pills. */
export function partnerOf(sim: Sim): Npc | undefined {
  return Object.values(sim.state.npcs).find((npc) => (npc.bond === 'spouse' || npc.bond === 'partner') && npc.deathDay === undefined);
}

export function ageOfCandidate(sim: Sim, npc: Npc): number {
  return ageOf(npc, sim.state.day);
}

export function candidateWealth(npc: Npc): string {
  const wealth = npc.wealthWeeks ?? 0;
  return `about ${wealth} week${wealth === 1 ? '' : 's'} of income in assets`;
}

