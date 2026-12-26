/**
 * Couples: who you are with, which circles this life moves in, and asking somebody to marry you.
 * Meeting new people is dateApp.ts (18 and over); going out at sixteen and seventeen is teenLove.ts.
 */
import { statuteOf } from './statutes';
import { log } from '../engine/events';
import { multiply, neg, type Money } from '../engine/money';
import { dayFromYmd } from '../engine/calendar';
import { byRegion } from '../world/countries';
import { addMoney, ageOf, playerAge, type Sim } from '../engine/sim';
import { addCorrespondence } from '../engine/desk';
import { marryIntoRoyalty } from './royalty';
import { royalMatchBlocker } from './court';
import type { Npc, SocialStatus } from '../engine/state';

export const STATUS_LABEL: Record<SocialStatus, string> = {
  commoner: 'Everyday',
  comfortable: 'Comfortable',
  wealthy: 'Wealthy',
  celebrity: 'Famous',
  royalty: 'Royalty',
};

function cashWeeks(sim: Sim): number {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return awe.units <= 0n ? 0 : Number(sim.state.player.money.units) / Number(awe.units);
}

function fameRank(sim: Sim): number {
  const fame = sim.state.player.paths.fame;
  return fame.active ? fame.rank : 0;
}

/** Which circles this life moves in (royalty and celebrity need fame or real money). */
export function availableStatuses(sim: Sim): SocialStatus[] {
  const weeks = cashWeeks(sim);
  const rank = fameRank(sim);
  const out: SocialStatus[] = ['commoner', 'comfortable'];
  if (weeks >= 20 || rank >= 2) out.push('wealthy');
  if (weeks >= 60 || rank >= 3) out.push('celebrity');
  if (weeks >= 180 || rank >= 4) out.push('royalty');
  return out;
}

/** What the law here and now lets two people of the same sex sign. */
function sameSexUnion(sim: Sim): 'marriage' | 'partnership' | undefined {
  const law = statuteOf(sim.state, 'marriage');
  if (law !== 'as_is') return law === 'anyone' ? 'marriage' : undefined;
  const d = sim.state.day;
  const from = byRegion(sim.state.region, {
    uk: { marriage: dayFromYmd(2014, 3, 29), partnership: dayFromYmd(2005, 12, 5) },
    us: { marriage: dayFromYmd(2011, 7, 24), partnership: Infinity },
    de: { marriage: dayFromYmd(2017, 10, 1), partnership: dayFromYmd(2001, 8, 1) },
  });
  return d >= from.marriage ? 'marriage' : d >= from.partnership ? 'partnership' : undefined;
}

const PROPOSE_AT = 55;
/** Days together before the question makes sense. */
const PROPOSE_DAYS = 180;

/** Why you cannot propose yet (undefined = you can). */
export function proposeBlocker(sim: Sim, npcId: string): string | undefined {
  const s = sim.state;
  const npc = s.npcs[npcId];
  if (!npc || npc.deathDay !== undefined) return 'That person is not here.';
  if (playerAge(sim) < 18 || ageOf(npc, s.day) < 18) return 'You are both far too young for that question.';
  if (Object.values(s.npcs).some((other) => other.bond === 'spouse' && other.deathDay === undefined)) return 'You are already married.';
  if (npc.bond !== 'partner') return `You and ${npc.firstName} are not together.`;
  if (npc.sex === s.player.sex && !sameSexUnion(sim)) return 'The law will not marry you. You can still make a life together.';
  if (s.day - (s.partner?.since ?? npc.metDay) < PROPOSE_DAYS) return 'It is early days. Give it half a year.';
  if (npc.relationship < PROPOSE_AT) return `${npc.firstName} is not ready for that question. Spend more time together.`;
  const palace = royalMatchBlocker(sim, npcId);
  if (palace) return palace;
  if (npc.socialStatus !== 'royalty' && s.player.money.units < ringCost(sim).units) return 'A ring worth asking with costs money you do not have.';
  return undefined;
}

export function ringCost(sim: Sim): Money {
  const s = sim.state;
  return multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day), 1.2);
}

export function proposeTo(sim: Sim, npcId: string): string {
  const why = proposeBlocker(sim, npcId);
  if (why) return why;
  const s = sim.state;
  const npc = s.npcs[npcId]!;
  if (npc.socialStatus === 'royalty' && !s.royalty?.active) return marryIntoRoyalty(sim, npcId, s.partner?.prenup ?? false).text;
  addMoney(sim, neg(ringCost(sim)));
  npc.bond = 'spouse';
  npc.relationship = Math.min(100, npc.relationship + 10);
  s.partner ??= { living: 'separate', finances: 'separate', prenup: false, strain: 0 };
  s.partner.living = 'together';
  s.player.happiness = Math.min(100, s.player.happiness + 10);
  const civil = npc.sex === s.player.sex && sameSexUnion(sim) === 'partnership';
  log(sim, { kind: 'milestone', title: civil ? 'Civil partnership' : 'Married', text: civil ? `Registered a partnership with ${npc.firstName} ${npc.surname}. Everybody present called it a wedding.` : `Married ${npc.firstName} ${npc.surname}.`, significance: 5, npcIds: [npc.id], eventId: 'married' });
  addCorrespondence(sim, { kind: 'letter', sender: 'The register office', subject: civil ? 'Certificate of partnership' : 'Marriage certificate', body: `The ${civil ? 'partnership' : 'marriage'} has been recorded. Keep this certificate somewhere sensible.` });
  return `${npc.firstName} says yes. The ring fits, near enough.`;
}

/** Kept for the UI's status pills. */
export function partnerOf(sim: Sim): Npc | undefined {
  return Object.values(sim.state.npcs).find((npc) => (npc.bond === 'spouse' || npc.bond === 'partner') && npc.deathDay === undefined);
}
