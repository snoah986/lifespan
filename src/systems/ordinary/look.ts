/** Tattoos, hair and holes in the ears. It shows in the portrait, and across the desk at an interview. */
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { playerAge, newId, type Sim } from '../../engine/sim';
import type { GameState } from '../../engine/state';
import { byCity, byRegion } from '../../world/countries';
import { bond, charge, deal, family, feel, ordOf, ordView, paid, partner, pick, price, rngOf, settle, short, yearNow, yearly, type Chapter, type Deed } from './kit';
import type { Tattoo, TattooPlace } from './types';

const PLACES: Record<TattooPlace, { label: string; hint: string; cost: number; from: number; shows: number }> = {
  arm: { label: 'Your arm', hint: 'A sleeve covers it.', cost: 0.25, from: 1945, shows: 0 },
  back: { label: 'Your back', hint: 'You will never see it yourself.', cost: 0.6, from: 1945, shows: 0 },
  hand: { label: 'Your hand', hint: 'Every time you pay for anything.', cost: 0.2, from: 1945, shows: 0.5 },
  neck: { label: 'Your neck', hint: 'No collar is high enough. Employers notice.', cost: 0.3, from: 1960, shows: 0.8 },
  face: { label: 'Your face', hint: 'You will be asked about it once a day until you die.', cost: 0.3, from: 1975, shows: 1.4 },
};
const DESIGNS = ['a swallow', 'an anchor', 'a rose', 'a small black star', 'a snake', 'a moth', 'a motto in Latin, with one mistake'];
const HAIR: Record<string, string> = { black: '#17120f', blonde: '#e3c77a', copper: '#b4502a', pink: '#d9628f', blue: '#3f6fb5', green: '#4f8a5a' };

export const tattoosOf = (s: GameState): Tattoo[] => s.ordinary?.tattoos ?? [];
/** What a portrait needs to know about how the player has changed their own looks. */
export function looksOf(s: GameState): { ink?: TattooPlace[]; dyed?: string; pierced?: boolean } | undefined {
  const o = s.ordinary;
  if (!o || (!o.tattoos.length && !o.look)) return undefined;
  return { ...(o.tattoos.length ? { ink: [...new Set(o.tattoos.map((t) => t.place))] } : {}), ...(o.look?.hair && HAIR[o.look.hair] ? { dyed: HAIR[o.look.hair]! } : {}), ...(o.look?.piercing ? { pierced: true } : {}) };
}
const FRONT = new Set(['office_clerk', 'nurse', 'teacher', 'lawyer', 'doctor', 'analyst', 'estate_agent', 'shop_assistant', 'bus_driver', 'police_officer', 'airline_pilot', 'cabin_crew', 'waiter', 'bank_teller', 'undertaker', 'dentist', 'midwife', 'social_worker', 'accountant']);
/** How much a visible tattoo costs at an interview: a lot once, not much now, and never the same in every trade. */
export function lookPenalty(sim: Sim, careerId: string): number {
  const worst = tattoosOf(sim.state).reduce((m, t) => Math.max(m, PLACES[t.place].shows), 0);
  const hair = sim.state.ordinary?.look?.hair;
  const loud = hair && ['pink', 'blue', 'green'].includes(hair) ? 0.4 : 0;
  const y = yearNow(sim);
  const era = y < 1970 ? 1 : y < 1990 ? 0.8 : y < 2005 ? 0.55 : y < 2020 ? 0.3 : 0.18;
  return Math.max(worst, loud) * era * (FRONT.has(careerId) ? 0.45 : 0.12);
}

export const look: Chapter = {
  id: 'tattoos',
  topic(sim) {
    if (playerAge(sim) < 16) return undefined;
    const o = ordView(sim.state);
    const y = yearNow(sim);
    const lines = o.tattoos.map((t) => `${t.what.replace(/^./, (c) => c.toUpperCase())}, on ${PLACES[t.place].label.toLowerCase()}.${t.fading ? ' It is coming off, slowly.' : t.regret ? ' You have gone off it.' : ''}`);
    if (o.look?.hair) lines.push(`Your hair is ${o.look.hair}. It was not always.`);
    if (!lines.length) lines.push('You look the way you were made.');
    const illegal = byRegion(sim.state.region, { us: y >= 1961 && y < 1997 && byCity(sim.state.city, { london: false, new_york: true, berlin: false }), uk: false, de: false });
    const deeds: Deed[] = [
      { id: 'tattoos:ink:', label: 'Get a tattoo', hint: illegal ? 'It is against the law in this city. There is a man in a kitchen in Brooklyn.' : 'It hurts about as much as you think.', reason: playerAge(sim) < 18 ? 'Opens at 18.' : tooSoon(sim, 'tattoo', MONTH * 3) ?? short(sim, 0.2) },
      { id: 'tattoos:hair:', label: 'Change your hair', hint: price(sim, 0.08), reason: tooSoon(sim, 'hair', MONTH) ?? short(sim, 0.08) },
      ...(!o.look?.piercing ? [{ id: 'tattoos:pierce:', label: 'Get your ears pierced', hint: 'With a machine, or a needle and a potato.' }] : [{ id: 'tattoos:unpierce:', label: 'Take the earrings out' }]),
      ...(y >= 1990 ? o.tattoos.filter((t) => !t.fading).map((t) => ({ id: `tattoos:off:${t.id}`, label: `Have ${t.what} taken off`, hint: `Lasers, six visits, ${price(sim, 1.4)}. It hurts more than it did going on.`, reason: short(sim, 1.4) })) : []),
    ];
    return { id: 'tattoos', title: 'How you look', lines, deeds };
  },
  act(sim, what, id) {
    const o = ordOf(sim);
    if (what === 'pierce') { o.look = { ...o.look, piercing: true }; for (const n of family(sim, 'mother', 'father')) bond(sim, n.id, { liking: sim.state.player.sex === 'male' && yearNow(sim) < 1985 ? -6 : -1 }); return 'It is over before you have finished asking if it hurts.'; }
    if (what === 'unpierce') { o.look = { ...o.look, piercing: false }; return 'You take them out. The holes stay, for old times’ sake.'; }
    if (what === 'off') { const t = o.tattoos.find((x) => x.id === id); if (!t) return ''; charge(sim, 1.4); t.fading = 6; return 'It smells of burnt hair, and the man doing it whistles.'; }
    if (what === 'hair') { const y = yearNow(sim); sim.state.queue.push(deal(sim, 'tattoos:hair', 'At the hairdresser', 'There is a chart. Everybody on it is happier than you.', [...Object.keys(HAIR).filter((c) => y >= 1976 || !['pink', 'blue', 'green'].includes(c)).map((c) => pick(c, c.replace(/^./, (x) => x.toUpperCase()), ['pink', 'blue', 'green'].includes(c) ? 'People will have opinions.' : undefined)), pick('own', 'Back to your own')])); return 'You are given a gown and a magazine from two years ago.'; }
    sim.state.queue.push(deal(sim, 'tattoos:where', 'Where do you want it', 'He has forearms like a museum. He asks where, and then, looking at you for the first time, whether you are sure.', (Object.keys(PLACES) as TattooPlace[]).filter((p) => yearNow(sim) >= PLACES[p].from).map((p) => { const c = paid(sim, p, PLACES[p].label, PLACES[p].cost, PLACES[p].hint); return c; })));
    return 'There is a smell of soap and electricity.';
  },
  month(sim) {
    const o = ordOf(sim);
    for (const t of [...o.tattoos]) if (t.fading !== undefined && --t.fading <= 0) settle(o.tattoos, t);
    return undefined;
  },
  chance(sim) {
    const o = ordOf(sim);
    const rng = rngOf(sim, 'ink_regret');
    const t = o.tattoos.find((x) => !x.regret && !x.fading && sim.state.day - x.day > 365 * 3 && (x.forId ? sim.state.npcs[x.forId]?.bond === 'ex_partner' : true));
    if (!t || !yearly(rng, t.forId ? 0.6 : 0.03)) return undefined;
    t.regret = true;
    return deal(sim, 'tattoos:regret', 'You catch sight of it', t.forId ? `${t.what.replace(/^./, (c) => c.toUpperCase())}, on ${PLACES[t.place].label.toLowerCase()}. ${sim.state.npcs[t.forId]?.firstName ?? 'They'} has not rung since the spring.` : `${t.what.replace(/^./, (c) => c.toUpperCase())}. A child on the bus asks what it is. You find you do not know either.`, [
      ...(t.forId ? [paid(sim, `cover_${t.id}`, 'Turn it into a dolphin', 0.3)] : []), pick(`keep_${t.id}`, 'Keep it', 'It was true at the time.'),
    ]);
  },
  answer(sim, what, choice) {
    const o = ordOf(sim);
    const rng = rngOf(sim, `look:${what}:${choice}`);
    if (what === 'hair') { if (pace(sim, 'hair', MONTH)) return { text: '' }; charge(sim, 0.08); o.look = { ...o.look, hair: choice === 'own' ? undefined : choice }; feel(sim, { happiness: 2 }); return { text: choice === 'own' ? 'You look like yourself, a bit tired.' : 'You keep seeing somebody interesting in shop windows. It is you.' }; }
    if (what === 'where') {
      const p = choice as TattooPlace;
      if (pace(sim, 'tattoo', MONTH * 3)) return { text: 'Let the last one heal.' };
      const mate = partner(sim);
      return { text: 'He draws on you in biro first. It tickles.', cards: [deal(sim, 'tattoos:what', 'What is it going to be', 'There is a book of designs, and a page at the back he says people come back about.', [...shuffle3(rng.pick(DESIGNS), rng.pick(DESIGNS), rng.pick(DESIGNS)).map((d) => pick(`${p}_${DESIGNS.indexOf(d)}`, d.replace(/^./, (c) => c.toUpperCase()))), ...(mate ? [pick(`${p}_name`, `${mate.firstName}’s name`, 'It is for ever. So is the tattoo.')] : []), ...(family(sim, 'child').length ? [pick(`${p}_kids`, 'Your children’s names', 'Leave room.')] : [])])] };
    }
    if (what === 'what') {
      const [place, d] = choice.split('_') as [TattooPlace, string];
      const mate = partner(sim);
      charge(sim, PLACES[place].cost);
      const text = d === 'name' ? `“${mate?.firstName ?? 'Mum'}”` : d === 'kids' ? 'the children’s names' : DESIGNS[Number(d)] ?? 'a rose';
      o.tattoos.push({ id: newId(sim, 'ink'), what: text, place, day: sim.state.day, ...(d === 'name' && mate ? { forId: mate.id } : {}) });
      if (d === 'name') bond(sim, mate?.id, { liking: 12 });
      for (const n of family(sim, 'mother')) bond(sim, n.id, { liking: -4 });
      feel(sim, { happiness: 5, health: rng.chance(0.06) ? -5 : 0 });
      const mum = family(sim, 'mother')[0];
      return { text: `It takes ${place === 'back' ? 'three afternoons' : 'an hour'}. ${mum ? `${mum.firstName} says it is very nice, and asks if it comes off.` : 'You keep lifting the bandage to look.'}` };
    }
    const id = choice.slice(choice.indexOf('_') + 1);
    const t = o.tattoos.find((x) => x.id === id);
    if (t && choice.startsWith('cover')) { charge(sim, 0.3); t.what = 'a dolphin with a slightly wordy tail'; delete t.forId; return { text: 'It is a good dolphin. If you know, you can still read it.' }; }
    return { text: 'You keep it. It was true at the time.' };
  },
};
const shuffle3 = (...d: string[]): string[] => [...new Set(d)];
