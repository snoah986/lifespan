import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { LawState } from '../engine/state';
import { startJob } from './career';
import { jobSceneOf } from './jobScene';

const content = loadContentDir('content');
const life = () => { const g = Game.start(createLifeState('scene', { year: 2015, city: 'london' }, content), content); g.state.player.birthDay = g.state.day - 40 * 366; g.state.player.education = { ...g.state.player.education, stage: 'finished', level: 3 }; return g; };

describe('the scene behind the pages', () => {
  it('is only there for a big job, and grows with it', () => {
    const g = life();
    expect(jobSceneOf(g.state)).toBeUndefined();
    startJob(g.sim, 'shop_assistant');
    expect(jobSceneOf(g.state)).toBeUndefined();
    startJob(g.sim, 'doctor');
    expect(jobSceneOf(g.state)).toEqual({ id: 'hospital', rank: 0 });
    g.state.player.job!.level = 2;
    expect(jobSceneOf(g.state)).toEqual({ id: 'hospital', rank: 2 });
    g.state.calling = { careerId: 'doctor', rung: 6, since: 0, name: 90, dirt: 0, settled: 0, seen: {} };
    expect(jobSceneOf(g.state)).toEqual({ id: 'hospital', rank: 4 });
  });

  it('seats a judge on the bench, puts politics before any other work, and goes dark in prison', () => {
    const g = life();
    const s = g.state;
    s.law = { active: true, rank: 1, firm: 'X', reputation: 50, ethics: 80, wins: 0, losses: 0, disbarred: false, bribeExposure: 0 } satisfies LawState;
    expect(jobSceneOf(s)).toEqual({ id: 'court', rank: 1 });
    s.law.rank = 3;
    expect(jobSceneOf(s)).toMatchObject({ id: 'court', bench: true });
    s.politics = { ...s.politics!, office: { officeId: 'uk_pm', party: 'x', from: s.day, nextVote: s.day } } as typeof s.politics;
    expect(jobSceneOf(s)).toEqual({ id: 'parliament', rank: 4 });
    s.player.paths.crime.busy = 'prison';
    expect(jobSceneOf(s)).toBeUndefined();
  });
});
