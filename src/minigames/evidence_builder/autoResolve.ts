/**
 * Evidence Builder — stat-based auto-resolve.
 *
 * Simulates the same case loop the player sees, using the shared case scorer and the contract's
 * hard cap, so an absent player's character still produces a plausible, deterministic file.
 */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import {
  caseScoreFor,
  clamp,
  clamp01,
  createEvidenceConfig,
  type CaseRecord,
  type EvidenceConfig,
} from './logic';
import { resolveEvidenceSkin } from './skins';
import type { EvidenceSkinId } from './skins';

export interface EvidenceSimulation {
  config: EvidenceConfig;
  skinId: EvidenceSkinId;
  records: CaseRecord[];
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Turn an ability (0–1) into a full session of plausible case records. */
export function simulateEvidenceSession(
  ability: number,
  input: MinigameInput,
  rng: RandomStream,
): EvidenceSimulation {
  const skin = resolveEvidenceSkin(input);
  const config = createEvidenceConfig(input);
  const skill = clamp01(ability);
  const records: CaseRecord[] = [];

  for (let index = 0; index < config.caseCount; index++) {
    const luck = rng.next();
    const expected = config.contradictions;
    const found = clamp(
      Math.round(expected * (0.35 + 0.65 * skill) + (luck - 0.5) * 0.6),
      0,
      expected,
    );
    const markedTrue = clamp(
      Math.round(config.evidenceCount * clamp01(0.35 + 0.68 * skill + (rng.next() - 0.5) * 0.12)),
      0,
      config.evidenceCount,
    );
    const markedFalse = clamp(
      Math.round(config.redHerrings * clamp01(0.55 - 0.45 * skill + (rng.next() - 0.5) * 0.1)),
      0,
      config.redHerrings,
    );
    const attemptsLeft = clamp(
      config.attempts - Math.round((1 - skill) * 2.2 + rng.next() * 0.6),
      0,
      config.attempts,
    );
    const caseScore = round3(
      caseScoreFor(
        {
          found,
          expected,
          markedTrue,
          markedFalse,
          totalEvidence: config.evidenceCount,
          attemptsLeft,
          attempts: config.attempts,
        },
        false,
      ),
    );
    records.push({
      index,
      filed: true,
      expired: false,
      found,
      expected,
      markedTrue,
      markedFalse,
      totalEvidence: config.evidenceCount,
      attemptsLeft,
      attempts: config.attempts,
      caseScore,
    });
  }

  const score = clamp01(records.reduce((sum, record) => sum + record.caseScore, 0) / config.caseCount);
  const contradictionsFound = records.reduce((sum, record) => sum + record.found, 0);
  const contradictionsExpected = records.reduce((sum, record) => sum + record.expected, 0);
  const evidenceMarked = records.reduce((sum, record) => sum + record.markedTrue, 0);
  const falseEvidence = records.reduce((sum, record) => sum + record.markedFalse, 0);
  const attemptsUsed = records.reduce((sum, record) => sum + (record.attempts - record.attemptsLeft), 0);
  const incidents: string[] = [];
  if (contradictionsFound === contradictionsExpected && contradictionsExpected > 0) {
    incidents.push('found_the_contradiction');
  }
  if (falseEvidence >= 2) incidents.push('red_herring_filed');
  if (score >= 0.85) incidents.push('airtight_file');

  return {
    config,
    skinId: skin.id,
    records,
    score: round3(score),
    metrics: {
      casesOffered: config.caseCount,
      casesFiled: records.length,
      casesExpired: 0,
      contradictionsFound,
      contradictionsExpected,
      evidenceMarked,
      falseEvidence,
      attemptsUsed,
      evidenceCount: evidenceMarked + falseEvidence,
      difficulty: config.difficulty,
      caseSeconds: config.caseSeconds,
      averageCaseScore: round3(score),
    },
    incidents,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveEvidenceSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const simulation = simulateEvidenceSession(ability, input, rng);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, simulation.score);
  return capAutoResolve(input, score, {
    metrics: simulation.metrics,
    masteryGain: round3(0.12 + 0.1 * score),
    incidents: simulation.incidents,
  });
}
