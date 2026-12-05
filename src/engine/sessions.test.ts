import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { VISIBLE_ATTRIBUTE_IDS } from './attributes';
import { createLifeState } from './creation';
import { Game } from './game';
import { PATH_SESSIONS, pathSessionInput } from './sessions';
import { actionPath } from '../paths/paths';
import { MINIGAME_ARCHETYPES, MinigameInputSchema, gradeForScore, type MinigameInput, type MinigameResult } from '../minigames/types';
import { buildChronicle } from './chronicle';

const content = loadContentDir('content');

function adult(seed: string, opts: { runner?: (input: MinigameInput) => MinigameResult | undefined; level?: 0 | 1 | 2 | 3 } = {}): Game {
  const game = Game.start(createLifeState(seed, { year: 1950 }, content), content, { minigameRunner: opts.runner });
  const s = game.state;
  s.player.birthDay = s.day - Math.round(25 * 365.25) - 10;
  s.player.education = { ...s.player.education, stage: 'finished', level: opts.level ?? 1 };
  s.player.health = 90;
  s.queue = [];
  return game;
}

function played(input: MinigameInput, score: number, extra: Partial<MinigameResult> = {}): MinigameResult {
  return { sessionId: input.sessionId, archetype: input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false, durationMs: 60_000, attributeGains: {}, masteryGain: 0.4, metrics: {}, incidents: [], ...extra };
}

describe('session bridge: definitions', () => {
  it('maps every playable action onto a real path action and valid archetypes', () => {
    for (const [id, def] of Object.entries(PATH_SESSIONS)) {
      expect(actionPath(id), id).toBeDefined();
      expect(def.archetypes.length).toBeGreaterThan(0);
      for (const a of def.archetypes) expect(MINIGAME_ARCHETYPES).toContain(a);
    }
  });

  it('builds valid inputs with visible attributes only, harder with rank and heat', () => {
    const game = adult('inputs');
    game.takePathAction('crime_join');
    const easy = pathSessionInput(game.sim, 'crime_job', 'crime', 'route_optimiser', 'x');
    expect(() => MinigameInputSchema.parse(easy)).not.toThrow();
    for (const key of Object.keys(easy.attributes)) expect(VISIBLE_ATTRIBUTE_IDS).toContain(key);
    game.state.player.paths.crime.rank = 3;
    game.state.player.paths.crime.heat = 80;
    const hard = pathSessionInput(game.sim, 'crime_job', 'crime', 'route_optimiser', 'y');
    expect(hard.difficulty).toBeGreaterThan(easy.difficulty);
    expect(hard.skin.jobId).toBe('path_crime');
    expect(() => pathSessionInput(game.sim, 'crime_job', 'crime', 'conveyor_rhythm', 'z')).toThrow();
  });
});

describe('session bridge: playing a path action', () => {
  it('runs the action with the played result, records it, and logs it', () => {
    const game = adult('play-join');
    const begun = game.beginPathSession('crime_join', 'route_optimiser')!;
    expect(begun).toBeDefined();
    expect(game.state.openPathSession?.actionId).toBe('crime_join');
    expect(() => game.recordPathSession({ ...played(begun.input, 0.9), sessionId: 'other' })).toThrow();
    expect(() => game.recordPathSession({ ...played(begun.input, 0.6), autoResolved: true })).toThrow();
    const note = game.recordPathSession(played(begun.input, 0.9));
    expect(note).toMatch(/superbly|well/);
    expect(game.state.openPathSession).toBeUndefined();
    expect(game.state.player.paths.crime.active).toBe(true);
    expect(game.state.player.paths.crime.mastery).toBeGreaterThan(0);
    const rec = game.state.sessions!.at(-1)!;
    expect(rec).toMatchObject({ kind: 'path', ref: 'crime_join', path: 'crime', played: true, grade: 'excellent' });
    expect(game.state.log.some((l) => l.eventId === 'session_path')).toBe(true);
    expect(game.currentCard?.eventId).toBe('path_crime');
    expect(game.state.inbox.some((m) => m.subject === 'Well done')).toBe(true);
    expect(buildChronicle(game.state).sections.find((s) => s.heading === 'Career')!.paragraphs.join(' ')).toMatch(/personally/);
  });

  it('pays more for good work than for bad, from the same starting point', () => {
    let good = 0n;
    let bad = 0n;
    for (let i = 0; i < 12; i++) {
      for (const [score, bucket] of [[1, 'good'], [0, 'bad']] as const) {
        const game = adult(`yield-${i}`);
        game.takePathAction('crime_join');
        game.state.queue = [];
        game.state.day += 30;
        const begun = game.beginPathSession('crime_job', 'route_optimiser')!;
        const before = game.state.player.paths.crime.stash!.units;
        game.recordPathSession(played(begun.input, score));
        const gain = game.state.player.paths.crime.stash!.units - before;
        if (bucket === 'good') good += gain;
        else bad += gain;
      }
    }
    expect(good).toBeGreaterThan(bad);
  });

  it('starting and cancelling a session changes nothing; a reload drops an open session', () => {
    const game = adult('cancel');
    const before = game.save();
    game.beginPathSession('crime_join', 'route_optimiser');
    game.cancelPathSession();
    expect(game.save()).toBe(before);
    game.beginPathSession('crime_join', 'route_optimiser');
    const loaded = Game.load(game.save(), content);
    expect(loaded.state.openPathSession).toBeUndefined();
  });

  it('abandoning still spends the move, badly', () => {
    const game = adult('abandon');
    game.beginPathSession('crime_join', 'route_optimiser');
    expect(game.abandonPathSession()).toMatch(/walked away/);
    expect(game.state.player.paths.crime.active).toBe(true);
    expect(game.state.sessions!.at(-1)).toMatchObject({ completed: false, played: true });
    expect(game.pathActions().find((a) => a.id === 'crime_job')?.available).toBe(false); // the month's move is used
  });

  it('reports injuries and reacts to them', () => {
    const game = adult('injury');
    game.takePathAction('military_enlist');
    game.state.queue = [];
    game.state.day += 30;
    const begun = game.beginPathSession('military_course', 'conveyor_rhythm')!;
    const health = game.state.player.health;
    game.recordPathSession(played(begun.input, 0.5, { incidents: ['machine_jam_injury'] }));
    expect(game.state.player.health).toBeLessThan(health);
    expect(game.state.queue.some((c) => c.eventId === 'path_incident')).toBe(true);
  });
});

describe('session bridge: auto-resolve', () => {
  it('auto-resolves playable actions through the runner (capped) and records them as not played', () => {
    const seen: MinigameInput[] = [];
    const game = adult('auto', {
      runner: (input) => {
        seen.push(input);
        return undefined; // fall back to the engine's capped score
      },
    });
    expect(game.takePathAction('crime_join')).toBe(true);
    expect(seen[0]?.params.pathAction).toBe('crime_join');
    const rec = game.state.sessions!.at(-1)!;
    expect(rec.played).toBe(false);
    expect(rec.score).toBeLessThanOrEqual(0.7);
    // Not every action is a session: lying low just happens.
    game.state.day += 30;
    game.state.player.paths.crime.heat = 30;
    const count = game.state.sessions!.length;
    expect(game.takePathAction('crime_lie_low')).toBe(true);
    expect(game.state.sessions!.length).toBe(count);
  });
});

describe('session bridge: crisis control', () => {
  it('is offered first for high-stakes actions, and exposure adds heat', () => {
    for (const id of ['fame_comeback', 'military_deploy', 'intel_assignment']) expect(PATH_SESSIONS[id]!.archetypes[0]).toBe('crisis_control');
    // The operation itself is a heist board now; crisis control remains its fallback.
    expect(PATH_SESSIONS.crime_operation!.archetypes.slice(0, 2)).toEqual(['heist_ops', 'crisis_control']);
    const game = adult('crisis');
    game.takePathAction('crime_join');
    const path = game.state.player.paths.crime;
    path.rank = 2;
    path.heat = 10;
    game.state.queue = [];
    game.state.day += 30;
    const begun = game.beginPathSession('crime_operation', 'crisis_control')!;
    expect(begun.input.skin.jobId).toBe('path_crime');
    const before = path.heat;
    game.recordPathSession(played(begun.input, 0.9, { incidents: ['breach'] }));
    const clean = adult('crisis');
    clean.takePathAction('crime_join');
    Object.assign(clean.state.player.paths.crime, { rank: 2, heat: 10 });
    clean.state.queue = [];
    clean.state.day += 30;
    const b2 = clean.beginPathSession('crime_operation', 'crisis_control')!;
    clean.recordPathSession(played(b2.input, 0.9));
    expect(game.state.player.paths.crime.heat - before).toBeGreaterThan(clean.state.player.paths.crime.heat - before);
  });
});

describe('path routing: underworld and music', () => {
  it('sends underworld jobs to the heist board and records to the stage, never the shop floor', () => {
    for (const id of ['crime_op_shoplift', 'crime_op_burglary', 'crime_op_car_theft', 'crime_op_fence', 'crime_join', 'crime_job', 'crime_launder']) {
      expect(PATH_SESSIONS[id]!.archetypes[0]).toBe('heist_ops');
    }
    // Each heist skin id carries the keyword heist_ops uses to pick its board.
    expect(PATH_SESSIONS.crime_op_shoplift!.skin).toMatch(/street_hustle/);
    expect(PATH_SESSIONS.crime_op_burglary!.skin).toMatch(/syndicate_heist/);
    expect(PATH_SESSIONS.crime_op_fence!.skin).toMatch(/turf_launder/);
    for (const id of ['fame_single', 'fame_album', 'fame_gig']) {
      // Gigs open in the Live Arena; the stage is the fallback for every music session.
      const playable = PATH_SESSIONS[id]!.archetypes.filter((a) => a !== 'music_composition' && a !== 'live_arena');
      expect(playable[0]).toBe('live_performance');
    }
    expect(PATH_SESSIONS.fame_gig!.archetypes[0]).toBe('live_arena');
  });
});
