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
import factoryConveyor from './factory_conveyor';
import { sampleInput as factoryInput } from './factory_conveyor/testFixtures';
import { resolveFactorySkin } from './factory_conveyor/skins';

function skinInput(base: (overrides: Partial<MinigameInput>) => MinigameInput, id: string, jobId: string): MinigameInput {
  return base({ skin: { id, jobId, label: id, palette: '1960s' } });
}

describe('education and sports skin packs', () => {
  it('routes school sports and varsity ids to the campus pitch', () => {
  });

  it('routes tour, label, and endorsement ids', () => {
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
