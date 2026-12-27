/**
 * Story shifts: "Take charge" for the jobs that have no minigame, and the moment in the middle of an army tour or a
 * spy assignment. The words live in content/events/hard_shifts.yaml and mission_stories.yaml.
 *
 * The contract with content is flags only. A hard-shift event asks for `hard_shift`, which is raised here for the
 * instant of the check, so the ordinary event picker never sees one. Every outcome sets one result flag, and
 * `settleStory` turns it into a played shift, or into how prepared you are when the mission ends.
 */
import { cardFromEvent, castRoles, isEligible } from '../engine/events';
import type { Condition } from '../engine/conditionTypes';
import type { EventDef } from '../engine/eventTypes';
import { createRngSet } from '../engine/rng';
import type { Card } from '../engine/state';
import type { Sim } from '../engine/sim';
import { registerActionHandler, resolveAction } from '../engine/actions';

export const HARD_SHIFT = 'hard_shift';
/** At most one story shift a quarter: a crisis every week would only be a job. */
export const HARD_SHIFT_GAP_DAYS = 91;

export const STORY_RESULTS = {
  shift_went_well: { score: 0.85, masteryGain: 0.4 },
  shift_went_ok: { score: 0.6, masteryGain: 0.25 },
  shift_went_badly: { score: 0.3, masteryGain: 0.2 },
} as const;
type StoryResult = keyof typeof STORY_RESULTS;
const RESULTS = Object.keys(STORY_RESULTS) as StoryResult[];

type Mission = 'military' | 'intelligence';
const MISSION_BUSY = { military: 'deployment', intelligence: 'assignment' } as const;

function mentions(when: Condition | undefined, hit: (c: Condition) => boolean): boolean {
  if (!when) return false;
  if ('all' in when) return when.all.some((c) => mentions(c, hit));
  return hit(when);
}
const isHardShift = (ev: EventDef) => mentions(ev.when, (c) => 'flag' in c && c.flag === HARD_SHIFT);
const isMissionStory = (ev: EventDef, path: Mission) =>
  ev.category === 'military' && mentions(ev.when, (c) => 'path' in c && c.path === `player.paths.${path}.busy` && c.value === MISSION_BUSY[path]) && ev.choices.some((c) => c.outcomes.some((o) => o.effects.some((fx) => fx.type === 'set_flag' && fx.flag in STORY_RESULTS)));

/** Private streams, so asking for a story never shifts any other roll. */
const storySim = (sim: Sim, key: string): Sim => ({ ...sim, rng: createRngSet(`${sim.state.seed}:story:${key}:${sim.state.day}`) });

function withFlag<T>(sim: Sim, run: () => T): T {
  const p = sim.state.player;
  p.flags.push(HARD_SHIFT);
  try {
    return run();
  } finally {
    p.flags.splice(p.flags.lastIndexOf(HARD_SHIFT), 1);
  }
}

function hardShifts(sim: Sim): EventDef[] {
  const job = sim.state.player.job;
  if (!job || (job.lastStoryDay !== undefined && sim.state.day - job.lastStoryDay < HARD_SHIFT_GAP_DAYS)) return [];
  const pool = [...sim.content.events.values()].filter(isHardShift);
  return withFlag(sim, () => pool.filter((ev) => isEligible(sim, ev)));
}

export const hardShiftReady = (sim: Sim): boolean => hardShifts(sim).length > 0;

/** Raise a difficult day at work as a card, or nothing if there is none to be had. */
export function hardShiftCard(sim: Sim): Card | undefined {
  const pool = hardShifts(sim);
  const ss = storySim(sim, 'shift');
  while (pool.length > 0) {
    const ev = ss.rng.events.pick(pool);
    pool.splice(pool.indexOf(ev), 1);
    const roles = castRoles(ss, ev);
    if (!roles) continue;
    sim.state.player.job!.lastStoryDay = sim.state.day;
    return withFlag(sim, () => cardFromEvent(ss, ev, roles));
  }
  return undefined;
}

const startedShift = new WeakMap<Sim, Card | undefined>();
registerActionHandler('life', 'take_hard_shift', (sim) => {
  const card = hardShiftCard(sim);
  startedShift.set(sim, card);
  const text = card ? `A difficult day at work: ${card.title}.` : 'There is no difficult shift to take charge of today.';
  return { ok: Boolean(card), outcome: card ? 'shift_opened' : 'no_shift', text, ...(card ? { inbox: { title: 'A difficult day at work', text, tone: 'neutral' as const, importance: 2 } } : {}) };
});

/** The player's request to take charge is an action; choosing the resulting story card uses content_card_choice. */
export function takeHardShift(sim: Sim): Card | undefined {
  resolveAction(sim, { system: 'life', kind: 'take_hard_shift', actor: { type: 'player' }, origin: 'player_choice', stream: 'events' });
  const card = startedShift.get(sim);
  startedShift.delete(sim);
  return card;
}

/** Put one story in the middle of a tour or an assignment that starts today. */
export function scheduleMissionStory(sim: Sim, path: Mission, days: number): void {
  const all = [...sim.content.events.values()].filter((ev) => isMissionStory(ev, path));
  const fresh = all.filter((ev) => isEligible(sim, ev));
  const pool = fresh.length ? fresh : all;
  if (pool.length === 0) return;
  const r = storySim(sim, path).rng.events;
  sim.state.scheduled.push({ eventId: r.pick(pool).id, day: sim.state.day + r.int(Math.round(days * 0.25), Math.round(days * 0.7)), roles: {} });
}

/** After a choice: turn the result flag into consequences. Returns a line to add to the outcome, if it was a story. */
export function settleStory(sim: Sim, eventId: string): string {
  const p = sim.state.player;
  const result = RESULTS.find((r) => p.flags.includes(r));
  if (!result) return '';
  p.flags = p.flags.filter((f) => !(f in STORY_RESULTS));
  const { score, masteryGain } = STORY_RESULTS[result];
  const ev = sim.content.events.get(eventId);
  if (ev && isHardShift(ev)) {
    if (!p.job) return '';
    (p.job.playedShifts ??= []).push({ score, masteryGain, completed: true });
    return { shift_went_well: 'Your work this month will look the better for it.', shift_went_ok: 'It will pass as a fair month’s work.', shift_went_badly: 'It will not look good this month.' }[result];
  }
  const path = ev && (['military', 'intelligence'] as const).find((m) => isMissionStory(ev, m) && p.paths[m].busy === MISSION_BUSY[m]);
  if (!path) return '';
  p.paths[path].prepared = score;
  return { shift_went_well: 'It leaves you better placed for what is left of it.', shift_went_ok: 'You are no worse placed than before.', shift_went_badly: 'What is left of it will be harder.' }[result];
}
