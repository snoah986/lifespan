import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { LifeEventDefinitionSchema, choiceBlocker, lifeEventCandidates, lifeEventEligible, pickLifeEvent, presentLifeEvent, reputationTagLabel, resolveLifeEventChoice, tickDelayedCallbacks } from './lifeEvents';
import { money, multiply } from './money';
import { createNpc } from './sim';
import { addYears, dayFromYmd } from './calendar';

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
    expect(lx).toHaveLength(20);
    expect(new Set(lx.map((def) => def.id)).size).toBe(20);
    const base = { id: 'x_stage', category: 'crime_street', headline: 'H', body: 'B', choices: [{ id: 'a', label: 'A' }] };
    for (const stage of ['teen_school', 'young_adult', 'prime_hustle', 'fame_boss_era', 'senior_legacy', 'behind_bars', 'adulthood']) {
      expect(LifeEventDefinitionSchema.safeParse({ ...base, stage, triggers: {} }).success).toBe(true);
    }
    expect(LifeEventDefinitionSchema.safeParse({ ...base, stage: 'midlife_crisis', triggers: {} }).success).toBe(false);
    // teen_school → adolescence: a London 16-year-old in 1995 qualifies for the boxing corner, a 30-year-old does not.
    const boxing = byId('lx_boxing_corner_spit_bucket');
    expect(lifeEventEligible(adult('lx-teen', 16).sim, boxing)).toBe(true);
    expect(lifeEventEligible(adult('lx-adult', 30).sim, boxing)).toBe(false);
    // behind_bars matches on being inside, at any adult age.
    const kitchen = byId('lx_prison_kitchen_razor_shakedown');
    const free = adult('lx-free', 40);
    expect(lifeEventEligible(free.sim, kitchen)).toBe(false);
    for (const age of [40, 70]) {
      const inside = adult(`lx-inside-${age}`, age);
      inside.state.player.paths.crime.busy = 'prison';
      expect(lifeEventEligible(inside.sim, kitchen)).toBe(true);
    }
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

  it('loads all 38 crew and legacy events once each with callbacks in range', () => {
    const crew = defs.filter((def) => def.id.startsWith('cm_'));
    const legacy = defs.filter((def) => def.id.startsWith('el_'));
    expect(crew).toHaveLength(20);
    // Two that invented a cold case were replaced by real ones (systems/echoes/coldCases.ts).
    expect(legacy).toHaveLength(18);
    expect(new Set(defs.map((def) => def.id)).size).toBe(defs.length);
    for (const def of [...crew, ...legacy]) {
      expect(def.oncePerLife).toBe(true);
      expect(new Set(def.choices?.map((choice) => choice.id)).size).toBe(def.choices?.length);
      for (const choice of def.choices ?? []) {
        if (choice.delayedCallback) {
          expect(choice.delayedCallback.yearsLater).toBeGreaterThanOrEqual(1);
          expect(choice.delayedCallback.yearsLater).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it('records a new crew event once and schedules its authored four-year callback exactly', () => {
    const g = adult('cm-tariq-callback', 20);
    g.state.day = dayFromYmd(2000, 2, 29);
    const def = byId('cm_tariq_childhood_bail_call');
    g.state.player.money = money('GBP', 500_000n);
    presentLifeEvent(g.sim, def);
    resolveLifeEventChoice(g.sim, def, 'post_tariq_bail_now');
    const [callback] = g.pendingLifeCallbacks();
    expect(callback!.dueDay).toBe(dayFromYmd(2004, 2, 29));
    expect(callback!.dueDay).toBe(addYears(g.state.day, 4));
    expect(lifeEventCandidates(g.sim, defs).map((candidate) => candidate.def.id)).not.toContain(def.id);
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
    const offered = lifeEventCandidates(g.sim, defs).map((candidate) => candidate.def.id);
    expect(offered).toContain('le_side_hustle');
    expect(offered).not.toContain('le_health_check'); // 45+
    g.state.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 200);
    expect(lifeEventCandidates(g.sim, defs).map((candidate) => candidate.def.id)).not.toContain('le_landlord_letter'); // max 40 weeks
  });

  it('takes flags into account for context-specific events', () => {
    const g = adult('le-flag', 40);
    expect(lifeEventCandidates(g.sim, defs).map((candidate) => candidate.def.id)).not.toContain('le_court_summons');
    g.state.player.flags.push('criminal_record');
    expect(lifeEventCandidates(g.sim, defs).map((candidate) => candidate.def.id)).toContain('le_court_summons');
  });

  it('caps the Life view at three eligible offers even when asked for more', () => {
    const g = adult('life-event-offer-cap');
    expect(g.lifeEventOffers(30).length).toBeLessThanOrEqual(3);
    expect(new Set(g.lifeEventOffers(30).map((event) => event.id)).size).toBe(g.lifeEventOffers(30).length);
  });

  it('maps contextual stages and uppercase jurisdiction, including childhood and prison', () => {
    const child = adult('event-stage-child', 4);
    const childhood = LifeEventDefinitionSchema.parse({ id: 'stage_childhood', category: 'crew_memory', stage: 'childhood', headline: 'H', body: 'B', triggers: {} });
    expect(lifeEventEligible(child.sim, childhood)).toBe(true);

    const star = adult('event-stage-fame', 40);
    star.state.player.paths.fame.active = true;
    star.state.player.paths.fame.clout = 42;
    const fameEra = LifeEventDefinitionSchema.parse({ id: 'stage_fame_era', category: 'crew_memory', stage: 'fame_boss_era', headline: 'H', body: 'B', triggers: { minAge: 36, minFame: 35, jurisdiction: 'UK' } });
    expect(lifeEventEligible(star.sim, fameEra)).toBe(true);

    const senior = adult('event-stage-senior', 70);
    const seniorEra = LifeEventDefinitionSchema.parse({ id: 'stage_senior', category: 'endgame_legacy', stage: 'senior_legacy', headline: 'H', body: 'B', triggers: { minAge: 65, jurisdiction: 'uk' } });
    expect(lifeEventEligible(senior.sim, seniorEra)).toBe(true);

    senior.state.player.paths.crime.busy = 'prison';
    const behindBars = LifeEventDefinitionSchema.parse({ id: 'stage_prison', category: 'crew_memory', stage: 'behind_bars', headline: 'H', body: 'B', triggers: { requiresInPrison: true, jurisdiction: 'UK' } });
    expect(lifeEventEligible(senior.sim, behindBars)).toBe(true);
  });

  it('filters minimum property count and uppercase US jurisdiction', () => {
    const g = adult('event-property-count');
    const definition = LifeEventDefinitionSchema.parse({ id: 'property_count', category: 'property_economy', headline: 'H', body: 'B', triggers: { requiresPropertyCount: 1, jurisdiction: 'US' } });
    expect(lifeEventEligible(g.sim, definition)).toBe(false);
    g.state.region = 'us';
    g.state.property = { owned: [], manager: false };
    expect(lifeEventEligible(g.sim, definition)).toBe(false);
    const value = money('GBP', 100_000n);
    g.state.property.owned.push({ id: 'home', kind: 'flat', value, mortgage: money('GBP', 0n), rateType: 'variable', rentWeekly: money('GBP', 100n), costsWeekly: money('GBP', 10n), bought: g.state.day });
    expect(lifeEventEligible(g.sim, definition)).toBe(true);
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

  it('enforces cash gates written in dollars and keeps later payouts in the event currency', () => {
    const g = adult('text-cash-requirement');
    g.state.region = 'us';
    g.state.player.money = money('USD', 3_999_999n);
    g.state.player.peakMoney = money('USD', 0n);
    const noDollars = money('USD', 0n);
    g.state.player.assets = {
      housing: { tenure: 'renting', homeValue: noDollars, mortgageBalance: noDollars, rateType: 'variable', yearsLeft: 0 },
      savings: noDollars, indexFund: noDollars, pensionPot: noDollars, lastValuationDay: g.state.day,
    };
    const definition = LifeEventDefinitionSchema.parse({
      id: 'text_cash_gate_us', category: 'finance_shocks', headline: 'A US studio offer', body: 'The offer is on the table.',
      triggers: { cityHub: 'US_METRO', jurisdiction: 'US' },
      choices: [{
        id: 'pay', label: 'Take it', requirementsText: 'Requires $40,000 cash', effects: { cashDelta: -40000 },
        delayedCallback: { yearsLater: 2, callbackHeadline: 'A later payout', callbackBody: 'The deal pays off.', cashDelta: 1200 },
      }],
    });
    const choice = definition.choices![0]!;
    expect(choiceBlocker(g.sim, choice)).toBe('Requires $40,000 cash');
    g.state.player.money = money('USD', 5_000_000n);
    const before = g.state.player.money.units;
    resolveLifeEventChoice(g.sim, definition, 'pay');
    expect(g.state.player.money.units).toBe(before - 4_000_000n);
    const callback = g.pendingLifeCallbacks()[0]!;
    expect(callback.currency).toBe('USD');
    g.state.day = callback.dueDay;
    tickDelayedCallbacks(g.sim);
    expect(g.state.player.money.units).toBe(before - 4_000_000n + 120_000n);

    const fameGate = LifeEventDefinitionSchema.parse({
      id: 'text_fame_gate', category: 'career_fame', headline: 'A sponsor asks', body: 'The sponsor wants a known name.', triggers: {},
      choices: [{ id: 'sign', label: 'Sign', requirementsText: 'Requires 35 Fame', effects: { fameDelta: 1 } }],
    });
    g.state.player.paths.fame.active = true;
    g.state.player.paths.fame.clout = 34;
    expect(choiceBlocker(g.sim, fameGate.choices![0]!)).toMatch(/Fame/);
    g.state.player.paths.fame.clout = 35;
    expect(choiceBlocker(g.sim, fameGate.choices![0]!)).toBeUndefined();
  });

  it('applies family standing only to the player’s family', () => {
    const g = adult('family-standing-delta');
    const sibling = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 25 * 365, relation: 'sibling', bond: 'family', context: 'family', relationship: 30 });
    const friend = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 25 * 365, bond: 'friend', context: 'other', relationship: 30 });
    const definition = LifeEventDefinitionSchema.parse({
      id: 'family_standing_delta', category: 'dating_family', headline: 'A family choice', body: 'A choice changes how your family sees you.', triggers: {},
      choices: [{ id: 'choose', label: 'Show up', effects: { familyStandingDelta: 12 } }],
    });
    resolveLifeEventChoice(g.sim, definition, 'choose');
    expect(sibling.relationship).toBe(42);
    expect(friend.relationship).toBe(30);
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
