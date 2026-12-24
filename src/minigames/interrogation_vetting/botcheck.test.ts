import { describe, expect, it } from 'vitest';
import { createBot } from '../kit/bot';
import { resolveInterrogationSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';
import { createInterrogationState, tickInterrogation, buildInterrogationResult, startReply } from './logic';

const STEP = 1000 / 120;
function run(botKind: 'idle'|'one_button'|'masher'|'sensible', seconds: number, seed = 'b') {
  const input = sampleInput({ targetDurationSec: seconds });
  const skin = resolveInterrogationSkin(input);
  const state = createInterrogationState(input, skin, seeded(seed));
  const bot = createBot(botKind, { seed });
  let elapsed = 0;
  const duration = seconds * 1000;
  const maxSteps = Math.ceil(duration / STEP) + 20;
  for (let i = 0; i < maxSteps && elapsed < duration - 1e-6 && !state.finished; i++) {
    const warnings = state.activeQuestion && !state.speaking
      ? [{ id: state.activeQuestion.instanceId, atMs: state.activeQuestion.startedAtMs, action: 'up' as any, withAction: 'confirm' as any, holdMs: 80 }]
      : state.speaking
        ? [{ id: state.activeQuestion!.instanceId + 1000, atMs: state.elapsedMs, action: 'confirm' as any, holdMs: 80 }]
        : [];
    const moves = bot.poll(elapsed, { warnings });
    if (moves.length && botKind === 'sensible') console.log('MOVES', botKind, elapsed.toFixed(0), JSON.stringify(moves));
    for (const move of moves) {
      if (move.pressed) {
        if (move.action === 'confirm') state.heldConfirm = true;
        else if (move.action === 'up') startReply(state, 'truth');
      } else {
        if (move.action === 'confirm') state.heldConfirm = false;
      }
    }
    tickInterrogation(state, STEP, seeded(seed));
    elapsed = state.elapsedMs;
  }
  const result = buildInterrogationResult(state, input, elapsed, false);
  return { score: result.score, result, state };
}

describe('botcheck', () => {
  it('scores', () => {
    for (const seconds of [30, 75]) {
      for (const bot of ['idle','one_button','masher','sensible'] as const) {
        const r = run(bot, seconds);
        console.log('BOT', bot, seconds, r.score.toFixed(3), 'truth', r.result.metrics.truth, 'missed', r.result.metrics.missed);
      }
    }
  });
});
