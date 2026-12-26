/** Beef, rideouts, county lines and the small cards (docs/HAPPINESS_REDESIGN.md, streets). */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir, type LoadedContent } from '../content/loader';
import type { Crew } from '../contracts/crime';
import { dayFromYmd } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { serialiseState, type Card } from '../engine/state';
import type { City } from '../world/historyTypes';
import { activeMembers, isYoungStyle, liveCrews, stirBeef } from '../world/crews';
import { currentTie, ensureStreets } from '../world/streets';
import { beefActions, beefLines, resolveBeef, tickBeef } from './beef';
import { joinCrew } from './belonging';
import { lineActions, linePage, lineWords, resolveLine, tickLines } from './countyLines';
import { paths } from './paths';
import { momentCount, resolveMoment, tickMoments } from './streetMoments';
import { streetView } from './streetView';

let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });

function member(seed: string, age: number, year = 2017, city: City = 'london'): { g: Game; crew: Crew; them: Crew } {
  for (let i = 0; i < 25; i++) {
    const g = Game.start(createLifeState(`${seed}-${i}`, { year: year - age, city }, content), content);
    const s = g.state;
    s.day = dayFromYmd(year, 6, 1);
    s.player.birthDay = s.day - Math.round(age * 365.25) - 10;
    s.queue = [];
    ensureStreets(g.sim);
    s.queue = [];
    const crews = liveCrews(g.sim).filter((c) => activeMembers(c).length >= 4);
    const crew = crews.find(isYoungStyle) ?? crews[0];
    const them = crews.find((c) => c !== crew);
    if (!crew || !them) continue;
    s.player.neighbourhood = content.turfCells.find((p) => p.city === s.city)!.cells.find((c) => c.id === crew.homeCellIds[0])!.district;
    joinCrew(g.sim, crew, 'built_ties');
    crew.beefs = [];
    stirBeef(g.sim, crew, them, 80);
    s.queue = [];
    return { g, crew, them };
  }
  throw new Error('no crews');
}
/** Months go by until a card of this kind comes up. */
function until(g: Game, tick: () => Card | undefined, id: RegExp, months = 900): Card | undefined {
  for (let i = 0; i < months; i++) {
    g.state.day += 31; g.state.player.birthDay += 31;
    g.state.streets!.last = {};
    const c = tick();
    if (c && id.test(c.eventId)) return c;
  }
  return undefined;
}
const exits = (c: Card) => c.choices.filter((x) => x.id.startsWith('exit:') && !x.disabled);

describe('rideouts', () => {
  it('a child who is sent always has a way out of the car, and out altogether', () => {
    const { g } = member('ride-young', 15);
    const c = until(g, () => tickBeef(g.sim, g.state.streets!), /^path_ride$/)!;
    expect(c).toBeDefined();
    expect(c.choices.map((x) => x.id)).toEqual(expect.arrayContaining(['in', 'no', 'ring']));
    expect(exits(c).length).toBeGreaterThan(0);
    expect(resolveBeef(g.sim, c, exits(c)[0]!.id)).toBeTruthy();
    expect(currentTie(g.state.streets)).toBeUndefined();
  });
  it('nobody under eighteen can send one', () => {
    const young = member('ride-plan-a', 16).g;
    const old = member('ride-plan-b', 24).g;
    currentTie(young.state.streets)!.rank = 2;
    currentTie(old.state.streets)!.rank = 2;
    const plan = beefActions().find((a) => a.id === 'beef_ride')!;
    expect(plan.show(young.sim)).toBe(false);
    expect(plan.show(old.sim)).toBe(true);
  });
  it('ends every way it can, and a person hurt has a name, a mother and a case', () => {
    const { g } = member('ride-many', 24);
    currentTie(g.state.streets)!.rank = 2;
    const before = Object.keys(g.state.npcs).length;
    const texts = new Set<string>();
    for (let i = 0; i < 60 && !g.state.streets!.fatal; i++) {
      g.state.day += 90; g.state.player.birthDay += 90;
      g.state.streets!.last = {};
      const [c] = beefActions().find((a) => a.id === 'beef_ride')!.run(g.sim);
      texts.add(resolveBeef(g.sim, c!, 'send')!);
    }
    expect(texts.size).toBeGreaterThan(5);
    const hurt = g.state.log.filter((l) => l.eventId === 'street_ride_hurt');
    expect(hurt.length).toBeGreaterThan(0);
    expect(Object.keys(g.state.npcs).length).toBeGreaterThan(before);
    const mother = g.state.npcs[hurt[0]!.npcIds![1]!]!;
    expect(mother.grudge).toBeGreaterThanOrEqual(11);
    expect((g.state.justiceLedger ?? []).some((x) => x.crimeType === 'joint_enterprise' && x.perpetratorIds.includes(g.state.player.id))).toBe(true);
    for (const t of texts) expect(t).not.toMatch(/undefined|\{\{|\bblood\b/);
    expect(beefLines(g.sim)[0]!.score).toMatch(/mothers/);
    expect(streetView(g.sim).beef.length).toBeGreaterThan(0);
  });
  it('somebody can say no, and it matters', () => {
    const { g, crew, them } = member('owed', 22);
    g.state.streets!.owed = { crewId: them.id, npcId: activeMembers(crew)[0]!.npcId, day: g.state.day, died: false };
    const heat = crew.beefs.find((b) => b.crewId === them.id)!.heat;
    const c = { eventId: 'path_beef_owed' } as Card;
    expect(resolveBeef(g.sim, c, 'hold')).toMatch(/You say no/);
    expect(crew.beefs.find((b) => b.crewId === them.id)!.heat).toBeLessThan(heat);
    expect(g.state.streets!.owed).toBeUndefined();
  });
});

describe('county lines', () => {
  it('exists in three countries under three names, and not before its years', () => {
    expect(lineWords(member('w-ldn', 20, 2017).g.sim)!.name).toBe('a county line');
    expect(lineWords(member('w-old', 20, 1975).g.sim)).toBeUndefined();
    expect(lineWords(member('w-nyc', 20, 1994, 'new_york').g.sim)!.name).toMatch(/upstate/);
    expect(lineWords(member('w-ber', 20, 2005, 'berlin').g.sim)!.name).toMatch(/Brandenburg/);
  });
  it('every card a child gets offers a way out, whatever else has happened', () => {
    const { g } = member('line-kid', 14);
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      g.state.player.birthDay = g.state.day - 14 * 366;
      const c = until(g, () => { g.state.player.birthDay = g.state.day - 14 * 366; return tickLines(g.sim, g.state.streets!); }, /^path_line_/, 60);
      if (!c) break;
      seen.add(c.eventId);
      expect(exits(c).length).toBeGreaterThan(0);
      g.state.streets!.line ??= { trips: 0, mine: [], opened: 0 };
      g.state.streets!.line.trips++;
    }
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });
  it('a child cannot run one, an adult can, and can stop the same day', () => {
    const kid = member('line-own-a', 16).g;
    const g = member('line-own-b', 23).g;
    for (const x of [kid, g]) { paths(x.sim).crime.active = true; paths(x.sim).crime.rank = 3; }
    const act = (id: string) => lineActions().find((a) => a.id === id)!;
    expect(lineActions().every((a) => !a.show(kid.sim))).toBe(true);
    expect(act('line_open').show(g.sim)).toBe(true);
    const [c] = act('line_open').run(g.sim);
    const text = resolveLine(g.sim, c!, 'taken');
    expect(text).toMatch(/The flat is/);
    const line = g.state.streets!.line!.mine[0]!;
    expect(g.state.npcs[line.holderId!]).toBeDefined();
    expect(linePage(g.sim)[0]).toMatch(/not offered/);
    act('line_home').run(g.sim);
    expect(g.state.streets!.line!.mine[0]!.hands).toBe('grown');
    act('line_close').run(g.sim);
    expect(g.state.streets!.line!.mine).toHaveLength(0);
    expect(act('line_close').show(g.sim)).toBe(false);
  });
  it('pays, draws attention, and is raided in the end', () => {
    const { g } = member('line-raid', 25);
    paths(g.sim).crime.active = true; paths(g.sim).crime.rank = 3;
    const [c] = lineActions().find((a) => a.id === 'line_open')!.run(g.sim);
    resolveLine(g.sim, c!, 'kids');
    const raid = until(g, () => tickLines(g.sim, g.state.streets!), /^path_line_raid$/, 200)!;
    expect(raid.body).toMatch(/slavery/);
    expect(paths(g.sim).crime.stash!.units).toBeGreaterThan(0n);
    expect(g.state.justiceLedger!.some((x) => x.crimeType === 'supply_line')).toBe(true);
  });
});

describe('small cards', () => {
  it('has more than twenty, and every answer to every one reads properly in all three cities', () => {
    expect(momentCount).toBeGreaterThanOrEqual(20);
    const seen = new Set<string>();
    for (const [city, age, inside] of [['london', 15, false], ['new_york', 22, false], ['berlin', 30, false], ['london', 24, true]] as const) {
      const { g } = member(`moment-${city}-${age}`, age, 2016, city);
      if (inside) g.state.player.paths.crime.busy = 'prison';
      const day = g.state.day; const born = g.state.player.birthDay;
      for (let i = 0; i < 500; i++) {
        g.state.day = day + i; g.state.player.birthDay = born + i;
        g.state.streets!.last = {};
        const c = tickMoments(g.sim, g.state.streets!);
        if (!c || seen.has(`${city}${c.eventId}`)) continue;
        seen.add(`${city}${c.eventId}`);
        expect(`${c.title} ${c.body}`).not.toMatch(/\{|\}|undefined/);
        for (const a of c.choices.filter((x) => !x.id.startsWith('exit:'))) {
          const t = resolveMoment(g.sim, c, a.id);
          expect(t).toBeTruthy();
          expect(`${a.label} ${a.hint} ${t}`).not.toMatch(/\{|\}|undefined/);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(15);
  });
});

it('the same life twice is the same life', () => {
  const run = () => { const { g } = member('same', 17); for (let i = 0; i < 40; i++) { g.state.day += 31; tickBeef(g.sim, g.state.streets!); tickLines(g.sim, g.state.streets!); tickMoments(g.sim, g.state.streets!); } return serialiseState(g.state); };
  expect(run()).toBe(run());
});
