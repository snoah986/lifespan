import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { addCorrespondence, markInboxRead, unreadMailCount } from '../engine/desk';
import { serialiseState } from '../engine/state';
import { log, resolveContentChoice } from '../engine/events';
import { ageWord, moodWord } from '../engine/stateWords';
import { shortfall } from '../engine/moneyHelpers';
import { netWorth } from '../engine/sim';
import { portfolioNetWorth } from '../world/property';
import { dedupePeople, friendStanding, relationLabel } from './people';
import { householdNetWorth } from './estate';
import { careerReceipts } from './careerOverview';

const content = loadContentDir('content');

function game(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  g.state.queue = [];
  return g;
}

describe('state that sticks (A-PT-08)', () => {
  it('a conviction and an arrest count as turning points, not zero', () => {
    const g = game('turning-points');
    log(g.sim, { kind: 'system', title: 'Arrested', text: 'Charged and bailed.', significance: 4, eventId: 'path_arrest' });
    log(g.sim, { kind: 'system', title: 'A record follows you', text: 'The conviction goes on file.', significance: 4, eventId: 'justice_record' });
    const receipts = careerReceipts(g.sim);
    expect(receipts.turningPoints.length).toBeGreaterThanOrEqual(2);
    expect(receipts.turningPoints.some((entry) => entry.title === 'A record follows you')).toBe(true);
  });

  it('a letter marked read stays read across a clock step and a save/load', () => {
    const g = game('letters-read');
    addCorrespondence(g.sim, { kind: 'letter', sender: 'Town hall', subject: 'A letter', body: 'Read me once.' });
    const letter = g.state.inbox.at(-1)!;
    letter.read = true;
    g.advance('step');
    expect(g.state.inbox.find((m) => m.id === letter.id)!.read).toBe(true);
    const loaded = Game.load(JSON.stringify(JSON.parse(serialiseState(g.state))), content);
    expect(loaded.state.inbox.find((m) => m.id === letter.id)!.read).toBe(true);
  });
  it('one unread count and one read toggle drive every badge', () => {
    const g = game('unread-badge');
    addCorrespondence(g.sim, { kind: 'letter', sender: 'A', subject: 'One', body: 'x' });
    addCorrespondence(g.sim, { kind: 'letter', sender: 'B', subject: 'Two', body: 'y' });
    expect(unreadMailCount(g.sim)).toBe(2);
    const first = g.state.inbox[0]!;
    markInboxRead(g.sim, true, first.id);
    expect(unreadMailCount(g.sim)).toBe(1);
    markInboxRead(g.sim, true);
    expect(unreadMailCount(g.sim)).toBe(0);
    markInboxRead(g.sim, false, first.id);
    expect(unreadMailCount(g.sim)).toBe(1);
  });

  it('the same headline is written once per day', () => {
    const g = game('dedupe-log');
    log(g.sim, { kind: 'milestone', title: 'A record follows you', text: 'First.', significance: 4, eventId: 'justice_record' });
    log(g.sim, { kind: 'system', title: 'A record follows you', text: 'Knock-on.', significance: 4, eventId: 'knock_on' });
    expect(g.state.log.filter((e) => e.title === 'A record follows you')).toHaveLength(1);
  });

  it('mood and age words agree with each other', () => {
    expect(moodWord({ happiness: 90, stress: 85 })).toEqual({ word: 'in crisis', tone: 'bad' });
    expect(moodWord({ happiness: 90, stress: 20 })).toEqual({ word: 'thriving', tone: 'good' });
    expect(ageWord(4)).toBe('Child');
    expect(ageWord(2)).toBe('Toddler');
    expect(ageWord(1)).toBe('Baby');
  });

  it('The Pile-on choice maps to its own outcome text', () => {
    const ev = content.events.get('daily_d_pile_on')!;
    for (const choice of ev.choices) {
      const g = game('pile-on-' + choice.id);
      const card = { id: 'pile-card', eventId: ev.id, title: ev.title, body: ev.body, choices: ev.choices, roles: {}, causes: [], source: 'content' } as never;
      const text = resolveContentChoice(g.sim, card, choice.id);
      expect(choice.outcomes.some((o) => o.text === text)).toBe(true);
    }
  });

  it('people, friend standing, net worth and shortfall helpers share one rule', () => {
    const g = game('helpers');
    const npc = Object.values(g.state.npcs)[0]!;
    expect(dedupePeople([npc, npc, { ...npc, id: 'other' }])).toHaveLength(2);
    expect(relationLabel(npc).length).toBeGreaterThan(0);
    expect(friendStanding({ relationship: 65 })).toBe('Close');
    expect(friendStanding({ relationship: -10 })).toBe('Strained');
    expect(householdNetWorth(g.sim).units).toBe(netWorth(g.state.player).units + portfolioNetWorth(g.sim).units);
    expect(shortfall({ currency: 'GBP', units: 1000n }, { currency: 'GBP', units: 400n })).toEqual({ currency: 'GBP', units: 600n });
    expect(shortfall({ currency: 'GBP', units: 100n }, { currency: 'GBP', units: 400n })).toEqual({ currency: 'GBP', units: 0n });
  });
});
