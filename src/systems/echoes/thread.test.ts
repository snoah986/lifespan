import { describe, expect, it } from 'vitest';
import { Game } from '../../engine/game';
import { log } from '../../engine/events';
import { deserialiseState, serialiseState } from '../../engine/state';
import { recordCrimeCase, setCaseStatus } from '../../engine/justiceLedger';
import { snapshotAncestor } from '../../engine/ancestry';
import { createLifeState } from '../../engine/creation';
import { loadContentDir } from '../../content/loader';
import { fileIncident } from '../investigation';
import { resolveTrialSession } from '../../paths/paths';
import { hasThread, lastConviction, longestThreads, threadFor, threaded } from './thread';

const content = loadContentDir('content');

function life(): Game {
  const game = Game.start(createLifeState('thread', { year: 1960, city: 'london' }, content), content);
  game.state.day += 30 * 366;
  game.state.queue = [];
  return game;
}
const wait = (g: Game, days: number) => { g.state.day += days; };

/** A crime, a charge and a trial, each on its own day. */
function convicted() {
  const g = life();
  const me = g.state.player.id;
  threaded(g.sim, () => {
    recordCrimeCase(g.sim, { crimeType: 'burglary', perpetratorIds: [me], forensicClues: ['fingerprints'] });
    fileIncident(g.sim, { kind: 'theft', place: { where: 'london', country: 'UK' }, offenderIds: [me], severity: 3, summary: 'A house in Hackney was burgled.', evidence: [{ kind: 'forensic', strength: 90, heldBy: 'police', note: 'A thumbprint on the window' }] });
    log(g.sim, { kind: 'system', title: 'A house in Hackney', text: 'It comes off.', significance: 3, eventId: 'path_crime' });
  });
  const ids = g.state.log.at(-1)!.threads!;
  wait(g, 200);
  setCaseStatus(g.sim, ids[0]!, 'charged');
  log(g.sim, { kind: 'system', title: 'Charged: burglary', text: 'A knock at six.', significance: 4, eventId: 'path_arrest', threads: ids });
  wait(g, 90);
  resolveTrialSession(g.sim, { verdict: 'convicted', sentenceMultiplier: 1 });
  return { g, ids };
}

describe('the thread', () => {
  it('ties what a decision wrote to what it put on file', () => {
    const { ids } = convicted();
    expect(ids).toHaveLength(2);
  });

  it('writes the verdict into the life story, tied to the crime', () => {
    const { g, ids } = convicted();
    const verdict = g.state.log.find((l) => l.eventId === 'path_verdict')!;
    expect(verdict.title).toMatch(/^Convicted of /);
    expect(verdict.threads!.slice().sort()).toEqual(ids.slice().sort());
    expect(lastConviction(g.sim)).toEqual(verdict.threads);
  });

  it('reads the chain back in order, both ways', () => {
    const { g } = convicted();
    const verdict = g.state.log.find((l) => l.eventId === 'path_verdict')!;
    const back = threadFor(g.state, verdict).before;
    expect(back.map((x) => x.title)).toEqual(['A house in Hackney', 'Charged: burglary', 'What they had']);
    expect(back.at(-1)!.text).toContain('thumbprint');
    const crime = g.state.log.find((l) => l.title === 'A house in Hackney')!;
    expect(threadFor(g.state, crime).after.map((x) => x.title)).toContain(verdict.title);
  });

  it('does not tell the living what the police hold before they are charged', () => {
    const g = life();
    const inc = fileIncident(g.sim, { kind: 'theft', place: { where: 'london', country: 'UK' }, offenderIds: [g.state.player.id], severity: 2, summary: 'A van was emptied.', evidence: [{ kind: 'witness', strength: 40, heldBy: 'police', note: 'A neighbour at a window.' }] });
    wait(g, 400);
    log(g.sim, { kind: 'milestone', title: 'A quiet year', text: 'Nothing said.', significance: 3, threads: [inc.id] });
    const entry = g.state.log.at(-1)!;
    expect(JSON.stringify(threadFor(g.state, entry))).not.toContain('neighbour');
    expect(threadFor(g.state, entry, true).before.find((x) => x.kind === 'hidden')?.text).toContain('neighbour');
  });

  it('says nothing about a moment with nothing behind it, or whose file is missing', () => {
    const g = life();
    log(g.sim, { kind: 'milestone', title: 'New job', text: 'A desk.', significance: 3, threads: ['inc_gone'] });
    expect(hasThread(threadFor(g.state, g.state.log.at(-1)!))).toBe(false);
  });

  it('closes the file they were tried on, so it cannot be charged twice', () => {
    const g = life();
    const me = g.state.player.id;
    const old = recordCrimeCase(g.sim, { crimeType: 'shoplift', perpetratorIds: [me] });
    const tried = recordCrimeCase(g.sim, { crimeType: 'burglary', perpetratorIds: [me], forensicClues: ['fingerprints', 'a coat'] });
    setCaseStatus(g.sim, tried.caseId, 'charged');
    resolveTrialSession(g.sim, { verdict: 'convicted', sentenceMultiplier: 1 });
    expect(tried.status).toBe('convicted');
    expect(old.status).toBe('unsolved');
    expect(g.state.log.at(-1)!.title).toBe('Convicted of burglary');
  });

  it('survives a save, and passes to the next generation', () => {
    const { g, ids } = convicted();
    const back = deserialiseState(serialiseState(g.state));
    expect(longestThreads(back)[0]!.thread.before.length).toBeGreaterThan(1);
    const record = snapshotAncestor(back);
    back.ancestors = [record];
    back.log = [{ day: back.day + 900, age: 30, kind: 'milestone', title: 'A letter about your father', text: 'It is old.', significance: 4, threads: [ids[1]!] }];
    back.player.id = 'heir';
    const steps = threadFor(back, back.log[0]!).before;
    expect(steps.some((x) => x.kind === 'family' && x.title.includes('Hackney'))).toBe(true);
  });
});
