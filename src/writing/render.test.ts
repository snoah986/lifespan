import { describe, expect, it } from 'vitest';
import { dayFromIso } from '../engine/calendar';
import { evalCondition } from '../engine/conditions';
import { lsd } from '../engine/money';
import { createRng } from '../engine/rng';
import { RepetitionMemory, render, renderTemplate, type TextContext } from './render';
import type { GrammarVariant } from './types';

function ctx(overrides: Partial<TextContext> = {}, data: Record<string, unknown> = {}): TextContext {
  const base: Record<string, unknown> = {
    'player.firstName': 'James',
    'player.age': 34,
    'role.mother': { pronouns: 'she', fullName: 'Doris Hart', firstName: 'Doris' },
    'role.mother.firstName': 'Doris',
    'player.savings': lsd(3, 2, 6),
    date: dayFromIso('1969-07-20'),
    ...data,
  };
  return {
    region: 'uk',
    date: dayFromIso('1958-01-01'),
    rng: createRng('t', 'text'),
    resolve: (p) => base[p],
    hasFlag: (f) => f === 'brave',
    rules: new Map(),
    ...overrides,
  };
}

describe('renderTemplate', () => {
  it('fills data, filters, region and alternatives', () => {
    const c = ctx();
    expect(render('{{player.firstName:possessive}} coat', c)).toBe("James' coat");
    expect(render('{{role.mother:he}} told {{role.mother:him}} about {{role.mother:his}} day', c)).toBe('she told her about her day');
    expect(render('the {{uk:pavement|us:sidewalk}}', c)).toBe('the pavement');
    expect(render('the {{uk:pavement|us:sidewalk}}', ctx({ region: 'us' }))).toBe('the sidewalk');
    expect(['walked', 'ran']).toContain(render('{{walked|ran}}', c));
    expect(render('{{player.age:ordinal}} birthday', c)).toBe('34th birthday');
    expect(render('{{date:date}}', c)).toBe('20 July 1969');
    expect(render('{{date:date}}', ctx({ region: 'us' }))).toBe('July 20, 1969');
  });

  it('formats money in the era of the scene', () => {
    expect(render('You have {{player.savings}}.', ctx())).toBe('You have £3 2s 6d.');
    expect(render('You have {{player.savings}}.', ctx({ date: dayFromIso('1990-01-01') }))).toBe('You have £3.12.');
  });

  it('expands grammar rules with conditions, years and region', () => {
    const rules = new Map<string, GrammarVariant[]>([
      ['weather', [{ text: 'Smog.', weight: 1, years: { to: 1960 } }, { text: 'Rain.', weight: 1, years: { from: 1961 } }]],
      ['brave_line', [{ text: 'You step forward.', weight: 1, when: { flag: 'brave' } }, { text: 'You hang back.', weight: 1, when: { notFlag: 'brave' } }]],
      ['nested', ['{{@weather}} {{@brave_line}}']],
    ]);
    expect(render('{{@nested}}', ctx({ rules }))).toBe('Smog. You step forward.');
    expect(render('{{@weather}}', ctx({ rules, date: dayFromIso('1980-01-01') }))).toBe('Rain.');
  });

  it('reports missing data and rules without crashing', () => {
    const r = renderTemplate('Hello {{player.surname}} {{@nope}}.', ctx());
    expect(r.missing).toEqual(['player.surname', '@nope']);
    expect(r.text).toBe('Hello ….');
  });

  it('is deterministic and avoids repeating the last variant', () => {
    const rules = new Map<string, GrammarVariant[]>([['line', ['A', 'B', 'C', 'D']]]);
    const a = Array.from({ length: 20 }, ((c) => () => render('{{@line}}', c))(ctx({ rules, rng: createRng('s', 'text'), memory: new RepetitionMemory() })));
    const b = Array.from({ length: 20 }, ((c) => () => render('{{@line}}', c))(ctx({ rules, rng: createRng('s', 'text'), memory: new RepetitionMemory() })));
    expect(a).toEqual(b);
    const repeats = a.filter((x, i) => i > 0 && x === a[i - 1]).length;
    expect(repeats).toBeLessThanOrEqual(2);
  });
});

describe('evalCondition', () => {
  const scope = { resolve: (p: string) => ({ 'player.age': 15, 'player.job': 'factory_worker' })[p], hasFlag: (f: string) => f === 'x' };
  it('evaluates every form', () => {
    expect(evalCondition({ path: 'player.age', op: '>=', value: 13 }, scope)).toBe(true);
    expect(evalCondition({ path: 'player.job', op: 'in', value: ['factory_worker', 'clerk'] }, scope)).toBe(true);
    expect(evalCondition({ all: [{ flag: 'x' }, { not: { notFlag: 'x' } }] }, scope)).toBe(true);
    expect(evalCondition({ any: [{ flag: 'y' }, { path: 'player.age', op: '<', value: 10 }] }, scope)).toBe(false);
    expect(evalCondition({ path: 'player.missing', op: '==', value: 1 }, scope)).toBe(false);
    expect(evalCondition(undefined, scope)).toBe(true);
  });
});
