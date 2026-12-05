import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { multiply, sub } from './money';
import { createNpc } from './sim';
import type { Card, JusticeCase } from './state';
import { beatRoll, depthState, mark, week } from './depthState';
import { withTags } from './choiceTags';
import { systemCard } from './events';
import { DEPTH_CARDS, monthlyDepth, resolveDepthChoice } from './depth';
import { exitPosition, exitValue, makePlay, positionsView, tickWealth, wealthPlays, wealthTier } from '../systems/wealth';
import { attendParty, hostParty, lifestyleState, scrutinyOf, washBlocker, washCash } from '../systems/lifestyle';
import { auditCard, partyGuestCard, partyLeakCard } from '../systems/nightlife';
import { baseCard, HUB_PERKS } from '../systems/bases';
import { travelState } from '../systems/travel';
import { caseFileCard, loveCard, milestoneCard } from '../systems/storyBeats';

const content = loadContentDir('content');

function adult(seed: string, weeks = 40, age = 35): Game {
  const game = Game.start(createLifeState(seed, { year: 1980, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 30;
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(week(game.sim), weeks);
  s.queue = [];
  return game;
}

/** Step a day at a time until `fn` returns a card (beat rolls are seeded by day). */
function until(game: Game, fn: () => Card | undefined, reset?: () => void): Card {
  for (let i = 0; i < 3000; i++) {
    reset?.();
    game.state.day += 1;
    const card = fn();
    if (card) return card;
  }
  throw new Error('beat never fired');
}

const tagged = (card: Card) => card.choices.every((choice) => (choice.tags?.length ?? 0) > 0);

describe('late-game wealth', () => {
  it('opens bigger plays as the fortune grows, sized to cash, one a month', () => {
    const poor = adult('wealth-poor', 40);
    expect(wealthTier(poor.sim)).toBe(0);
    expect(wealthPlays(poor.sim).every((p) => p.reason?.startsWith('Opens at'))).toBe(true);

    const rich = adult('wealth-rich', 3000);
    expect(wealthTier(rich.sim)).toBe(1);
    const plays = wealthPlays(rich.sim);
    expect(plays.find((p) => p.kind === 'venture')?.reason).toBeUndefined();
    expect(plays.find((p) => p.kind === 'lbo')?.reason).toMatch(/Opens at/);
    const cash = rich.state.player.money;
    expect(makePlay(rich.sim, 'venture', 'big')).toMatch(/goes into/);
    expect(rich.state.player.money.units).toBe(sub(cash, multiply(cash, 0.15)).units);
    expect(makePlay(rich.sim, 'property_fund', 'small')).toBe('One big play a month.');
    expect(wealthPlays(rich.sim).filter((p) => !p.reason?.startsWith('Opens at')).every((p) => p.reason === 'One big play a month.')).toBe(true);
  });

  it('a locked venture sells at a 25% haircut; the view says so', () => {
    const g = adult('wealth-lock', 3000);
    makePlay(g.sim, 'venture', 'small');
    const p = depthState(g.sim).positions[0]!;
    expect(exitValue(g.sim, p).units).toBe(multiply(p.value, 0.75).units);
    expect(positionsView(g.sim)[0]!.locked).toMatch(/25%/);
    const before = g.state.player.money.units;
    exitPosition(g.sim, p.id);
    expect(g.state.player.money.units).toBeGreaterThan(before);
    expect(depthState(g.sim).positions).toHaveLength(0);
  });

  it('a leveraged buyout under water brings a margin call; handing back the keys loses the stake', () => {
    const g = adult('wealth-lbo', 20000);
    expect(wealthTier(g.sim)).toBe(2);
    makePlay(g.sim, 'lbo', 'small');
    const p = depthState(g.sim).positions[0]!;
    expect(p.debt!.units).toBe(multiply(p.stake, 2).units);
    p.value = multiply(p.debt!, 0.9);
    const card = tickWealth(g.sim)!;
    expect(card.eventId).toBe('wealth_margin');
    expect(DEPTH_CARDS.has(card.eventId)).toBe(true);
    expect(tagged(card)).toBe(true);
    resolveDepthChoice(g.sim, card, 'default');
    expect(depthState(g.sim).positions).toHaveLength(0);
    expect(g.state.player.flags).toContain('defaulted');
  });
});

describe('stash, washing and the tax office', () => {
  it('each wash route has its own gate, fee and trail; heavy washing brings an audit card', () => {
    const g = adult('wash', 400);
    expect(washBlocker(g.sim, 'front')).toMatch(/business or a front/);
    expect(washBlocker(g.sim, 'property')).toMatch(/let property/);
    g.state.day = Math.max(g.state.day, 0);
    expect(washCash(g.sim, multiply(week(g.sim), 10), 'front')).toMatch(/business or a front/);
    expect(scrutinyOf(g.sim)).toBe(0);
    const route = washBlocker(g.sim, 'crypto') ? undefined : 'crypto';
    if (route) {
      washCash(g.sim, multiply(week(g.sim), 100), route);
      expect(scrutinyOf(g.sim)).toBeGreaterThan(0);
    }
    lifestyleState(g.sim).scrutiny = 70;
    const card = auditCard(g.sim)!;
    expect(card.eventId).toBe('stash_audit');
    expect(tagged(card)).toBe(true);
    expect(auditCard(g.sim)).toBeUndefined();
    resolveDepthChoice(g.sim, card, 'settle');
    expect(g.state.lifestyle!.scrutiny).toBeLessThan(70);
  });
});

describe('VIP parties carry into later turns', () => {
  it('attending leaves a guest behind; their favour, and any tape, persist into later months', () => {
    const g = adult('party', 300);
    expect(attendParty(g.sim)).toMatch(/room|clout/i);
    const pending = depthState(g.sim).pendingGuest!;
    expect(pending.kind).toBe('attended');
    const card = monthlyDepth(g.sim)[0]!;
    expect(card.eventId).toBe('party_guest');
    expect(tagged(card)).toBe(true);
    const guest = g.state.npcs[card.roles.guest!]!;
    const favour = guest.favour;
    resolveDepthChoice(g.sim, card, 'do_favour');
    expect(guest.favour).toBeGreaterThan(favour);
    expect(partyGuestCard(g.sim)).toBeUndefined();

    depthState(g.sim).pendingLeak = g.state.day + 10;
    expect(partyLeakCard(g.sim)).toBeUndefined();
    g.state.day += 10;
    const leak = partyLeakCard(g.sim)!;
    expect(leak.eventId).toBe('party_leak');
    expect(tagged(leak)).toBe(true);
  });

  it('hosting a power room sets up the quiet-room card', () => {
    const g = adult('party-host', 700);
    hostParty(g.sim, { guestTier: 'power', security: 'nda', vibe: 'networking', wildness: 1 });
    expect(depthState(g.sim).pendingGuest).toMatchObject({ kind: 'hosted', tier: 'power' });
    const card = partyGuestCard(g.sim)!;
    expect(card.choices.map((c) => c.id)).toEqual(['arrange', 'refuse', 'film']);
  });
});

describe('bases have their own trouble', () => {
  it('every hub has perks and a three-way card', () => {
    for (const hub of ['london', 'new_york', 'dubai', 'marbella', 'safe_haven'] as const) {
      expect(HUB_PERKS[hub].length).toBeGreaterThan(0);
      const g = adult(`base-${hub}`, 500);
      travelState(g.sim).hub = hub;
      const card = until(g, () => baseCard(g.sim), () => (depthState(g.sim).last = {}));
      expect(card.eventId).toBe('base_event');
      expect(card.choices).toHaveLength(3);
      expect(tagged(card)).toBe(true);
    }
  });

  it('the bolt-hole minister’s fee costs money or brings heat', () => {
    const g = adult('base-fee', 500);
    travelState(g.sim).hub = 'safe_haven';
    const card = until(g, () => baseCard(g.sim), () => (depthState(g.sim).last = {}));
    const cash = g.state.player.money.units;
    resolveDepthChoice(g.sim, card, 'pay');
    expect(g.state.player.money.units).toBeLessThan(cash);
  });
});

describe('cases, love and milestones', () => {
  it('a case closing in arrives as a card with defence, witness, settlement and silence', () => {
    const g = adult('case', 200);
    const witness = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 40 * 365, context: 'work', bond: 'acquaintance' });
    const c = { caseId: 'case-t1', crimeType: 'fraud', status: 'investigating', perpetratorIds: [g.state.player.id], witnessIds: [witness.id], forensicClues: ['a ledger'], stolenAmount: multiply(week(g.sim), 20), city: 'london', year: 2020, day: g.state.day } as unknown as JusticeCase;
    g.state.justiceLedger = [c];
    const card = until(g, () => caseFileCard(g.sim), () => (depthState(g.sim).last = {}));
    expect(card.choices.map((x) => x.id)).toEqual(['top_lawyer', 'lean_on_witness', 'settle', 'say_nothing']);
    expect(tagged(card)).toBe(true);
    resolveDepthChoice(g.sim, card, 'settle');
    expect(c.status).not.toBe('investigating');
  });

  it('love moves through moving in and the question; a prenup protects the money in a divorce', () => {
    const g = adult('love', 300, 32);
    const p = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 32 * 365, context: 'romance', bond: 'partner', relationship: 70 });
    const moveIn = until(g, () => loveCard(g.sim), () => (depthState(g.sim).last = {}));
    expect(moveIn.choices[0]!.id).toBe('move_in');
    resolveDepthChoice(g.sim, moveIn, 'move_in');
    expect(g.state.player.flags).toContain('living_together');
    p.relationship = 90;
    const question = until(g, () => loveCard(g.sim), () => (depthState(g.sim).last = {}));
    expect(question.choices.map((x) => x.id)).toContain('propose_prenup');
    resolveDepthChoice(g.sim, question, 'propose_prenup');
    expect(p.bond).toBe('spouse');
    expect(depthState(g.sim).prenup).toBe(true);
    p.relationship = 0;
    const end = until(g, () => loveCard(g.sim), () => (depthState(g.sim).last = {}));
    const cash = g.state.player.money.units;
    resolveDepthChoice(g.sim, end, 'settle_divorce');
    expect(p.bond).toBe('ex_partner');
    expect(g.state.player.money.units).toBe(cash - (cash * 15n) / 100n);
  });

  it('a decade birthday brings one review card that is recorded in the story log', () => {
    const g = adult('milestone', 100, 40);
    g.state.player.birthDay = g.state.day - Math.round(40 * 365.25) - 2;
    const card = milestoneCard(g.sim)!;
    expect(card.eventId).toBe('milestone_review');
    expect(tagged(card)).toBe(true);
    resolveDepthChoice(g.sim, card, card.choices[0]!.id);
    expect(depthState(g.sim).reviews?.[40]).toBeDefined();
    expect(milestoneCard(g.sim)).toBeUndefined();
  });
});

describe('honest tags and quiet rolls', () => {
  it('older public-life cards get outcome tags when queued', () => {
    const g = adult('tags');
    const card = withTags(systemCard(g.sim, 'path_scandal', { title: 'x', body: '', choices: [{ id: 'apologise', label: 'Apologise' }, { id: 'ride', label: 'Ride it' }, { id: 'sue', label: 'Sue' }] }));
    expect(tagged(card)).toBe(true);
  });

  it('checking for a beat never moves a gameplay stream', () => {
    const g = adult('quiet', 40);
    const before = g.state.rng;
    const snap = JSON.stringify(before);
    for (let i = 0; i < 50; i++) beatRoll(g.sim, 'love', 0.5);
    mark(g.sim, 'x');
    expect(JSON.stringify(g.state.rng)).toBe(snap);
  });
});
