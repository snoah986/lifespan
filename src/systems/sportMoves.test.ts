import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromIso } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { deserialiseState, serialiseState, type Card } from '../engine/state';
import { PROMOTERS, SPORT_MOVE_CARDS, clubEdge, promoterOf, resolveSportMove, tickMoves } from './sportMoves';

const content = loadContentDir('content');
type City = 'london' | 'new_york' | 'berlin';

function player(sport: 'rugby_union' | 'handball' | 'basketball' | 'boxing', year: number, seed = 'move', skill = 16): Game {
  const city: City = sport === 'handball' ? 'berlin' : sport === 'basketball' ? 'new_york' : 'london';
  const state = createLifeState(`${seed}-${sport}`, { year: Math.max(1945, year - 24), city }, content);
  state.day = dayFromIso(`${year}-06-01`);
  state.player.birthDay = state.day - Math.round(24 * 365.25);
  state.player.education = { ...state.player.education, stage: 'finished' };
  state.queue = [];
  const g = Game.start(state, content);
  g.startSport(sport);
  const c = g.state.sport!;
  for (const id of Object.keys(c.skills)) c.skills[id] = skill;
  c.potentialHidden = 18;
  if (sport === 'boxing') g.sportAction('turn_pro');
  else g.sportAction('trial');
  g.state.queue = [];
  return g;
}

/** Let months go by until the market deals a card. */
function wait(g: Game, id: string, months = 48): Card | undefined {
  for (let i = 0; i < months; i++) {
    g.state.day += 30;
    const card = tickMoves(g.sim);
    if (card?.eventId === id) return card;
    if (card) resolveSportMove(g.sim, card, card.eventId === 'sport_rumour' ? 'interested' : 'renew');
  }
  return undefined;
}

describe('moving on in other sports', () => {
  it('rugby: asking brings a rumour, an approach, terms, a medical and a new shirt', () => {
    let moved = 0;
    let failed = 0;
    for (let n = 0; n < 40 && (moved < 3 || failed < 1); n++) {
      const g = player('rugby_union', 2005, `rugby-${n}`);
      const c = g.state.sport!;
      c.contract!.untilDay = g.state.day + 3000;
      const from = c.clubs[0]!.name;
      expect(g.askSportMove()).toMatch(/like to go/);
      expect(g.askSportMove()).toMatch(/They know/);
      let card = wait(g, 'sport_approach');
      if (!card) continue;
      const seen: string[] = [];
      const money = g.state.player.money.units;
      while (card) {
        seen.push(card.eventId);
        const pick: string = { sport_approach: 'push', sport_terms: 'terms_long', sport_medical: 'declare' }[card.eventId]!;
        expect(card.choices.map((x) => x.id)).toContain(pick);
        card = resolveSportMove(g.sim, card, pick).cards[0];
      }
      if (c.clubs[0]!.name === from) { failed++; continue; }
      moved++;
      expect(seen).toEqual(['sport_approach', 'sport_terms', 'sport_medical']);
      expect(c.contract!.clubId).toBe(c.clubs[0]!.id);
      expect(c.contract!.untilDay - g.state.day).toBe(365 * 3);
      expect(g.state.player.money.units).toBeGreaterThan(money);
      expect(g.state.sportMarket!.history.at(-1)).toMatchObject({ from, how: 'move' });
      expect(g.state.sportMarket!.story).toBeUndefined();
      expect(g.state.npcs[g.state.sportMarket!.agent!.npcId]!.occupation).toBe('sports agent');
    }
    expect(moved).toBeGreaterThanOrEqual(3);
    expect(failed).toBeGreaterThanOrEqual(1);
  });

  it('rugby before August 1995 moves by invitation, with no wage', () => {
    const g = player('rugby_union', 1980);
    const from = g.state.sport!.clubs[0]!.name;
    g.askSportMove();
    const card = g.currentCard!;
    expect(card.eventId).toBe('sport_invite');
    g.choose(card.choices[0]!.id);
    expect(g.state.sport!.clubs[0]!.name).not.toBe(from);
    expect(g.state.sport!.contract).toBeUndefined();
  });

  it('an ended contract means a choice of clubs, and staying is one of them', () => {
    for (const sport of ['handball', 'basketball', 'rugby_union'] as const) {
      const g = player(sport, 2005, 'free');
      const c = g.state.sport!;
      const from = c.clubs[0]!.name;
      c.contract!.untilDay = g.state.day;
      const card = tickMoves(g.sim)!;
      expect(card.eventId).toBe('sport_free');
      expect(card.choices.length).toBe(4);
      expect(new Set(card.choices.map((x) => x.hint)).size).toBe(4);
      const stay = structuredClone(g.state);
      resolveSportMove(g.sim, card, card.choices[0]!.id);
      expect(c.clubs[0]!.name).not.toBe(from);
      expect(c.contract!.untilDay).toBeGreaterThan(g.state.day);
      const other = Game.start(stay, content);
      resolveSportMove(other.sim, card, 'renew');
      expect(other.state.sport!.clubs[0]!.name).toBe(from);
      expect(other.state.sport!.contract!.untilDay).toBeGreaterThan(other.state.day);
    }
  });

  it('an unanswered free-agency card never leaves a player without a contract for good', () => {
    const g = player('handball', 2005, 'silent');
    g.state.sport!.contract!.untilDay = g.state.day;
    expect(tickMoves(g.sim)?.eventId).toBe('sport_free');
    g.state.day += 30;
    expect(tickMoves(g.sim)).toBeUndefined();
    expect(g.state.sport!.contract!.untilDay).toBeGreaterThan(g.state.day);
  });

  it('basketball teams trade you, and the contract goes too', () => {
    const g = player('basketball', 2005, 'trade');
    const c = g.state.sport!;
    c.contract!.untilDay = g.state.day + 3000;
    const wage = c.contract!.weeklyWage;
    expect(g.askSportMove()).toMatch(/ask for a trade/);
    const card = wait(g, 'sport_trade')!;
    expect(card.title).toMatch(/^Traded to /);
    resolveSportMove(g.sim, card, 'trade_go');
    expect(card.title).toContain(c.clubs[0]!.name);
    expect(c.contract!.weeklyWage).toEqual(wage);
    expect(c.discipline).toMatchObject({ trades: 1 });
  });

  it('boxing promoters differ in purses and in the fights they make', () => {
    const g = player('boxing', 2005);
    g.askSportMove();
    const card = g.currentCard!;
    expect(card.eventId).toBe('sport_promoter');
    g.choose('promoter:Northstar Ring Promotions');
    expect(promoterOf(g.state.sport!)).toBe(PROMOTERS['Northstar Ring Promotions']);
    expect(g.askSportMove()).toMatch(/not long ago/);
  });

  it('knows a strong club from a weak one, saves cleanly, and gives every card an answer', () => {
    const g = player('rugby_union', 2005, 'save');
    const c = g.state.sport!;
    c.clubs[0]!.name = 'Borough Rovers';
    const top = clubEdge(c);
    c.clubs[0]!.name = 'Copperfield Athletic';
    expect(top).toBeGreaterThan(clubEdge(c));
    g.askSportMove();
    expect(deserialiseState(serialiseState(g.state)).sportMarket).toEqual(g.state.sportMarket);
    expect(SPORT_MOVE_CARDS.size).toBe(8);
  });
});
