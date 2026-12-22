import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { cardFromEvent } from './events';
import type { EventDef } from './eventTypes';
import { Game } from './game';
import { money } from './money';

const content = loadContentDir('content');

const event = {
  id: 'test_price', category: 'money', stages: ['adulthood'], weight: 1, interrupt: 'none', title: 'A bill', body: 'It is a bill.', immediate: [],
  choices: [
    { id: 'pay', label: 'Pay it', outcomes: [{ weight: 1, text: 'Paid.', effects: [{ type: 'money', direction: 'out', amount: { weeksOfIncome: 1 } }] }] },
    { id: 'argue', label: 'Argue', outcomes: [{ weight: 1, text: 'You argue.', effects: [] }] },
  ],
} as unknown as EventDef;

function adultWith(units: bigint): Game {
  const g = Game.start(createLifeState('choice-prices', { year: 1970, city: 'london' }, content), content);
  g.state.player.birthDay = g.state.day - Math.round(30 * 365.25);
  g.state.player.money = money(g.state.player.money.currency, units);
  return g;
}

describe('choices that cost money', () => {
  it('closes what cannot be paid for, says why, and leaves the free way out open', () => {
    const card = cardFromEvent(adultWith(0n).sim, event, {});
    expect(card.choices[0]).toMatchObject({ disabled: true });
    expect(card.choices[0]!.hint).toMatch(/cannot pay/);
    expect(card.choices[1]!.disabled).toBeUndefined();
  });

  it('shows the price and stays open with money in hand', () => {
    const card = cardFromEvent(adultWith(10_000_000n).sim, event, {});
    expect(card.choices[0]!.disabled).toBeUndefined();
    expect(card.choices[0]!.tags?.[0]).toMatch(/^Costs about £/);
  });

  it('never leaves a card with nothing to choose', () => {
    const only = { ...event, choices: [event.choices[0]!] } as EventDef;
    expect(cardFromEvent(adultWith(0n).sim, only, {}).choices[0]!.disabled).toBeUndefined();
  });
});
