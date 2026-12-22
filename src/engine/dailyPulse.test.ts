import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { EventDefSchema, type EventDef } from './eventTypes';
import { pickContentEvent, resolveContentChoice } from './events';
import { RNG_STREAMS } from './rng';
import { dailyEvents, tickDailyPulse } from './dailyPulse';
import type { LoadedContent } from '../content/loader';

const content = loadContentDir('content');

/** The real content with every daily event swapped for the given ones (or none). */
function withDaily(extra: EventDef[]): LoadedContent {
  const events = new Map([...content.events].filter(([, ev]) => ev.category !== 'daily'));
  for (const ev of extra) events.set(ev.id, ev);
  return { ...content, events };
}

const quietBeat = (id: string): EventDef =>
  EventDefSchema.parse({
    id, category: 'daily', title: 'A quiet beat', body: 'The {{kettle|radiator}} ticks.',
    stages: ['adolescence', 'adulthood', 'old_age'], cooldownYears: 0,
  });

function drain(g: Game): void {
  for (let guard = 0; g.currentCard && guard < 100; guard++) {
    const c = g.currentCard;
    if (c.choices.length && !c.outcome) g.choose((c.choices.find((x) => !x.disabled) ?? c.choices[0]!).id);
    g.acknowledge();
  }
}

function coreState(g: Game) {
  return Object.fromEntries(RNG_STREAMS.map((n) => [n, g.sim.rng[n].getState()]));
}

function liveYears(c: LoadedContent, seed: string, months: number): Game {
  const g = Game.start(createLifeState(seed, { year: 1998, city: 'london' }, c), c);
  for (let i = 0; i < 400 && g.state.player.birthDay + 24 * 365.25 > g.state.day; i++) { drain(g); g.advance('year'); }
  for (let i = 0; i < months; i++) { drain(g); g.advance('month'); }
  return g;
}

describe('daily pulse', () => {
  it('ships daily content, and the main scheduler never picks it', () => {
    const daily = dailyEvents({ content } as never);
    expect(daily.length).toBeGreaterThanOrEqual(40);
    const g = liveYears(content, 'pulse-sched', 2);
    for (let i = 0; i < 200; i++) {
      const picked = pickContentEvent(g.sim);
      if (picked) expect(picked.ev.category).not.toBe('daily');
    }
  });

  it('never moves a core RNG stream: the same life with and without pulse beats rolls identically', () => {
    const a = liveYears(withDaily([]), 'pulse-iso', 36);
    const b = liveYears(withDaily([quietBeat('daily_test_quiet_a'), quietBeat('daily_test_quiet_b')]), 'pulse-iso', 36);
    expect(coreState(b)).toEqual(coreState(a));
    expect(b.state.day).toBe(a.state.day);
    const beats = b.state.log.filter((e) => e.eventId?.startsWith('daily_test_')).length;
    expect(beats).toBeGreaterThan(20);
    expect(a.state.log.some((e) => e.eventId?.startsWith('daily_'))).toBe(false);
  });

  it('is deterministic per month and lands beats in the log, with at most one card a month', () => {
    const g1 = liveYears(content, 'pulse-det', 0);
    const g2 = liveYears(content, 'pulse-det', 0);
    const month = 2024 * 12 + 3;
    g1.state.queue = []; g2.state.queue = [];
    const c1 = tickDailyPulse(g1.sim, month);
    const c2 = tickDailyPulse(g2.sim, month);
    expect(c1.map((c) => c.eventId)).toEqual(c2.map((c) => c.eventId));
    expect(c1.length).toBeLessThanOrEqual(1);
    const logged = (g: Game) => g.state.log.filter((e) => e.eventId?.startsWith('daily_')).map((e) => e.eventId);
    expect(logged(g1)).toEqual(logged(g2));
  });

  it('holds dilemma cards back while the queue is busy', () => {
    const g = liveYears(content, 'pulse-busy', 0);
    const filler = g.state.queue[0] ?? { id: 'x', day: g.state.day, source: 'system', eventId: 'x', category: 'system', interrupt: 'none', title: 'x', body: 'x', choices: [], roles: {} };
    g.state.queue = [filler as never, filler as never];
    for (let m = 0; m < 60; m++) expect(tickDailyPulse(g.sim, 2025 * 12 + m)).toEqual([]);
  });

  it('resolves a daily dilemma without touching the core streams', () => {
    const g = liveYears(content, 'pulse-choice', 0);
    let card;
    for (let m = 0; m < 400 && !card; m++) {
      g.state.queue = [];
      card = tickDailyPulse(g.sim, 2025 * 12 + m)[0];
    }
    expect(card, 'a daily dilemma within 400 months').toBeDefined();
    expect(card!.interrupt).toBe('none');
    const before = coreState(g);
    resolveContentChoice(g.sim, card!, card!.choices[0]!.id);
    expect(coreState(g)).toEqual(before);
  });
});
