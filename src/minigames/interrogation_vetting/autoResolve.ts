/** Interrogation & Vetting — stat-based auto-resolve. */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { readWorldContext } from '../shared/worldContext';
import { awardStreak, breakStreak, createRiskTrack, riskIncidents, riskMetrics } from '../shared/risk';
import { MAX_INTERROGATION_SECONDS, MIN_INTERROGATION_SECONDS } from './logic';
import { resolveInterrogationSkin } from './skins';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveInterrogationSkin(input);
  const context = readWorldContext(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const jitter = (rng.next() - 0.5) * 0.08;
  // A known face and a clean name buy a little room; press heat already on you costs some.
  const contextBias = ((context.clout - 50) * 0.06 + (context.reputation - 50) * 0.06 - (context.pressHeat - 50) * 0.1) / 100;
  const score = Math.min(
    AUTO_RESOLVE_SCORE_CAP,
    clamp01(0.4 + ability * 0.42 - input.difficulty * 0.12 + contextBias + jitter),
  );
  const measured = Math.round(2 + score * 6);
  const bluffs = Math.max(0, Math.round(score * 4 - 1));
  const landed = Math.round(bluffs * (0.2 + score * 0.55));
  const caught = bluffs - landed;
  const exposed = score < 0.16 ? 1 : 0;
  const favors = skin.id === 'backroom_lobby' ? Math.round(1 + score * 3) : Math.round(score * 2);
  // Mirror the in-session risk loop deterministically from the resolved score.
  const risk = createRiskTrack();
  for (let index = 0; index < Math.round(score * 6); index++) awardStreak(risk, 1);
  if (score < 0.35) breakStreak(risk, 1);
  const boldBluffs = Math.max(0, Math.round(score * 3 - 0.6));
  const boldLanded = Math.round(boldBluffs * (0.25 + score * 0.5));
  risk.gambles = boldBluffs;
  risk.gambleWins = boldLanded;
  risk.gambleLosses = boldBluffs - boldLanded;
  const incidents = new Set<string>(
    exposed
      ? ['exposed', ...(favors > 0 ? ['favor_traded'] : [])]
      : score > 0.5
        ? ['cleared', 'bluff_landed', ...(favors > 0 ? ['favor_traded'] : [])]
        : ['cleared'],
  );
  for (const extra of riskIncidents(risk)) incidents.add(extra);
  const sessionSeconds = Math.round(
    Math.min(MAX_INTERROGATION_SECONDS, Math.max(MIN_INTERROGATION_SECONDS, input.targetDurationSec)),
  );
  return capAutoResolve(input, score, {
    masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: {
      ...riskMetrics(risk),
      boldBluffs,
      boldLanded,
      boldCaught: boldBluffs - boldLanded,
      consistency: Math.round(42 + score * 50),
      stress: Math.round(66 - score * 38),
      suspicion: Math.round(72 - score * 60),
      measuredTruth: measured,
      noComment: Math.round(2 + (1 - score) * 4),
      deflections: Math.round(1 + (1 - score) * 3),
      bluffs,
      bluffsLanded: landed,
      bluffsCaught: caught,
      favorsTraded: favors,
      quidProQuo: Math.round(favors * (skin.id === 'backroom_lobby' ? 14 : 9) * (1.2 - context.clout / 250)),
      clout: context.clout,
      reputation: context.reputation,
      pressHeat: context.pressHeat,
      witnesses: context.witnessIds.length,
      clauses: context.billClauses.length,
      contradictions: caught + (score < 0.3 ? 1 : 0),
      timedOut: Math.round((1 - score) * 2),
      cleared: exposed ? 0 : 1,
      reputationDelta: 0,
      sessionSeconds,
    },
    incidents: [...incidents],
  });
}
