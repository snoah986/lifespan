import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  MAX_STEP_MS,
  buildEvidenceResult,
  caseScoreFor,
  createEvidenceConfig,
  createEvidenceState,
  fileCase,
  generateCase,
  linkSelected,
  moveSelection,
  sessionScore,
  summarizeEvidence,
  tickEvidence,
  toggleMark,
  type EvidenceCase,
  type EvidenceState,
} from './logic';
import { EVIDENCE_SKINS, resolveEvidenceSkin, type EvidenceSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function setup(overrides: Parameters<typeof sampleInput>[0] = {}, seed: number | string = 7) {
  const input = sampleInput(overrides);
  const skin = resolveEvidenceSkin(input);
  const rng = seeded(seed);
  return { input, skin, rng, state: createEvidenceState(input, skin, rng) };
}

function run(state: EvidenceState, ms: number, rng: RandomStream): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    tickEvidence(state, dt, rng);
    left -= dt;
  }
}

function conflictDocs(current: EvidenceCase) {
  const a = current.docs.find((doc) => doc.conflictSide === 'A');
  const b = current.docs.find(
    (doc) => doc.conflictSide === 'B' && doc.conflictKey === a?.conflictKey,
  );
  return { a, b };
}

describe('evidence builder scaling', () => {
  it('grows the document set and shrinks the clock with difficulty', () => {
    const easy = createEvidenceConfig(sampleInput({ difficulty: 0.05, intensity: 'minimal' }));
    const hard = createEvidenceConfig(sampleInput({ difficulty: 0.95, intensity: 'intense' }));

    expect(hard.docCount).toBeGreaterThanOrEqual(easy.docCount);
    expect(hard.redHerrings).toBeGreaterThan(easy.redHerrings);
    expect(hard.caseSeconds).toBeLessThan(easy.caseSeconds);
    expect(hard.attempts).toBeGreaterThan(easy.attempts);
    for (const config of [easy, hard]) {
      expect(config.docCount).toBe(config.evidenceCount + config.redHerrings + config.contradictions * 2);
      expect(config.evidenceCount).toBeGreaterThanOrEqual(2);
      expect(config.contradictions).toBeGreaterThanOrEqual(1);
    }
  });

  it('uses the target duration for the number of cases', () => {
    const minimal = createEvidenceConfig(sampleInput({ intensity: 'minimal', targetDurationSec: 30 }));
    const standard = createEvidenceConfig(sampleInput({ intensity: 'standard', targetDurationSec: 75 }));
    const intense = createEvidenceConfig(sampleInput({ intensity: 'intense', targetDurationSec: 150 }));

    expect(minimal.caseCount).toBeGreaterThanOrEqual(1);
    expect(standard.caseCount).toBeGreaterThanOrEqual(minimal.caseCount);
    expect(intense.caseCount).toBeGreaterThanOrEqual(standard.caseCount);
    expect(intense.caseSeconds * intense.caseCount).toBeLessThanOrEqual(intense.sessionSeconds + intense.caseSeconds);
  });
});

describe('evidence builder case generation', () => {
  it('is deterministic per seed and carries the requested mix of documents', () => {
    const { skin } = setup();
    const config = createEvidenceConfig(sampleInput());
    const a = generateCase(skin, config, 0, seeded(21));
    const b = generateCase(skin, config, 0, seeded(21));
    expect(a).toEqual(b);

    expect(a.docs).toHaveLength(config.docCount);
    expect(a.docs.filter((doc) => doc.role === 'evidence')).toHaveLength(config.evidenceCount);
    expect(a.docs.filter((doc) => doc.role === 'red')).toHaveLength(config.redHerrings);
    expect(a.conflictKeys).toHaveLength(config.contradictions);
    expect(a.attemptsLeft).toBe(config.attempts);

    for (const key of a.conflictKeys) {
      const pair = a.docs.filter((doc) => doc.conflictKey === key);
      expect(pair).toHaveLength(2);
      expect(pair[0]!.conflictSide).not.toBe(pair[1]!.conflictSide);
      expect(pair[0]!.role).toBe('conflict');
    }
    for (const doc of a.docs) {
      expect(doc.title.length).toBeGreaterThan(0);
      expect(doc.text).not.toMatch(/\{\w+\}/);
    }
  });
});

describe('evidence builder job skins', () => {
  it('routes detective, court, newsroom and audit desks', () => {
    const pick = (skinId: string, jobId: string) =>
      resolveEvidenceSkin(sampleInput({ skin: { id: skinId, jobId, label: 'Job', palette: '1950s' } })).id;
    expect(pick('police_caseboard_1950s', 'detective')).toBe('detective');
    expect(pick('court_brief_1950s', 'barrister')).toBe('courtroom');
    expect(pick('newsroom_factcheck_1950s', 'journalist')).toBe('journalism');
    expect(pick('office_ledgers_1950s', 'office_clerk')).toBe('audit');
    expect(pick('unknown_desk', 'unknown_job')).toBe('audit');
  });

  it('gives every desk distinct documents and a palette', () => {
    const skins = Object.values(EVIDENCE_SKINS);
    expect(new Set(skins.map((skin) => skin.venue)).size).toBe(skins.length);
    for (const skin of skins as EvidenceSkin[]) {
      expect(skin.caseTitles.length).toBeGreaterThanOrEqual(4);
      expect(skin.factTemplates.length).toBeGreaterThan(0);
      expect(skin.conflictATemplates.length).toBeGreaterThan(0);
      expect(skin.conflictBTemplates.length).toBeGreaterThan(0);
      expect(skin.palette.card).toMatch(/^#[0-9a-f]{6}$/i);
      expect(skin.attributes.length).toBeGreaterThan(0);
    }
  });
});

describe('evidence builder deduction loop', () => {
  it('marks and unmarks a document without spending a challenge', () => {
    const { state } = setup();
    const index = state.current.docs.findIndex((doc) => doc.role === 'evidence');
    state.selected = index;
    toggleMark(state);
    expect(state.current.docs[index]!.marked).toBe(true);
    expect(state.current.attemptsLeft).toBe(state.current.attempts);
    toggleMark(state);
    expect(state.current.docs[index]!.marked).toBe(false);
  });

  it('pins a document, then rejects a link that is not a contradiction', () => {
    const { state } = setup();
    const facts = state.current.docs
      .map((doc, index) => ({ doc, index }))
      .filter(({ doc }) => doc.role === 'evidence');
    state.selected = facts[0]!.index;
    expect(linkSelected(state)).toBe('pinned');
    expect(state.pinned).toBe(facts[0]!.index);
    state.selected = facts[1]!.index;
    expect(linkSelected(state)).toBe('rejected');
    expect(state.current.attemptsLeft).toBe(state.current.attempts - 1);
    expect(state.pinned).toBeNull();
  });

  it('links the true contradiction without spending a challenge', () => {
    const { state } = setup();
    const { a, b } = conflictDocs(state.current);
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    state.selected = state.current.docs.indexOf(a!);
    linkSelected(state);
    state.selected = state.current.docs.indexOf(b!);
    expect(linkSelected(state)).toBe('linked');
    expect(state.current.found).toHaveLength(1);
    expect(state.current.attemptsLeft).toBe(state.current.attempts);
    expect(a!.marked).toBe(true);
    expect(b!.marked).toBe(true);
  });

  it('files the evidence and moves to a fresh case', () => {
    const { state, rng } = setup({ intensity: 'intense', targetDurationSec: 150 });
    const evidence = state.current.docs
      .map((doc, index) => ({ doc, index }))
      .filter(({ doc }) => doc.role === 'evidence');
    for (const { index } of evidence) {
      state.selected = index;
      toggleMark(state);
    }
    const { a, b } = conflictDocs(state.current);
    state.selected = state.current.docs.indexOf(a!);
    linkSelected(state);
    state.selected = state.current.docs.indexOf(b!);
    linkSelected(state);

    const tick = fileCase(state, rng);
    expect(tick.nextCase).toBe(true);
    expect(state.records).toHaveLength(1);
    expect(state.records[0]!.found).toBe(1);
    expect(state.records[0]!.markedTrue).toBe(evidence.length);
    expect(state.records[0]!.caseScore).toBeGreaterThan(0.8);
    expect(state.current.index).toBe(1);
  });

  it('expires a case at the clock and deals the next one', () => {
    const { state, rng } = setup({ intensity: 'intense', targetDurationSec: 150 });
    const firstIndex = state.current.index;
    run(state, state.config.caseSeconds * 1000 + 200, rng);
    expect(state.records).toHaveLength(1);
    expect(state.records[0]!.expired).toBe(true);
    expect(state.records[0]!.caseScore).toBe(0);
    expect(state.current.index).toBe(firstIndex + 1);
  });

  it('moves the selection inside the card grid', () => {
    const { state } = setup();
    state.selected = 0;
    moveSelection(state, 1, 0);
    expect(state.selected).toBe(1);
    moveSelection(state, 0, 1);
    expect(state.selected).toBe(1 + state.config.gridCols);
    moveSelection(state, -1, 0);
    expect(state.selected).toBe(state.config.gridCols);
  });

  it('finishes the session after every case and builds a valid result', () => {
    const { state, rng, input } = setup({ intensity: 'intense', targetDurationSec: 150 });
    while (!state.finished) fileCase(state, rng);
    expect(state.records.length).toBe(state.config.caseCount);
    expect(summarizeEvidence(state).metrics.casesFiled).toBe(state.config.caseCount);

    const result = buildEvidenceResult(state, input, 42_000, false);
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(1);
    expect(result.attributeGains.analytical).toBeGreaterThan(0);
  });
});

describe('evidence builder scoring bounds', () => {
  it('awards a full case only for a perfect file', () => {
    expect(
      caseScoreFor({
        found: 1,
        expected: 1,
        markedTrue: 4,
        markedFalse: 0,
        totalEvidence: 4,
        attemptsLeft: 4,
        attempts: 4,
      }),
    ).toBeCloseTo(1, 5);
  });

  it('never leaves 0..1', () => {
    const empty = caseScoreFor({
      found: 0,
      expected: 2,
      markedTrue: 0,
      markedFalse: 3,
      totalEvidence: 5,
      attemptsLeft: 0,
      attempts: 4,
    });
    expect(empty).toBeGreaterThanOrEqual(0);
    expect(empty).toBeLessThanOrEqual(1);
    expect(
      caseScoreFor(
        {
          found: 2,
          expected: 2,
          markedTrue: 5,
          markedFalse: 0,
          totalEvidence: 5,
          attemptsLeft: 4,
          attempts: 4,
        },
        true,
      ),
    ).toBe(0);
  });

  it('averages case scores into the session score', () => {
    const { state, rng } = setup({ intensity: 'intense', targetDurationSec: 150 });
    while (!state.finished) fileCase(state, rng);
    const total = state.records.reduce((sum, record) => sum + record.caseScore, 0);
    expect(sessionScore(state)).toBeCloseTo(total / state.config.caseCount, 5);
  });
});
