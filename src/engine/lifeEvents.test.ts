import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { LifeEventDefinitionSchema, lifeEventCandidates, lifeEventEligible, pickLifeEvent, presentLifeEvent, reputationTagLabel, tickDelayedCallbacks } from './lifeEvents';
import { money, multiply } from './money';
import { createNpc } from './sim';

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
  it('ingests the lx batch with batch stage names mapped onto engine stages', () => {
    const lx = defs.filter((def) => def.id.startsWith('lx_'));
    expect(lx).toHaveLength(10);
    expect(new Set(lx.map((def) => def.id)).size).toBe(10);
    const base = { id: 'x_stage', category: 'crime_street', headline: 'H', body: 'B', choices: [{ id: 'a', label: 'A' }] };
    for (const stage of ['teen_school', 'young_adult', 'prime_hustle', 'adulthood']) {
      expect(LifeEventDefinitionSchema.safeParse({ ...base, stage, triggers: {} }).success).toBe(true);
    }
    expect(LifeEventDefinitionSchema.safeParse({ ...base, stage: 'midlife_crisis', triggers: {} }).success).toBe(false);
    // teen_school → adolescence: a London 16-year-old in 1995 qualifies for the boxing corner, a 30-year-old does not.
    const boxing = byId('lx_boxing_corner_spit_bucket');
    expect(lifeEventEligible(adult('lx-teen', 16).sim, boxing)).toBe(true);
    expect(lifeEventEligible(adult('lx-adult', 30).sim, boxing)).toBe(false);
  });

  it('loads context-filtered definitions with validated delayed callbacks', () => {
    expect(content.lifeEvents.size).toBeGreaterThanOrEqual(34);
    const callbacks = defs.filter((def) => def.delayedCallback);
    expect(callbacks.length).toBeGreaterThanOrEqual(8);
    const ids = new Set<string>();
    for (const def of defs) {
      if (!def.delayedCallback) continue;
      const id = def.delayedCallback.id ?? def.id;
      expect(ids.has(id)).toBe(false);
      ids.add(id);
      expect(def.delayedCallback.afterDays ?? def.delayedCallback.yearsLater).toBeGreaterThan(0);
    }
  });

  it('ingests the two choice batches with requirements, tags and 1–5 year callbacks', () => {
    const batch = defs.filter((def) => def.id.startsWith('audit_'));
    expect(batch).toHaveLength(15);
    const tags = new Set<string>();
    let callbacks = 0;
    for (const def of batch) {
      expect(def.choices?.length).toBeGreaterThanOrEqual(2);
      for (const choice of def.choices ?? []) {
        if (choice.requires?.minCash !== undefined) expect(choice.requirementsText).toBeTruthy();
        if (choice.effects?.reputationTag) tags.add(choice.effects.reputationTag);
        if (choice.delayedCallback) {
          callbacks += 1;
          expect(choice.delayedCallback.yearsLater).toBeGreaterThanOrEqual(1);
          expect(choice.delayedCallback.yearsLater).toBeLessThanOrEqual(5);
          expect(choice.delayedCallback.callbackHeadline).toBeTruthy();
          expect(choice.delayedCallback.callbackBody).toBeTruthy();
        }
      }
    }
    expect(callbacks).toBeGreaterThanOrEqual(12);
    for (const tag of tags) expect(reputationTagLabel(tag)).not.toContain('_');
    expect(reputationTagLabel('grade_finesser')).toBe('Grade finesser');
    expect(reputationTagLabel('pro_prospect')).toBe('Pro prospect');
    expect(reputationTagLabel('young_landlord')).toBe('Young landlord');
    expect(reputationTagLabel('dropout_founder')).toBe('Dropout founder');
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

describe('life events: choices, requirements and callback links', () => {
  const choiceDef = LifeEventDefinitionSchema.parse({
    id: 'test_choice_cash',
    category: 'finance_shocks',
    headline: 'A cash decision',
    body: 'Money is on the table.',
    stage: 'adulthood',
    triggers: { minAge: 18 },
    choices: [
      {
        id: 'pay',
        label: 'Pay it',
        requirementsText: 'Requires £30 cash',
        requires: { minCash: 30 },
        effects: { cashDelta: -30, stressDelta: 5, heatDelta: 4, fameDelta: 7, reputationTag: 'ride_or_die' },
        delayedCallback: {
          yearsLater: 2,
          callbackHeadline: 'The receipt',
          callbackBody: 'The bill comes back.',
          cashDelta: 100,
          stressDelta: 3
        }
      },
      { id: 'walk', label: 'Walk away' }
    ]
  });

  const register = (g: Game) => g.sim.content.lifeEvents.set(choiceDef.id, choiceDef);

  it('locks a choice that needs cash and explains why', () => {
    const g = adult('choice-locked');
    register(g);
    g.state.player.money = money('GBP', 0n);
    const card = presentLifeEvent(g.sim, choiceDef);
    expect(card.choices[0]!.disabled).toBe(true);
    expect(card.choices[0]!.hint).toBe('Requires £30 cash');
    g.state.queue = [card];
    expect(() => g.choose('pay')).toThrow(/Requires/);
  });

  it('unlocks it and applies cash, heat, stress, fame and the tag once', () => {
    const g = adult('choice-open');
    register(g);
    g.state.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 3);
    g.state.player.paths.fame.active = true;
    g.state.player.paths.fame.reputation = 50;
    g.state.player.paths.crime.heat = 10;
    g.state.player.stress = 20;
    const before = g.state.player.money.units;
    const card = presentLifeEvent(g.sim, choiceDef);
    g.state.queue = [card];
    expect(card.choices[0]!.disabled).toBeUndefined();
    g.choose('pay');
    expect(g.state.player.money.units).toBe(before - 3000n);
    expect(g.state.player.paths.crime.heat).toBe(14);
    expect(g.state.player.stress).toBe(25);
    expect(g.state.player.paths.fame.reputation).toBe(57);
    expect(g.state.player.reputationTags).toContain('ride_or_die');
    expect(reputationTagLabel('ride_or_die')).toBe('Ride or die');
    expect(reputationTagLabel('unknown_new_tag')).toBe('Unknown New Tag');
  });

  it('schedules the choice callback, links it to the decision and applies its deltas', () => {
    const g = adult('choice-callback');
    register(g);
    g.state.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 3);
    const card = presentLifeEvent(g.sim, choiceDef);
    g.state.queue = [card];
    g.choose('pay');
    const pending = g.pendingLifeCallbacks()[0]!;
    expect(pending.sourceTitle).toBe('A cash decision');
    expect(pending.choiceLabel).toBe('Pay it');
    expect(pending.dueDay).toBeGreaterThan(g.state.day + 700);
    const before = g.state.player.money.units;
    g.state.day = pending.dueDay;
    const [settled] = tickDelayedCallbacks(g.sim);
    expect(settled!.body).toContain('In ');
    expect(settled!.body).toContain('A cash decision');
    expect(g.state.player.money.units).toBe(before + 10000n);
    expect(g.pendingLifeCallbacks()).toHaveLength(0);
  });

  it('filters new trigger fields: age, cash, partner, prison, jurisdiction and hub', () => {
    const g = adult('choice-triggers', 32);
    const base = { id: 'test_trigger', category: 'family' as const, headline: 'T', body: 'B' };
    const partnerOnly = LifeEventDefinitionSchema.parse({ ...base, triggers: { requiresPartner: true } });
    expect(lifeEventEligible(g.sim, partnerOnly)).toBe(false);
    createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.player.birthDay, bond: 'partner', context: 'romance', relationship: 80 });
    expect(lifeEventEligible(g.sim, partnerOnly)).toBe(true);

    const prisonOnly = LifeEventDefinitionSchema.parse({ ...base, triggers: { requiresInPrison: true } });
    expect(lifeEventEligible(g.sim, prisonOnly)).toBe(false);
    g.state.player.paths.crime.busy = 'prison';
    expect(lifeEventEligible(g.sim, prisonOnly)).toBe(true);

    const dubai = LifeEventDefinitionSchema.parse({ ...base, triggers: { cityHub: 'DUBAI' } });
    expect(lifeEventEligible(g.sim, dubai)).toBe(false);
    const usOnly = LifeEventDefinitionSchema.parse({ ...base, triggers: { jurisdiction: 'us' } });
    expect(lifeEventEligible(g.sim, usOnly)).toBe(false);

    const richOnly = LifeEventDefinitionSchema.parse({ ...base, triggers: { minCash: 1000000 } });
    expect(lifeEventEligible(g.sim, richOnly)).toBe(false);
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
