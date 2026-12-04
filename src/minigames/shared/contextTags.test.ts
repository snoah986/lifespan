import { describe, expect, it } from 'vitest';
import { HEIST_SKINS } from '../heist_ops/skins';
import { createHeistState, heistTagLine } from '../heist_ops/logic';
import { sampleInput as heistInput } from '../heist_ops/testFixtures';
import { COURT_SKINS } from '../courtroom_trial/skins';
import { createCourtState, courtTagLine } from '../courtroom_trial/logic';
import { sampleInput as courtInput, seeded as courtSeeded } from '../courtroom_trial/testFixtures';
import { INTERROGATION_SKINS } from '../interrogation_vetting/skins';
import { createInterrogationState, interrogationTagLine } from '../interrogation_vetting/logic';
import { sampleInput as interrogationInput, seeded as interrogationSeeded } from '../interrogation_vetting/testFixtures';
import { LIVE_SKINS } from '../live_performance/skins';
import { createLiveState, liveTagLine } from '../live_performance/logic';
import { sampleInput as liveInput, seeded as liveSeeded } from '../live_performance/testFixtures';
import { fitChars, splitHudColumns } from './hud';

const CONTEXT = {
  caseId: 'CASE-1987-ALPHA9',
  suspectId: 'suspect_kestrel',
  witnessIds: ['witness_cctv', 'witness_driver', 'witness_barman', 'witness_informant'],
  forensicClues: ['cctv clock drift', 'partial fingerprint', 'cell-site handoff', 'ledger micro-edit', 'burned ledger page'],
  city: 'new_york',
  year: 1987,
  constituency: 'Bermondsey and Old Southwark',
  rivals: ['Alderman Pike', 'The Kestrel', 'Mister Glass'],
  policyPlanks: ['homes before speculation', 'fund the clinics', 'cut the licence fees'],
  crew: ['Mara Voss', 'Teddy Shaw', 'Iris Bell'],
};

/** Conservative advance for the heading/mono faces the tags are drawn in. */
const CHAR_WIDTH = 8;

const WIDTHS = [360, 520, 1280, 1920] as const;

function fits(text: string, width: number, rightInset = 11): boolean {
  const cols = splitHudColumns(width, { rightInset });
  const budget = Math.floor(cols.leftLimit / CHAR_WIDTH);
  const fitted = fitChars(text, budget);
  return fitted.length <= budget && fitted.length * CHAR_WIDTH <= cols.leftLimit + 0.01;
}

describe('context tags on every skin', () => {
  const heistTags = Object.values(HEIST_SKINS).map((skin) => ({
    skin: skin.id,
    tag: heistTagLine(createHeistState(heistInput({ context: CONTEXT }), skin)),
  }));
  const courtTags = Object.values(COURT_SKINS).map((skin) => ({
    skin: skin.id,
    tag: courtTagLine(
      createCourtState(courtInput({ context: CONTEXT }), skin, courtSeeded(`tag-${skin.id}`)),
    ),
  }));
  const interrogationTags = Object.values(INTERROGATION_SKINS).map((skin) => ({
    skin: skin.id,
    tag: interrogationTagLine(
      createInterrogationState(
        interrogationInput({ context: CONTEXT }),
        skin,
        interrogationSeeded(`tag-${skin.id}`),
      ),
    ),
  }));
  const liveTags = Object.values(LIVE_SKINS).map((skin) => ({
    skin: skin.id,
    tag: liveTagLine(
      createLiveState(liveInput({ context: CONTEXT }), skin, liveSeeded(`tag-${skin.id}`)),
    ),
  }));

  it('covers every requested skin exactly once', () => {
    const ids = [
      ...heistTags.map((entry) => entry.skin),
      ...courtTags.map((entry) => entry.skin),
      ...interrogationTags.map((entry) => entry.skin),
      ...liveTags.map((entry) => entry.skin),
    ];
    expect(new Set(ids).size).toBe(21);
    expect(ids).toEqual(
      expect.arrayContaining([
        'street_hustle',
        'syndicate_heist',
        'turf_launder',
        'detective_case',
        'criminal_defense',
        'prosecution_brief',
        'civil_regulatory',
        'prison_parole',
        'police_interview',
        'security_vetting',
        'press_sting',
        'backroom_lobby',
        'concert_tour',
        'film_set',
        'championship_match',
        'live_broadcast',
        'election_debate',
        'prison_break',
        'yard_contraband',
        'prison_appeal',
        'parole_board',
      ]),
    );
  });

  it('puts the case, suspect, witness and clue refs in the heist and court tags', () => {
    for (const entry of heistTags) {
      expect(entry.tag).toContain(CONTEXT.caseId);
      expect(entry.tag).toContain('WIT 4');
      expect(entry.tag).toContain('CLUE 5');
      expect(entry.tag.includes(CONTEXT.suspectId)).toBe(entry.skin === 'detective_case');
    }
    for (const entry of courtTags) {
      expect(entry.tag).toContain('CASE-1987-ALPHA9');
      expect(entry.tag).toContain('suspect_kestrel');
      expect(entry.tag).toContain('WIT 4');
      expect(entry.tag).toContain('CLUE 5');
    }
  });

  it('puts seat, planks, rivals and crew in the interrogation and live tags', () => {
    for (const entry of interrogationTags) {
      expect(entry.tag).toContain(CONTEXT.caseId);
      expect(entry.tag).toContain('suspect_kestrel');
      if (entry.skin === 'backroom_lobby') {
        expect(entry.tag).toContain('BERMONDSEY AND OLD SOUTHWARK');
        expect(entry.tag).toContain('3 CLAUSES');
      } else {
        expect(entry.tag).toContain('NEW YORK');
        expect(entry.tag).toContain('4 WITNESSES');
        expect(entry.tag).toContain('5 CLUES');
      }
    }
    for (const entry of liveTags) {
      if (entry.skin === 'election_debate') {
        expect(entry.tag).toContain('BERMONDSEY AND OLD SOUTHWARK');
        expect(entry.tag).toContain('3 RIVALS');
        expect(entry.tag).toContain('3 PLANKS');
      } else {
        expect(entry.tag).toContain('NEW YORK 1987');
        expect(entry.tag).toContain('3 CREW');
      }
    }
  });

  it('keeps every tag on one line inside its header budget at compact and standard sizes', () => {
    const rows: ReadonlyArray<{ tag: string; rightInset: number }> = [
      ...heistTags.map((entry) => ({ tag: entry.tag, rightInset: 138 })),
      ...courtTags.map((entry) => ({ tag: entry.tag, rightInset: 11 })),
      ...interrogationTags.map((entry) => ({ tag: entry.tag, rightInset: 11 })),
      ...liveTags.map((entry) => ({ tag: entry.tag, rightInset: 11 })),
    ];
    for (const row of rows) {
      expect(row.tag).not.toContain('\n');
      expect(row.tag.length).toBeLessThan(120);
      for (const width of WIDTHS) {
        expect(fits(row.tag, width, row.rightInset)).toBe(true);
      }
      // Even a narrow side panel keeps a readable, truncated label.
      expect(fitChars(row.tag, 18).length).toBeLessThanOrEqual(18);
    }
  });
});
