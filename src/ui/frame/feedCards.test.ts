import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { dayFromIso, yearOfDay } from '../../engine/calendar';
import { Game } from '../../engine/game';
import { deserialiseState, serialiseState } from '../../engine/state';
import { toggleKept } from '../../engine/desk';
import { buildFeed, feedChain, feedYear, foldRepeats, groupFeed, splitDecision, type FeedItem } from './feedModel';
import { newNotices } from './noticeModel';
import { shiftChips } from './Feed';

const content = loadContentDir('content');

describe('feed cards', () => {
  it('splits a logged decision into set-up, choice and outcome, old saves included', () => {
    expect(splitDecision('The drilling starts. — Knock and ask. The foreman apologises.')).toEqual({ setup: 'The drilling starts.', choice: 'Knock and ask', outcome: 'The foreman apologises.' });
    expect(splitDecision('No choice here.')).toEqual({ setup: 'No choice here.' });
    expect(splitDecision('Set-up. — Go. It went.', 'Go', 'It went.')).toEqual({ setup: 'Set-up.', choice: 'Go', outcome: 'It went.' });
  });

  it('runs thin months together and keeps busy ones apart', () => {
    const today = dayFromIso('2019-11-02');
    const at = (iso: string, id: string): FeedItem => ({ id, day: dayFromIso(iso), kind: 'moment', title: id, text: '', section: 'you', label: '' });
    const groups = groupFeed([at('2019-08-10', 'a'), at('2019-06-01', 'b'), at('2019-05-03', 'c'), at('2015-02-01', 'd')], today);
    expect(groups.map((g) => g.label)).toEqual(['May to August 2019', '2015']);
    expect(groups.flatMap((g) => g.items).length).toBe(4);
  });

  it('counts the year and its stretches from the same list it shows', () => {
    const game = Game.start(createLifeState('feed-year', { year: 1975 }, content), content);
    for (let i = 0; i < 12 * 12; i++) {
      while (game.currentCard) {
        const c = game.currentCard;
        if (c.choices.length && !c.outcome) game.choose(c.choices.find((x) => !x.disabled)!.id);
        game.acknowledge();
      }
      game.advance('month');
    }
    const all = buildFeed(game.state, Infinity);
    const year = yearOfDay(game.state.day) - 1;
    const sum = feedYear(all, year);
    const listed = all.filter((i) => yearOfDay(i.day) === year);
    expect(sum.things).toBe(listed.length);
    expect(sum.turning).toBe(listed.filter((i) => i.kind === 'turning').length);
    expect(sum.things).toBeGreaterThan(3);
    // Every stretch's count is what is in it, folded repeats included.
    const groups = groupFeed(all, game.state.day);
    expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(all.length);
    for (const g of groups) expect(foldRepeats(g.items, () => false).reduce((n, i) => n + 1 + (i.repeats?.length ?? 0), 0)).toBe(g.items.length);
  });

  it('records what each choice changed, and the feed words it', () => {
    const game = Game.start(createLifeState('feed-cards', { year: 1990 }, content), content);
    let decided = 0;
    for (let i = 0; i < 12 * 20 && decided < 15; i++) {
      while (game.currentCard) {
        const c = game.currentCard;
        if (c.choices.length && !c.outcome) {
          game.choose(c.choices.find((x) => !x.disabled)!.id);
          decided++;
        }
        game.acknowledge();
      }
      game.advance('month');
    }
    const choices = game.state.log.filter((l) => l.choice);
    expect(choices.length).toBeGreaterThan(0);
    for (const l of choices) expect(l.text).toContain(`— ${l.choice}. `);
    const changed = buildFeed(game.state, 400).filter((f) => f.shift);
    expect(changed.length).toBeGreaterThan(0);
    for (const f of changed) for (const chip of shiftChips(game.state, f)) expect(chip.text).not.toMatch(/NaN|undefined/);
  });

  it('folds bills and repeats into one line, but never something that mattered', () => {
    const at = (id: string, title: string, extra: Partial<FeedItem> = {}): FeedItem => ({ id, day: 1, kind: 'moment', title, text: '', section: 'you', label: '', ...extra });
    const items = [at('a', 'Signal failure'), at('b', 'Quarterly household account', { kind: 'letter', bill: true }), at('c', 'Signal failure'), at('d', 'Married', { weighty: true }), at('e', 'Married', { weighty: true }), at('f', 'Bill', { kind: 'letter', bill: true })];
    const out = foldRepeats(items, (i) => Boolean(i.weighty));
    expect(out.map((i) => i.id)).toEqual(['a', 'b', 'd', 'e']);
    expect(out[0]!.repeats!.map((i) => i.id)).toEqual(['c']);
    expect(out[1]!.repeats!.map((i) => i.id)).toEqual(['f']);
    expect(items[0]!.repeats).toBeUndefined();
  });

  it('keeps the same id for a moment however much life comes after it', () => {
    const game = Game.start(createLifeState('feed-ids', { year: 1980 }, content), content);
    const live = (months: number) => { for (let i = 0; i < months; i++) { while (game.currentCard) { const c = game.currentCard; if (c.choices.length && !c.outcome) game.choose(c.choices.find((x) => !x.disabled)!.id); game.acknowledge(); } game.advance('month'); } };
    live(120);
    const before = buildFeed(game.state, Infinity).filter((i) => i.kind !== 'ripple');
    expect(new Set(before.map((i) => i.id)).size).toBe(before.length);
    live(60);
    const after = new Map(buildFeed(game.state, Infinity).map((i) => [i.id, i.title]));
    for (const i of before) expect(after.get(i.id)).toBe(i.title);
    // The short feed and the whole one agree on ids.
    for (const i of buildFeed(game.state, 40)) expect(after.get(i.id)).toBe(i.title);
    const id = before[0]!.id;
    expect(toggleKept(game.sim, id)).toBe(true);
    expect(deserialiseState(serialiseState(game.state)).kept).toEqual([id]);
    expect(toggleKept(game.sim, id)).toBe(false);
  });

  it('links a moment to what set it going, by follow-up and by memory, and never backwards', () => {
    const game = Game.start(createLifeState('feed-chain', { year: 1980 }, content), content);
    const s = game.state;
    const parent = [...content.events.values()].find((e) => e.choices.some((c) => c.outcomes.some((o) => (o.effects ?? []).some((f) => f.type === 'follow_up'))))!;
    const child = parent.choices.flatMap((c) => c.outcomes).flatMap((o) => o.effects ?? []).find((f) => f.type === 'follow_up')! as { event: string };
    const npcId = Object.keys(s.npcs)[0]!;
    s.log = [
      { day: 100, age: 20, kind: 'event', title: 'Start', text: '', eventId: parent.id, significance: 2 },
      { day: 160, age: 20, kind: 'event', title: 'Then', text: '', eventId: child.event, significance: 2 },
      { day: 200, age: 20, kind: 'event', title: 'You lied', text: '', npcIds: [npcId], significance: 2 },
      { day: 9000, age: 44, kind: 'karma', title: 'They remembered', text: '', npcIds: [npcId], causes: ['mem-x'], significance: 3 },
    ];
    s.memory.push({ ...(s.memory[0] ?? {}), id: 'mem-x', npcId, day: 200, playerAge: 20, interaction: 'lied to them' } as never);
    const items = buildFeed(s, Infinity);
    const chain = feedChain(s, content, items);
    const id = (title: string) => items.find((i) => i.title === title)!.id;
    expect(chain.to.get(id('Start'))).toEqual([id('Then')]);
    expect(chain.from.get(id('They remembered'))).toEqual([id('You lied')]);
    expect(chain.from.has(id('Start'))).toBe(false);
  });

  it('pops up for post and turning points, once, and not for your own choices, bills or cards just answered', () => {
    const item = (id: string, extra: Partial<FeedItem>): FeedItem => ({ id, day: 1, kind: 'moment', title: id, text: '', section: 'you', label: '', ...extra });
    const items = [
      item('letter', { kind: 'letter', unread: true }), item('read', { kind: 'letter' }), item('bill', { kind: 'letter', unread: true, bill: true }),
      item('mine', { weighty: true, choice: 'Go' }), item('card', { weighty: true, eventId: 'e1' }), item('born', { weighty: true }), item('small', {}),
    ];
    const seen = new Set<string>();
    const waiting = [{ id: 'let', text: 'Somebody wants to rent.', go: 'Choose', page: 'property' as const }];
    expect(newNotices(items, waiting, seen, new Set(['e1'])).map((n) => n.id)).toEqual(['wait-let', 'letter', 'born']);
    expect(newNotices(items, waiting, seen, new Set())).toEqual([]);
  });
});
