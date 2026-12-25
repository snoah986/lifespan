import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { continueAsHeir } from '../../engine/heir';
import { log } from '../../engine/events';
import { createNpc, birthDayForAge } from '../../engine/sim';
import { deserialiseState, serialiseState } from '../../engine/state';
import type { IncidentDraft } from '../../contracts/incidents';
import { recordCrimeCase } from '../../engine/justiceLedger';
import { inPrison, resolveTrialSession } from '../../paths/paths';
import { fileIncident, investigateIncident } from '../investigation';
import { chargesWaiting, hearingDay } from '../localJustice';
import { candidates, coldLines, echoesMonthly, reopen, resolveEcho, sparksFor } from './coldCases';
import { tooLate } from './coldLaw';
import { threadFor } from './thread';

const content = loadContentDir('content');
type City = 'london' | 'new_york' | 'berlin';

function life(seed = 'cold', city: City = 'london', year = 1950, age = 30): Game {
  const g = Game.start(createLifeState(seed, { year, city }, content), content);
  g.state.queue = [];
  g.state.day += Math.round(age * 365.25);
  return g;
}
const person = (g: Game, age: number, job = 'driver') => createNpc(g.sim, g.sim.rng.npc, { birthDay: birthDayForAge(g.sim, g.sim.rng.npc, age), context: 'other', relationship: 0, occupation: job });
const COUNTRY = { london: 'UK', new_york: 'US', berlin: 'DE' } as const;
function crime(g: Game, over: Partial<IncidentDraft> & { offenderIds?: string[] } = {}) {
  return fileIncident(g.sim, {
    kind: 'robbery', place: { where: g.state.city, neighbourhood: 'Hackney', country: COUNTRY[g.state.city as City] }, offenderIds: [g.state.player.id], severity: 4,
    summary: 'A post office was robbed.', evidence: [{ kind: 'forensic', strength: 40, heldBy: 'police', note: 'A glove.' }], ...over,
  } as Parameters<typeof fileIncident>[1]);
}
const later = (g: Game, years: number) => { g.state.day += Math.round(years * 365.25); };

describe('what can come back', () => {
  it('needs a real incident, serious, unsettled, and years old', () => {
    const g = life();
    expect(candidates(g.sim)).toEqual([]);
    const x = crime(g);
    expect(candidates(g.sim)).toEqual([]);
    later(g, 9);
    expect(candidates(g.sim).map((c) => c.x.id)).toEqual([x.id]);
    x.status = 'closed';
    expect(candidates(g.sim)).toEqual([]);
  });

  it('keeps to the time limits of the place', () => {
    const at = (city: City) => { const g = life('limit', city); const x = crime(g); later(g, 12); return tooLate(g.sim, x); };
    expect(at('london')).toBe(false);
    expect(at('new_york')).toBe(true);
    expect(at('berlin')).toBe(false);
    const g = life('kill', 'new_york');
    const dead = person(g, 40);
    const x = crime(g, { kind: 'violence', severity: 5, victimIds: [dead.id] });
    dead.deathDay = g.state.day;
    later(g, 40);
    expect(tooLate(g.sim, x)).toBe(false);
  });

  it('gives science as a reason only once there is a database', () => {
    const g = life('dna', 'london', 1950, 20);
    const x = crime(g);
    later(g, 15);
    expect(sparksFor(g.sim, x).map((s) => s.spark)).not.toContain('science');
    later(g, 15);
    expect(sparksFor(g.sim, x).map((s) => s.spark)).toContain('science');
  });
});

/** Reopen, answer, and wait for whatever comes. */
function run(g: Game, choice: string) {
  const one = candidates(g.sim)[0]!;
  const spark = sparksFor(g.sim, one.x)[0]!;
  const card = reopen(g.sim, one, spark.spark, spark.sourceId);
  const told = resolveEcho(g.sim, card, choice);
  return { card, told, x: one.x };
}

describe('when it was you', () => {
  it('ends in a conviction when you confess, and the life story says why', () => {
    const g = life(); const x = crime(g); later(g, 20);
    const { told } = run(g, 'confess');
    expect(told.text).toContain('sentence');
    expect(x.status).toBe('closed');
    expect(inPrison(g.sim)).toBe(true);
    const verdict = g.state.log.find((l) => l.eventId === 'path_verdict')!;
    expect(threadFor(g.state, verdict).before.some((s) => s.kind === 'crime')).toBe(true);
    expect(coldLines(g.state)[0]!.open).toBe(false);
  });

  it('goes to trial or is dropped if you wait, and never both', () => {
    const ends = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const g = life(`wait${i}`); crime(g, { evidence: [{ kind: 'report', strength: i * 8, heldBy: 'police', note: 'A report.' }] }); later(g, 20);
      run(g, 'silent');
      let card;
      for (let m = 0; m < 12 && !card; m++) { g.state.day += 30; card = echoesMonthly(g.sim)[0]; }
      if (!card) { ends.add('dropped'); expect(coldLines(g.state)[0]!.text).toContain('Not enough'); continue; }
      resolveEcho(g.sim, card, 'fight');
      ends.add(inPrison(g.sim) ? 'convicted' : 'cleared');
      expect(coldLines(g.state)[0]!.open).toBe(false);
      expect(echoesMonthly(g.sim)).toEqual([]);
    }
    expect(ends.size).toBeGreaterThan(1);
  });

  it('lets you put it on somebody who was there, and they do not forget it', () => {
    const g = life(); const mate = person(g, 25); crime(g, { offenderIds: [g.state.player.id, mate.id] }); later(g, 20);
    const one = candidates(g.sim)[0]!;
    const card = reopen(g.sim, one, 'object');
    expect(card.choices.map((c) => c.id)).toContain('blame');
    resolveEcho(g.sim, card, 'blame');
    expect(mate.grudge).toBeGreaterThan(30);
    expect(g.state.memory.some((m) => m.npcId === mate.id)).toBe(true);
  });

  it('survives a save half way through', () => {
    const g = life(); crime(g); later(g, 20); run(g, 'silent');
    const back = deserialiseState(serialiseState(g.state));
    expect(coldLines(back)[0]!.open).toBe(true);
  });
});

describe('when it was done to you', () => {
  it('puts a real person in front of a real court', () => {
    const g = life(); const them = person(g, 25); crime(g, { offenderIds: [them.id], victimIds: [g.state.player.id], severity: 2 }); later(g, 12);
    const { card } = run(g, 'court');
    expect(card.title).toBe('They have a name for you');
    expect(g.state.courtCases?.some((c) => c.defendantIds.includes(them.id))).toBe(true);
    expect(inPrison(g.sim)).toBe(false);
  });
});

describe('when it was your parent', () => {
  function family() {
    const g = life('heir', 'london', 1950, 60);
    const hurt = person(g, 30);
    const x = crime(g, { victimIds: [hurt.id] });
    log(g.sim, { kind: 'milestone', title: 'The post office', text: 'It comes off.', significance: 4, threads: [x.id] });
    const child = createNpc(g.sim, g.sim.rng.npc, { birthDay: birthDayForAge(g.sim, g.sim.rng.npc, 25), relation: 'child', bond: 'family', context: 'family', relationship: 60 });
    g.state.ended = true;
    g.state.player.deathDay = g.state.day;
    const h = Game.start(continueAsHeir(g.state, child.id), content);
    h.state.queue = [];
    later(h, 10);
    return { h, hurt: h.state.npcs[hurt.id]! };
  }
  it('asks the child, and the answer reaches the person it was done to', () => {
    const { h, hurt } = family();
    hurt.grudge = 50;
    expect(candidates(h.sim)[0]!.who).toBe('elder');
    const { card, told, x } = run(h, 'truth');
    expect(card.title).toMatch(/^It is about /);
    expect(told.text.length).toBeGreaterThan(40);
    expect(hurt.grudge).toBeLessThan(50);
    expect(x.status).toBe('closed');
    const entry = h.state.log.at(-1)!;
    expect(threadFor(h.state, entry).before.some((s) => s.kind === 'family')).toBe(true);
  });
  it('may come out anyway if you say you know nothing', () => {
    const { h } = family();
    run(h, 'protect');
    later(h, 2);
    echoesMonthly(h.sim);
    expect(coldLines(h.state)[0]!.open).toBe(false);
  });
});

describe('how often', () => {
  it('never more than twice in a life, and years apart', () => {
    const g = life('often', 'london', 1945, 25);
    for (let i = 0; i < 30; i++) crime(g);
    const days: number[] = [];
    for (let m = 0; m < 12 * 60; m++) {
      g.state.day += 30;
      const card = echoesMonthly(g.sim)[0];
      if (!card) continue;
      if (card.eventId.startsWith('echo_you')) days.push(g.state.day);
      resolveEcho(g.sim, card, card.eventId.startsWith('echo_trial') ? 'fight' : 'silent');
      const crimeState = g.state.player.paths.crime; crimeState.busy = undefined; crimeState.prison = undefined;
    }
    expect(days.length).toBeLessThanOrEqual(2);
    if (days.length === 2) expect(days[1]! - days[0]!).toBeGreaterThan(9 * 365);
  });
});

describe('too late for a court', () => {
  it('in New York the papers can still have it, and nobody goes to prison', () => {
    for (const choice of ['speak', 'deny', 'mend']) {
      const g = life(`late-${choice}`, 'new_york'); const x = crime(g); later(g, 20);
      const { card, told } = run(g, choice);
      expect(card.title).toMatch(/^Somebody is asking/);
      expect(told.text.length).toBeGreaterThan(40);
      expect(inPrison(g.sim)).toBe(false);
      expect(x.status).toBe('closed');
      expect(coldLines(g.state)[0]!.text).toMatch(/^Too late/);
    }
  });
});

describe('charges', () => {
  it('are heard on their day, and one trial deals with the ordinary ones together', () => {
    const g = life('charges', 'london', 1970, 25);
    for (let i = 0; i < 3; i++) {
      const x = crime(g, { severity: 2, evidence: [{ kind: 'witness', strength: 60, heldBy: 'police', note: 'A clear look.' }] });
      recordCrimeCase(g.sim, { crimeType: 'mugging', perpetratorIds: [g.state.player.id], forensicClues: ['a coat'], witnessIds: ['w'] });
      investigateIncident(g.sim, x.id);
    }
    expect(chargesWaiting(g.sim).length).toBe(3);
    expect(hearingDay(g.sim)).toBe(false);
    g.state.day += 120;
    expect(hearingDay(g.sim)).toBe(true);
    resolveTrialSession(g.sim, { verdict: 'convicted', sentenceMultiplier: 1 });
    expect(chargesWaiting(g.sim)).toEqual([]);
    expect(g.state.justiceLedger!.filter((c) => c.status === 'charged')).toEqual([]);
    expect(hearingDay(g.sim)).toBe(false);
  });

  it('a trial does not forgive what nobody asked about', () => {
    const g = life('loose', 'london', 1970, 25);
    const old = crime(g, { evidence: [{ kind: 'forensic', strength: 10, heldBy: 'police', note: 'A thread.' }] });
    later(g, 2);
    recordCrimeCase(g.sim, { crimeType: 'deal', perpetratorIds: [g.state.player.id], forensicClues: ['a bag', 'a list'], witnessIds: ['w'] });
    resolveTrialSession(g.sim, { verdict: 'convicted', sentenceMultiplier: 1 });
    expect(old.status).toBe('closed');
    later(g, 10);
    expect(candidates(g.sim).map((c) => c.x.id)).toContain(old.id);
  });
});
