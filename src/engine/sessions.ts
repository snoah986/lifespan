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
  /**
   * Skin stem and stakes when the action is played as a live_performance or interrogation_vetting session
   * (DECISIONS.md #72): those modules pick their skin from keywords, and run 35 s for routine, 105 s for major stakes.
   */
  live?: { skin: string; major: boolean };
  /** Live Arena booking when the action is played as a live_arena session (its crowd comes from LIVE_ARENA_CROWDS). */
  arena?: LiveArenaBooking;
}

/**
 * Live Arena bookings and the stage/pitch crowd each one plays in front of. Mirrors the module's own alias table
 * (src/minigames/live_arena/skins.ts) without importing it: the booking name goes in the skin id, and the module
 * resolves the crowd from its keywords (film_broadcast → film set, pro_match → championship match).
 */
export const LIVE_ARENA_CROWDS = {
  concert_tour: { crowd: 'concert_tour', venue: 'Club to arena' },
  film_broadcast: { crowd: 'film_set', venue: 'Studio floor, take live' },
  pro_match: { crowd: 'championship_match', venue: 'The fixture, sold out' },
  election_debate: { crowd: 'election_debate', venue: 'Town hall, live debate' },
} as const;
export type LiveArenaBooking = keyof typeof LIVE_ARENA_CROWDS;

/** Skin, params and context additions for a live_arena session. */
export function liveArenaFields(booking: LiveArenaBooking, decade: number, major: boolean): { skinId: string; params: Record<string, unknown> } {
  const { crowd, venue } = LIVE_ARENA_CROWDS[booking];
  return { skinId: `${booking}_${decade}s`, params: { booking, crowd, venue, stakes: major ? 'major' : 'routine' } };
}

/** Path actions that can be played as a minigame session. Actions not listed here always resolve directly. */
export const PATH_SESSIONS: Readonly<Record<string, PathSessionDef>> = {
  crime_join: { archetypes: ['heist_ops', 'route_optimiser', 'order_juggling'], label: 'The drop', attributes: ['coordination', 'courage', 'memory'], skin: 'crime_street_hustle_drop', seconds: 75 },
  crime_job: { archetypes: ['heist_ops', 'route_optimiser', 'order_juggling'], label: 'The job', attributes: ['coordination', 'courage', 'analytical'], skin: 'crime_street_hustle_job', seconds: 90 },
  crime_operation: { archetypes: ['heist_ops', 'crisis_control', 'order_juggling', 'evidence_builder', 'route_optimiser'], label: 'The operation', attributes: ['analytical', 'assertiveness', 'networking'], skin: 'crime_syndicate_heist', seconds: 120 },
  crime_launder: { archetypes: ['heist_ops', 'negotiation', 'evidence_builder'], label: 'Cooking the books', attributes: ['mathAptitude', 'analytical', 'charisma'], skin: 'crime_turf_launder_books', seconds: 75 },
  // Deep crime operations (src/paths/crime.ts, DECISIONS.md #70). The heist board comes first; its skin is picked from the
  // id's keywords: street_hustle (lifts, motors, corners), syndicate_heist (crews, robberies), turf_launder (fences, books).
  crime_op_shoplift: { archetypes: ['heist_ops', 'order_juggling', 'route_optimiser'], label: 'The lift', attributes: ['coordination', 'courage', 'memory'], skin: 'crime_street_hustle_shop', seconds: 60 },
  crime_op_mugging: { archetypes: ['heist_ops', 'order_juggling', 'route_optimiser'], label: 'The mugging', attributes: ['courage', 'coordination', 'stressTolerance'], skin: 'crime_street_hustle_shop', seconds: 60 },
  crime_op_fence: { archetypes: ['heist_ops', 'negotiation', 'order_juggling'], label: 'The fence', attributes: ['charisma', 'networking', 'mathAptitude'], skin: 'crime_turf_launder_fence', seconds: 60 },
  crime_op_deal: { archetypes: ['heist_ops', 'order_juggling', 'route_optimiser'], label: 'The corner', attributes: ['networking', 'courage', 'memory'], skin: 'crime_street_hustle_corner', seconds: 75 },
  crime_op_burglary: { archetypes: ['heist_ops', 'route_optimiser', 'evidence_builder'], label: 'The burglary', attributes: ['coordination', 'analytical', 'courage'], skin: 'crime_syndicate_heist_burglary', seconds: 90 },
  crime_op_car_theft: { archetypes: ['heist_ops', 'route_optimiser', 'order_juggling'], label: 'The motor', attributes: ['coordination', 'courage', 'stressTolerance'], skin: 'crime_street_hustle_getaway', seconds: 75 },
  crime_op_fraud: { archetypes: ['heist_ops', 'evidence_builder', 'negotiation'], label: 'The scam', attributes: ['analytical', 'mathAptitude', 'charisma'], skin: 'crime_turf_launder_fraud', seconds: 90 },
  crime_op_armed_robbery: { archetypes: ['heist_ops', 'crisis_control', 'route_optimiser'], label: 'The robbery', attributes: ['courage', 'stressTolerance', 'coordination'], skin: 'crime_syndicate_heist_robbery', seconds: 120 },
  crime_op_heist: { archetypes: ['heist_ops', 'crisis_control', 'evidence_builder', 'route_optimiser'], label: 'The heist', attributes: ['analytical', 'assertiveness', 'coordination'], skin: 'crime_syndicate_heist', seconds: 150 },
  crime_op_protection: { archetypes: ['negotiation', 'crisis_control'], label: 'The rounds', attributes: ['assertiveness', 'charisma', 'courage'], skin: 'crime_protection', seconds: 90 },
  crime_op_smuggling: { archetypes: ['heist_ops', 'route_optimiser', 'crisis_control'], label: 'The shipment', attributes: ['analytical', 'networking', 'stressTolerance'], skin: 'crime_street_hustle_smuggling', seconds: 120 },
  crime_op_supply_line: { archetypes: ['heist_ops', 'route_optimiser', 'crisis_control'], label: 'The line', attributes: ['networking', 'assertiveness', 'stressTolerance'], skin: 'crime_street_hustle_smuggling', seconds: 120 },
  crime_op_syndicate: { archetypes: ['heist_ops', 'crisis_control', 'negotiation'], label: 'The table', attributes: ['assertiveness', 'networking', 'analytical'], skin: 'crime_syndicate_heist_table', seconds: 120 },
  prison_appeal: { archetypes: ['evidence_builder', 'negotiation'], label: 'The appeal', attributes: ['intelligence', 'publicSpeaking', 'analytical'], skin: 'crime_appeal', seconds: 90 },
  prison_escape: { archetypes: ['heist_ops', 'crisis_control', 'route_optimiser'], label: 'The escape attempt', attributes: ['analytical', 'coordination', 'courage'], skin: 'crime_syndicate_heist', seconds: 120 },
  // Deep fame lanes (src/paths/fame.ts, DECISIONS.md #71).
  fame_single: { archetypes: ['music_composition', 'live_performance', 'order_juggling'], label: 'The single', attributes: ['creativity', 'charisma', 'coordination'], skin: 'fame_studio', seconds: 75, live: { skin: 'music_band_session', major: false } },
  fame_album: { archetypes: ['music_composition', 'live_performance', 'order_juggling'], label: 'The album', attributes: ['creativity', 'resilience', 'coordination'], skin: 'fame_studio', seconds: 120, live: { skin: 'music_band_session', major: true } },
  fame_domestic_tour: { archetypes: ['live_arena', 'live_performance', 'route_optimiser', 'order_juggling'], label: 'The domestic tour', attributes: ['stamina', 'charisma', 'analytical'], skin: 'fame_tour', seconds: 120, live: { skin: 'concert_tour', major: false }, arena: 'concert_tour' },
  fame_world_tour: { archetypes: ['live_arena', 'live_performance', 'route_optimiser', 'crisis_control'], label: 'The world tour', attributes: ['stamina', 'charisma', 'analytical'], skin: 'fame_tour', seconds: 150, live: { skin: 'concert_tour', major: true }, arena: 'concert_tour' },
  fame_audition: { archetypes: ['negotiation', 'order_juggling'], label: 'The audition', attributes: ['charisma', 'appearance', 'empathy'], skin: 'fame_audition', seconds: 60 },
  fame_film: { archetypes: ['live_arena', 'crisis_control', 'order_juggling'], label: 'The shoot', attributes: ['charisma', 'empathy', 'stamina'], skin: 'fame_film_set', seconds: 120, live: { skin: 'film_set', major: true }, arena: 'film_broadcast' },
  fame_series: { archetypes: ['order_juggling', 'negotiation'], label: 'The series', attributes: ['charisma', 'memory', 'stamina'], skin: 'fame_tv_set', seconds: 90 },
  fame_big_match: { archetypes: ['live_arena', 'live_performance', 'athletic_match', 'training_circuit'], label: 'The big match', attributes: ['fitness', 'coordination', 'stamina'], skin: 'fame_stadium', seconds: 120, live: { skin: 'match_day_final', major: true }, arena: 'pro_match' },
  fame_season: { archetypes: ['training_circuit', 'athletic_match'], label: 'Pre-season', attributes: ['fitness', 'stamina', 'resilience'], skin: 'fame_training', seconds: 90 },
  fame_transfer: { archetypes: ['negotiation'], label: 'The transfer', attributes: ['assertiveness', 'charisma', 'networking'], skin: 'fame_boardroom', seconds: 75 },
  fame_upload: { archetypes: ['order_juggling', 'source_verification'], label: 'The post', attributes: ['creativity', 'humour', 'charisma'], skin: 'fame_creator', seconds: 60 },
  fame_livestream: { archetypes: ['live_performance', 'crisis_control', 'order_juggling'], label: 'Going live', attributes: ['charisma', 'humour', 'stressTolerance'], skin: 'fame_creator', seconds: 90, live: { skin: 'livestream', major: false } },
  fame_collab: { archetypes: ['negotiation'], label: 'The brand deal', attributes: ['charisma', 'networking', 'assertiveness'], skin: 'fame_deal', seconds: 75 },
  fame_book: { archetypes: ['evidence_builder', 'source_verification'], label: 'The manuscript', attributes: ['languageAptitude', 'creativity', 'resilience'], skin: 'fame_study', seconds: 120 },
  fame_tv_appearance: { archetypes: ['live_performance', 'negotiation', 'crisis_control'], label: 'The sofa', attributes: ['charisma', 'humour', 'publicSpeaking'], skin: 'fame_tv_set', seconds: 60, live: { skin: 'talk_show', major: false } },
  fame_present: { archetypes: ['live_arena', 'live_performance', 'order_juggling', 'crisis_control'], label: 'The show', attributes: ['publicSpeaking', 'charisma', 'memory'], skin: 'fame_tv_set', seconds: 90, live: { skin: 'broadcast_live', major: false }, arena: 'film_broadcast' },
  fame_interview: { archetypes: ['interrogation_vetting', 'negotiation', 'crisis_control'], label: 'The interview', attributes: ['charisma', 'publicSpeaking', 'humour'], skin: 'fame_press', seconds: 60, live: { skin: 'press_interview', major: false } },
  fame_feud: { archetypes: ['interrogation_vetting', 'crisis_control', 'negotiation'], label: 'The feud', attributes: ['humour', 'assertiveness', 'charisma'], skin: 'fame_press', seconds: 60, live: { skin: 'press_feud', major: false } },
  fame_gig: { archetypes: ['live_arena', 'live_performance', 'music_composition', 'order_juggling'], label: 'The show', attributes: ['creativity', 'charisma', 'publicSpeaking'], skin: 'fame_stage', seconds: 90, live: { skin: 'concert_stage', major: false }, arena: 'concert_tour' },
  fame_tour: { archetypes: ['route_optimiser', 'order_juggling'], label: 'Planning the tour', attributes: ['stamina', 'charisma', 'analytical'], skin: 'fame_tour', seconds: 120 },
  fame_endorse: { archetypes: ['negotiation', 'evidence_builder'], label: 'The deal', attributes: ['charisma', 'assertiveness', 'empathy'], skin: 'fame_deal', seconds: 75 },
  fame_comeback: { archetypes: ['crisis_control', 'live_performance', 'music_composition', 'negotiation', 'order_juggling'], label: 'The comeback', attributes: ['charisma', 'resilience', 'creativity'], skin: 'fame_comeback', seconds: 120, live: { skin: 'comeback_concert', major: true } },
  fame_charity: { archetypes: ['negotiation', 'order_juggling'], label: 'The fundraiser', attributes: ['empathy', 'charisma', 'networking'], skin: 'fame_deal', seconds: 75 },
  // Military and intelligence sessions prefer the games whose skins theme them as an ops room or a security interview;
  // the skin ids carry the words those resolvers look for (military / ops, security / vetting).
  military_commission: { archetypes: ['training_circuit', 'interrogation_vetting', 'negotiation', 'evidence_builder'], label: 'Selection board', attributes: ['intelligence', 'assertiveness', 'fitness'], skin: 'military_board_security', seconds: 90 },
  military_deploy: { archetypes: ['crisis_control', 'surveillance_monitor', 'route_optimiser'], label: 'The patrol', attributes: ['courage', 'coordination', 'stamina'], skin: 'military_patrol', seconds: 120 },
  military_course: { archetypes: ['training_circuit', 'crisis_control', 'evidence_builder', 'conveyor_rhythm'], label: 'The field exercise', attributes: ['fitness', 'stamina', 'analytical'], skin: 'military_course', seconds: 90 },
  intel_apply: { archetypes: ['interrogation_vetting', 'negotiation', 'evidence_builder'], label: 'The interview', attributes: ['intelligence', 'empathy', 'stressTolerance'], skin: 'intel_interview_security', seconds: 90 },
  intel_vetting: { archetypes: ['interrogation_vetting', 'negotiation', 'evidence_builder'], label: 'Vetting', attributes: ['stressTolerance', 'empathy', 'memory'], skin: 'intel_vetting', seconds: 75, live: { skin: 'security_vetting', major: true } },
  intel_assignment: { archetypes: ['crisis_control', 'evidence_builder', 'surveillance_monitor', 'route_optimiser'], label: 'The field', attributes: ['intelligence', 'languageAptitude', 'stressTolerance'], skin: 'intel_field', seconds: 120 },
};

/** Adaptive session length for live and press sessions: routine work is short, the big night is long. */
export const ROUTINE_SECONDS = 35;
export const MAJOR_SECONDS = 105;
export const stakeSeconds = (major: boolean): number => (major ? MAJOR_SECONDS : ROUTINE_SECONDS);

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
  const live = def.live && (archetype === 'live_performance' || archetype === 'interrogation_vetting' || archetype === 'live_arena') ? def.live : undefined;
  const arena = archetype === 'live_arena' && def.arena ? liveArenaFields(def.arena, decade, live?.major ?? false) : undefined;
  return MinigameInputSchema.parse({
    sessionId,
    archetype,
    skin: { id: arena?.skinId ?? `${live?.skin ?? def.skin}_${decade}s`, jobId: `path_${pathId}`, label: def.label, palette: `${decade}s` },
    intensity: 'standard',
    difficulty: clamp(0.2 + path.rank * 0.12 + path.heat / 250, 0, 1),
    year,
    city: s.city,
    attributes: Object.fromEntries(def.attributes.map((a) => [a, s.player.attributes[a]])),
    mastery: clamp(path.mastery ?? 0, 0, 20),
    targetDurationSec: live ? stakeSeconds(live.major) : def.seconds,
    params: { pathAction: actionId, path: pathId, rank: path.rank, stakes: live ? (live.major ? 'major' : 'routine') : 'standard', ...arena?.params },
    ...(live ? { context: { city: s.city, year, clout: Math.round(path.clout ?? 0), reputation: Math.round(path.reputation ?? 50), pressHeat: Math.round(path.heat) } } : {}),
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
