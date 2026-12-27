/**
 * What is under the floorboards: money that nobody knows about, and a book with everything in it. You can hide both,
 * and whoever comes after you may find them. Some families have left you something already.
 */
import { zero, add, type Money } from '../../engine/money';
import { addMoney, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { GameState } from '../../engine/state';
import { bond, deal, family, feel, note, ordOf, ordView, percent, pick, price, rngOf, show, short, charge, weeks, yearly, type Chapter } from './kit';
import { clue } from './secrets';

const TIN = 4;

export const stash: Chapter = {
  id: 'stash',
  topic(sim) {
    if (playerAge(sim) < 18) return undefined;
    const o = ordView(sim.state);
    const mine = o.secrets.filter((x) => x.mine && !x.told);
    const lines = [
      o.tin && o.tin.units > 0n ? `There is ${show(sim, o.tin)} in a biscuit tin, under a board that you know how to lift.` : 'There is a board in the bedroom that lifts.',
      ...(o.diary ? ['There is a book beside it, in your writing, with all of it in.'] : []),
    ];
    return { id: 'stash', title: 'Under the floorboards', lines, deeds: [
      { id: 'stash:put:', label: 'Put some money in the tin', hint: `${price(sim, TIN)}. No bank, no taxman, and no interest.`, reason: short(sim, TIN) },
      ...(o.tin && o.tin.units > 0n ? [{ id: 'stash:take:', label: 'Take it all out', hint: 'And count it on the bed.' }] : []),
      ...(!o.diary ? [{ id: 'stash:write:', label: 'Write it all down', hint: mine.length ? 'Including the thing that you have not told anybody. Whoever comes after you will find it.' : 'For whoever comes after you.' }] : [{ id: 'stash:burn:', label: 'Burn the book', hint: 'In the sink, a page at a time.' }]),
    ] };
  },
  act(sim, what) {
    const o = ordOf(sim);
    const s = sim.state;
    if (what === 'put') { const m = weeks(sim, TIN); charge(sim, TIN); o.tin = add(o.tin ?? zero(m.currency), m); return 'You press the board down with your foot, and put the rug back, and then move the rug a little, so that it does not look as if anybody has moved the rug.'; }
    if (what === 'take') { const m = o.tin; if (!m) return ''; addMoney(sim, m); delete o.tin; return `${show(sim, m)}. It smells of ginger biscuits.`; }
    if (what === 'write') { o.diary = true; feel(sim, { stress: -6 }); return 'It takes eleven evenings. It is shorter than you had expected, and there is more about the dog.'; }
    if (what === 'burn') { delete o.diary; return 'It burns very badly. You have to keep relighting your forties.'; }
    return '';
  },
  chance(sim) {
    const o = ordOf(sim);
    const s = sim.state;
    if (playerAge(sim) < 18) return undefined;
    if (o.found) {
      const f = o.found;
      return deal(sim, 'stash:found', 'A loose board', `You are moving a bed, and a board tips up. Underneath there is ${[f.money ? 'a biscuit tin, much too heavy for biscuits' : '', f.diary ? `a book, with ${f.from}’s name on the inside of it` : ''].filter(Boolean).join(', and ')}.`, [
        ...(f.money ? [pick('keep', 'Keep the money, and tell nobody', show(sim, f.money)), pick('share', 'Divide it up with the family', 'As it should have been in the first place.')] : []),
        ...(f.diary ? [pick('read', f.money ? 'Leave the tin for now, and read the book' : 'Read it', 'There will be no un-reading it.')] : []),
        pick('back', 'Put the board back', 'It has been all right there until now.'),
      ]);
    }
    // Some people come into a family that already had a tin.
    const old = Object.values(s.npcs).find((n) => !isAlive(n) && ['mother', 'father', 'grandparent'].includes(n.relation ?? ''));
    const rng = rngOf(sim, 'stash');
    if (!old || o.tinSet || !yearly(rng, 0.05)) return undefined;
    o.tinSet = true;
    o.found = { from: old.firstName, money: weeks(sim, rng.int(3, 18)), diary: o.secrets.some((x) => !x.mine && !x.known) };
    return stash.chance!(sim);
  },
  answer(sim, _what, choice) {
    const o = ordOf(sim);
    const f = o.found;
    if (!f) return { text: '' };
    if (choice === 'read') {
      delete f.diary;
      if (!f.money) delete o.found;
      const s = o.secrets.find((x) => !x.mine && !x.known);
      feel(sim, { happiness: 3 });
      return { text: s ? `You read it on the floor, until it is too dark to. ${(s.clues = 2, clue(sim, s))}` : `It is mostly the weather, and what things cost. On one page, in the middle of March, ${f.from} has written: “Very happy today. No reason.”` };
    }
    if (choice === 'back') { delete o.found; return { text: 'You put the bed back on top of it. You sleep there for years, about a foot above it.' }; }
    const m = f.money;
    if (!m) return { text: '' };
    delete f.money;
    if (!f.diary) delete o.found;
    if (choice === 'keep') { addMoney(sim, m); note(sim, 'The tin', `${f.from} had ${show(sim, m)} under the floor, and never said. Neither did you.`, { weight: 3 }); return { text: `${show(sim, m)}, in very clean notes. ${f.from} always said that there was no money for a holiday.` }; }
    addMoney(sim, percent(m, 40n));
    for (const n of family(sim, 'mother', 'father', 'sibling', 'child')) bond(sim, n.id, { liking: 10 });
    return { text: `You count it out into piles, on the kitchen table, with everybody watching. Your own is ${show(sim, percent(m, 40n))}. Somebody says that ${f.from} would have been furious.` };
  },
};

export interface FoundStash { from: string; money?: Money; diary?: boolean }
/** What the next person will find, some day, when they move a bed. */
export function inheritStash(state: GameState): FoundStash | undefined {
  const o = state.ordinary;
  if (!o || (!o.tin && !o.diary)) return undefined;
  return { from: state.player.firstName, ...(o.tin ? { money: o.tin } : {}), ...(o.diary ? { diary: true } : {}) };
}
