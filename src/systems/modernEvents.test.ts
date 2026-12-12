import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { LEGACY_EARLIEST_YEAR, START_ORIGINS, START_YEARS, createLifeState, rollBabies } from '../engine/creation';
import { yearOfDay } from '../engine/calendar';
import { Game } from '../engine/game';
import { check } from '../engine/sim';
import type { Card } from '../engine/state';
import { DOMAINS, domainAlerts, domainForTab, filterQuickJump, isPriorityTransmission, quickJumpItems, visibleDomains, type DomainId } from '../ui/shell/domains';
import { dailyPulse, pulseTemplates } from './modernPulse';
import { royalBirth } from './royalty';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2026, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(30 * 365.25);
  game.state.queue = [];
  return game;
}

const ids = (game: Game): DomainId[] => visibleDomains(game.state).map((d) => d.id);

describe('modern-only new lives', () => {
  it('offers 1950 to the present in era decades, and refuses a year outside them', () => {
    expect([...START_YEARS]).toEqual([1950, 1970, 1990, 2005, 2020, 2026]);
    expect(START_ORIGINS.map((o) => o.year)).toEqual([1950, 1970, 1990, 2005, 2020, 2026]);
    expect(LEGACY_EARLIEST_YEAR).toBe(1945);
    expect(() => rollBabies('old', { year: 1935 }, content)).toThrow(/a new life starts in/);
    expect(() => rollBabies('older', { year: 2030 }, content)).toThrow();
  });

  it('rolls a complete life in every start year', () => {
    for (const year of START_YEARS) {
      const babies = rollBabies(`start-${year}`, { year, city: 'new_york' }, content, 2);
      expect(babies).toHaveLength(2);
      for (const b of babies) {
        expect(yearOfDay(b.birthDay)).toBe(year);
        expect(b.family.some((f) => f.relation === 'mother')).toBe(true);
        expect(b.state.city).toBe('new_york');
      }
    }
  });
});

describe('modern event packs', () => {
  const required: Record<string, number> = {
    '#DAILY_PULSE': 35,
    '#UNDERWORLD_SYNDICATE': 25,
    '#WHITE_COLLAR_FINANCE': 25,
    '#MODERN_STATECRAFT': 25,
    '#FOOTBALL_FAME': 25,
    '#EVERYDAY_HUSTLE_FAMILY': 30,
  };

  it('ships 140+ events organised under the six tags, with the required minimum per pack', () => {
    const tagged = [...content.events.values()].filter((e) => e.tags.length > 0);
    expect(tagged.length).toBeGreaterThanOrEqual(140);
    for (const [tag, minimum] of Object.entries(required)) {
      const pack = tagged.filter((e) => e.tags.includes(tag));
      expect(pack.length, `${tag} events`).toBeGreaterThanOrEqual(minimum);
    }
    expect(tagged.every((e) => e.tags.every((t) => t in required))).toBe(true);
  });

  it('keeps every tagged pack modern (no event ends before 2020)', () => {
    for (const event of [...content.events.values()].filter((e) => e.tags.length > 0)) {
      if (event.years?.to !== undefined) expect(event.years.to, `${event.id} years`).toBeGreaterThanOrEqual(2020);
      expect(event.stages.length).toBeGreaterThan(0);
      expect(event.choices.length).toBeGreaterThan(0);
    }
  });

  it('has choices with real outcomes and valid tags on every event', () => {
    for (const event of [...content.events.values()].filter((e) => e.tags.length > 0)) {
      for (const choice of event.choices) expect(choice.outcomes.length).toBeGreaterThan(0);
      expect(event.tags.every((t) => /^#[A-Z][A-Z0-9_]*$/.test(t))).toBe(true);
    }
  });
});

describe('the daily pulse is isolated and deterministic', () => {
  it('returns the same line for the same save and day, and changes without consuming gameplay rng', () => {
    const game = adult('pulse-a');
    const before = JSON.stringify(game.state.rng);
    const first = dailyPulse(game.sim);
    const second = dailyPulse(game.sim);
    expect(second).toEqual(first);
    expect(JSON.stringify(game.state.rng)).toBe(before);
    const tomorrow = dailyPulse(game.sim, game.state.day + 1);
    expect(tomorrow.tag).toBe('#DAILY_PULSE');
    expect(tomorrow.id).not.toBe(first.id);
    expect(pulseTemplates().length).toBeGreaterThanOrEqual(30);
  });

  it('derives the line from the save seed, not from wall-clock time', () => {
    const a = adult('pulse-a');
    const b = adult('pulse-b');
    expect(dailyPulse(a.sim).text).toBe(dailyPulse(a.sim).text);
    expect(b.state.seed).not.toBe(a.state.seed);
    expect(dailyPulse(b.sim).tag).toBe('#DAILY_PULSE');
  });
});

describe('contextual domains', () => {
  it('keeps Politics, Football and Royalty out until the life unlocks them', () => {
    const game = adult('gates');
    delete game.state.royalty;
    expect(ids(game)).toEqual(['life', 'crime', 'business']);
    game.state.politics = {
      bills: [],
      standing: { credibility: 50, approval: 50, party: 50, scandal: 0, rivals: 0 },
    };
    expect(ids(game)).toContain('politics');
    game.state.player.football = {
      tier: 2,
      club: 'Southbank Athletic',
      joinedDay: game.state.day,
      focus: 'rest',
      doubleUp: false,
      form: 50,
      fatigue: 10,
      outDays: 0,
      buzz: 10,
      apps: 0,
      goals: 0,
      standouts: 0,
      trials: 0,
      trialsMissed: 0,
      releases: 0,
      progress: {},
      recent: [],
    };
    expect(ids(game)).toContain('football');
    royalBirth(game.sim);
    expect(ids(game)).toContain('royalty');
  });

  it('resolves the football, office and politics gates that modern content relies on', () => {
    const game = adult('resolver');
    expect(check(game.sim, { path: 'player.football.tier', op: '>=', value: 2 })).toBe(false);
    game.state.player.football = { tier: 3 } as never;
    expect(check(game.sim, { path: 'player.football.tier', op: '>=', value: 2 })).toBe(true);
    game.state.player.office = { office: 'uk_prime_minister', party: 'Labour', from: 0 };
    expect(check(game.sim, { path: 'player.office.from', op: '>=', value: 0 })).toBe(true);
    game.state.politics = { bills: [], campaign: { office: 'MP', district: 'North', planks: [], funding: 'small', groundGame: 1, media: 1, support: 42 } };
    expect(check(game.sim, { path: 'politics.campaign.support', op: '>=', value: 0 })).toBe(true);
    expect(check(game.sim, { path: 'politics.office.from', op: '>=', value: 0 })).toBe(false);
  });

  it('maps every tab to a domain and counts alerts', () => {
    const game = adult('alerts');
    expect(domainForTab('crown')).toBe('royalty');
    expect(domainForTab('empire')).toBe('business');
    expect(domainForTab('cases')).toBe('crime');
    expect(domainForTab('people')).toBe('life');
    game.state.player.paths.crime.heat = 80;
    game.state.player.paths.crime.active = true;
    const alerts = domainAlerts(game.state);
    expect(alerts.crime).toBeGreaterThan(0);
    expect(DOMAINS.find((d) => d.id === 'crime')!.telemetry(game.state).map((t) => t.label)).toEqual(['Heat', 'Stash', 'Syndicate']);
  });
});

describe('quick-jump and hybrid decisions', () => {
  const labels = { people: 'People', crime: 'Crime', crown: 'Crown', business: 'Business' };

  it('searches workspaces by label, hint and domain keyword', () => {
    const items = quickJumpItems(['people', 'crime', 'crown', 'business'], labels);
    expect(filterQuickJump(items, '')).toHaveLength(4);
    expect(filterQuickJump(items, 'crown').map((i) => i.tab)).toEqual(['crown']);
    expect(filterQuickJump(items, 'heat').map((i) => i.tab)).toContain('crime');
    expect(filterQuickJump(items, 'stash').map((i) => i.tab)).toContain('crime');
    expect(filterQuickJump(items, 'nowhere-at-all')).toHaveLength(0);
  });

  it('takes over the stage for danger and once-in-a-life shocks, but not routine cards', () => {
    const base: Card = {
      id: 'c1',
      day: 0,
      source: 'content',
      eventId: 'routine',
      category: 'work',
      interrupt: 'none',
      title: 'A normal Tuesday',
      body: 'Nothing much happens.',
      choices: [{ id: 'ok', label: 'Continue' }],
      roles: {},
    };
    expect(isPriorityTransmission(base)).toBe(false);
    expect(isPriorityTransmission({ ...base, interrupt: 'danger' })).toBe(true);
    expect(isPriorityTransmission({ ...base, wildcard: true })).toBe(true);
    expect(isPriorityTransmission({ ...base, category: 'finance_shocks' })).toBe(true);
    expect(isPriorityTransmission({ ...base, outcome: { choiceId: 'ok', text: 'done' } })).toBe(false);
    expect(isPriorityTransmission(undefined)).toBe(false);
  });
});
