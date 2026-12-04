import { describe, expect, it } from 'vitest';
import { boardLean, createInterrogationState, leverageTag, subjectComposure, subjectTell } from './logic';
import { INTERROGATION_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state() {
  return createInterrogationState(sampleInput(), INTERROGATION_SKINS.parole_board, seeded(1));
}

describe('parole board', () => {
  it('asks about the release plan, compliance and the risk assessment', () => {
    const skin = INTERROGATION_SKINS.parole_board;
    expect(skin.prompts.length).toBeGreaterThanOrEqual(6);
    const kinds = skin.prompts.map((prompt) => prompt.kind);
    expect(kinds).toEqual(expect.arrayContaining(['contact', 'support', 'compliance', 'closing']));
    expect(skin.prompts.some((prompt) => prompt.hasProof)).toBe(true);
    expect(skin.prompts.some((prompt) => !prompt.hasProof)).toBe(true);
    expect(skin.winLabel).toBe('RELEASE GRANTED');
    expect(skin.lossLabel).toBe('PAROLE DENIED');
  });

  it('reads the board straight from consistency, suspicion and stress', () => {
    const ig = state();
    ig.suspicion = 45;
    ig.stress = 40;
    ig.consistency = 60;
    ig.quidProQuo = 0;
    expect(boardLean(ig)).toEqual({ deny: 52, label: 'UNDECIDED' });

    ig.suspicion = 80;
    expect(boardLean(ig).deny).toBe(77);
    expect(boardLean(ig).label).toBe('LEANING DENY');

    ig.suspicion = 45;
    ig.consistency = 95;
    expect(boardLean(ig).deny).toBe(35);
    expect(boardLean(ig).label).toBe('LEANING RELEASE');

    ig.consistency = 60;
    ig.quidProQuo = 70;
    expect(boardLean(ig).deny).toBe(62);
  });

  it('puts the board read in the leverage line only on the parole skin', () => {
    const parole = state();
    expect(leverageTag(parole, null)).toContain('BOARD');
    const police = createInterrogationState(sampleInput(), INTERROGATION_SKINS.police_interview, seeded(1));
    expect(leverageTag(police, null)).not.toContain('BOARD');
  });

  it('keeps the applicant composure and tell tied to stress', () => {
    const ig = state();
    ig.stress = 82;
    expect(subjectComposure(ig)).toBe(18);
    expect(subjectTell(ig).tone).toBe('sweating');
    ig.stress = 20;
    ig.suspicion = 20;
    expect(subjectTell(ig).tone).toBe('steady');
  });
});
