import { describe, expect, it } from 'vitest';
import { createRng } from '../engine/rng';
import { AUTO_RESOLVE_SCORE_CAP, type MinigameInput, type MinigameModule } from './types';
import routeOptimiser from './route_optimiser';
import { sampleInput as routeInput } from './route_optimiser/testFixtures';
import { resolveRouteSkin } from './route_optimiser/skins';
import orderJuggling from './order_juggling';
import { sampleInput as orderInput } from './order_juggling/testFixtures';
import { resolveOrderSkin } from './order_juggling/skins';
import negotiation from './negotiation';
import { sampleInput as negotiationInput } from './negotiation/testFixtures';
import { resolveNegotiationSkin } from './negotiation/skins';
import crisisControl from './crisis_control';
import { sampleInput as crisisInput } from './crisis_control/testFixtures';
import { resolveCrisisSkin } from './crisis_control/skins';
import evidenceBuilder from './evidence_builder';
import { sampleInput as evidenceInput } from './evidence_builder/testFixtures';
import { resolveEvidenceSkin } from './evidence_builder/skins';
import factoryConveyor from './factory_conveyor';
import { sampleInput as factoryInput } from './factory_conveyor/testFixtures';
import { resolveFactorySkin } from './factory_conveyor/skins';

function skinInput(base: (overrides: Partial<MinigameInput>) => MinigameInput, id: string, jobId: string): MinigameInput {
  return base({ skin: { id, jobId, label: id, palette: '1960s' } });
}

describe('education and sports skin packs', () => {
  it('routes school sports and varsity ids to the campus pitch', () => {
    for (const [id, job] of [
      ['school_sports_day_1960s', 'sports_coach'],
      ['varsity_match_1960s', 'university_coach'],
    ] as const) {
      expect(resolveRouteSkin(skinInput(routeInput, id, job)).id).toBe('school_sports');
    }
    expect(resolveRouteSkin(skinInput(routeInput, 'unknown', 'unknown')).id).toBe('taxi');
  });

  it('routes revision and campus study ids to the revision room', () => {
    for (const [id, job] of [
      ['exam_revision_1950s', 'student'],
      ['school_study_1960s', 'pupil'],
    ] as const) {
      expect(resolveOrderSkin(skinInput(orderInput, id, job)).id).toBe('revision');
    }
    expect(resolveOrderSkin(skinInput(orderInput, 'sports_day_1960s', 'sports_coach')).id).toBe('sports_day');
    expect(resolveOrderSkin(skinInput(orderInput, 'unknown', 'unknown')).id).toBe('diner');
  });

  it('routes school debate, council and campus pitch ids', () => {
    const school = [
      ['school_debate_1950s', 'student_debater'],
      ['student_council_1950s', 'student_councillor'],
    ] as const;
    for (const [id, job] of school) {
      expect(resolveNegotiationSkin(skinInput(negotiationInput, id, job)).id).toBe('school_politics');
    }
    const campus = [
      ['campus_union_1960s', 'student_union_officer'],
      ['internship_pitch_2010s', 'intern'],
    ] as const;
    for (const [id, job] of campus) {
      expect(resolveNegotiationSkin(skinInput(negotiationInput, id, job)).id).toBe('campus_pitch');
    }
    expect(resolveNegotiationSkin(skinInput(negotiationInput, 'unknown', 'unknown')).id).toBe('salary');
  });

  it('routes university and lab ids to the new evidence and factory skins', () => {
    for (const [id, job] of [
      ['dissertation_1960s', 'postgrad'],
      ['moot_court_1970s', 'law_student'],
    ] as const) {
      expect(resolveEvidenceSkin(skinInput(evidenceInput, id, job)).id).toBe('campus_case');
    }
    for (const [id, job] of [
      ['lab_practical_2010s', 'engineering_student'],
      ['engineering_build_2010s', 'engineer'],
    ] as const) {
      expect(resolveFactorySkin(skinInput(factoryInput, id, job)).id).toBe('lab');
    }
    expect(resolveFactorySkin(skinInput(factoryInput, 'unknown', 'unknown')).id).toBe('enamel');
  });
});

describe('crime and fame skin packs', () => {
  it('routes getaway, fence, raid and cover-up ids', () => {
    for (const [id, job] of [
      ['getaway_run_1970s', 'getaway_driver'],
      ['smuggling_run_1980s', 'smuggler'],
    ] as const) {
      expect(resolveRouteSkin(skinInput(routeInput, id, job)).id).toBe('getaway');
    }
    for (const [id, job] of [
      ['fence_deal_1970s', 'fence'],
      ['cartel_deal_1980s', 'cartel_lieutenant'],
      ['plea_bargain_1990s', 'defence_solicitor'],
    ] as const) {
      expect(resolveNegotiationSkin(skinInput(negotiationInput, id, job)).id).toBe('crime_deal');
    }
    for (const [id, job] of [
      ['raid_containment_1970s', 'fixer'],
      ['heat_containment_1980s', 'fixer'],
      ['witness_tampering_1990s', 'fixer'],
    ] as const) {
      expect(resolveCrisisSkin(skinInput(crisisInput, id, job)).id).toBe('raid');
    }
    for (const [id, job] of [
      ['forensic_coverup_1980s', 'forensic_analyst'],
      ['alibi_coverup_1990s', 'fixer'],
    ] as const) {
      expect(resolveEvidenceSkin(skinInput(evidenceInput, id, job)).id).toBe('coverup');
    }
    expect(resolveCrisisSkin(skinInput(crisisInput, 'unknown', 'unknown')).id).toBe('ops');
    expect(resolveEvidenceSkin(skinInput(evidenceInput, 'unknown', 'unknown')).id).toBe('audit');
  });

  it('routes tour, label, endorsement and PR meltdown ids', () => {
    for (const [id, job] of [
      ['world_tour_1980s', 'tour_manager'],
      ['backstage_rush_1990s', 'stage_manager'],
    ] as const) {
      expect(resolveOrderSkin(skinInput(orderInput, id, job)).id).toBe('tour');
    }
    for (const [id, job] of [
      ['record_label_1980s', 'label_executive'],
      ['brand_endorsement_1990s', 'agent'],
      ['studio_contract_2000s', 'producer'],
    ] as const) {
      expect(resolveNegotiationSkin(skinInput(negotiationInput, id, job)).id).toBe('showbiz');
    }
    for (const [id, job] of [
      ['paparazzi_containment_2000s', 'publicist'],
      ['cancellation_containment_2010s', 'publicist'],
      ['pr_meltdown_2000s', 'publicist'],
    ] as const) {
      expect(resolveCrisisSkin(skinInput(crisisInput, id, job)).id).toBe('pr');
    }
  });
});

describe('new skin auto-resolve coverage', () => {
  const cases: ReadonlyArray<{ module: MinigameModule<HTMLElement>; input: MinigameInput }> = [
    { module: routeOptimiser, input: skinInput(routeInput, 'school_sports_day_1960s', 'sports_coach') },
    { module: routeOptimiser, input: skinInput(routeInput, 'smuggling_run_1980s', 'smuggler') },
    { module: orderJuggling, input: skinInput(orderInput, 'exam_revision_1950s', 'student') },
    { module: orderJuggling, input: skinInput(orderInput, 'backstage_rush_1990s', 'stage_manager') },
    { module: negotiation, input: skinInput(negotiationInput, 'student_council_1950s', 'student_councillor') },
    { module: negotiation, input: skinInput(negotiationInput, 'internship_pitch_2010s', 'intern') },
    { module: negotiation, input: skinInput(negotiationInput, 'plea_bargain_1990s', 'defence_solicitor') },
    { module: negotiation, input: skinInput(negotiationInput, 'brand_endorsement_1990s', 'agent') },
    { module: crisisControl, input: skinInput(crisisInput, 'witness_tampering_1990s', 'fixer') },
    { module: crisisControl, input: skinInput(crisisInput, 'pr_meltdown_2000s', 'publicist') },
    { module: evidenceBuilder, input: skinInput(evidenceInput, 'moot_court_1970s', 'law_student') },
    { module: evidenceBuilder, input: skinInput(evidenceInput, 'forensic_coverup_1980s', 'forensic_analyst') },
    { module: factoryConveyor, input: skinInput(factoryInput, 'lab_practical_2010s', 'engineering_student') },
  ];

  it('stays capped and deterministic for every new skin', () => {
    for (const { module, input } of cases) {
      const first = module.autoResolve(input, createRng(`pack-${input.skin.id}`, 'minigame'));
      const second = module.autoResolve(input, createRng(`pack-${input.skin.id}`, 'minigame'));
      expect(first).toEqual(second);
      expect(first.autoResolved).toBe(true);
      expect(first.sessionId).toBe(input.sessionId);
      expect(first.score).toBeGreaterThanOrEqual(0);
      expect(first.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    }
  });
});
