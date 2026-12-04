import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  MAX_STEP_MS,
  activeIncidents,
  availableCrews,
  buildCrisisResult,
  containmentRatio,
  createCrisisConfig,
  createCrisisState,
  crisisScore,
  dispatchCrew,
  recallCrew,
  selectIncident,
  selectedIncident,
  summarizeCrisis,
  tickCrisis,
  type CrisisState,
} from './logic';
import { CRISIS_SKINS, resolveCrisisSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function setup(overrides: Parameters<typeof sampleInput>[0] = {}, seed: number | string = 7) {
  const input = sampleInput(overrides);
  const skin = resolveCrisisSkin(input);
  const rng = seeded(seed);
  return { input, skin, rng, state: createCrisisState(input, skin, rng) };
}

function advance(state: CrisisState, ms: number, rng: ReturnType<typeof seeded>): void {
  let left = ms;
  while (left > 0 && !state.finished) {
    tickCrisis(state, Math.min(MAX_STEP_MS, left), rng);
    left -= MAX_STEP_MS;
  }
}

describe('crisis control scaling', () => {
  it('raises pressure and cuts crew with difficulty and intensity', () => {
    const easy = createCrisisConfig(sampleInput({ difficulty: 0.05, intensity: 'minimal' }));
    const hard = createCrisisConfig(sampleInput({ difficulty: 0.95, intensity: 'intense' }));

    expect(hard.spawnInterval).toBeLessThan(easy.spawnInterval);
    expect(hard.escalationRate).toBeGreaterThan(easy.escalationRate);
    expect(hard.exposureRate).toBeGreaterThan(easy.exposureRate);
    expect(hard.breachPenalty).toBeGreaterThan(easy.breachPenalty);
    expect(hard.crewCount).toBeLessThanOrEqual(easy.crewCount);
    expect(hard.cooldownSeconds).toBeLessThanOrEqual(easy.cooldownSeconds);
  });

  it('uses the target duration for the shift and the board size', () => {
    const minimal = createCrisisConfig(sampleInput({ intensity: 'minimal', targetDurationSec: 30 }));
    const intense = createCrisisConfig(sampleInput({ intensity: 'intense', targetDurationSec: 150 }));
    expect(intense.sessionSeconds).toBe(150);
    expect(minimal.sessionSeconds).toBe(30);
    expect(intense.maxActive).toBeGreaterThanOrEqual(minimal.maxActive);
  });
});

describe('crisis control board setup', () => {
  it('opens with two incidents, a crew and no exposure', () => {
    const { state, skin } = setup({}, 5);
    expect(activeIncidents(state)).toHaveLength(2);
    expect(state.spawnedCount).toBe(2);
    expect(state.crews).toHaveLength(state.config.crewCount);
    expect(state.exposure).toBe(0);
    expect(state.selectedIncidentId).toBe(state.incidents[0]!.id);
    expect(selectedIncident(state)).toBe(state.incidents[0]);
    expect(skin.roster).toContain(state.crews[0]!.name);
    expect(availableCrews(state)).toHaveLength(state.crews.length);
    expect(state.finished).toBe(false);
  });

  it('labels incidents from the room', () => {
    const { state, skin } = setup({}, 6);
    const labels = Object.values(skin.incidentLabels);
    for (const incident of state.incidents) expect(labels).toContain(incident.label);
  });
});

describe('crisis control escalation and crew', () => {
  it('escalates unattended incidents and moves the exposure meter', () => {
    const { state, rng } = setup({}, 8);
    const before = state.incidents.map((incident) => incident.severity);
    advance(state, 900, rng);
    state.incidents.forEach((incident, index) => {
      expect(incident.severity).toBeGreaterThan(before[index]!);
    });
    expect(state.exposure).toBeGreaterThan(0);
    expect(state.stats.breaches).toBe(0);
  });

  it('assigns a crew, burns an incident down and puts the crew on cooldown', () => {
    const { state, rng } = setup({}, 9);
    const incident = state.incidents[0]!;
    expect(dispatchCrew(state, incident.id)).toBe('assigned');
    const crew = state.crews.find((candidate) => candidate.assignedTo === incident.id);
    expect(crew).toBeDefined();
    expect(state.stats.dispatches).toBe(1);

    const before = incident.severity;
    advance(state, 400, rng);
    expect(incident.severity).toBeLessThan(before);

    let guard = 0;
    while (!incident.resolved && guard < 100) {
      tickCrisis(state, MAX_STEP_MS, rng);
      guard += 1;
    }
    expect(incident.resolved).toBe(true);
    expect(incident.breached).toBe(false);
    expect(state.stats.contained).toBe(1);
    expect(crew!.assignedTo).toBeNull();
    expect(availableCrews(state)).not.toContain(crew);
    expect(crew!.cooldownUntilMs).toBeGreaterThan(state.elapsedMs);

    advance(state, state.config.cooldownSeconds * 1000 + MAX_STEP_MS, rng);
    expect(availableCrews(state)).toContain(crew);
  });

  it('recalls a crew and pays the cooldown', () => {
    const { state } = setup({}, 10);
    const incident = state.incidents[0]!;
    dispatchCrew(state, incident.id);
    const crew = state.crews.find((candidate) => candidate.assignedTo === incident.id)!;

    expect(recallCrew(state, incident.id)).toBe(true);
    expect(incident.assignedCrew).toBeNull();
    expect(crew.assignedTo).toBeNull();
    expect(crew.cooldownUntilMs).toBeGreaterThan(state.elapsedMs);
    expect(state.stats.recalls).toBe(1);
    expect(recallCrew(state, incident.id)).toBe(false);
  });

  it('refuses a dispatch when every crew is committed', () => {
    const { state } = setup({}, 11);
    for (const crew of state.crews) crew.assignedTo = 999;
    expect(dispatchCrew(state, state.incidents[0]!.id)).toBe('no_crew');
    expect(state.stats.refused).toBe(1);
    expect(state.lastOutcome).toBe('bad');
  });

  it('moves the cursor around the active board', () => {
    const { state } = setup({}, 12);
    const first = state.selectedIncidentId;
    selectIncident(state, 1);
    expect(state.selectedIncidentId).not.toBe(first);
    selectIncident(state, -1);
    expect(state.selectedIncidentId).toBe(first);
    selectIncident(state, -1);
    expect(state.selectedIncidentId).toBe(activeIncidents(state).at(-1)!.id);
  });
});

describe('crisis control endings', () => {
  it('breaches an incident that reaches 100 and spikes exposure', () => {
    const { state, rng } = setup({}, 13);
    const incident = state.incidents[0]!;
    incident.severity = 99.99;
    const before = state.exposure;
    tickCrisis(state, 100, rng);
    expect(incident.resolved).toBe(true);
    expect(incident.breached).toBe(true);
    expect(state.stats.breaches).toBe(1);
    expect(state.exposure).toBeGreaterThanOrEqual(before + state.config.breachPenalty);
    expect(state.lastOutcome).toBe('bad');
  });

  it('loses the room when exposure overflows', () => {
    const { state, rng } = setup({}, 14);
    state.exposure = 100;
    tickCrisis(state, 100, rng);
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('overflow');
    expect(state.exposure).toBe(100);
    expect(summarizeCrisis(state).incidents).toContain('exposure_overflow');
  });

  it('holds the room when the clock runs out', () => {
    const { state, rng } = setup({}, 15);
    state.elapsedMs = state.config.sessionSeconds * 1000 - 50;
    tickCrisis(state, 100, rng);
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('timeout');
    expect(summarizeCrisis(state).incidents).toContain('room_held');
    const elapsed = state.elapsedMs;
    tickCrisis(state, 100, rng);
    expect(state.elapsedMs).toBe(elapsed);
  });

  it('keeps scores inside 0..1 and rewards a clean board', () => {
    const clean = setup({}, 16).state;
    clean.reason = 'timeout';
    clean.elapsedMs = clean.config.sessionSeconds * 1000;
    clean.spawnedCount = 6;
    clean.stats.contained = 6;
    clean.stats.breaches = 0;
    clean.exposure = 0;

    const wrecked = setup({}, 16).state;
    wrecked.reason = 'overflow';
    wrecked.elapsedMs = wrecked.config.sessionSeconds * 1000;
    wrecked.spawnedCount = 6;
    wrecked.stats.contained = 0;
    wrecked.stats.breaches = 4;
    wrecked.exposure = 100;

    expect(containmentRatio(clean)).toBe(1);
    expect(crisisScore(clean)).toBeGreaterThan(crisisScore(wrecked));
    for (const state of [clean, wrecked]) {
      expect(crisisScore(state)).toBeGreaterThanOrEqual(0);
      expect(crisisScore(state)).toBeLessThanOrEqual(1);
    }
    expect(crisisScore(clean)).toBe(1);
  });

  it('summarises a clean sweep and builds a valid result', () => {
    const { state, input } = setup({}, 17);
    state.reason = 'timeout';
    state.elapsedMs = state.config.sessionSeconds * 1000;
    state.spawnedCount = 4;
    state.stats.contained = 4;
    state.stats.dispatches = 4;
    state.exposure = 12;

    const summary = summarizeCrisis(state);
    expect(summary.metrics.contained).toBe(4);
    expect(summary.metrics.spawned).toBe(4);
    expect(summary.incidents).toContain('clean_sweep');
    expect(summary.masteryGain).toBeGreaterThan(0);
    expect(summary.masteryGain).toBeLessThanOrEqual(1);

    const result = buildCrisisResult(state, input, state.elapsedMs, false);
    expect(MinigameResultSchema.safeParse(result).success).toBe(true);
    expect(result.score).toBe(summary.score);
    expect(result.attributeGains.coordination).toBeGreaterThan(0);
  });
});

describe('crisis control skins', () => {
  const rooms = [
    { id: 'crime_1950s', jobId: 'gangster', expect: 'crime' },
    { id: 'fame_1960s', jobId: 'actor', expect: 'fame' },
    { id: 'military_1970s', jobId: 'officer', expect: 'ops' },
    { id: 'executive_1980s', jobId: 'executive', expect: 'executive' },
  ] as const;

  it('resolves the four rooms from skin id and job', () => {
    for (const room of rooms) {
      const input = sampleInput({
        skin: { id: room.id, jobId: room.jobId, label: room.id, palette: 'x' },
      });
      const skin = resolveCrisisSkin(input);
      expect(skin.id).toBe(room.expect);
      expect(skin.roster.length).toBeGreaterThan(0);
      expect(Object.keys(skin.incidentLabels)).toHaveLength(4);
    }
  });

  it('gives each room its own vocabulary and palette', () => {
    const tables = Object.values(CRISIS_SKINS);
    expect(tables).toHaveLength(6);
    expect(new Set(tables.map((skin) => skin.id)).size).toBe(6);
    expect(new Set(tables.map((skin) => skin.venue)).size).toBe(6);
    expect(new Set(tables.map((skin) => skin.palette.accent)).size).toBe(6);
    expect(tables[0]!.incidentLabels.heat).not.toBe(tables[1]!.incidentLabels.heat);
  });

  it("opens the board with the room's labels and crew", () => {
    const skin = resolveCrisisSkin(
      sampleInput({ skin: { id: 'military_1970s', jobId: 'officer', label: 'Officer', palette: 'x' } }),
    );
    const state = createCrisisState(sampleInput(), skin, seeded(18));
    expect(state.skin.id).toBe('ops');
    for (const incident of state.incidents) {
      expect(Object.values(skin.incidentLabels)).toContain(incident.label);
    }
    for (const crew of state.crews) expect(skin.roster).toContain(crew.name);
  });
});
