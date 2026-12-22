/**
 * Key moments: two to four chances in a big match, played one at a time in the swipe_moment minigame or decided from
 * skill. Only visible sport skills go to the module. What happens is the player's goals and assists in the real score.
 *
 * Pure. Rolls are keyed to the match, so opening or skipping the minigame moves no other stream.
 */
import { SwipeMomentContextSchema, type SwipeMomentContext } from '../contracts/sport';
import { yearOfDay } from '../engine/calendar';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { FootballLife } from '../engine/state';
import { MinigameInputSchema, MinigameResultSchema, type MinigameInput } from '../minigames/types';
import { momentOdds } from '../minigames/swipe_moment/odds';
import { footballPack, keyed } from './footballClubs';

const BY_POSITION: Record<string, readonly string[]> = {
  forward: ['one_on_one', 'edge_of_box', 'penalty', 'free_kick'],
  winger: ['cross', 'one_on_one', 'edge_of_box', 'through_ball'],
  midfielder: ['through_ball', 'edge_of_box', 'free_kick', 'penalty'],
  defender: ['through_ball', 'free_kick', 'cross', 'penalty'],
};

export function planMoments(sim: Sim, f: FootballLife, key: 'derby' | 'cup' | 'run_in', match: string): string[] {
  const pool = [...(BY_POSITION[f.me?.positionId ?? 'forward'] ?? BY_POSITION.forward!)];
  const rng = keyed(sim, `moments:${match}`);
  const n = key === 'derby' ? 2 : key === 'run_in' ? 3 : f.season?.cup && f.season.cup.round === f.season.cup.last ? 4 : 3;
  const out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.min(pool.length - 1, Math.floor(rng.next() * rng.next() * pool.length)), 1)[0]!);
  return out;
}

export function momentContext(sim: Sim, f: FootballLife, index: number): SwipeMomentContext | undefined {
  const m = f.matchday?.moments;
  const def = footballPack(sim)?.keyMoments.find((k) => k.id === m?.plan[index]);
  if (!m || !def || !f.me) return undefined;
  return SwipeMomentContextSchema.parse({
    sportId: 'football',
    momentId: def.id,
    kind: def.kind,
    skills: Object.fromEntries(def.skills.map((id) => [id, clamp(Math.round(f.me!.skills[id] ?? 8), 1, 20)])),
    defenders: def.defenders,
    keeper: def.keeper,
    pressure: clamp((f.matchday?.key === 'cup' ? 0.7 : f.matchday?.key === 'run_in' ? 0.6 : 0.45) + (f.matchday?.scenario === 'chasing' ? 0.15 : 0), 0, 1),
    chainIndex: index,
    chainLength: m.plan.length,
  });
}

export const momentLabel = (sim: Sim, id: string): string => footballPack(sim)?.keyMoments.find((k) => k.id === id)?.label ?? 'A chance';

/** Input for the next moment waiting to be played, or undefined when there is none. */
export function momentInput(sim: Sim, sessionId: string): MinigameInput | undefined {
  const f = sim.state.player.football;
  const m = f?.matchday?.moments;
  if (!f || !m || m.results.length >= m.plan.length) return undefined;
  const context = momentContext(sim, f, m.results.length);
  if (!context) return undefined;
  const s = sim.state;
  const young = playerAge(sim) < 16;
  const level = f.tier === 4 ? 0.7 : f.tier === 2 ? 0.5 : f.tier === 3 ? 0.5 : 0.35;
  return MinigameInputSchema.parse({
    sessionId,
    archetype: 'swipe_moment',
    skin: { id: young ? 'football_park' : f.tier >= 2 ? 'football_stadium' : 'football_park', jobId: 'footballer', label: momentLabel(sim, context.momentId), palette: `${Math.floor(yearOfDay(s.day) / 10) * 10}s` },
    intensity: 'standard',
    difficulty: level,
    year: yearOfDay(s.day),
    city: s.city,
    attributes: { coordination: s.player.attributes.coordination, stressTolerance: s.player.attributes.stressTolerance },
    mastery: 0,
    targetDurationSec: 20,
    params: { club: f.club, opponent: f.matchday!.opponent, home: f.matchday!.score?.[0] ?? 0, away: f.matchday!.score?.[1] ?? 0 },
    context,
  });
}

const isShot = (kind: SwipeMomentContext['kind']) => kind === 'shot' || kind === 'penalty' || kind === 'free_kick';

function settle(sim: Sim, f: FootballLife, success: boolean, played: boolean): void {
  const m = f.matchday!.moments!;
  const i = m.results.length;
  const ctx = momentContext(sim, f, i)!;
  // A pass or a cross still needs somebody to finish it.
  const goal = success && (isShot(ctx.kind) || keyed(sim, `finish:${f.season?.id}:${f.season?.scores.length}:${i}`).chance(0.6));
  m.results.push({ id: ctx.momentId, success, goal, played });
}

/** Take a played moment's result. Returns what happened and whether another moment follows. */
export function recordMoment(sim: Sim, raw: unknown): { text: string; more: boolean } {
  const f = sim.state.player.football;
  const m = f?.matchday?.moments;
  const result = MinigameResultSchema.parse(raw);
  if (!f || !m || !m.open || result.sessionId !== m.open || result.archetype !== 'swipe_moment') throw new Error('result is not for the open moment');
  if (result.autoResolved) throw new Error('auto-resolved results are not played moments');
  m.open = undefined;
  settle(sim, f, result.completed && (result.metrics.outcome ?? 0) >= 1, true);
  const last = m.results.at(-1)!;
  return { text: momentText(sim, last), more: m.results.length < m.plan.length };
}

function momentText(sim: Sim, r: { id: string; success: boolean; goal: boolean }): string {
  const label = momentLabel(sim, r.id);
  return `${label}: ${r.goal ? 'goal.' : r.success ? 'it comes off, but nobody finishes it.' : 'it does not come off.'}`;
}

/** Decide whatever was not played from skill, and add it all up. */
export function momentGoals(sim: Sim, f: FootballLife): { goals: number; assists: number } {
  const m = f.matchday!.moments!;
  m.open = undefined;
  while (m.results.length < m.plan.length) {
    const i = m.results.length;
    const ctx = momentContext(sim, f, i);
    if (!ctx) break;
    settle(sim, f, keyed(sim, `auto:${f.season?.id}:${f.season?.scores.length}:${i}`).chance(momentOdds(ctx)), false);
  }
  const kindOf = (id: string) => footballPack(sim)?.keyMoments.find((k) => k.id === id)?.kind ?? 'pass';
  const scored = m.results.filter((r) => r.goal);
  return { goals: scored.filter((r) => isShot(kindOf(r.id))).length, assists: scored.filter((r) => !isShot(kindOf(r.id))).length };
}
