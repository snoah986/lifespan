/**
 * Read-only view of World State for conditions and text (DECISIONS.md #67): `world.*` data paths.
 *
 *   world.anchors.<anchor>        true once the anchor is broken (false otherwise)
 *   world.anchorYears.<anchor>    whole years since it broke (undefined if it has not)
 *   world.divergence              how many anchors this life has broken
 *   world.diverged.<domain>       broken anchors per domain (politics, crime, fame, military, intelligence, history)
 *   world.unrest                  social unrest in basis points (laws and events move it)
 *   world.crackdown               true while a police crackdown follows a new underworld power in this city
 *   world.tension                 international temperature, 0–100 (strikes and wars push it up)
 *   world.wars                    active wars the player's country is fighting
 *   world.warWeariness            the worst weariness of any active war, 0–100
 *   world.sanctioned              true while any power sanctions the player's country
 *   world.averageWage             (resolved by sim.ts: needs the economy)
 *
 * Pure: reads GameState only, no imports beyond types and the calendar.
 */
import { yearsBetween, type Day } from './calendar';
import type { Condition } from './conditionTypes';
import type { GameState } from './state';

export const ANCHOR_DOMAINS = ['politics', 'crime', 'fame', 'military', 'intelligence', 'history'] as const;
export type AnchorDomain = (typeof ANCHOR_DOMAINS)[number];

/** Which part of the world an anchor belongs to, from its id. */
export function anchorDomain(anchor: string): AnchorDomain {
  if (/^(uk_pm|us_pres|nyc_mayor|london_mayor)_/.test(anchor)) return 'politics';
  if (anchor.startsWith('crime_')) return 'crime';
  if (anchor.startsWith('public_icon_')) return 'fame';
  if (anchor.startsWith('military_')) return 'military';
  if (anchor.startsWith('intel_')) return 'intelligence';
  return 'history';
}

/** The day an anchor broke, if it has (older saves have no record: treated as broken at the start of the record). */
export function anchorDay(state: GameState, anchor: string): Day | undefined {
  if (!state.brokenAnchors.includes(anchor)) return undefined;
  return state.anchorLog?.find((r) => r.anchor === anchor)?.day ?? state.player.birthDay;
}

export function crackdownActive(state: GameState): boolean {
  return (state.world?.crackdownUntil ?? -Infinity) > state.day && state.world?.crackdownCity === state.city;
}

/** Resolve `world.<...>` (everything except averageWage, which needs the economy). */
export function worldField(state: GameState, parts: readonly string[]): unknown {
  const [field, key] = parts;
  switch (field) {
    case 'anchors':
      return key ? state.brokenAnchors.includes(key) : undefined;
    case 'anchorYears': {
      const day = key ? anchorDay(state, key) : undefined;
      return day === undefined ? undefined : Math.floor(yearsBetween(day, state.day));
    }
    case 'divergence':
      return state.brokenAnchors.length;
    case 'diverged':
      return key ? state.brokenAnchors.filter((a) => anchorDomain(a) === key).length : undefined;
    case 'unrest':
      return state.policyModifiers.unrestBp;
    case 'crackdown':
      return crackdownActive(state);
    case 'tension':
      return state.world?.tension ?? 20;
    case 'wars':
      return (state.world?.wars ?? []).filter((war) => war.endedDay === undefined).length;
    case 'warWeariness': {
      const live = (state.world?.wars ?? []).filter((war) => war.endedDay === undefined);
      return live.reduce((worst, war) => Math.max(worst, war.weariness), 0);
    }
    case 'sanctioned':
      return (state.world?.sanctions ?? []).length > 0;
    default:
      return undefined;
  }
}

const refCache = new WeakMap<object, string[]>();

/** Anchors a condition reads through `world.anchors.*` / `world.anchorYears.*` (cached per condition object). */
export function anchorsReferenced(cond: Condition | undefined): string[] {
  if (!cond) return [];
  const hit = refCache.get(cond);
  if (hit) return hit;
  const out: string[] = [];
  const walk = (c: Condition) => {
    if ('all' in c) c.all.forEach(walk);
    else if ('any' in c) c.any.forEach(walk);
    else if ('not' in c) walk(c.not);
    else if ('path' in c) {
      const m = /^world\.(?:anchors|anchorYears)\.([a-z0-9_]+)$/.exec(c.path);
      if (m && !out.includes(m[1]!)) out.push(m[1]!);
    }
  };
  walk(cond);
  refCache.set(cond, out);
  return out;
}

/** Events that react to a freshly broken anchor (within two years) are four times as likely to be drawn. */
export const FRESH_ANCHOR_YEARS = 2;
export const FRESH_ANCHOR_BOOST = 4;

export function anchorWeightBoost(state: GameState, cond: Condition | undefined): number {
  for (const anchor of anchorsReferenced(cond)) {
    const day = anchorDay(state, anchor);
    if (day !== undefined && yearsBetween(day, state.day) <= FRESH_ANCHOR_YEARS) return FRESH_ANCHOR_BOOST;
  }
  return 1;
}
