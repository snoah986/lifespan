/**
 * Hand-off with the real engine: a shift the engine hands out is played through this module's
 * logic, and the engine accepts the result. Pure (no Pixi), so it runs headlessly.
 */
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { autoResolve } from './autoResolve';
import {
  advanceConveyor,
  applyConveyorAction,
  buildResult,
  createConveyorConfig,
  createConveyorState,
  summarize,
  windowProgress,
} from './logic';

const content = loadContentDir('content');

function factoryWorker(): Game {
  const g = Game.start(createLifeState('conveyor-handoff', { year: 1955 }, content), content);
  for (let i = 0; i < 5000 && g.state.player.job?.careerId !== 'factory_worker' && !g.state.ended; i++) {
    while (g.currentCard) {
      const c = g.currentCard;
      if (c.choices.length && !c.outcome) {
        const pick = c.choices.find((x) => x.id === 'job:factory_worker') ?? c.choices.find((x) => !x.id.startsWith('job:'));
        g.choose((pick ?? c.choices[0]!).id);
      }
      g.acknowledge();
    }
    if (g.state.player.job?.careerId !== 'factory_worker') g.advance('step');
  }
  return g;
}

describe('engine hand-off', () => {
  it('plays an engine-issued factory shift and the engine records the result', () => {
    const g = factoryWorker();
    expect(g.state.player.job?.careerId).toBe('factory_worker');
    expect(g.shiftArchetype).toBe('conveyor_rhythm');

    const shift = g.beginShift()!;
    const state = createConveyorState(createConveyorConfig(shift.input));
    expect(state.config.sessionSeconds).toBe(shift.input.targetDurationSec);
    while (!state.finished) {
      advanceConveyor(state, 16, shift.rng);
      const { perfect, gate } = windowProgress(state);
      const item = state.items.find((it) => Math.abs(it.progress - gate) <= perfect);
      if (item) applyConveyorAction(state, item.kind === 'good' ? 'accept' : 'reject');
    }
    const result = buildResult(shift.input, summarize(state), { autoResolved: false });
    expect(result.score).toBeGreaterThan(0.85);
    expect(() => g.recordShift(result)).not.toThrow();
    expect(g.state.player.job!.playedShifts).toHaveLength(1);
  });

  it('auto-resolves an engine-issued input within the cap', () => {
    const g = factoryWorker();
    const shift = g.beginShift()!;
    const result = autoResolve(shift.input, shift.rng);
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(0.7);
    g.cancelShift();
  });
});
