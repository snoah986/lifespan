/** When the people who looked after you need looking after. */
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { ageOf, clamp, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import { placeOf } from '../homeState';
import { byRegion } from '../../world/countries';
import { ailing } from './kin';
import { adult, adultFamily, bond, cap, charge, deal, feel, he, him, his, knack, note, ordOf, ordView, parents, partner, pick, price, rngOf, short, yearNow, yearly, type Chapter, type Deed } from './kit';
import type { CarePlan, ParentCare } from './types';

/** A month, in weeks of average pay, after whatever the state puts in. */
export function careCost(sim: Sim, plan: CarePlan): number {
  const y = yearNow(sim);
  const help = byRegion(sim.state.region, { uk: y < 1948 ? 1 : y < 1990 ? 0.35 : 0.7, us: y < 1965 ? 1 : 0.9, de: y < 1995 ? 0.8 : 0.45 });
  return plan === 'home' ? 3.6 * help : plan === 'carer' ? 1.7 * help : plan === 'moved_in' ? 0.35 : plan === 'visits' ? 0.1 : 0;
}
const PLANS: Record<CarePlan, { label: (n: string) => string; hint: string; state: string }> = {
  none: { label: () => 'Leave it for now', hint: 'It may be a bad week.', state: 'is managing alone, and says so too often' },
  visits: { label: (n) => `Go round to ${n} every other day`, hint: 'Shopping, tablets, light bulbs. It eats your evenings.', state: 'has you, every other day, with the shopping' },
  sibling: { label: () => 'Leave it to somebody else in the family', hint: 'They live nearer. They will mention it.', state: 'is being looked after by somebody who is not you' },
  moved_in: { label: (n) => `Have ${n} move in with you`, hint: 'You will find things rearranged.', state: 'lives with you now, and has moved the tea towels' },
  carer: { label: () => 'Pay for somebody to come in', hint: 'Every morning, and never the same person.', state: 'has somebody in, every morning' },
  home: { label: () => 'Find a home', hint: 'The good ones have a waiting list and a cat.', state: 'is in a home, with a view of a car park and one good tree' },
};
/** How it stands, by what is really the matter (npc/heredity.ts); old age needs no other reason. */
function says(sim: Sim, c: ParentCare): string {
  const n = c.need;
  const mild = { dementia: 'Has started putting keys in the fridge.', huntington: 'Drops things, and is furious with them.', heart: 'Cannot do the stairs in one go.', other: 'Is tired by eleven, and hides it until four.', none: 'Holds on to the furniture, and calls it tidying.' };
  const ill = ailing(sim, c.npcId);
  const is = ill === undefined ? 'none' : ill === 'dementia' || ill === 'huntington' || ill === 'heart' ? ill : 'other';
  if (n >= 75) return is === 'dementia' ? 'Needs somebody there all the time, and does not always know who it is.' : 'Needs somebody there all the time.';
  if (n >= 50) return is === 'huntington' ? 'Cannot safely be left with a kettle.' : 'Cannot safely be left alone all day.';
  return n >= 25 ? mild[is] : 'Is all right, mostly.';
}
const LOST = new Set<string | undefined>(['dementia', 'huntington']);

const planChoices = (sim: Sim, c: ParentCare): CarePlan[] => (['visits', 'moved_in', 'carer', 'home', 'sibling', 'none'] as CarePlan[]).filter((p) => p !== c.plan && (p !== 'sibling' || adultFamily(sim).some((n) => n.relation === 'sibling')) && (p !== 'none' || c.plan === 'none') && (p !== 'moved_in' || !['cell', 'barracks', 'care', 'family'].includes(placeOf(sim.state).status)));

function setPlan(sim: Sim, c: ParentCare, plan: CarePlan): string {
  const n = sim.state.npcs[c.npcId]!;
  const was = c.plan;
  c.plan = plan;
  c.since = sim.state.day;
  const mate = partner(sim);
  switch (plan) {
    case 'moved_in': bond(sim, n.id, { liking: 12, favour: 20 }); if (mate) bond(sim, mate.id, { liking: -8 }); return `${n.firstName} arrives with one suitcase and eleven bags.${mate ? ` ${mate.firstName} carries them in without a word, which is a word.` : ''}`;
    case 'home': bond(sim, n.id, { liking: was === 'none' ? -14 : -8 }); feel(sim, { happiness: -5, stress: -4 }); return `You take ${him(n)} there on a Sunday. ${cap(he(n))} asks when you are both going home.`;
    case 'carer': return `The first one is called Denise and is wonderful. The second one is not Denise.`;
    case 'visits': bond(sim, n.id, { liking: 6 }); return `You have a key now. You ring the bell anyway.`;
    case 'sibling': { const sib = adultFamily(sim).find((x) => x.relation === 'sibling')!; c.siblingId = sib.id; bond(sim, sib.id, { liking: -14, grudge: 10 }); bond(sim, n.id, { liking: -4 }); return `${sib.firstName} says it is fine. ${cap(he(sib))} says it three times.`; }
    default: return `You say you will see how it goes. ${n.firstName} says there is nothing to see.`;
  }
}

export const elders: Chapter = {
  id: 'parents',
  topic(sim) {
    const live = ordView(sim.state).care.filter((c) => sim.state.npcs[c.npcId] && isAlive(sim.state.npcs[c.npcId]!));
    if (!live.length) return undefined;
    const deeds: Deed[] = live.flatMap((c) => {
      const n = sim.state.npcs[c.npcId]!;
      return [
        { id: `parents:time:${c.npcId}`, label: `Spend an afternoon with ${n.firstName}`, hint: 'Ask about before you were born.', reason: tooSoon(sim, `elder:${c.npcId}`, MONTH) },
        ...planChoices(sim, c).filter((p) => p !== 'none').map((p) => ({ id: `parents:${p}:${c.npcId}`, label: PLANS[p].label(n.firstName), hint: `${PLANS[p].hint}${careCost(sim, p) >= 0.3 ? ` ${price(sim, careCost(sim, p))} a month.` : ''}`, reason: careCost(sim, p) > 0.5 ? short(sim, careCost(sim, p)) : undefined })),
      ];
    });
    return { id: 'parents', title: 'Looking after them', people: live.map((c) => c.npcId), lines: live.map((c) => { const n = sim.state.npcs[c.npcId]!; return `${n.firstName}, ${ageOf(n, sim.state.day)}, ${PLANS[c.plan].state}. ${says(sim, c)}`; }), deeds };
  },
  act(sim, what, id) {
    const c = ordOf(sim).care.find((x) => x.npcId === id);
    const n = sim.state.npcs[id];
    if (!c || !n) return '';
    if (what === 'time') {
      if (pace(sim, `elder:${id}`, MONTH)) return 'You were there this month.';
      bond(sim, id, { liking: 8 });
      n.happiness = clamp(n.happiness + 8, 0, 100);
      feel(sim, { happiness: 3 });
      return rngOf(sim, `elder:${id}`).pick([`${n.firstName} tells you about a dance hall, and a coat, and somebody who was not your other parent.`, `You do a jigsaw. There is a piece missing. ${n.firstName} is sitting on it.`, `${n.firstName} calls you by your uncle’s name, and tells you something your uncle was never meant to repeat.`]);
    }
    return setPlan(sim, c, what as CarePlan);
  },
  month(sim) {
    const o = ordOf(sim);
    if (!adult(sim)) return undefined;
    const rng = rngOf(sim, 'elders');
    for (const n of parents(sim)) {
      const age = ageOf(n, sim.state.day);
      const ill = ailing(sim, n.id);
      if (o.care.some((c) => c.npcId === n.id) || age < (LOST.has(ill) ? 45 : 70) || !yearly(rng, clamp((Math.max(age, 70) - 68) / 60 + (55 - n.health) / 150 + (LOST.has(ill) ? 0.25 : 0), 0.02, 0.6))) continue;
      const c: ParentCare = { npcId: n.id, need: rng.int(22, 48), plan: 'none', since: sim.state.day };
      o.care.push(c);
      return deal(sim, 'parents:start', `About ${n.firstName}`, `${fullName(n)} is ${age}. ${ill === 'huntington' ? `${cap(his(n))} hands have not been ${his(n)} own for a while. This week it was the pan, and the pan was full.` : ill === 'heart' ? `${cap(he(n))} has been sleeping in the chair since March, because of the stairs, and had told you it was because of the television.` : rng.pick([...(ill === 'dementia' ? [`A neighbour found ${him(n)} at the bus stop at six in the morning, in ${his(n)} good shoes, waiting for a bus that stopped running in 1961.`] : []), `There was a pan, and a small fire, and ${he(n)} put it out with the tea. ${cap(he(n))} thinks it is funny. The curtain does not.`, `${cap(he(n))} fell on Tuesday. You find out on Friday.`])} Somebody will have to do something.`, planChoices(sim, c).slice(0, 5).map((p) => pick(p, PLANS[p].label(n.firstName), `${PLANS[p].hint}${careCost(sim, p) >= 0.3 ? ` ${price(sim, careCost(sim, p))} a month.` : ''}`)), { parent: n.id });
    }
    for (const c of o.care) {
      const n = sim.state.npcs[c.npcId];
      if (!n || !isAlive(n)) continue;
      c.need = clamp(c.need + (rng.chance(0.45) ? 1 : 0) + (LOST.has(ailing(sim, n.id)) && rng.chance(0.4) ? 1 : 0) + (c.plan === 'none' && rng.chance(0.4) ? 1 : 0), 0, 100);
      const cost = careCost(sim, c.plan);
      if (cost) charge(sim, cost);
      const enough = { none: 15, sibling: 60, visits: 45, moved_in: 72, carer: 68, home: 100 }[c.plan];
      if (c.plan === 'moved_in' || c.plan === 'visits') feel(sim, { stress: c.need > 55 ? 4 : 2, happiness: knack(sim, 'empathy') > 0.3 ? 1 : 0 });
      if (c.plan === 'moved_in' && rng.chance(0.15)) bond(sim, partner(sim)?.id, { liking: -3 });
      if (c.plan === 'sibling' && c.siblingId && rng.chance(0.12)) bond(sim, c.siblingId, { liking: -4, grudge: 4 });
      // Too little help shows, in the end, in their health and in what they think of you.
      if (c.need > enough) { n.health = clamp(n.health - 1, 1, 100); if (rng.chance(0.3)) bond(sim, n.id, { liking: -2 }); }
      if (c.need > enough + 12 && !tooSoon(sim, `elder_turn:${n.id}`, 420)) {
        pace(sim, `elder_turn:${n.id}`, 420);
        return deal(sim, 'parents:more', `${n.firstName} is worse`, `${says(sim, c)} ${c.plan === 'sibling' ? `${sim.state.npcs[c.siblingId ?? '']?.firstName ?? 'They'} rings and says that you will have to take a turn.` : c.plan === 'none' ? 'The doctor asks who is at home with them, and writes down the answer.'.replace('them', him(n)) : 'What you are doing is not enough any more. You knew that before the doctor said it.'}`, [...planChoices(sim, c).filter((p) => p !== 'none').slice(0, 4).map((p) => pick(p, PLANS[p].label(n.firstName), `${PLANS[p].hint}${careCost(sim, p) >= 0.3 ? ` ${price(sim, careCost(sim, p))} a month.` : ''}`)), pick('same', 'Carry on as you are')], { parent: n.id });
      }
    }
    return undefined;
  },
  answer(sim, _what, choice, card) {
    const id = card.roles.parent;
    const c = ordOf(sim).care.find((x) => x.npcId === id);
    if (!c) return { text: '' };
    if (choice === 'same') { feel(sim, { stress: 5 }); return { text: 'You carry on. You sleep with the telephone beside the bed.' }; }
    const text = setPlan(sim, c, choice as CarePlan);
    if (playerAge(sim) >= 18 && choice === 'moved_in') note(sim, 'Living with you', `${fullName(sim.state.npcs[id!]!)} came to live with you.`, { people: [id!] });
    return { text };
  },
};
