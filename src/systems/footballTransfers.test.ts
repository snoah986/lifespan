import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromYmd } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { Card, FootballLife } from '../engine/state';
import { moveUp } from './football';
import { clubById } from './footballClubs';
import { findClub, sportEvent } from './footballCore';
import { completeMove, contractExpires, ensureAgent, loanEnds, resolveTransferChoice, transferBlocked, transferTick } from './footballTransfers';

const content = loadContentDir('content');

/** A good professional, aged `age` on the given date. */
function pro(seed: string, year: number, month = 7, age = 24): { g: Game; f: FootballLife } {
  const g = Game.start(createLifeState(seed, { year: Math.min(year, 2010), city: 'london' }, content), content);
  const s = g.state;
  s.day = dayFromYmd(year, month, 10);
  s.player.birthDay = s.day - Math.round(age * 365.25);
  s.player.sex = 'male';
  s.player.education = { ...s.player.education, stage: 'finished' };
  s.queue = [];
  g.footballAction('join');
  const f = s.player.football!;
  for (const id of Object.keys(f.me!.skills)) f.me!.skills[id] = 17;
  moveUp(g.sim, f, 4, findClub(g.sim, 4, { key: 'test', at: 15 })!);
  f.form = 70;
  return { g, f };
}

/** Go through the cards with one answer for each, until nothing more comes. */
function through(g: Game, first: Card, answers: Record<string, string>): string[] {
  const seen: string[] = [];
  let next: Card | undefined = first;
  while (next) {
    seen.push(next.eventId);
    const out = resolveTransferChoice(g.sim, next, answers[next.eventId] ?? next.choices[0]!.id);
    next = out.cards[0];
  }
  return seen;
}

/** Ask for a move and wait for the bid. */
function bid(seed: string, year: number): { g: Game; f: FootballLife; card: Card } | undefined {
  const { g, f } = pro(seed, year);
  expect(g.footballAction('request_transfer')).toBeTruthy();
  for (let i = 0; i < 60; i++) {
    g.state.day += 14;
    const card = transferTick(g.sim, f, 14);
    if (card?.eventId === 'football_bid') return { g, f, card };
    if (card) resolveTransferChoice(g.sim, card, 'interested');
  }
  return undefined;
}

describe('football transfers', () => {
  it('rumour, bid, terms, medical, signing: a move between two named clubs at the agreed wage', () => {
    let done = 0;
    let failed = 0;
    for (let n = 0; n < 60 && (done < 2 || failed < 1); n++) {
      const b = bid(`ft-${n}`, 2004);
      if (!b) continue;
      const { g, f, card } = b;
      const from = f.club;
      const to = clubById(g.state, f.me!.story!.toClubId)!;
      expect(card.title).toContain(to.name);
      expect(card.body).toContain(from);
      if (!failed) for (let i = 0; i < 6; i++) sportEvent(g.sim, f.me!, 'injury', 'Knee.');
      const money = g.state.player.money.units;
      const seen = through(g, card, { football_bid: 'push', football_terms: 'terms_clause', football_medical: 'declare' });
      if (seen.at(-1) !== 'football_medical') {
        expect(f.club).toBe(from); // the clubs could not agree
        continue;
      }
      if (f.club === from) {
        expect(g.state.log.some((l) => l.eventId === 'football_medical_failed')).toBe(true);
        failed++;
        continue;
      }
      done++;
      expect(f).toMatchObject({ club: to.name, clubId: to.id });
      expect(f.me!.contract).toMatchObject({ clubId: to.id });
      expect(f.me!.contract!.releaseClause!.units).toBeGreaterThan(0n);
      expect(f.me!.transfers.at(-1)).toMatchObject({ from, to: to.name, kind: 'transfer' });
      expect(f.me!.transfers.at(-1)!.fee!.units).toBeGreaterThan(0n);
      expect(g.state.player.money.units).toBeGreaterThan(money);
      expect(f.season!.own).toBe(to.id);
      expect(f.me!.story).toBeUndefined();
      expect(g.state.player.job).toBeUndefined();
    }
    expect(done).toBeGreaterThanOrEqual(2);
    expect(failed).toBeGreaterThanOrEqual(1);
  });

  it('out of contract before Bosman a fee is still due; after it you walk for nothing', () => {
    for (const [year, kind] of [[1990, 'transfer'], [2004, 'free']] as const) {
      let moved = false;
      for (let n = 0; n < 30 && !moved; n++) {
        const { g, f } = pro(`ft-free-${n}`, year);
        f.me!.contract!.untilDay = g.state.day - 1;
        const card = contractExpires(g.sim, f);
        const offer = card?.choices.find((c) => c.id.startsWith('club:'));
        if (!card || !offer) continue;
        expect(card.body).toMatch(year < 1996 ? /still ask a fee/ : /nobody is owed a penny/);
        resolveTransferChoice(g.sim, card, offer.id);
        const last = f.me!.transfers.at(-1)!;
        expect(last.kind).toBe(kind);
        expect(last.fee !== undefined).toBe(year < 1996);
        moved = true;
      }
      expect(moved).toBe(true);
    }
  });

  it('a loan lends the player out on the same wage and brings them back', () => {
    const { g, f } = pro('ft-loan', 2004, 8, 20);
    const parent = f.clubId!;
    const wage = f.me!.contract!.weeklyWage;
    const to = findClub(g.sim, 4, { key: 'loan', not: parent, at: 13 })!;
    completeMove(g.sim, f, { club: to, kind: 'loan', terms: { years: 1 } });
    expect(f.clubId).toBe(to.id);
    expect(f.me!.contract).toMatchObject({ onLoanFrom: parent, weeklyWage: wage });
    expect(transferBlocked(g.sim, 'request_transfer')).toMatch(/on loan/);
    loanEnds(g.sim, f);
    expect(f.clubId).toBe(parent);
    expect(f.me!.contract!.onLoanFrom).toBeUndefined();
    expect(f.me!.contract!.weeklyWage).toEqual(wage);
  });

  it('the agent is one person who stays in the world, takes a cut, and remembers being sacked', () => {
    const { g, f } = pro('ft-agent', 2004);
    const agent = ensureAgent(g.sim, f.me!)!;
    expect(ensureAgent(g.sim, f.me!)).toBe(agent);
    const npc = g.state.npcs[agent.npcId]!;
    expect(npc.surname.length).toBeGreaterThan(1);
    expect(agent.cutBp).toBeGreaterThan(0);
    const before = npc.relationship;
    expect(g.footballAction('sack_agent')).toContain(npc.surname);
    expect(g.state.npcs[agent.npcId]!.relationship).toBeLessThan(before);
    expect(f.me!.agent).toBeUndefined();
    const early = pro('ft-agent-early', 1965);
    expect(ensureAgent(early.g.sim, early.f.me!)).toBeUndefined();
    expect(transferBlocked(early.g.sim, 'sack_agent')).toMatch(/do not have agents yet/);
  });
});
