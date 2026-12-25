import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromYmd } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game, hashPolicy, playToEnd } from '../engine/game';
import { openCases, recordCrimeCase } from '../engine/justiceLedger';
import { serialiseState } from '../engine/state';
import type { SocialClass } from '../data/london';
import type { City } from '../world/historyTypes';
import { acquittalOdds, canCharge, evidenceAgainst, lawfulSentence, triedAsYouth, youthCourt } from '../systems/localJustice';
import { activeMembers, crewsNear, faceOf, isYoungStyle, liveCrews, meetPerson } from '../world/crews';
import type { Crew } from '../contracts/crime';
import { currentTie, ensureStreets } from '../world/streets';
import { BELONGS_AT, belongingInputs, belongingScore, crewBlocker, joinCrew, resolveGroom, tickBelonging, waysOut } from './belonging';
import { joinPath } from './effects';
import { carrying, resolveRow, setCarrying } from './knife';
import { musicActions, resolvePull, sceneNow, tickMusic } from './musicExit';
import { arrest, paths, resolvePathChoice, runPathAction, tickPaths } from './paths';
import { climbBlocker, foundCrew, isOutsider } from './street';
import { streetView } from './streetView';
import { rivalName } from './crimeScale';

const content = loadContentDir('content');

function life(seed: string, o: { city?: City; year?: number; age?: number; area?: string; cls?: SocialClass } = {}): Game {
  const year = o.year ?? 2015;
  const age = o.age ?? 20;
  const g = Game.start(createLifeState(seed, { year: Math.max(1945, year - age), city: o.city ?? 'london' }, content), content);
  const s = g.state;
  s.day = dayFromYmd(year, 6, 1);
  s.player.birthDay = s.day - Math.round(age * 365.25) - 10;
  if (o.area) s.player.neighbourhood = o.area;
  if (o.cls) s.player.socialClass = o.cls;
  s.queue = [];
  ensureStreets(g.sim);
  s.queue = [];
  return g;
}
/** Put them on a street that a young crew holds, as if they had always lived there. */
function local(seed: string, o: Parameters<typeof life>[1] = {}): { g: Game; crew: Crew } {
  for (let i = 0; i < 20; i++) {
    const g = life(`${seed}-${i}`, o);
    const crew = liveCrews(g.sim).find((c) => isYoungStyle(c) && activeMembers(c).length >= 4);
    if (!crew) continue;
    const st = g.state.streets!;
    const cell = content.turfCells.find((p) => p.city === g.state.city)!.cells.find((c) => c.id === crew.homeCellIds[0])!;
    g.state.player.neighbourhood = cell.district;
    st.grewUp = [`${g.state.city}:${cell.district}`];
    st.lived = { [`${g.state.city}:${cell.district}`]: (o.age ?? 20) * 365 };
    return { g, crew };
  }
  throw new Error('no young crew found');
}

describe('belonging (A-CR-04)', () => {
  it('scores ties and nothing else: no input for race, class or looks', () => {
    const { g, crew } = local('inputs');
    expect(Object.keys(belongingInputs(g.sim, crew)).sort()).toEqual(['familyInCrew', 'friendsInCrew', 'grewUpInCell', 'grewUpNextDoor', 'prisonTimeTogether', 'sameSchool', 'testsPassed', 'vouchedBy', 'yearsLivedNearby']);
  });

  it('a Kensington stranger is refused by a Wood Green crew and has another way in', () => {
    const { g, crew } = local('ken', { age: 19 });
    g.state.player.neighbourhood = 'Kensington';
    g.state.player.socialClass = 'upper';
    g.state.streets!.grewUp = ['london:Kensington'];
    g.state.streets!.lived = { 'london:Kensington': 19 * 365 };
    const inputs = belongingInputs(g.sim, crew);
    expect(inputs.grewUpInCell).toBe(false);
    expect(belongingScore(inputs)).toBeLessThan(15);
    expect(crewBlocker(g.sim, crew)).toMatch(/Nobody there knows you/);
    expect(isOutsider(g.sim)).toBe(true);
    runPathAction(g.sim, 'crime_join');
    expect(paths(g.sim).crime.active).toBe(true);
    expect(g.state.streets!.route).toBe('outsider');
    expect(currentTie(g.state.streets)).toBeUndefined(); // no crew comes with it
    expect(g.state.npcs[g.state.streets!.linkId!]).toBeDefined(); // a named supplier does
  });

  it('a newcomer gets there with years, friends and somebody to vouch', () => {
    const { g, crew } = local('newcomer');
    const st = g.state.streets!;
    const here = `london:${g.state.player.neighbourhood}`;
    st.grewUp = [];
    st.lived = { [here]: 30 };
    const before = belongingScore(belongingInputs(g.sim, crew));
    expect(before).toBeLessThan(BELONGS_AT);
    st.lived[here] = 8 * 365;
    const settled = belongingScore(belongingInputs(g.sim, crew));
    expect(settled).toBeGreaterThan(before);
    for (const m of activeMembers(crew).slice(0, 3)) meetPerson(g.sim, m.npcId).relationship = 40;
    st.vouched[crew.id] = activeMembers(crew)[0]!.npcId;
    expect(belongingScore(belongingInputs(g.sim, crew))).toBeGreaterThanOrEqual(BELONGS_AT);
    expect(crewBlocker(g.sim, crew)).toBeUndefined();
  });

  it('writes grooming as exploitation, and every stage has a way out that works', () => {
    for (const stage of [1, 2, 3] as const) {
      const { g, crew } = local(`groom-${stage}`, { age: 13 });
      const st = g.state.streets!;
      const by = meetPerson(g.sim, activeMembers(crew).find((m) => faceOf(g.sim, m.npcId))!.npcId);
      st.grooming = { crewId: crew.id, byId: by.id, startedDay: g.state.day, stage, nextDay: g.state.day };
      expect(waysOut(g.sim).length).toBeGreaterThan(0);
      const card = tickBelonging(g.sim, st)!;
      expect(card.eventId).toBe(`path_groom_${stage}`);
      const exit = card.choices.find((c) => c.id.startsWith('exit:'))!;
      expect(exit, `stage ${stage}`).toBeDefined();
      expect(resolveGroom(g.sim, card, exit.id).length).toBeGreaterThan(20);
      expect(st.grooming).toBeUndefined();
      expect(currentTie(st)).toBeUndefined();
      expect(paths(g.sim).crime.active).toBe(false);
    }
  });

  it('a child already inside a crew can still leave it', () => {
    const { g, crew } = local('leave-child', { age: 15 });
    joinCrew(g.sim, crew, 'groomed');
    expect(paths(g.sim).crime.active).toBe(true);
    expect(g.pathActions().find((a) => a.id === 'street_way_out')?.available).toBe(true);
    runPathAction(g.sim, 'street_way_out');
    const card = g.state.queue.find((c) => c.choices.some((x) => x.id.startsWith('exit:'))) ?? undefined;
    if (card) resolvePathChoice(g.sim, card, card.choices.find((x) => x.id.startsWith('exit:'))!.id);
    expect(currentTie(g.state.streets)).toBeUndefined();
    expect(paths(g.sim).crime.active).toBe(false);
  });
});

describe('crime on the street layer (A-CR-05)', () => {
  it('goes from street to supply to organised only through people', () => {
    const g = life('climb', { age: 25 });
    joinPath(g.sim, 'crime');
    const c = paths(g.sim).crime;
    expect(climbBlocker(g.sim, 1)).toBeUndefined();
    expect(climbBlocker(g.sim, 2)).toMatch(/somebody above you/);
    expect(climbBlocker(g.sim, 4)).toMatch(/alone/);
    c.crew = [1, 2, 3].map((i) => ({ npcId: `x${i}`, role: 'driver' as const, loyalty: 60 }));
    expect(climbBlocker(g.sim, 4)).toBeUndefined();
  });

  it('names real crews as the rivals', () => {
    const { g, crew } = local('rivals');
    joinCrew(g.sim, crew, 'asked');
    tickPaths(g.sim);
    const rivals = Object.values(paths(g.sim).crime.crimeScale!.rivals ?? {});
    expect(rivals.length).toBeGreaterThan(0);
    for (const r of rivals) expect(liveCrews(g.sim).some((x) => x.id === r!.crewId && x.name === r!.name)).toBe(true);
    expect(rivals.some((r) => r!.crewId === crew.id)).toBe(false);
    expect(rivalName(paths(g.sim).crime, 'docks')).toBeTruthy();
  });

  it('an old save keeps its rank, people and stash, and its people become a crew on real ground', () => {
    const g = life('legacy', { age: 34 });
    joinPath(g.sim, 'crime');
    const c = paths(g.sim).crime;
    c.rank = 4; c.peakRank = 4; c.successes = 60;
    const ids = Object.values(g.state.npcs).slice(0, 3).map((n) => n.id);
    c.crew = ids.map((npcId) => ({ npcId, role: 'driver' as const, loyalty: 70 }));
    c.stash = { ...g.state.player.money, units: 480_000n };
    const old = JSON.parse(serialiseState(g.state)) as Record<string, unknown>;
    delete old.streets; delete old.crimeWorld;
    const loaded = Game.load(JSON.stringify(old), content);
    const now = paths(loaded.sim).crime;
    expect(now.rank).toBe(4);
    expect(now.crew!.map((m) => m.npcId)).toEqual(ids);
    expect(now.stash!.units).toBe(480_000n);
    const v = streetView(loaded.sim);
    expect(v.people.map((p) => p.id)).toEqual(expect.arrayContaining(ids));
    expect(v.crew?.name).toBeTruthy();
    expect(Game.load(loaded.save(), content).save()).toBe(loaded.save());
  });

  it('puts a name to your own people once there are enough of them', () => {
    const g = life('found', { age: 30 });
    joinPath(g.sim, 'crime');
    paths(g.sim).crime.crew = Object.values(g.state.npcs).slice(0, 3).map((n) => ({ npcId: n.id, role: 'driver' as const, loyalty: 70 }));
    const crew = foundCrew(g.sim, 'founded');
    if (!crew) { expect(crewsNear(g.sim, g.state.player.neighbourhood).length).toBeGreaterThan(0); return; } // no free ground here
    expect(liveCrews(g.sim)).toContain(crew);
    expect(currentTie(g.state.streets)!.crewId).toBe(crew.id);
  });
});

describe('knives (A-CR-06)', () => {
  const outcomes = (armed: boolean) => {
    let hurt = 0; let victims = 0; let cases = 0; const n = 300;
    for (let i = 0; i < n; i++) {
      const g = life('knife', { year: 2017, age: 17 });
      g.state.streets!.ticks = i;
      if (armed) setCarrying(g.sim, true);
      const health = g.state.player.health;
      resolveRow(g.sim, armed ? 'show' : 'walk');
      if (g.state.streets!.fatal || g.state.player.health < health - 15) hurt++;
      victims += g.state.streets!.knife?.victims.length ?? 0;
      cases += openCases(g.sim).length;
    }
    return { hurt: hurt / n, victims, cases };
  };

  it('costs more than it is worth: the ones who take it out are hurt far more often than the ones who walk away', () => {
    const with_ = outcomes(true);
    const without = outcomes(false);
    expect(with_.hurt).toBeGreaterThan(without.hurt * 3);
    expect(without.victims).toBe(0);
    expect(with_.victims).toBeGreaterThan(0);
    expect(with_.cases).toBeGreaterThan(0);
  });

  it('victims are people who stay in the world, and so are their mothers', () => {
    for (let i = 0; i < 200; i++) {
      const g = life('victim', { year: 2017, age: 17 });
      g.state.streets!.ticks = i;
      setCarrying(g.sim, true);
      const text = resolveRow(g.sim, 'show');
      const v = g.state.streets!.knife!.victims[0];
      if (!v) continue;
      const npc = g.state.npcs[v.npcId]!;
      expect(text).toContain(npc.firstName);
      const mother = Object.values(g.state.npcs).find((n) => n.surname === npc.surname && n.id !== npc.id && n.sex === 'female' && n.grudge > 0)!;
      expect(g.state.memory.some((m) => m.npcId === mother.id)).toBe(true);
      expect(canCharge(evidenceAgainst(g.sim))).toBe(true);
      const back = Game.load(g.save(), content);
      expect(back.state.npcs[v.npcId]!.firstName).toBe(npc.firstName);
      return;
    }
    throw new Error('nobody was hurt in 200 tries');
  });

  it('is a plain choice, on and off, and a second conviction meets the minimum term of the day', () => {
    const g = life('knife-law', { year: 2018, age: 20 });
    setCarrying(g.sim, true);
    expect(carrying(g.sim)).toBe(true);
    setCarrying(g.sim, false);
    expect(carrying(g.sim)).toBe(false);
    expect(lawfulSentence(g.sim, 1, 'knife_possession', false).months).toBe(1);
    g.state.streets!.knife!.convictions.push(g.state.day - 400);
    expect(lawfulSentence(g.sim, 1, 'knife_possession', false).months).toBe(6);
    const before = life('knife-law-old', { year: 2005, age: 20 });
    setCarrying(before.sim, false);
    before.state.streets!.knife = { ...(before.state.streets!.knife ?? { carrying: false, victims: [] }), convictions: [before.state.day - 400] };
    expect(lawfulSentence(before.sim, 1, 'knife_possession', false).months).toBe(1);
  });

  it('a player killed in the street dies, once, with that as the cause', () => {
    const g = life('fatal', { year: 2017, age: 17 });
    g.state.streets!.fatal = 'after a stabbing';
    g.step();
    expect(g.state.ended).toBe(true);
    expect(g.state.player.deathCause).toMatch(/stabbing/);
  });
});

describe('justice by country and era (A-CR-07)', () => {
  it('lets a hot suspect go when nobody can prove anything', () => {
    const g = life('hot', { age: 30 });
    joinPath(g.sim, 'crime');
    paths(g.sim).crime.heat = 95;
    const card = arrest(g.sim);
    expect(card.eventId).toBe('path_questioned');
    expect(g.state.player.flags).not.toContain('criminal_record');
    expect(paths(g.sim).crime.convictions ?? 0).toBe(0);
    expect(acquittalOdds(g.sim, evidenceAgainst(g.sim), 0, 0)).toBe(1);
  });

  it('charges when there is a case with something in it', () => {
    const g = life('case', { age: 30 });
    joinPath(g.sim, 'crime');
    paths(g.sim).crime.heat = 95;
    recordCrimeCase(g.sim, { crimeType: 'burglary', perpetratorIds: [g.state.player.id], forensicClues: ['trace evidence'] });
    expect(arrest(g.sim).eventId).toBe('path_arrest');
  });

  it('joint enterprise convicts more easily before Jogee (2016) than after', () => {
    const odds = (year: number) => {
      const g = life('jogee', { year, age: 22 });
      recordCrimeCase(g.sim, { crimeType: 'joint_enterprise', perpetratorIds: [g.state.player.id], forensicClues: ['trace evidence'], witnessIds: ['w1'] });
      return acquittalOdds(g.sim, evidenceAgainst(g.sim), 0, 0);
    };
    expect(odds(2012)).toBeLessThan(odds(2018));
  });

  it('knows who counts as young, where and when', () => {
    expect(triedAsYouth(life('y1', { year: 2010, age: 17 }).sim)).toBe(true);
    expect(triedAsYouth(life('y2', { city: 'new_york', year: 1985, age: 17 }).sim)).toBe(false);
    expect(triedAsYouth(life('y3', { city: 'new_york', year: 2021, age: 17 }).sim)).toBe(true);
    const de = life('y4', { city: 'berlin', year: 2015, age: 19 });
    de.state.player.job = undefined;
    expect(triedAsYouth(de.sim)).toBe(true);
    expect(triedAsYouth(life('y5', { year: 2015, age: 19 }).sim)).toBe(false);
    expect(youthCourt(life('c1', { year: 2010, age: 15 }).sim)).toBe('Youth Court');
    expect(youthCourt(life('c2', { year: 1970, age: 15 }).sim)).toMatch(/juvenile/i);
  });

  it('gives New York its drug laws and its racketeering act in their own years', () => {
    const boss = (year: number, city: City = 'new_york') => {
      const g = life(`ny-${year}`, { city, year, age: 40 });
      joinPath(g.sim, 'crime');
      paths(g.sim).crime.rank = 4;
      return g;
    };
    const drugs = (g: Game) => lawfulSentence(g.sim, 2, 'deal', false);
    expect(drugs(boss(1980)).months).toBeGreaterThan(drugs(boss(1965)).months);
    expect(lawfulSentence(boss(1985).sim, 2, 'burglary', false).notes.join(' ')).toMatch(/organisation/);
    expect(lawfulSentence(boss(1960).sim, 2, 'burglary', false).notes).toEqual([]);
    expect(lawfulSentence(boss(1985, 'london').sim, 2, 'burglary', false).notes).toEqual([]);
  });
});

describe('the music exit (A-CR-08)', () => {
  it('has a scene to join in every city in the 2010s and 2020s', () => {
    for (const city of ['london', 'new_york', 'berlin'] as const) for (const year of [2012, 2018, 2024]) {
      const scene = sceneNow(life(`scene-${city}-${year}`, { city, year }).sim)!;
      expect(scene.ladder.length).toBeGreaterThanOrEqual(4);
      expect(scene.gatekeepers.length).toBeGreaterThan(0);
    }
  });

  it('climbs by work and releases, reaches the fame page, is pulled back, and gets them out', () => {
    const { g, crew } = local('music', { age: 18 });
    joinCrew(g.sim, crew, 'asked');
    expect(g.takePathAction('music_start')).toBeTruthy();
    const drain = () => { for (let i = 0; i < 12 && g.state.queue.length; i++) { const c = g.state.queue[0]!; if (c.choices.length && !c.outcome) c.outcome = { choiceId: 'x', text: resolvePathChoice(g.sim, c, c.choices[0]!.id) }; g.state.queue.shift(); } };
    drain();
    const m = g.state.streets!.music!;
    const act = (id: string) => { const a = musicActions().find((x) => x.id === id)!; if (a.show?.(g.sim) !== false && !a.blocker?.(g.sim)) { g.state.queue.push(...a.run(g.sim)); drain(); } };
    for (let i = 0; i < 120 && m.rung < 2; i++) { g.state.day += 30; g.state.streets!.ticks!++; act('music_session'); act('music_release'); }
    expect(m.releases.length).toBeGreaterThan(1);
    expect(m.rung).toBeGreaterThanOrEqual(2);
    expect(paths(g.sim).fame.active).toBe(true);
    expect(paths(g.sim).fame.lane).toBe('music');
    if (!currentTie(g.state.streets)) joinCrew(g.sim, crew, 'asked');
    let pull;
    for (let i = 0; i < 200 && !pull; i++) { g.state.day += 30; g.state.streets!.ticks!++; const c = tickMusic(g.sim, g.state.streets!); if (c?.eventId === 'path_pull') pull = c; }
    expect(pull).toBeDefined();
    resolvePull(g.sim, 'out');
    expect(currentTie(g.state.streets)).toBeUndefined();
    expect(paths(g.sim).crime.active).toBe(false);
    expect(paths(g.sim).fame.active).toBe(true);
  });
});

describe('the street layer as a whole', () => {
  it('plays the same life twice from the same seed, and survives a save in the middle', () => {
    const run = (split: boolean) => {
      let g = Game.start(createLifeState('street-same', { year: 1996, city: 'london' }, content), content);
      const action = (x: Game) => (x.age > 14 && x.age < 30 ? x.pathActions().find((a) => a.available && ['street_ask_in', 'street_around', 'crime_join', 'crime_op_shoplift'].includes(a.id))?.id : undefined);
      if (split) { playToEnd(g, hashPolicy('s'), 300, action); g = Game.load(g.save(), content); }
      else playToEnd(g, hashPolicy('s'), 300, action);
      playToEnd(g, hashPolicy('s'), 300, action);
      return g.save();
    };
    expect(run(false)).toBe(run(false));
    // Every value the same; the order fields are written in may change across a load.
    expect(JSON.parse(run(true))).toEqual(JSON.parse(run(false)));
  });

  it('says nothing about crime to a life that has none', () => {
    const g = life('quiet', { age: 35 });
    const v = streetView(g.sim);
    expect(v.inLife).toBe(false);
    expect(v.people).toEqual([]);
    expect(v.against).toBeUndefined();
    expect(v.money).toBeUndefined();
    expect(v.where.length).toBeGreaterThan(0);
    expect(v.where.join(' ')).toContain(g.state.player.neighbourhood);
  });
});
