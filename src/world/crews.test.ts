import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { dayFromYmd } from '../engine/calendar';
import type { City } from './historyTypes';
import { activeMembers, cellsOf, crewsNear, eraAt, faceOf, groundOf, isYoungStyle, ladderOf, liveCrews, meetPerson, stirBeef } from './crews';
import { tickStreets } from './streets';

const content = loadContentDir('content');
const CITIES: City[] = ['london', 'new_york', 'berlin'];

function city(seed: string, name: City, from: number): Game {
  const g = Game.start(createLifeState(seed, { year: from, city: name }, content), content);
  tickStreets(g.sim, 1);
  return g;
}
function run(g: Game, from: number, to: number): void {
  for (let y = from; y <= to; y++) {
    g.state.day = dayFromYmd(y, 6, 1);
    tickStreets(g.sim, 365);
  }
}

describe('crews (A-CR-03)', () => {
  it('has eras for every year, real neighbouring cells and a name rule for each', () => {
    for (const c of CITIES) {
      for (let y = 1945; y <= 2060; y += 5) expect(eraAt(content, c, y)).toBeDefined();
      const ids = new Set(cellsOf(content, c).map((x) => x.id));
      for (const cell of cellsOf(content, c)) {
        expect(cell.neighbours.length).toBeGreaterThan(0);
        for (const n of cell.neighbours) expect(ids.has(n), `${cell.id} → ${n}`).toBe(true);
      }
      for (const e of content.crimeEras.find((p) => p.city === c)!.eras) expect(content.grammarRules.has(e.crewNameRule)).toBe(true);
    }
  });

  it('gives every city crews in the 2010s, made of named people on real ground', () => {
    for (const c of CITIES) for (const seed of ['a', 'b']) {
      const g = city(`crews-${seed}`, c, 1995);
      run(g, 1996, 2018);
      const live = liveCrews(g.sim);
      expect(live.length, c).toBeGreaterThanOrEqual(2);
      expect(live.length, c).toBeLessThanOrEqual(18);
      const held = new Map<string, string>();
      for (const crew of live) {
        expect(crew.name).not.toMatch(/…|\{\{/);
        expect(groundOf(g.sim, crew).length).toBeGreaterThan(1);
        for (const m of crew.members) {
          expect(faceOf(g.sim, m.npcId)!.firstName.length).toBeGreaterThan(0);
          expect(m.rank).toBeLessThan(ladderOf(content, crew).length);
        }
        for (const id of crew.homeCellIds) {
          expect(held.has(id), `${id} held twice`).toBe(false);
          held.set(id, crew.id);
        }
      }
      expect(new Set(g.state.crimeWorld!.crews.map((x) => x.name)).size).toBe(g.state.crimeWorld!.crews.length);
    }
  });

  it('forms, moves on, loses people and folds; nobody is ever deleted', () => {
    const g = city('crews-long', 'london', 1950);
    let people = 0;
    for (let y = 1951; y <= 2060; y++) {
      run(g, y, y);
      const now = Object.keys(g.state.streets!.people).length;
      expect(now).toBeGreaterThanOrEqual(people);
      people = now;
    }
    const all = g.state.crimeWorld!.crews;
    expect(all.some((c) => c.foldedDay !== undefined)).toBe(true);
    expect(all.some((c) => c.style === 'firm')).toBe(true);
    expect(all.some(isYoungStyle)).toBe(true);
    const fates = new Set(all.flatMap((c) => c.members.map((m) => m.status)));
    for (const f of ['active', 'jailed', 'left', 'dead']) expect(fates.has(f as never), f).toBe(true);
    for (const c of all) if (c.foldedDay !== undefined) expect(g.state.crimeWorld!.cells.some((x) => x.ownerCrewId === c.id)).toBe(false);
  });

  it('is the same city for the same seed, and runs the same after a save', () => {
    const a = city('crews-same', 'berlin', 2000);
    const b = city('crews-same', 'berlin', 2000);
    run(a, 2001, 2010);
    run(b, 2001, 2010);
    expect(a.state.crimeWorld).toEqual(b.state.crimeWorld);
    const c = Game.load(a.save(), content);
    run(a, 2011, 2020);
    run(c, 2011, 2020);
    expect(c.state.crimeWorld).toEqual(a.state.crimeWorld);
    expect(c.state.streets).toEqual(a.state.streets);
  });

  it('turns a member into an ordinary person when the player meets them', () => {
    const g = city('crews-meet', 'new_york', 1995);
    const crew = liveCrews(g.sim)[0]!;
    const m = activeMembers(crew)[0]!;
    const face = faceOf(g.sim, m.npcId)!;
    const before = Object.keys(g.state.npcs).length;
    const npc = meetPerson(g.sim, m.npcId);
    expect([npc.firstName, npc.surname, npc.birthDay]).toEqual([face.firstName, face.surname, face.birthDay]);
    expect(m.npcId).toBe(npc.id);
    expect(Object.keys(g.state.npcs).length).toBe(before + 1);
    expect(meetPerson(g.sim, npc.id)).toBe(npc);
  });

  it('keeps a quarrel on both sides', () => {
    const g = city('crews-beef', 'new_york', 1995);
    const [a, b] = liveCrews(g.sim);
    stirBeef(g.sim, a!, b!, 40, 'inc_1');
    expect(a!.beefs.find((x) => x.crewId === b!.id)!.incidentIds).toContain('inc_1');
    expect(b!.beefs.find((x) => x.crewId === a!.id)!.heat).toBeGreaterThanOrEqual(40);
    expect(crewsNear(g.sim, 'Kensington')).toEqual([]);
  });
});
