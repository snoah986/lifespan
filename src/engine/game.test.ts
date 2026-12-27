import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HIDDEN_ATTRIBUTE_IDS } from './attributes';
import { buildChronicle, describePaths } from './chronicle';
import { createLifeState, rollBabies } from './creation';
import { Game, hashPolicy, playToEnd } from './game';
import { ageOf, createNpc } from './sim';
import { pounds } from './money';
import { NEW_YORK_NEIGHBOURHOODS } from '../data/locations';
import { dayFromIso } from './calendar';
import { applyEffects, castRoles } from './events';
import type { Effect } from './eventTypes';
import { loadContentDir } from '../content/loader';
import { minDelayYears, timeFactor } from '../npc/reappearance';
import { baseAnnualMortality, eraFactor } from '../systems/health';
import { gradeForScore, MinigameInputSchema } from '../minigames/types';
import { schoolLeavingAge } from '../systems/education';
import { startJob } from '../systems/career';
import { emptyPath, emptyPaths, type PathState } from '../paths/types';

const content = loadContentDir('content');

function playLife(seed: string, year: number): Game {
  return playToEnd(Game.start(createLifeState(seed, { year }, content), content), hashPolicy(seed));
}

describe('character creation', () => {
  it('is deterministic for a seed', () => {
    const a = createLifeState('same', { year: 1958 }, content);
    const b = createLifeState('same', { year: 1958 }, content);
    expect(JSON.stringify(a, (_k, v: unknown) => (typeof v === 'bigint' ? String(v) : v))).toBe(
      JSON.stringify(b, (_k, v: unknown) => (typeof v === 'bigint' ? String(v) : v)),
    );
  });

  it('can start in New York with US names, neighbourhoods, economy, and currency', () => {
    const state = createLifeState('new-york-start', { year: 1975, city: 'new_york' }, content);
    expect(state.country).toBe('US');
    expect(state.region).toBe('us');
    expect(state.player.money.currency).toBe('USD');
    expect(Object.values(NEW_YORK_NEIGHBOURHOODS).flat()).toContain(state.player.neighbourhood);
    expect(Game.start(state, content).sim.economy.averageWeeklyEarnings('US', state.day).currency).toBe('USD');
  });

  it('activates New York and federal laws by date and turns them into simulation modifiers', () => {
    const early = Game.start(createLifeState('ny-law-1945', { year: 1945, city: 'new_york' }, content), content);
    expect(early.state.activeLaws).toContain('us_ny_human_rights_1945');
    expect(early.state.activeLaws).toContain('us_fair_labor_standards_1938');
    expect(early.state.policyModifiers.employmentAccessBp).toBeGreaterThan(0);
    expect(early.state.policyModifiers.wageBp).toBeGreaterThan(0);

    const later = Game.start(createLifeState('ny-law-1970', { year: 1970, city: 'new_york' }, content), content);
    expect(later.state.activeLaws).toContain('nyc_rent_stabilization_1969');
    expect(later.state.activeLaws).toContain('us_fair_housing_act_1968');
    expect(later.state.policyModifiers.housingAccessBp).toBeGreaterThan(0);
  });

  it('emigrating converts the balance sheet and refreshes local identity', () => {
    const state = createLifeState('move-city', { year: 1990 }, content);
    state.player.birthDay = state.day - Math.round(30 * 365.25);
    state.player.money = pounds(100);
    state.player.assets!.savings = pounds(20);
    state.player.assets!.housing.homeValue = pounds(200);
    state.player.assets!.housing.mortgageBalance = pounds(100);
    const game = Game.start(state, content);
    startJob(game.sim, 'office_clerk');
    game.state.eventHistory.job_search = [game.state.day];
    applyEffects(game.sim, [{ type: 'emigrate', city: 'new_york' }], {});
    expect(game.state.city).toBe('new_york');
    expect(game.state.country).toBe('US');
    expect(game.state.player.money.units).toBeGreaterThan(game.sim.economy.convert(pounds(100), 'USD', game.state.day).units);
    expect(game.state.player.job).toBeUndefined();
    expect(game.state.eventHistory.job_search).toEqual([]);
    expect(game.state.inbox.some((item) => item.subject === 'Your notice and final pay')).toBe(true);
    expect(game.state.player.assets!.savings).toEqual(game.sim.economy.convert(pounds(20), 'USD', game.state.day));
    expect(game.state.player.assets!.housing.homeValue.currency).toBe('USD');
    expect(game.state.inbox.at(-1)?.body).toContain('New York');
  });

  it('shows the date-correct US President and New York Mayor on political history cards', () => {
    const state = createLifeState('ny-office', { year: 1945, city: 'new_york' }, content);
    const game = Game.start(state, content);
    game.acknowledge();
    game.state.day = dayFromIso('1964-07-01');
    game.state.player.birthDay = dayFromIso('1945-01-01');
    game.advance('next');
    const act = game.state.log.find((entry) => entry.eventId === 'civil_rights_act_1964');
    expect(act?.text).toContain('Lyndon B. Johnson (Democratic) is President');
    expect(act?.text).toContain('Robert F. Wagner Jr. (Democratic) is Mayor of New York City');
  });

  it('shows the date-correct UK Prime Minister and party on political history cards', () => {
    const state = createLifeState('uk-office', { year: 1978 }, content);
    state.player.birthDay = dayFromIso('1945-01-01');
    const game = Game.start(state, content);
    game.state.queue = [];
    game.state.day = dayFromIso('1979-01-01');
    game.state.settings.interrupts.history = false;
    const end = dayFromIso('1980-01-01');
    for (let steps = 0; steps < 40 && game.state.day < end; steps++) {
      const card = game.currentCard;
      if (card) {
        if (card.choices.length > 0 && !card.outcome) game.choose(card.choices[0]!.id);
        game.acknowledge();
      } else game.advance('step');
    }
    const election = game.state.log.find((entry) => entry.eventId === 'thatcher_elected_1979');
    expect(election?.text).toContain('Margaret Thatcher (Conservative) is Prime Minister');
  });

  it('enacts a law through event effects and records its housing-policy impact', () => {
    const game = Game.start(createLifeState('law-effect', { year: 1977 }, content), content);
    applyEffects(game.sim, [{ type: 'law', law: 'uk_rent_act_1977', action: 'enact' }], {});
    expect(game.state.activeLaws).toContain('uk_rent_act_1977');
    expect(game.state.player.flags).toContain('law_uk_rent_act_1977');
    expect(game.state.policyModifiers.housingCostBp).toBe(-500);
  });

  it('rolls distinct babies with a mother and a London neighbourhood', () => {
    const babies = rollBabies('roll', { year: 2026 }, content);
    expect(babies).toHaveLength(4);
    expect(new Set(babies.map((b) => b.seed)).size).toBe(4);
    for (const b of babies) {
      expect(b.family.some((f) => f.relation === 'mother')).toBe(true);
      expect(b.neighbourhood.length).toBeGreaterThan(0);
    }
  });

  it('respects requested sex and class, and rejects out-of-range years', () => {
    const s = createLifeState('x', { year: 1990, sex: 'female', socialClass: 'upper' }, content);
    expect(s.player.sex).toBe('female');
    expect(s.player.socialClass).toBe('upper');
    expect(() => createLifeState('x', { year: 1930 }, content)).toThrow();
    // The roller offers the era decades and nothing between or outside them.
    expect(() => rollBabies('x', { year: 1975 }, content)).toThrow(/a new life starts in/);
    expect(rollBabies('x', { year: 1970 }, content, 1)[0]!.state.player).toBeDefined();
  });
});

describe('a whole life, headless', () => {
  it('runs from birth to death, deterministically', () => {
    const a = playLife('life-1', 1950);
    const b = playLife('life-1', 1950);
    expect(a.state.ended).toBe(true);
    expect(a.state.player.deathDay).toBeDefined();
    expect(a.save()).toBe(b.save());
  }, 120_000); // two complete lives birth to death; Windows is several times slower than the dev machine

  it('produces plausible lives across eras', async () => {
    const ages: number[] = [];
    for (let i = 0; i < 12; i++) {
      const g = playLife(`era-${i}`, 1945 + i * 5);
      ages.push(ageOf(g.state.player, g.state.player.deathDay!));
      expect(g.state.stats.missingText).toBe(0);
      expect(g.state.log.length).toBeGreaterThan(0);
      // Hand the worker back between lives (see src/testing/yieldBetweenTests.ts).
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const mean = ages.reduce((a, b) => a + b, 0) / ages.length;
    expect(mean).toBeGreaterThan(55);
    expect(mean).toBeLessThan(95);
  }, 400_000); // 12 whole lives; Windows CI runners are ~3× slower than local machines

  it('save → load → continue gives the same life as playing straight through', () => {
    const straight = playLife('resume', 1962);
    const g = Game.start(createLifeState('resume', { year: 1962 }, content), content);
    const policy = hashPolicy('resume');
    for (let i = 0; i < 300 && !g.state.ended; i++) {
      while (g.currentCard) {
        const c = g.currentCard;
        if (c.choices.length && !c.outcome) g.choose(policy(c, g));
        g.acknowledge();
      }
      g.advance('next');
    }
    const resumed = playToEnd(Game.load(g.save(), content), policy);
    expect(resumed.save()).toBe(straight.save());
  }, 120_000);

  it('blocks time while a choice is waiting', () => {
    const g = Game.start(createLifeState('block', { year: 1980 }, content), content);
    while (!g.state.ended) {
      while (g.currentCard && (g.currentCard.choices.length === 0 || g.currentCard.outcome)) g.acknowledge();
      if (g.currentCard) break;
      g.advance('next');
    }
    if (g.state.ended) return; // died before any choice — nothing to test
    const day = g.state.day;
    expect(g.blocked).toBe(true);
    expect(g.advance('year')).toEqual({ steps: 0, stoppedBy: 'card' });
    expect(g.state.day).toBe(day);
    expect(() => g.acknowledge()).toThrow();
  });

  it('fast-forward skips info cards when their interrupt is off', () => {
    const g = Game.start(createLifeState('ff', { year: 1960 }, content), content);
    g.state.settings.interrupts = { danger: false, people: false, money: false, history: false };
    g.acknowledge();
    const r = g.advance('year');
    if (r.stoppedBy === 'card') expect(g.currentCard!.choices.length).toBeGreaterThan(0);
  });

  it('never deletes NPCs and freezes everyone at the end', () => {
    const g = playLife('npcs', 1970);
    const ids = Object.keys(g.state.npcs);
    expect(ids.length).toBeGreaterThan(1);
    for (const npc of Object.values(g.state.npcs)) expect(npc.tier).toBe('frozen');
  });
});

describe('relationships and the Desk', () => {
  it('starts a content-driven second-act business and adds its Desk correspondence', () => {
    const game = Game.start(createLifeState('midlife-business', { year: 1980 }, content), content);
    game.state.player.money = pounds(100_000);
    applyEffects(game.sim, [
      { type: 'business_start', name: 'Neighbourhood Table & Trade', sector: 'hospitality', capitalWeeks: 26 },
      { type: 'correspondence', kind: 'letter', sender: 'Business adviser', subject: 'Opening checklist', body: 'Review the lease and cash plan.' },
    ], {});
    expect(game.state.business?.companies[0]?.name).toBe('Neighbourhood Table & Trade');
    expect(game.state.inbox.some((item) => item.subject === 'Opening checklist' && item.kind === 'letter')).toBe(true);
  });

  it('tracks partner, spouse, former partner, child, and correspondence state', () => {
    const game = Game.start(createLifeState('relationships', { year: 1980 }, content), content);
    const partner = createNpc(game.sim, game.sim.rng.npc, { birthDay: game.state.day, context: 'romance' });
    const bind = { partner: partner.id };
    const apply = (bond: Effect): void => applyEffects(game.sim, [bond], bind);
    apply({ type: 'bond', role: 'partner', bond: 'partner' });
    expect(partner.bond).toBe('partner');
    apply({ type: 'bond', role: 'partner', bond: 'spouse' });
    expect(partner.bond).toBe('spouse');
    expect(game.state.log.some((entry) => entry.title === 'Married' && entry.npcIds?.includes(partner.id))).toBe(true);
    apply({ type: 'bond', role: 'partner', bond: 'ex_partner' });
    expect(partner.bond).toBe('ex_partner');
    const child = createNpc(game.sim, game.sim.rng.npc, { birthDay: game.state.day, context: 'family' });
    applyEffects(game.sim, [{ type: 'bond', role: 'child', bond: 'child' }], { child: child.id });
    expect(child.relation).toBe('child');
    expect(child.bond).toBe('family');
    expect(game.state.inbox.some((item) => item.subject === 'A new arrival')).toBe(true);
    const chronicle = buildChronicle(game.state);
    expect(chronicle.infobox).toContainEqual({ label: 'Children', value: '1' });
    expect(chronicle.score.breakdown.find((part) => part.label === 'Family')?.points).toBeGreaterThanOrEqual(175);
    const legacy = JSON.parse(game.save()) as Record<string, unknown>;
    delete legacy.inbox;
    expect(Game.load(JSON.stringify(legacy), content).state.inbox).toEqual([]);
  });

  it('can spawn a child role for a content event that explicitly allows it', () => {
    const game = Game.start(createLifeState('child-role', { year: 1980 }, content), content);
    const source = content.events.get('family_child_day_out')!;
    const event = { ...source, roles: [{ id: 'child', select: 'child' as const, createIfMissing: true }] };
    const roles = castRoles(game.sim, event);
    expect(roles).toBeDefined();
    const childId = roles?.child
    expect(childId).toBeDefined();
    expect(Object.values(game.state.npcs).find((npc) => npc.id === childId)?.relation).toBe('child');
  });

  it('sends appointment notices, and a household account when the costs are new', () => {
    const preEmail = Game.start(createLifeState('job-notice', { year: 1980 }, content), content);
    startJob(preEmail.sim, 'office_clerk');
    expect(preEmail.state.inbox.some((item) => item.kind === 'job_notice')).toBe(true);

    const modern = Game.start(createLifeState('quarterly-bill', { year: 1980 }, content), content);
    modern.state.player.education.stage = 'finished';
    modern.state.day = Math.ceil((modern.state.player.birthDay + 20 * 365) / 91) * 91 - 7;
    modern.step();
    expect(modern.state.inbox.some((item) => item.kind === 'email' && item.sender === 'Household accounts')).toBe(true);
  });

  it('creates a child through the have-child effect and records their family milestone', () => {
    const game = Game.start(createLifeState('child', { year: 1980 }, content), content);
    applyEffects(game.sim, [{ type: 'have_child' }], {});
    const child = Object.values(game.state.npcs).find((npc) => npc.relation === 'child');
    expect(child).toBeDefined();
    expect(game.state.log.some((entry) => entry.title === 'A child is born')).toBe(true);
    expect(game.state.inbox.some((item) => item.subject === 'A new arrival')).toBe(true);
  });

  it('records a will, distributes the estate to the heir, and adds upper-tier paths to the documentary Chronicle', () => {
    const game = Game.start(createLifeState('estate-paths', { year: 1980 }, content), content);
    const child = createNpc(game.sim, game.sim.rng.npc, { birthDay: game.state.day, context: 'family' });
    applyEffects(game.sim, [{ type: 'bond', role: 'child', bond: 'child' }], { child: child.id });
    applyEffects(game.sim, [{ type: 'sign_will', beneficiaries: ['child'] }], { child: child.id });
    const record = (extra: Partial<PathState> = {}): PathState => ({ ...emptyPath(), joinedDay: game.state.day, leftDay: game.state.day, ...extra });
    game.state.player.paths = { crime: record({ convictions: 1 }), fame: record(), military: record(), intelligence: record() };
    game.state.player.money = pounds(900);
    (game as unknown as { die: (cause: string) => void }).die('old age');
    const heir = game.state.legacy.find((member) => member.id === child.id);
    expect(heir?.inherited?.units).toBeGreaterThan(0n);
    expect(child.inheritance?.units).toBe(heir?.inherited?.units);
    expect(game.state.inbox.some((item) => item.sender === 'Estate solicitor')).toBe(true);
    const chronicle = buildChronicle(game.state);
    expect(chronicle.legacyMap.some((member) => member.name === `${child.firstName} ${child.surname}`)).toBe(true);
    expect(chronicle.sections.find((section) => section.heading.startsWith('Documentary'))?.paragraphs[0]).toBe(
      'The surviving records show a criminal conviction, a moment in the local paper, a brief time in uniform and a little quiet work for the state.',
    );
  });

  function familyWithChildren(seed: string, n: number) {
    const game = Game.start(createLifeState(seed, { year: 1960 }, content), content);
    const kids = Array.from({ length: n }, () => {
      const child = createNpc(game.sim, game.sim.rng.npc, { birthDay: game.state.day, context: 'family' });
      applyEffects(game.sim, [{ type: 'bond', role: 'child', bond: 'child' }], { child: child.id });
      return child;
    });
    const die = (cause: string) => (game as unknown as { die: (c: string) => void }).die(cause);
    return { game, kids, die };
  }

  it('never lets a child who has already died inherit, and splits the estate exactly', () => {
    const { game, kids, die } = familyWithChildren('estate-dead-child', 3);
    kids[0]!.deathDay = game.state.day;
    game.state.player.money = { currency: 'GBP', units: 1001n };
    if (game.state.player.assets) game.state.player.assets = { ...game.state.player.assets, savings: { currency: 'GBP', units: 0n }, indexFund: { currency: 'GBP', units: 0n }, pensionPot: { currency: 'GBP', units: 0n }, housing: { ...game.state.player.assets.housing, homeValue: { currency: 'GBP', units: 0n }, mortgageBalance: { currency: 'GBP', units: 0n } } };
    die('old age');
    expect(kids[0]!.inheritance).toBeUndefined();
    expect((kids[1]!.inheritance!.units) + (kids[2]!.inheritance!.units)).toBe(1001n);
  });

  it('falls back to living children when every named beneficiary has died', () => {
    const { game, kids, die } = familyWithChildren('estate-will-dead', 2);
    applyEffects(game.sim, [{ type: 'sign_will', beneficiaries: ['child'] }], { child: kids[0]!.id });
    kids[0]!.deathDay = game.state.day;
    game.state.player.money = pounds(500);
    die('old age');
    expect(kids[0]!.inheritance).toBeUndefined();
    expect(kids[1]!.inheritance!.units).toBeGreaterThan(0n);
  });

  it('never passes debt on: an estate in the red is written off', () => {
    const { game, kids, die } = familyWithChildren('estate-debt', 2);
    game.state.player.money = pounds(-50_000);
    die('old age');
    for (const kid of kids) expect(kid.inheritance).toBeUndefined();
    expect(game.state.legacy.every((member) => member.inherited === undefined || member.inherited.units > 0n)).toBe(true);
    expect(game.state.inbox.some((item) => item.subject === 'The estate')).toBe(true);
  });

  it('gives grandchildren their parent\'s surname and their own birth dates', async () => {
    // Descendants are rare at the modern birth rates (well under one per life), so the sample is wide enough to
    // always contain a grandchild: a rebalance or a new content pack that shifts the seeded draws must not quietly
    // empty this test. The sample is 24 lives because 14 stopped producing a grandchild after the 2026-12 event pass
    // added early-childhood packs (each extra card consumes draws). The assertion is unchanged.
    const lives: Game[] = [];
    for (let i = 0; i < 24; i++) {
      lives.push(playLife(`gc-${i + 1}`, 1950));
      // Hand the worker back to the pool between lives. Twenty-four synchronous lives block for over half a minute
      // and vitest then reports a false "Timeout calling onTaskUpdate" on an otherwise green run.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const grandchildren = lives.flatMap((g) => g.state.legacy.filter((m) => m.relation === 'grandchild').map((m) => ({ m, g })));
    expect(grandchildren.length).toBeGreaterThan(0);
    for (const { m, g } of grandchildren) {
      const parent = g.state.npcs[m.parentId!]!;
      expect(m.name.endsWith(` ${parent.surname}`)).toBe(true);
    }
    for (const g of lives) {
      const byParent = new Map<string, number[]>();
      for (const m of g.state.legacy.filter((x) => x.relation === 'grandchild')) byParent.set(m.parentId!, [...(byParent.get(m.parentId!) ?? []), m.birthDay]);
      for (const days of byParent.values()) expect(new Set(days).size).toBe(days.length);
    }
  }, 400_000);

  it('says nothing about upper-tier tracks a life never touched', () => {
    expect(describePaths(emptyPaths(), 'uk')).toBeUndefined();
    const paths = emptyPaths();
    paths.crime = { ...emptyPath(), joinedDay: 1, peakRank: 4, rank: 4, convictions: 2 };
    paths.military = { ...emptyPath(), joinedDay: 1, peakRank: 1, deployments: 2 };
    expect(describePaths(paths, 'us')).toBe('The surviving records show a place near the top of a New York crew, 2 convictions and a service record with 2 tours overseas.');
    const quiet = buildChronicle(familyWithChildren('quiet-life', 0).game.state);
    const documentary = quiet.sections.find((section) => section.heading.startsWith('Documentary'))!;
    expect(documentary.paragraphs.join(' ')).not.toMatch(/record of 0|profile of 0/);
  });
});

describe('the Chronicle', () => {
  it('reveals hidden traits only after death, with an obituary and sections', () => {
    const g = playLife('chron', 1955);
    const c = buildChronicle(g.state);
    expect(c.hiddenTraits.map((t) => t.id)).toEqual([...HIDDEN_ATTRIBUTE_IDS]);
    expect(c.obituary).toContain(c.name);
    expect(c.sections.map((s) => s.heading)).toContain('Career');
    expect(c.score.total).toBeGreaterThan(0);
  });
});

describe('systems', () => {
  it('mortality falls over the decades and rises with age', () => {
    expect(eraFactor(1945)).toBeGreaterThan(eraFactor(2000));
    expect(baseAnnualMortality(80, 1990)).toBeGreaterThan(baseAnnualMortality(40, 1990));
    expect(baseAnnualMortality(0, 1950)).toBeGreaterThan(baseAnnualMortality(0, 2005));
  });

  it('raises the school leaving age in 1973', () => {
    expect(schoolLeavingAge(1972)).toBe(15);
    expect(schoolLeavingAge(1973)).toBe(16);
  });

  it('karma is slow: nothing resurfaces before the minimum delay', () => {
    expect(timeFactor(0.1, 1)).toBe(0);
    expect(timeFactor(minDelayYears(8) - 0.01, 8)).toBe(0);
    expect(timeFactor(minDelayYears(8) * 2, 8)).toBeCloseTo(1);
  });
});

describe('engine text', () => {
  it('every grammar rule named in engine code exists in content', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) files.push(p);
      }
    };
    for (const d of ['src/engine', 'src/systems', 'src/npc', 'src/world']) walk(d); // (src/writing only has syntax examples)
    const used = new Set<string>();
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\{\{@([a-z0-9_]+)\}\}/g)) used.add(m[1]!);
    const missing = [...used].filter((r) => !content.grammarRules.has(r));
    expect(missing).toEqual([]);
  });
});

describe('played shifts', () => {
  function employedGame(): Game {
    const g = Game.start(createLifeState('shift', { year: 1955 }, content), content);
    // Play (always taking a job when offered) until employed.
    for (let i = 0; i < 5000 && !g.state.player.job && !g.state.ended; i++) {
      while (g.currentCard) {
        const c = g.currentCard;
        if (c.choices.length && !c.outcome) g.choose((c.choices.find((x) => x.id.startsWith('job:')) ?? c.choices.find((x) => !x.disabled) ?? c.choices[0]!).id);
        g.acknowledge();
      }
      if (!g.state.player.job) g.advance('step');
    }
    expect(g.state.player.job).toBeDefined();
    return g;
  }

  const resultFor = (sessionId: string, archetype: string, score: number, completed = true) => ({
    sessionId,
    archetype,
    score,
    grade: gradeForScore(score),
    completed,
    autoResolved: false,
    durationMs: 60000,
    attributeGains: {},
    masteryGain: 0.5,
    metrics: {},
    incidents: [],
  });

  it('hands out a valid input and a dedicated RNG, then counts the played score', () => {
    const g = employedGame();
    const shift = g.beginShift()!;
    expect(MinigameInputSchema.parse(shift.input)).toBeTruthy();
    expect(Object.keys(shift.input.attributes).every((a) => !['integrity', 'paranoia'].includes(a))).toBe(true);
    const before = g.state.player.job!.mastery;
    g.recordShift(resultFor(shift.input.sessionId, shift.input.archetype, 0.95));
    expect(g.state.player.job!.playedShifts).toHaveLength(1);
    // Next monthly tick consumes it (a played 0.95 beats any auto-resolve, capped at 0.7).
    const perfBefore = g.state.player.job!.performance;
    for (let i = 0; i < 10 && (g.state.player.job?.playedShifts?.length ?? 0) > 0; i++) {
      while (g.currentCard) {
        const c = g.currentCard;
        if (c.choices.length && !c.outcome) g.choose((c.choices.find((x) => !x.disabled) ?? c.choices[0]!).id);
        g.acknowledge();
      }
      g.advance('step');
    }
    if (g.state.player.job) {
      expect(g.state.player.job.mastery).toBeGreaterThan(before);
      expect(g.state.player.job.performance).toBeGreaterThan(perfBefore);
    }
  });

  it('rejects results for the wrong session, archetype or auto-resolve', () => {
    const g = employedGame();
    const shift = g.beginShift()!;
    expect(() => g.recordShift(resultFor('nope', shift.input.archetype, 0.5))).toThrow();
    expect(() => g.recordShift({ ...resultFor(shift.input.sessionId, shift.input.archetype, 0.5), autoResolved: true })).toThrow();
    expect(() => g.recordShift({ ...resultFor(shift.input.sessionId, shift.input.archetype, 0.5), grade: 'excellent' })).toThrow();
    g.cancelShift();
    expect(() => g.recordShift(resultFor(shift.input.sessionId, shift.input.archetype, 0.5))).toThrow();
  });

  it('playing a shift does not change any other gameplay roll', () => {
    const a = employedGame();
    const b = employedGame();
    const shift = b.beginShift()!;
    for (let i = 0; i < 50; i++) shift.rng.next(); // the module uses its own stream
    b.cancelShift();
    a.advance('year');
    b.advance('year');
    expect(b.save()).toBe(a.save());
  });
});
