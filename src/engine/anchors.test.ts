import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { breakAnchor, frontPageHeadline, frontPageHeadlines } from './anchors';
import { anchorWeightBoost, anchorsReferenced, worldField } from './worldView';
import { applyEffects, isEligible, syncHistoricalLaws } from './events';
import { check } from './sim';
import { dayFromIso } from './calendar';
import { buildChronicle } from './chronicle';
import { tickPaths } from '../paths/paths';

const content = loadContentDir('content');

function adult(seed: string, year = 1950): Game {
  const game = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 1 };
  s.queue = [];
  return game;
}

describe('world state anchors', () => {
  it('records when, where and how an anchor broke, once, with a headline and a Desk paper', () => {
    const game = adult('record');
    expect(breakAnchor(game.sim, 'crime_syndicate_london', 'path_crime', 'A new name in the underworld.')).toBe(true);
    expect(breakAnchor(game.sim, 'crime_syndicate_london', 'path_crime')).toBe(false);
    const s = game.state;
    expect(s.brokenAnchors).toEqual(['crime_syndicate_london']);
    expect(s.anchorLog).toEqual([expect.objectContaining({ anchor: 'crime_syndicate_london', domain: 'crime', source: 'path_crime', city: 'london', day: s.day })]);
    expect(s.headlines!.at(-1)).toMatchObject({ kind: 'divergence', anchor: 'crime_syndicate_london' });
    expect(s.inbox.some((m) => m.sender === 'The Evening Courier')).toBe(true);
  });

  it('persists across a save and load, and older saves load with empty records', () => {
    const game = adult('persist');
    breakAnchor(game.sim, 'uk_pm_1979', 'office');
    const loaded = Game.load(game.save(), content);
    expect(loaded.state.anchorLog).toEqual(game.state.anchorLog);
    expect(loaded.state.headlines).toEqual(game.state.headlines);
    expect(worldField(loaded.state, ['anchors', 'uk_pm_1979'])).toBe(true);
    const raw = JSON.parse(game.save());
    delete raw.anchorLog;
    delete raw.headlines;
    delete raw.world;
    const old = Game.load(JSON.stringify(raw), content);
    expect(old.state.anchorLog).toEqual([]);
    expect(worldField(old.state, ['anchorYears', 'uk_pm_1979'])).toBeGreaterThanOrEqual(0);
  });

  it('exposes world.* to conditions', () => {
    const game = adult('paths');
    const sim = game.sim;
    expect(check(sim, { path: 'world.anchors.public_icon_uk', op: '==', value: true })).toBe(false);
    breakAnchor(sim, 'public_icon_uk', 'path_fame');
    breakAnchor(sim, 'intel_operation_1950', 'path_intelligence');
    expect(check(sim, { path: 'world.anchors.public_icon_uk', op: '==', value: true })).toBe(true);
    expect(check(sim, { path: 'world.divergence', op: '==', value: 2 })).toBe(true);
    expect(check(sim, { path: 'world.diverged.intelligence', op: '>=', value: 1 })).toBe(true);
    expect(check(sim, { path: 'world.anchorYears.public_icon_uk', op: '==', value: 0 })).toBe(true);
    game.state.day += 3 * 366;
    expect(check(sim, { path: 'world.anchorYears.public_icon_uk', op: '>=', value: 3 })).toBe(true);
  });

  it('gates reactive events and boosts them while the anchor is fresh', () => {
    const game = adult('gate');
    const ev = content.events.get('world_icon_offer')!;
    expect(anchorsReferenced(ev.when)).toEqual(['public_icon_uk', 'public_icon_us']);
    expect(isEligible(game.sim, ev)).toBe(false);
    expect(anchorWeightBoost(game.state, ev.when)).toBe(1);
    breakAnchor(game.sim, 'public_icon_uk', 'path_fame');
    expect(isEligible(game.sim, ev)).toBe(true);
    expect(anchorWeightBoost(game.state, ev.when)).toBe(4);
    game.state.day += 3 * 366;
    expect(anchorWeightBoost(game.state, ev.when)).toBe(1);
  });

  it('a new underworld power brings a crackdown: crime heat cools more slowly in that city only', () => {
    const cool = (crackdown: boolean) => {
      const game = adult(`cool-${crackdown}`);
      game.takePathAction('crime_join');
      if (crackdown) breakAnchor(game.sim, 'crime_syndicate_london', 'path_crime');
      const c = game.state.player.paths.crime;
      c.active = false;
      c.heat = 20;
      const before = c.heat;
      tickPaths(game.sim);
      return before - game.state.player.paths.crime.heat;
    };
    expect(cool(true)).toBeLessThan(cool(false));
    const game = adult('crackdown');
    breakAnchor(game.sim, 'crime_syndicate_london', 'path_crime');
    expect(worldField(game.state, ['crackdown'])).toBe(true);
    expect(game.state.policyModifiers.unrestBp).toBeGreaterThan(0);
    game.state.city = 'new_york';
    expect(worldField(game.state, ['crackdown'])).toBe(false);
  });

  it('applies cross-Atlantic anchor ripples once and activates linked statutes', () => {
    const game = adult('ripple');
    game.state.day = dayFromIso('1980-01-01');
    syncHistoricalLaws(game.sim);
    const before = game.state.policyModifiers.housingCostBp;
    breakAnchor(game.sim, 'uk_pm_1979', 'office');
    expect(game.state.world!.appliedRipples).toContain('uk_deregulation_cross_border_finance');
    expect(game.state.policyModifiers.housingCostBp).toBe(before + 250);
    expect(game.state.lawOverrides.uk_employment_act_1980).toBe('on');
    expect(game.state.inbox.some((paper) => paper.sender === 'Foreign affairs desk')).toBe(true);
    const after = game.state.policyModifiers.housingCostBp;
    breakAnchor(game.sim, 'uk_pm_1979', 'office');
    expect(game.state.policyModifiers.housingCostBp).toBe(after);
  });

  it('history whose anchor broke does not happen, and is recorded as a counterfactual', () => {
    const game = adult('history', 1975);
    applyEffects(game.sim, [{ type: 'political_office', office: 'uk_prime_minister', party: 'Independent', anchor: 'uk_pm_1979' }], {});
    expect(game.state.anchorLog!.at(-1)?.source).toBe('office');
    while (game.state.day < dayFromIso('1981-01-01')) {
      game.state.queue = [];
      game.advance('month');
    }
    expect(game.state.log.some((l) => l.eventId === 'right_to_buy_1980')).toBe(false);
    expect(game.state.headlines!.some((h) => h.kind === 'counterfactual' && h.historyId === 'right_to_buy_1980')).toBe(true);
    const chronicle = buildChronicle(game.state);
    expect(chronicle.sections.some((s) => s.heading === 'How history diverged')).toBe(true);
  });

  it('front page takes the latest headline on or before today, never a future edition', () => {
    const game = adult('front-page');
    const s = game.state;
    s.headlines = [
      { day: s.day - 400, kind: 'divergence', title: 'Old news', text: '' },
      { day: s.day + 30, kind: 'divergence', title: 'Tomorrow', text: '' },
      { day: s.day - 2, kind: 'divergence', title: 'Recent', text: '' },
    ];
    expect(frontPageHeadline(s)?.title).toBe('Recent');
    expect(frontPageHeadlines(s).map((h) => h.title)).toEqual(['Recent', 'Old news']);
    s.headlines.push({ day: s.day, kind: 'counterfactual', title: 'Today', text: '', historyId: 'x', anchor: 'x' });
    expect(frontPageHeadline(s)?.title).toBe('Today');
  });

  it('break_anchor effects go through the same record', () => {
    const game = adult('effect');
    applyEffects(game.sim, [{ type: 'break_anchor', anchor: 'some_history' }], {}, 'my_event');
    expect(game.state.anchorLog!.at(-1)).toMatchObject({ anchor: 'some_history', source: 'my_event', domain: 'history' });
  });
});
