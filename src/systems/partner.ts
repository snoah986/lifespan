/**
 * The partner hub: living together, money, work, children, strain and the end of it.
 *
 * Every action is direct and priced. Moving in, upgrading the shared home, dates and trips are visible costs with visible
 * effects; joint money and prenups change what a divorce does; asking a partner to change work is a real trade between
 * household income and the relationship. Strain is the slow meter, and counselling is the expensive brake.
 */
import { pace, tooSoon } from '../engine/pace';
import { log } from '../engine/events';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { money, neg, type Money } from '../engine/money';
import type { GameState, PartnerState } from '../engine/state';
import type { Npc } from '../engine/state';
import { partnerOf } from './dating';
import { youngCouple } from './teenLove';

export type PartnerRequest = 'job' | 'career' | 'stay_home' | 'business' | 'image';

export const PARTNER_REQUESTS: { id: PartnerRequest; label: string; hint: string }[] = [
  { id: 'job', label: 'Ask them to get a job', hint: 'Household income up a little; they notice the ask.' },
  { id: 'career', label: 'Ask them to change careers', hint: 'More income, more strain, a longer conversation.' },
  { id: 'stay_home', label: 'Ask them to stay home', hint: 'Income down, relationship and strain up.' },
  { id: 'business', label: 'Ask them to co-run a business', hint: 'A real partner in the venture; costs money to set up.' },
  { id: 'image', label: 'Ask them to work on your image', hint: 'Public reputation up; they become part of the brand.' },
];

function weeksMoney(sim: Sim, weeks: number): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return money(sim.state.player.money.currency, BigInt(Math.round(Number(awe.units) * weeks)));
}

function spend(sim: Sim, weeks: number): boolean {
  const cost = weeksMoney(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, neg(cost));
  return true;
}

function defaults(): PartnerState {
  return { living: 'separate', finances: 'separate', prenup: false, strain: 0, sharedHomeWeeks: 0, incomeWeeks: 0 };
}

export function partnerState(sim: Sim): PartnerState | undefined {
  const partner = partnerOf(sim);
  if (!partner) return undefined;
  return (sim.state.partner ??= defaults());
}

export function partnerView(s: GameState): PartnerState | undefined {
  return partnerOfState(s) ? (s.partner ?? defaults()) : undefined;
}

function partnerOfState(s: GameState): Npc | undefined {
  return Object.values(s.npcs).find((npc) => (npc.bond === 'spouse' || npc.bond === 'partner') && npc.deathDay === undefined);
}

function headline(sim: Sim, title: string, text: string): void {
  sim.state.headlines ??= [];
  sim.state.headlines.push({ day: sim.state.day, kind: 'divergence', title, text });
}

export function moveIn(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'You are not seeing anybody.', tags: [] };
  if (youngCouple(sim)) return { ok: false, text: 'Not until you are both 18.', tags: [] };
  const state = (s.partner ??= defaults());
  if (state.living === 'together') return { ok: false, text: 'You already live together.', tags: [] };
  if (partner.relationship < 50) return { ok: false, text: `${partner.firstName} wants ${50 - Math.round(partner.relationship)}% more affection before sharing a lease.`, tags: [] };
  if (!spend(sim, 1.4)) return { ok: false, text: 'Deposit, van and the second set of keys cost money you do not have.', tags: [] };
  state.living = 'together';
  state.sharedHomeWeeks = Math.max(state.sharedHomeWeeks, 3);
  partner.relationship = clamp(partner.relationship + 5, -100, 100);
  state.strain = clamp(state.strain + 2, 0, 100);
  s.player.happiness = clamp(s.player.happiness + 5, 0, 100);
  log(sim, { kind: 'milestone', title: 'Moved in', text: `You and ${partner.firstName} share an address.`, significance: 3, eventId: 'partner_move_in' });
  return { ok: true, text: `You move in together. The first argument is about where the plates go.`, tags: ['Shared home 3 weeks', 'Happiness +5'] };
}

export function upgradeHome(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  const state = partner ? (s.partner ??= defaults()) : undefined;
  if (!partner || !state) return { ok: false, text: 'There is no partner to share a bigger place with.', tags: [] };
  if (state.living !== 'together') return { ok: false, text: 'Move in first.', tags: [] };
  const cost = 1.5 + state.sharedHomeWeeks * 0.2;
  if (!spend(sim, cost)) return { ok: false, text: `The upgrade costs about ${cost.toFixed(1)} weeks of income.`, tags: [] };
  state.sharedHomeWeeks += 2;
  partner.relationship = clamp(partner.relationship + 3, -100, 100);
  state.strain = clamp(state.strain - 2, 0, 100);
  return { ok: true, text: 'A bigger place, a better address, and a mortgage conversation you postpone.', tags: [`Home ${state.sharedHomeWeeks} weeks`, 'Cost ' + cost.toFixed(1) + ' weeks'] };
}

export function dateNight(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'No partner.', tags: [] };
  if (!spend(sim, 0.45)) return { ok: false, text: 'Dinner costs money.', tags: [] };
  partner.relationship = clamp(partner.relationship + 4, -100, 100);
  const state = partnerState(sim)!;
  state.strain = clamp(state.strain - 4, 0, 100);
  return { ok: true, text: 'A table, a film neither of you wanted to see, and the walk home.', tags: ['Affection +4', 'Strain −4'] };
}

export function tripAway(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'No partner.', tags: [] };
  const state = (s.partner ??= defaults());
  if (!spend(sim, 3)) return { ok: false, text: 'A trip costs about three weeks of income.', tags: [] };
  partner.relationship = clamp(partner.relationship + 8, -100, 100);
  state.strain = clamp(state.strain - 12, 0, 100);
  state.lastTripDay = s.day;
  s.player.happiness = clamp(s.player.happiness + 4, 0, 100);
  return { ok: true, text: 'Four days somewhere with no diary. It is the best you have got on in years.', tags: ['Affection +8', 'Strain −12', 'Cost 3 weeks'] };
}

export function setFinances(sim: Sim, mode: 'joint' | 'separate'): { ok: boolean; text: string } {
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'No partner.' };
  const state = (sim.state.partner ??= defaults());
  if (mode === 'joint' && partner.relationship < 55) return { ok: false, text: 'A joint account needs more trust than this.' };
  state.finances = mode;
  state.strain = clamp(state.strain + (mode === 'joint' ? -1 : 2), 0, 100);
  return { ok: true, text: mode === 'joint' ? 'One account, two names, and every purchase visible to both.' : 'Separate accounts. Simpler in the short term, sharper in a divorce.' };
}

export function setPrenup(sim: Sim, on: boolean): { ok: boolean; text: string } {
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'No partner.' };
  const state = (sim.state.partner ??= defaults());
  if (partner.bond === 'spouse') return { ok: false, text: 'A prenup is signed before the marriage, not after.' };
  state.prenup = on;
  partner.relationship = clamp(partner.relationship + (on ? -3 : 2), -100, 100);
  return { ok: true, text: on ? 'The prenup is drafted. The conversation is more expensive than the lawyer.' : 'The prenup is dropped. That is a decision, not a gesture.' };
}

/** What was agreed, for the record. */
const ASKED: Record<PartnerRequest, string> = {
  job: 'agreed to look for work',
  career: 'agreed to put their career first for a while',
  stay_home: 'agreed to stay at home',
  business: 'agreed to come into the business',
  image: 'agreed to be seen with you a little more',
};

export function askPartner(sim: Sim, request: PartnerRequest): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'No partner.', tags: [] };
  if (partner.relationship < 45) return { ok: false, text: `${partner.firstName} will not take a career conversation on ${Math.round(partner.relationship)}% affection.`, tags: [] };
  const state = (s.partner ??= defaults());
  const soon = tooSoon(sim, 'partner_talk');
  if (soon) return { ok: false, text: soon, tags: [] };
  if (request === 'business' && !spend(sim, 3)) return { ok: false, text: 'Setting up a partner in the business costs money you do not have.', tags: [] };
  const tags: string[] = [];
  switch (request) {
    case 'job':
      state.incomeWeeks = 0.8;
      state.strain = clamp(state.strain + 3, 0, 100);
      partner.relationship = clamp(partner.relationship - 3, -100, 100);
      tags.push('Partner income +0.8w', 'Strain +3', 'Affection −3');
      break;
    case 'career':
      state.incomeWeeks = 1.5;
      state.strain = clamp(state.strain + 6, 0, 100);
      partner.relationship = clamp(partner.relationship - 4, -100, 100);
      tags.push('Partner income +1.5w', 'Strain +6');
      break;
    case 'stay_home':
      state.incomeWeeks = 0;
      partner.relationship = clamp(partner.relationship + 5, -100, 100);
      state.strain = clamp(state.strain - 4, 0, 100);
      tags.push('Partner income 0', 'Affection +5', 'Strain −4');
      break;
    case 'business':
      state.incomeWeeks = 1.2;
      partner.relationship = clamp(partner.relationship - 2, -100, 100);
      state.strain = clamp(state.strain + 5, 0, 100);
      s.player.flags.push('partner_runs_business');
      tags.push('Partner income +1.2w', 'Strain +5', 'Cost 3 weeks');
      break;
    case 'image':
      s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) + 3, 0, 100);
      partner.relationship = clamp(partner.relationship - 3, -100, 100);
      state.strain = clamp(state.strain + 2, 0, 100);
      tags.push('Reputation +3', 'Affection −3');
      break;
  }
  pace(sim, 'partner_talk');
  state.request = request;
  log(sim, { kind: 'system', title: 'A conversation with your partner', text: `${partner.firstName} ${ASKED[request]}.`, significance: 2, eventId: 'partner_request' });
  return { ok: true, text: `You have the conversation. ${partner.firstName} agrees, with conditions.`, tags };
}

export type FamilyPlan = 'trying' | 'wait' | 'done';

export function planFamily(sim: Sim, plan: FamilyPlan): { ok: boolean; text: string; tags: string[] } {
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'No partner.', tags: [] };
  if (playerAge(sim) < 20 || youngCouple(sim)) return { ok: false, text: 'Not yet.', tags: [] };
  const state = (sim.state.partner ??= defaults());
  sim.state.player.flags = sim.state.player.flags.filter((flag) => !flag.startsWith('family_plan_'));
  sim.state.player.flags.push(`family_plan_${plan}`);
  if (plan === 'trying') {
    partner.relationship = clamp(partner.relationship + 3, -100, 100);
    state.strain = clamp(state.strain + 2, 0, 100);
    return { ok: true, text: 'You agree to try. The appointments, the tests and the waiting are now part of the marriage.', tags: ['Affection +3', 'Trying'] };
  }
  if (plan === 'wait') {
    state.strain = clamp(state.strain - 2, 0, 100);
    return { ok: true, text: 'Not yet, but the conversation has been had properly.', tags: ['Strain −2'] };
  }
  state.strain = clamp(state.strain - 1, 0, 100);
  return { ok: true, text: 'You decide the family is what it is. It is a relief to stop being asked.', tags: ['Family decided'] };
}

export function counseling(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'No partner.', tags: [] };
  const state = (s.partner ??= defaults());
  const soon = tooSoon(sim, 'partner_counsel');
  if (soon) return { ok: false, text: soon, tags: [] };
  if (!spend(sim, 1.5)) return { ok: false, text: 'A course of counselling costs about 1.5 weeks.', tags: [] };
  pace(sim, 'partner_counsel');
  state.strain = clamp(state.strain - 18, 0, 100);
  partner.relationship = clamp(partner.relationship + 6, -100, 100);
  state.lastCounselDay = s.day;
  return { ok: true, text: 'An hour a week in a room with a plant. It helps, which is not the same as fixing it.', tags: ['Strain −18', 'Affection +6', 'Cost 1.5 weeks'] };
}

export function haveAffair(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner || youngCouple(sim)) return { ok: false, text: 'No.', tags: [] };
  const soon = pace(sim, 'partner_affair');
  if (soon) return { ok: false, text: soon, tags: [] };
  const state = (s.partner ??= defaults());
  partner.relationship = clamp(partner.relationship - 18, -100, 100);
  state.strain = clamp(state.strain + 20, 0, 100);
  const caught = sim.rng.npc.chance(0.4);
  const known = s.player.paths.fame.active || Boolean(s.politics?.office);
  if (caught) {
    if (known) s.player.paths.fame.heat = clamp(s.player.paths.fame.heat + 15, 0, 100);
    s.player.flags.push('partner_scandal');
    if (known) headline(sim, 'A story about the marriage', `${s.player.firstName} ${s.player.surname} is photographed somewhere they should not have been.`);
  }
  return { ok: true, text: caught ? (known ? 'It is found out. The story is on the front page before you have worked out what to say.' : `${partner.firstName} finds out, from somebody who thought they already knew.`) : 'Nobody finds out. The secrecy is its own kind of cost.', tags: caught ? ['Affection −18', 'Scandal'] : ['Affection −18', 'Not caught'] };
}

/** End it with somebody you are neither married to nor living with. No lawyers, no split. */
export function breakUp(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'No partner.', tags: [] };
  if (partner.bond === 'spouse' || s.partner?.living === 'together') return { ok: false, text: 'You share a home or a certificate. That takes a divorce or a split.', tags: [] };
  partner.bond = 'ex_partner';
  partner.relationship = clamp(partner.relationship - 25, -100, 100);
  s.partner = defaults();
  s.player.happiness = clamp(s.player.happiness - 5, 0, 100);
  log(sim, { kind: 'milestone', title: `The end of you and ${partner.firstName}`, text: 'Nobody shouted. That was the sad part.', significance: 3, npcIds: [partner.id], eventId: 'partner_break_up' });
  return { ok: true, text: `You end it with ${partner.firstName}. A jumper comes back in a carrier bag.`, tags: ['Over'] };
}

export function divorce(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return { ok: false, text: 'You are not married or living with a partner.', tags: [] };
  if (partner.bond !== 'spouse' && s.partner?.living !== 'together') return { ok: false, text: 'There is nothing legal to dissolve. You can simply end it.', tags: [] };
  const state = (s.partner ??= defaults());
  const keepPct = state.prenup ? 0.65 : state.finances === 'joint' ? 0.45 : 0.55;
  const before = s.player.money.units;
  const kept = BigInt(Math.round(Number(before) * keepPct));
  s.player.money = money(s.player.money.currency, kept);
  partner.bond = 'ex_partner';
  partner.relationship = clamp(partner.relationship - 30, -100, 100);
  s.partner = { ...defaults(), prenup: state.prenup };
  s.player.flags.push('divorced');
  s.player.happiness = clamp(s.player.happiness - 8, 0, 100);
  headline(sim, 'The marriage ends', 'A short statement asks for privacy. The settlement is not in it.');
  log(sim, { kind: 'milestone', title: 'Divorce', text: `The marriage is dissolved. You keep ${Math.round(keepPct * 100)}% of the money, and the rest is the price.`, significance: 5, eventId: 'partner_divorce' });
  return { ok: true, text: `The marriage ends. You keep ${Math.round(keepPct * 100)}% of the accounts${state.prenup ? ', because the prenup holds' : ''}.`, tags: [`Kept ${Math.round(keepPct * 100)}%`, 'Divorced'] };
}

/** Weekly income from a working partner, added to household income. */
export function partnerWeeklyIncome(sim: Sim): Money {
  const partner = partnerOf(sim);
  const state = sim.state.partner;
  if (!partner || !state?.incomeWeeks) return money(sim.state.player.money.currency, 0n);
  return weeksMoney(sim, state.incomeWeeks);
}

/** A month of shared life: strain drifts up with neglect, down with money and time. */
export function partnerMonthly(sim: Sim): string[] {
  const s = sim.state;
  const partner = partnerOf(sim);
  if (!partner) return [];
  const state = (s.partner ??= defaults());
  const drift = state.living === 'together' ? 1 : 0.4;
  const relief = (state.lastTripDay !== undefined && s.day - state.lastTripDay < 180 ? 1 : 0) + (state.finances === 'joint' ? 0.3 : 0);
  state.strain = clamp(Math.round((state.strain + drift - relief) * 10) / 10, 0, 100);
  if (state.strain > 55 && sim.rng.npc.chance(0.08)) {
    partner.relationship = clamp(partner.relationship - 3, -100, 100);
    return [`${partner.firstName} says the two of you need to talk. The sentence sits in the room.`];
  }
  if (state.strain > 80 && sim.rng.npc.chance(0.06)) {
    partner.bond = 'ex_partner';
    s.partner = defaults();
    s.player.happiness = clamp(s.player.happiness - 12, 0, 100);
    return [`${partner.firstName} leaves. The flat is very quiet and the equipment is still there.`];
  }
  return [];
}

export function partnerSummary(s: GameState): { name: string; living: string; finances: string; strain: number; affection: number; incomeWeeks: number } | undefined {
  const partner = partnerOfState(s);
  if (!partner) return undefined;
  const state = s.partner ?? defaults();
  return { name: `${partner.firstName} ${partner.surname}`, living: state.living, finances: state.finances, strain: state.strain, affection: partner.relationship, incomeWeeks: state.incomeWeeks };
}
