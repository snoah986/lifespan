/**
 * The street layer's one door into the crime path: a monthly pass, the answers to its cards, and its actions.
 * Everything else lives in the modules it calls (belonging, street, knife, musicExit; justice in systems/localJustice).
 */
import type { Card } from '../engine/state';
import type { SceneResult } from '../contracts/city';
import type { Sim } from '../engine/sim';
import { childFoundAs } from '../systems/localJustice';
import { resolveStreetInjuryChoice } from '../systems/injuries';
import { ensureStreets } from '../world/streets';
import { resolveErrand, resolveGroom, tickBelonging } from './belonging';
import { knifeActions, resolveKnifeOffer, resolveRow, tickKnife } from './knife';
import { musicActions, releaseHow, resolvePull, resolveRelease, tickMusic } from './musicExit';
import { beefActions, resolveBeef, tickBeef } from './beef';
import { lineActions, resolveLine, tickLines } from './countyLines';
import { resolveMoment, tickMoments } from './streetMoments';
import type { ActionDef } from './paths';
import { adoptCareer, crewProgress, crewShare, streetActions, syncRivals, tidyTie } from './street';

export const streetLifeActions = (): ActionDef[] => [...streetActions(), ...knifeActions(), ...musicActions(), ...beefActions(), ...lineActions()];

/** One month. At most one card, and most months none. */
export function tickStreetLife(sim: Sim): Card | undefined {
  const layer = ensureStreets(sim);
  if (!layer) return undefined;
  const { st } = layer;
  st.ticks = (st.ticks ?? 0) + 1;
  tidyTie(sim);
  adoptCareer(sim);
  syncRivals(sim);
  crewShare(sim);
  return tickLines(sim, st) ?? tickBelonging(sim, st) ?? tickBeef(sim, st) ?? crewProgress(sim) ?? tickMusic(sim, st) ?? tickKnife(sim, st) ?? tickMoments(sim, st);
}

/** Bring an older save's crime career up to date on loading, so its page names real people and places at once. */
export function wakeStreets(sim: Sim): void {
  if (!ensureStreets(sim)) return;
  adoptCareer(sim);
  syncRivals(sim);
}

/** Answers a street card, or undefined if the card is not one. */
export function resolveStreetCard(sim: Sim, card: Card, choiceId: string, scene?: SceneResult): string | undefined {
  const id = card.eventId;
  if (id.startsWith('path_groom_')) return resolveGroom(sim, card, choiceId);
  if (id.startsWith('path_line_')) return resolveLine(sim, card, choiceId);
  if (id.startsWith('path_beef_') || id.startsWith('path_ride')) return resolveBeef(sim, card, choiceId);
  if (id.startsWith('path_moment_')) return resolveMoment(sim, card, choiceId);
  if (id === 'path_errand') return resolveErrand(sim, choiceId, childFoundAs(sim));
  if (id === 'path_knife') return resolveKnifeOffer(sim, choiceId);
  if (id === 'path_row') return resolveRow(sim, choiceId, scene);
  if (id.startsWith('path_street_injury_')) return resolveStreetInjuryChoice(sim, card, choiceId);
  if (id === 'path_pull') return resolvePull(sim, choiceId);
  if (id === 'path_release') {
    sim.state.queue.splice(1, 0, releaseHow(sim, choiceId));
    return 'You know the first line already.';
  }
  if (id.startsWith('path_release_')) return resolveRelease(sim, card, choiceId);
  return undefined;
}
