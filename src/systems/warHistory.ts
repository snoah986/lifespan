/**
 * Historical war anchors and changed-timeline wars (A-WS-09).
 *
 * Real wars are anchored to their years. A player with influence can prevent or change a war before or during its
 * window; firing, preventing or changing a war breaks its World State anchor. Once the timeline has changed, new wars
 * can start from high tension. Every order resolves through the shared action flow and files an Inbox entry.
 */
import { commandsForces } from './uniform';
import { breakAnchor } from '../engine/anchors';
import { registerActionHandler, resolveAction, type ActionHandler } from '../engine/actions';
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { GameState, WarGoal, WarHistoryState } from '../engine/state';
import type { ActionOutcome } from '../contracts/actions';
import { WAR_COUNTRIES, startWarCampaign, warCountry, type WarCountry } from './war';
import { warAnchorDefinition } from '../world/worldPacks';

export interface HistoricalWarAnchor {
  id: string;
  anchorId: string;
  title: string;
  startYear: number;
  endYear: number;
  targetId: string;
  targetName: string;
  brief: string;
  changedGoal: WarGoal;
  changedNote: string;
}

/** Real historical wars, simplified into theatres. Real settings, fictional units and operations. */
export const HISTORICAL_WAR_ANCHORS: readonly HistoricalWarAnchor[] = [
  {
    id: 'korean_war_1950',
    anchorId: 'military_war_korea_1950',
    title: 'Korean War',
    startYear: 1950,
    endYear: 1953,
    targetId: 'korea',
    targetName: 'Korea',
    brief: 'A peninsula divided, a United Nations force committed, and a front that moves down and back up the map.',
    changedGoal: 'force_terms',
    changedNote: 'The Korean War takes a different course: a quicker push for terms instead of a long holding campaign.',
  },
  {
    id: 'suez_crisis_1956',
    anchorId: 'military_war_suez_1956',
    title: 'Suez Crisis',
    startYear: 1956,
    endYear: 1957,
    targetId: 'sinai',
    targetName: 'Egypt',
    brief: 'A canal, an ultimatum, and a week that divides allies as much as it divides the battlefield.',
    changedGoal: 'hold_regions',
    changedNote: 'The Suez campaign changes: the goal is no longer a push into the canal zone but holding what is already held.',
  },
  {
    id: 'falklands_war_1982',
    anchorId: 'military_war_falklands_1982',
    title: 'Falklands War',
    startYear: 1982,
    endYear: 1982,
    targetId: 'argentina',
    targetName: 'Argentina',
    brief: 'An invasion of islands in the South Atlantic, a task force sailing south, and a short, bitter campaign.',
    changedGoal: 'hold_regions',
    changedNote: 'The Falklands campaign changes: the goal is holding the approaches rather than taking new ground.',
  },
  {
    id: 'gulf_war_1991',
    anchorId: 'military_war_gulf_1991',
    title: 'Gulf War',
    startYear: 1991,
    endYear: 1991,
    targetId: 'iraq',
    targetName: 'Iraq',
    brief: 'A coalition, a deadline, an air campaign, and a ground campaign that lasts days rather than weeks.',
    changedGoal: 'hold_regions',
    changedNote: 'The Gulf campaign changes: the coalition stops short and sorts to hold what it has reached.',
  },
  {
    id: 'iraq_war_2003',
    anchorId: 'military_war_iraq_2003',
    title: 'Iraq War',
    startYear: 2003,
    endYear: 2004,
    targetId: 'iraq',
    targetName: 'Iraq',
    brief: 'A disputed case for war, a rapid advance, and an occupation that turns into something else.',
    changedGoal: 'force_terms',
    changedNote: 'The Iraq campaign changes: the aim is a negotiated settlement through military pressure, not a long occupation.',
  },
];

const BRIEFS: Record<string, string> = {
  vietnam_war_1955: 'Advisers first, then divisions. A war with no front line, and a television in every living room at home.',
  afghanistan_2001: 'Aircraft in the first weeks, and soldiers in the valleys after them. Everybody has a date in mind for coming home.',
};

export function warHistoryOf(sim: Sim): WarHistoryState {
  const s = sim.state;
  s.warHistory ??= { anchors: {}, changedTimeline: false, newWars: [] };
  s.warHistory.anchors ??= {};
  s.warHistory.newWars ??= [];
  return s.warHistory;
}

function packAnchor(sim: Sim, id: string): HistoricalWarAnchor | undefined {
  const fromPack = warAnchorDefinition(sim.content.warAnchors, id, sim.state.country);
  if (!fromPack) return sim.content.warAnchors.length ? undefined : HISTORICAL_WAR_ANCHORS.find((anchor) => anchor.id === id);
  const known = HISTORICAL_WAR_ANCHORS.find((anchor) => anchor.id === id);
  const ownSide = fromPack.sides.find((side) => side.id === fromPack.involves[sim.state.country]);
  const otherSide = fromPack.sides.find((side) => side.id !== ownSide?.id);
  const target = known ? warCountry(known.targetId) : undefined;
  return {
    id: fromPack.id,
    anchorId: known?.anchorId ?? `military_war_${fromPack.id}`,
    title: fromPack.name,
    startYear: fromPack.from,
    endYear: fromPack.to ?? fromPack.from,
    targetId: known?.targetId ?? fromPack.id,
    targetName: target?.name ?? otherSide?.label ?? 'the opposing forces',
    // Never the ending: this is read on the day it starts, and it may not end that way here.
    brief: known?.brief ?? BRIEFS[fromPack.id] ?? `${ownSide?.label ?? 'Your side'} against ${otherSide?.label ?? 'the other'}.`,
    changedGoal: known?.changedGoal ?? 'force_terms',
    changedNote: known?.changedNote ?? `The course of the ${fromPack.name} changes, and the end of the campaign is no longer certain.`,
  };
}

function historicalAnchorsFor(sim: Sim): HistoricalWarAnchor[] {
  if (!sim.content.warAnchors.length) return [...HISTORICAL_WAR_ANCHORS];
  return sim.content.warAnchors.flatMap((pack) => pack.wars)
    .filter((war) => war.involves[sim.state.country] !== undefined)
    .map((war) => packAnchor(sim, war.id))
    .filter((anchor): anchor is HistoricalWarAnchor => anchor !== undefined);
}

function anchorForAnchorId(sim: Sim, anchorId: string): HistoricalWarAnchor | undefined {
  return historicalAnchorsFor(sim).find((anchor) => anchor.id === anchorId || anchor.anchorId === anchorId);
}

/** A player can shape history with an office, a dictatorship, or senior command. */
export function canShapeHistory(sim: Sim): boolean {
  if (playerAge(sim) < 18) return false;
  const s = sim.state;
  return Boolean(s.politics?.office || s.politics?.regime || commandsForces(s));
}

function targetFor(anchor: HistoricalWarAnchor): WarCountry {
  return (
    warCountry(anchor.targetId) ?? {
      id: anchor.targetId,
      name: anchor.targetName,
      strength: 45,
      theatre: `${anchor.title} theatre`,
      goal: 'force_terms',
      regions: ['Border region', 'Supply route', 'Approach road'],
    }
  );
}

function activeWarFor(sim: Sim, targetId: string) {
  return (sim.state.world?.wars ?? []).find((war) => war.targetId === targetId && war.endedDay === undefined);
}

function refuse(outcome: string, text: string): ActionOutcome {
  return {
    ok: false,
    outcome,
    text,
    inbox: { title: 'History refused', text, tone: 'warning', importance: 2 },
    tags: ['refused'],
  };
}

export function anchorWindowOpen(anchor: HistoricalWarAnchor, year: number): boolean {
  return year >= anchor.startYear - 2 && year <= anchor.endYear + 1;
}

const preventHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const anchor = packAnchor(sim, String(request.inputs.anchorId ?? ''));
  if (!anchor) return refuse('missing_anchor', 'No such historical war.');
  if (!canShapeHistory(sim)) return refuse('no_influence', 'You have no office or command to change a war.');
  const history = warHistoryOf(sim);
  if (history.anchors[anchor.id]) return refuse('already_decided', `The ${anchor.title} has already been settled in this timeline.`);
  const year = yearOfDay(s.day);
  if (!anchorWindowOpen(anchor, year)) return refuse('outside_window', `The window to prevent the ${anchor.title} has passed.`);
  history.anchors[anchor.id] = 'prevented';
  history.changedTimeline = true;
  breakAnchor(sim, anchor.anchorId, 'war_history', `The ${anchor.title} is prevented. A changed timeline begins.`);
  s.world = { ...(s.world ?? {}), tension: clamp((s.world?.tension ?? 20) - 5, 0, 100) };
  const text = `You use your influence to prevent the ${anchor.title}. It does not happen here, and the record notes the divergence.`;
  log(sim, { kind: 'milestone', title: `War prevented: ${anchor.title}`, text, significance: 5, eventId: 'war_prevented' });
  return {
    ok: true,
    outcome: 'historical_war_prevented',
    text,
    inbox: { title: `War prevented: ${anchor.title}`, text, tone: 'good', importance: 5 },
    refs: { places: [anchor.targetName] },
    tags: ['war', 'history', 'prevented', anchor.id],
    data: { anchorId: anchor.id, changedTimeline: true },
  };
};

const changeHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const anchor = packAnchor(sim, String(request.inputs.anchorId ?? ''));
  if (!anchor) return refuse('missing_anchor', 'No such historical war.');
  if (!canShapeHistory(sim)) return refuse('no_influence', 'You have no office or command to change a war.');
  const history = warHistoryOf(sim);
  if (history.anchors[anchor.id] === 'prevented' || history.anchors[anchor.id] === 'changed') {
    return refuse('already_decided', `The ${anchor.title} has already been changed in this timeline.`);
  }
  const year = yearOfDay(s.day);
  if (!anchorWindowOpen(anchor, year)) return refuse('outside_window', `The window to change the ${anchor.title} has passed.`);
  let war = activeWarFor(sim, anchor.targetId);
  if (!war) {
    war = startWarCampaign(sim, targetFor(anchor), { goal: anchor.changedGoal });
  } else if (war.campaign) {
    war.campaign.goal = anchor.changedGoal;
  }
  history.anchors[anchor.id] = 'changed';
  history.changedTimeline = true;
  breakAnchor(sim, anchor.anchorId, 'war_history', anchor.changedNote);
  const text = `You change the course of the ${anchor.title}. ${anchor.changedNote}`;
  log(sim, { kind: 'milestone', title: `War changed: ${anchor.title}`, text, significance: 5, eventId: 'war_changed' });
  return {
    ok: true,
    outcome: 'historical_war_changed',
    text,
    inbox: { title: `War changed: ${anchor.title}`, text, tone: 'warning', importance: 5 },
    refs: { warIds: [war.id], places: [anchor.targetName] },
    tags: ['war', 'history', 'changed', anchor.id],
    data: { anchorId: anchor.id, warId: war.id, goal: anchor.changedGoal, changedTimeline: true },
  };
};

const startHistoricalHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const anchor = anchorForAnchorId(sim, String(request.inputs.anchorId ?? ''));
  if (!anchor) return refuse('missing_anchor', 'No such historical war.');
  const history = warHistoryOf(sim);
  if (history.anchors[anchor.id]) return refuse('already_decided', 'That historical war is already settled.');
  if (activeWarFor(sim, anchor.targetId)) return refuse('already_at_war', 'There is already a war on that front.');
  history.anchors[anchor.id] = 'fired';
  const war = startWarCampaign(sim, targetFor(anchor));
  const text = `The ${anchor.title} ${yearOfDay(s.day) > anchor.startYear ? 'is already being fought, and it is yours now' : 'begins'}. ${anchor.brief}`;
  log(sim, { kind: 'milestone', title: `Historical war: ${anchor.title}`, text, significance: 5, eventId: 'war_historical_start' });
  return {
    ok: true,
    outcome: 'historical_war_started',
    text,
    inbox: { title: `Historical war: ${anchor.title}`, text, tone: 'warning', importance: 4 },
    refs: { warIds: [war.id], places: [anchor.targetName] },
    tags: ['war', 'history', 'anchored', anchor.id],
    data: { anchorId: anchor.id, warId: war.id },
  };
};

const tensionWarHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const history = warHistoryOf(sim);
  if (!history.changedTimeline) return refuse('timeline_unchanged', 'Tension alone does not start a new war on the historical timeline.');
  if ((s.world?.tension ?? 20) < 50) return refuse('tension_too_low', 'Tension is too low for a new war to start.');
  const requested = String(request.inputs.targetId ?? '');
  const target = warCountry(requested) ?? WAR_COUNTRIES.find((country) => !activeWarFor(sim, country.id));
  if (!target) return refuse('no_target', 'There is no country left to fight.');
  if (activeWarFor(sim, target.id)) return refuse('already_at_war', 'There is already a war on that front.');
  const war = startWarCampaign(sim, target);
  history.newWars.push(war.id);
  history.lastTensionWarYear = yearOfDay(s.day);
  const text = `Tension across the changed timeline boils over. A new war starts with ${target.name} in the ${target.theatre}.`;
  log(sim, { kind: 'milestone', title: `New war from tension: ${target.name}`, text, significance: 5, eventId: 'war_tension_start' });
  return {
    ok: true,
    outcome: 'new_war_started',
    text,
    inbox: { title: `New war from tension: ${target.name}`, text, tone: 'warning', importance: 5 },
    refs: { warIds: [war.id], places: [target.name] },
    tags: ['war', 'history', 'tension', 'new_war', target.id],
    data: { warId: war.id, targetId: target.id },
  };
};

registerActionHandler('war', 'prevent_historical_war', preventHandler);
registerActionHandler('war', 'change_historical_war', changeHandler);
registerActionHandler('war', 'historical_war_start', startHistoricalHandler);
registerActionHandler('war', 'new_war_from_tension', tensionWarHandler);

export function preventHistoricalWar(sim: Sim, anchorId: string) {
  return resolveAction(sim, {
    system: 'war',
    kind: 'prevent_historical_war',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { anchorId },
    stream: 'political',
    refs: {},
  });
}

export function changeHistoricalWar(sim: Sim, anchorId: string) {
  return resolveAction(sim, {
    system: 'war',
    kind: 'change_historical_war',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { anchorId },
    stream: 'political',
    refs: {},
  });
}

/** Yearly history tick: fire due anchored wars and, in a changed timeline, let high tension start new wars. */
export function warHistoryTick(sim: Sim): void {
  const s = sim.state;
  if (!canShapeHistory(sim)) return;
  const year = yearOfDay(s.day);
  const history = warHistoryOf(sim);
  for (const anchor of historicalAnchorsFor(sim)) {
    if (history.anchors[anchor.id]) continue;
    if (year < anchor.startYear || year > anchor.endYear) continue;
    if (activeWarFor(sim, anchor.targetId)) continue;
    resolveAction(sim, {
      system: 'war',
      kind: 'historical_war_start',
      actor: { type: 'system', name: 'history' },
      origin: 'monthly_tick',
      inputs: { anchorId: anchor.id },
      stream: 'political',
    });
  }
  const tension = s.world?.tension ?? 20;
  if (!history.changedTimeline || tension < 50) return;
  if ((s.world?.wars ?? []).some((war) => war.endedDay === undefined)) return;
  const last = history.lastTensionWarYear ?? -99;
  if (year - last < 3) return;
  const odds = clamp(tension / 300, 0.1, 0.4);
  if (sim.rng.political.next() >= odds) return;
  const target = WAR_COUNTRIES.find((country) => !activeWarFor(sim, country.id));
  if (!target) return;
  resolveAction(sim, {
    system: 'war',
    kind: 'new_war_from_tension',
    actor: { type: 'system', name: 'tension' },
    origin: 'monthly_tick',
    inputs: { targetId: target.id },
    stream: 'political',
  });
}

export function warHistoryView(sim: Sim): { anchors: Record<string, 'fired' | 'prevented' | 'changed'>; changedTimeline: boolean; newWars: string[] } {
  const history = warHistoryOf(sim);
  return { anchors: { ...history.anchors }, changedTimeline: history.changedTimeline, newWars: [...history.newWars] };
}
