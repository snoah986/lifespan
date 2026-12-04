import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { lifeEventCandidates, pickLifeEvent, presentLifeEvent, tickDelayedCallbacks } from './lifeEvents';
import { multiply } from './money';

const content = loadContentDir('content');

function adult(seed: string, age = 32): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.queue = [];
  return game;
}

const defs = [...content.lifeEvents.values()];
const byId = (id: string) => defs.find((def) => def.id === id)!;

describe('life events: content and triggers', () => {
  it('loads context-filtered definitions with validated delayed callbacks', () => {
    expect(content.lifeEvents.size).toBeGreaterThanOrEqual(20);
    const callbacks = defs.filter((def) => def.delayedCallback);
    expect(callbacks.length).toBeGreaterThanOrEqual(8);
    const ids = new Set<string>();
    for (const def of defs) {
      if (!def.delayedCallback) continue;
      expect(ids.has(def.delayedCallback.id)).toBe(false);
      ids.add(def.delayedCallback.id);
      expect(def.delayedCallback.afterDays).toBeGreaterThan(0);
    }
  });

  it('filters by age, stage and wealth', () => {
    const g = adult('le-age', 32);
    g.state.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 3);
    const offered = g.lifeEventOffers(20).map((def) => def.id);
    expect(offered).toContain('le_side_hustle');
    expect(offered).not.toContain('le_health_check'); // 45+
    g.state.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 200);
    expect(g.lifeEventOffers(20).map((def) => def.id)).not.toContain('le_landlord_letter'); // max 40 weeks
  });

  it('takes flags into account for context-specific events', () => {
    const g = adult('le-flag', 40);
    expect(g.lifeEventOffers(20).map((def) => def.id)).not.toContain('le_court_summons');
    g.state.player.flags.push('criminal_record');
    expect(g.lifeEventOffers(20).map((def) => def.id)).toContain('le_court_summons');
  });
});

describe('life events: presenting and delayed callbacks', () => {
  it('presents a card, records the event and schedules its callback', () => {
    const g = adult('le-present');
    const before = g.state.player.money.units;
    g.takeLifeEvent('le_landlord_letter');
    expect(g.state.queue.some((card) => card.eventId === 'life_event')).toBe(true);
    expect(g.state.lifeEvents?.fired.le_landlord_letter).toBe(g.state.day);
    expect(g.state.player.money.units).toBeLessThan(before);
    const pending = g.pendingLifeCallbacks();
    expect(pending).toHaveLength(1);
    expect(pending[0]!.dueDay).toBe(g.state.day + 14);
  });

  it('settles a due callback once and only when its day arrives', () => {
    const g = adult('le-callback');
    g.takeLifeEvent('le_landlord_letter');
    const due = g.pendingLifeCallbacks()[0]!;
    expect(tickDelayedCallbacks(g.sim)).toHaveLength(0);
    g.state.day = due.dueDay;
    const cards = tickDelayedCallbacks(g.sim);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.eventId).toBe('life_event_callback');
    expect(g.pendingLifeCallbacks()).toHaveLength(0);
    expect(tickDelayedCallbacks(g.sim)).toHaveLength(0);
  });

  it('honours once-per-life and cooldowns', () => {
    const sim = adult('le-once').sim;
    presentLifeEvent(sim, byId('le_investment_matures'));
    expect(lifeEventCandidates(sim, defs).map((c) => c.def.id)).not.toContain('le_investment_matures');
    const cooldown = adult('le-cooldown').sim;
    presentLifeEvent(cooldown, byId('le_old_flame'));
    expect(lifeEventCandidates(cooldown, defs).map((c) => c.def.id)).not.toContain('le_old_flame');
    cooldown.state.day += 365 * 6 + 2;
    expect(lifeEventCandidates(cooldown, defs).map((c) => c.def.id)).toContain('le_old_flame');
  });
});

describe('life events: consecutive lives read differently', () => {
  it('down-weights the previous life and picks a different sequence', () => {
    const g = adult('le-multi');
    g.state.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 4);
    const scarred = lifeEventCandidates(g.sim, defs).find((c) => c.def.id === 'le_side_hustle')!;
    const fresh = lifeEventCandidates(g.sim, defs, ['le_side_hustle']).find((c) => c.def.id === 'le_side_hustle')!;
    expect(fresh.weight).toBeLessThan(scarred.weight);

    const picks: string[] = [];
    const recent: string[] = [];
    for (let life = 0; life < 4; life++) {
      const next = adult(`le-life-${life}`, 30 + life);
      const pick = pickLifeEvent(next.sim, defs, recent);
      expect(pick).toBeDefined();
      picks.push(pick!.id);
      recent.push(...(next.state.lifeEvents?.recent ?? []), pick!.id);
    }
    expect(new Set(picks).size).toBeGreaterThan(1);
    expect(picks.length).toBe(4);
  });

  it('keeps different contexts from pulling the same pool', () => {
    const poor = adult('le-poor', 30);
    poor.state.player.money = multiply(poor.sim.economy.averageWeeklyEarnings('UK', poor.state.day), 0.2);
    const rich = adult('le-rich', 30);
    rich.state.player.money = multiply(rich.sim.economy.averageWeeklyEarnings('UK', rich.state.day), 120);
    const poorIds = lifeEventCandidates(poor.sim, defs).map((c) => c.def.id);
    const richIds = lifeEventCandidates(rich.sim, defs).map((c) => c.def.id);
    expect(poorIds).toContain('le_landlord_letter');
    expect(richIds).not.toContain('le_landlord_letter');
    expect(richIds).toContain('le_investment_matures');
  });
});
