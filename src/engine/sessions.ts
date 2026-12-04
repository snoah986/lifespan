/**
 * Minigame session bridge (DECISIONS.md #65). One place that turns "something the player does" — a work shift or an
 * upper-tier path action — into a `MinigameInput`, and turns the `MinigameResult` back into gameplay.
 *
 * - Each playable path action lists archetypes in order of preference. The UI launches the first one that has a real,
 *   registered module; if none does (unregistered, or still a stub), the action auto-resolves here instead.
 * - Auto-resolved sessions use the contract's capped `autoResolveScore`, so playing yourself is always better
 *   (DECISIONS.md #25). Rolls come from the `minigame` stream only.
 * - Every session (played or auto) is recorded in `state.sessions` for the Career view and the Chronicle.
 *
 * Pure: no DOM, React or PixiJS. Modules are never imported here — only the contract in src/minigames/types.ts.
 */
import { yearOfDay } from './calendar';
import { addCorrespondence, correspondenceKind } from './desk';
import { log } from './events';
import { clamp, type Sim } from './sim';
import type { VisibleAttributeId } from './attributes';
import type { SessionRecord } from './state';
import {
  MinigameInputSchema,
  autoResolveScore,
  capAutoResolve,
  type Grade,
  type MinigameArchetype,
  type MinigameInput,
  type MinigameResult,
} from '../minigames/types';
import type { PathId } from '../paths/types';
import type { PathPerformance } from '../paths/paths';

export interface PathSessionDef {
  /** Archetypes in order of preference (the first with a real module is played). */
  archetypes: MinigameArchetype[];
  /** Short name for the session, shown on the Play button and in the record. */
  label: string;
  attributes: VisibleAttributeId[];
  /** Skin id stem; the decade is appended (e.g. "crime_getaway_1960s"). */
  skin: string;
  seconds: number;
}

/** Path actions that can be played as a minigame session. Actions not listed here always resolve directly. */
export const PATH_SESSIONS: Readonly<Record<string, PathSessionDef>> = {
  crime_join: { archetypes: ['route_optimiser', 'order_juggling'], label: 'The drop', attributes: ['coordination', 'courage', 'memory'], skin: 'crime_drop', seconds: 75 },
  crime_job: { archetypes: ['route_optimiser', 'order_juggling'], label: 'The job', attributes: ['coordination', 'courage', 'analytical'], skin: 'crime_getaway', seconds: 90 },
  crime_operation: { archetypes: ['crisis_control', 'order_juggling', 'evidence_builder', 'route_optimiser'], label: 'The operation', attributes: ['analytical', 'assertiveness', 'networking'], skin: 'crime_heist', seconds: 120 },
  crime_launder: { archetypes: ['negotiation', 'evidence_builder'], label: 'Cooking the books', attributes: ['mathAptitude', 'analytical', 'charisma'], skin: 'crime_books', seconds: 75 },
  fame_gig: { archetypes: ['music_composition', 'order_juggling'], label: 'The show', attributes: ['creativity', 'charisma', 'publicSpeaking'], skin: 'fame_stage', seconds: 90 },
  fame_tour: { archetypes: ['route_optimiser', 'order_juggling'], label: 'Planning the tour', attributes: ['stamina', 'charisma', 'analytical'], skin: 'fame_tour', seconds: 120 },
  fame_endorse: { archetypes: ['negotiation', 'evidence_builder'], label: 'The deal', attributes: ['charisma', 'assertiveness', 'empathy'], skin: 'fame_deal', seconds: 75 },
  fame_comeback: { archetypes: ['crisis_control', 'music_composition', 'negotiation', 'order_juggling'], label: 'The comeback', attributes: ['charisma', 'resilience', 'creativity'], skin: 'fame_comeback', seconds: 120 },
  military_commission: { archetypes: ['training_circuit', 'negotiation', 'evidence_builder'], label: 'Selection board', attributes: ['intelligence', 'assertiveness', 'fitness'], skin: 'military_board', seconds: 90 },
  military_deploy: { archetypes: ['crisis_control', 'surveillance_monitor', 'route_optimiser'], label: 'The patrol', attributes: ['courage', 'coordination', 'stamina'], skin: 'military_patrol', seconds: 120 },
  military_course: { archetypes: ['training_circuit', 'conveyor_rhythm', 'evidence_builder'], label: 'The course', attributes: ['fitness', 'stamina', 'analytical'], skin: 'military_course', seconds: 90 },
  intel_apply: { archetypes: ['negotiation', 'evidence_builder'], label: 'The interview', attributes: ['intelligence', 'empathy', 'stressTolerance'], skin: 'intel_interview', seconds: 90 },
  intel_vetting: { archetypes: ['negotiation', 'evidence_builder'], label: 'Vetting', attributes: ['stressTolerance', 'empathy', 'memory'], skin: 'intel_vetting', seconds: 75 },
  intel_assignment: { archetypes: ['crisis_control', 'evidence_builder', 'surveillance_monitor', 'route_optimiser'], label: 'The field', attributes: ['intelligence', 'languageAptitude', 'stressTolerance'], skin: 'intel_field', seconds: 120 },
};

/** Keep the record bounded (oldest dropped); the Chronicle only needs the shape of a working life. */
const MAX_RECORDS = 400;

export function pathSessionDef(actionId: string): PathSessionDef | undefined {
  return PATH_SESSIONS[actionId];
}

/** The input for a path session. Difficulty rises with rank and with heat (harder to work when watched). */
export function pathSessionInput(sim: Sim, actionId: string, pathId: PathId, archetype: MinigameArchetype, sessionId: string): MinigameInput {
  const def = PATH_SESSIONS[actionId];
  if (!def) throw new Error(`"${actionId}" is not a playable path action`);
  if (!def.archetypes.includes(archetype)) throw new Error(`"${archetype}" is not offered for ${actionId}`);
  const s = sim.state;
  const path = s.player.paths[pathId];
  const year = yearOfDay(s.day);
  const decade = Math.floor(year / 10) * 10;
  return MinigameInputSchema.parse({
    sessionId,
    archetype,
    skin: { id: `${def.skin}_${decade}s`, jobId: `path_${pathId}`, label: def.label, palette: `${decade}s` },
    intensity: 'standard',
    difficulty: clamp(0.2 + path.rank * 0.12 + path.heat / 250, 0, 1),
    year,
    city: s.city,
    attributes: Object.fromEntries(def.attributes.map((a) => [a, s.player.attributes[a]])),
    mastery: clamp(path.mastery ?? 0, 0, 20),
    targetDurationSec: def.seconds,
    params: { pathAction: actionId, path: pathId, rank: path.rank },
  });
}

/** Auto-resolve a path session with the engine's capped stat score (or a test runner). */
export function autoPathPerformance(sim: Sim, actionId: string, pathId: PathId, runner?: (input: MinigameInput) => MinigameResult | undefined): PathPerformance | undefined {
  const def = PATH_SESSIONS[actionId];
  if (!def) return undefined;
  const input = pathSessionInput(sim, actionId, pathId, def.archetypes[0]!, `auto-${actionId}-${sim.state.day}`);
  const result = runner?.(input) ?? capAutoResolve(input, autoResolveScore(input, def.attributes, sim.rng.minigame), { masteryGain: 0.15 });
  return { score: result.score, completed: result.completed, played: false, masteryGain: result.masteryGain, incidents: result.incidents };
}

const GRADE_WORDS: Record<Grade, string> = { fail: 'a disaster', poor: 'poorly', fair: 'fairly', good: 'well', excellent: 'superbly' };

/** Record a session; played ones are also written to the life log, and notable ones reach the Desk. */
export function recordSession(sim: Sim, rec: Omit<SessionRecord, 'day'>): void {
  const s = sim.state;
  const entry: SessionRecord = { day: s.day, ...rec };
  (s.sessions ??= []).push(entry);
  if (s.sessions.length > MAX_RECORDS) s.sessions.splice(0, s.sessions.length - MAX_RECORDS);
  if (rec.kind === 'path') s.stats.minigameSessions++;
  if (!rec.played) return;
  const how = rec.completed ? `It went ${GRADE_WORDS[rec.grade]}.` : 'You walked away before the end.';
  log(sim, { kind: 'system', title: `${rec.label} (played)`, text: how, eventId: `session_${rec.kind}`, significance: rec.grade === 'excellent' || rec.grade === 'fail' ? 3 : 1 });
  if (rec.grade !== 'excellent' && rec.grade !== 'fail') return;
  const good = rec.grade === 'excellent';
  const sender = rec.kind === 'shift' ? 'Your supervisor' : rec.path === 'intelligence' ? 'Head of section' : rec.path === 'military' ? 'Commanding officer' : rec.path === 'fame' ? 'Your agent' : 'A friend';
  const body =
    rec.kind === 'shift'
      ? good
        ? 'A short note to say that yesterday was noticed, and noticed favourably.'
        : 'A word about yesterday. It cannot happen again.'
      : good
        ? `"${rec.label}" went better than anyone expected. People are talking, in the right way.`
        : `"${rec.label}" went badly. People are talking, in the wrong way.`;
  addCorrespondence(sim, { kind: correspondenceKind(sim, rec.kind === 'shift' ? 'job_notice' : 'letter'), sender, subject: good ? 'Well done' : 'A word', body });
}
