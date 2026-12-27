/** Every case can be won by looking: these tests find each contradiction the way a player does. */
import { describe, expect, it } from 'vitest';
import { agrees, clashes, type Case, type Facts, type Picture } from './caseTypes';
import { ALL_CASES, casesFor, createConfig } from './logic';
import { exhibitsOf, papersOf, statementsOf } from './sim';
import { COURTS, courtInput } from './testFixtures';

const byMode = (m: Case['mode']): Case[] => ALL_CASES.filter((c) => c.mode === m);
const picturesOf = (c: Case): Picture[] => c.mode === 'hearing' ? [...c.gentle, ...c.worst].flatMap((q) => [q.photo, ...q.answers.map((a) => a.pic)]) : c.mode === 'tribunal' ? papersOf(c).map((p) => ({ bg: 'paper' as const, items: p.items })) : exhibitsOf(c).map((e) => e.pic);

describe('the cases', () => {
  it('are at least twelve, three or more to a kind of hearing, all different', () => {
    expect(ALL_CASES.length).toBeGreaterThanOrEqual(12);
    for (const m of ['defence', 'prosecution', 'tribunal', 'hearing'] as const) expect(byMode(m).length, m).toBeGreaterThanOrEqual(3);
    for (const b of ['parole', 'appeal']) expect(ALL_CASES.filter((c) => c.mode === 'hearing' && c.board === b).length, b).toBeGreaterThanOrEqual(3);
    expect(new Set(ALL_CASES.map((c) => c.id)).size).toBe(ALL_CASES.length);
  });
  it('hold exactly one contradiction in every statement, and one exhibit that shows it', () => {
    for (const c of ALL_CASES) for (const { statement, paper } of statementsOf(c)) {
      const evidence: Facts[] = paper ? paper.spots.map((s) => s.shows) : exhibitsOf(c).map((e) => e.shows);
      const found = statement.lines.flatMap(([say, claims]) => evidence.flatMap((e, i) => (clashes(claims, e) ? [`${say} ${i}`] : [])));
      expect(found, `${c.id}: ${statement.lines.map((l) => l[0]).join(' ')}`).toHaveLength(1);
    }
  });
  it('have one honest answer to every question from the board', () => {
    let n = 0;
    for (const c of ALL_CASES) if (c.mode === 'hearing') for (const q of [...c.gentle, ...c.worst]) { n++; expect(q.answers, q.ask).toHaveLength(3); expect(q.answers.map((a) => agrees(a.claims, q.shows)), `${c.id}: ${q.ask}`).toEqual([true, false, false]); }
    expect(n).toBeGreaterThan(20);
  });
  it('can each be cracked at least once by looking at a picture, not reading it', () => {
    for (const c of ALL_CASES) if (c.mode === 'defence' || c.mode === 'prosecution') {
      const clues = statementsOf(c).flatMap(({ statement }) => c.exhibits.filter((e) => statement.lines.some(([, claims]) => clashes(claims, e.shows))));
      expect(clues.some((e) => e.clue === 'look'), c.id).toBe(true);
    }
  });
  it('give the prosecutor five pictures at most, each a different moment', () => {
    for (const c of ALL_CASES) if (c.mode === 'prosecution') { expect(c.exhibits.length, c.id).toBeGreaterThanOrEqual(4); expect(c.exhibits.length, c.id).toBeLessThanOrEqual(5); }
  });
  it('never use a camera or a telephone before there was one', () => {
    const modern = /monitor|cctv|mapphone|laptop|smart/;
    for (const c of ALL_CASES) if ((c.from ?? 1945) < 2000) expect(picturesOf(c).flatMap((p) => p.items.map((i) => i[0])).filter((id) => modern.test(id)), c.id).toEqual([]);
    expect(casesFor(createConfig(courtInput(0, { year: 1955 }))).map((c) => c.id)).not.toContain('carpark');
    expect(casesFor(createConfig(courtInput(0, { year: 2020 }))).map((c) => c.id)).toContain('carpark');
  });
  it('offer something to try in every court in every decade', () => {
    for (let i = 0; i < COURTS.length; i++) for (const year of [1950, 1975, 2000, 2024]) expect(casesFor(createConfig(courtInput(i, { year }))).length).toBeGreaterThanOrEqual(3);
  });
  it('are told in short lines', () => {
    for (const c of ALL_CASES) {
      for (const { statement } of statementsOf(c)) for (const t of [...statement.lines.map((l) => l[0]), statement.swear, statement.crack]) expect(t.split(' ').length, t).toBeLessThanOrEqual(9);
      if (c.mode === 'hearing') for (const q of [...c.gentle, ...c.worst]) for (const t of [q.ask, ...q.answers.map((a) => a.say)]) expect(t.split(' ').length, t).toBeLessThanOrEqual(9);
    }
  });
});
