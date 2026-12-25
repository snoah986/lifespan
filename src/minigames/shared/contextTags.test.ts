import { describe, expect, it } from 'vitest';
import { HEIST_SKINS } from '../heist_ops/skins';
import { createHeistState, heistTagLine } from '../heist_ops/logic';
import { sampleInput as heistInput } from '../heist_ops/testFixtures';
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

  it('covers every requested skin exactly once', () => {
    const ids = [
      ...heistTags.map((entry) => entry.skin),
    ];
    expect(new Set(ids).size).toBe(6);
    expect(ids).toEqual(
      expect.arrayContaining([
        'street_hustle',
        'syndicate_heist',
        'turf_launder',
        'detective_case',
        'prison_break',
        'yard_contraband',
      ]),
    );
  });

  it('puts the case, suspect, witness and clue refs in the heist tags', () => {
    for (const entry of heistTags) {
      expect(entry.tag).toContain(CONTEXT.caseId);
      expect(entry.tag).toContain('WIT 4');
      expect(entry.tag).toContain('CLUE 5');
      expect(entry.tag.includes(CONTEXT.suspectId)).toBe(entry.skin === 'detective_case');
    }
  });

  it('keeps every tag on one line inside its header budget at compact and standard sizes', () => {
    const rows: ReadonlyArray<{ tag: string; rightInset: number }> = [
      ...heistTags.map((entry) => ({ tag: entry.tag, rightInset: 138 })),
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
