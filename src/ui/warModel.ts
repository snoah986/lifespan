/**
 * War screen model (B-WS-05, docs/WORLD_SYSTEMS.md §6): turn the war campaign state from systems/war.ts into
 * plain-word views for the screen. Pure reads: nothing here starts a war, moves a month or signs a treaty.
 * Every rule lives in systems/war.ts and paths/politics.ts; this file only reads the state they wrote.
 */
import type { Sim } from '../engine/sim';
import type { GameState, WarCampaign, WarCampaignOutcome, WarGoal, WarPhase, WarPlan, WarRecord, WarRegionState } from '../engine/state';
import { WAR_PLAN_OPTIONS, canPlanWar, warCountry, type WarCountry } from '../systems/war';

const GOAL_WORDS: Record<WarGoal, string> = {
  take_region: 'Take a region',
  hold_regions: 'Hold your regions',
  force_terms: 'Force the enemy to terms',
  defend_ally: 'Defend your ally',
};

const GOAL_HINTS: Record<WarGoal, string> = {
  take_region: 'Take at least one region on the map.',
  hold_regions: 'Lose no region for two months.',
  force_terms: 'Break the enemy’s strength or take two regions.',
  defend_ally: 'Break the enemy’s strength or lose no region for two months.',
};

const PHASE_WORDS: Record<WarPhase, string> = {
  opening: 'Opening moves',
  stalemate: 'Stalemate',
  advance: 'Advancing',
  retreat: 'Retreating',
  peace_talks: 'Peace talks open',
  ended: 'Ended',
};

const CONTROL_WORDS: Record<WarRegionState['control'], string> = {
  taken: 'Taken',
  contested: 'Contested',
  lost: 'Lost',
};

const OUTCOME_WORDS: Record<WarCampaignOutcome, string> = {
  victory: 'Victory',
  defeat: 'Defeat',
  peace: 'Peace on the lines held',
  ceasefire: 'Ceasefire',
};

export function goalWord(goal: WarGoal): string {
  return GOAL_WORDS[goal] ?? 'War aims';
}

export function goalHint(goal: WarGoal): string {
  return GOAL_HINTS[goal] ?? 'The war cabinet sets the aim.';
}

export function phaseWord(phase: WarPhase): string {
  return PHASE_WORDS[phase] ?? 'Under way';
}

export function controlWord(control: WarRegionState['control']): string {
  return CONTROL_WORDS[control] ?? 'Contested';
}

export function outcomeWord(outcome: WarCampaignOutcome | undefined): string {
  return outcome ? (OUTCOME_WORDS[outcome] ?? 'Ended') : 'Ended';
}

/** A 0–100 war meter in plain words (words before numbers). */
export function strengthWord(value: number): string {
  if (value >= 70) return 'Strong';
  if (value >= 45) return 'Steady';
  if (value >= 25) return 'Low';
  return 'Critical';
}

/** War weariness at home in plain words. */
export function wearinessWord(value: number): string {
  if (value >= 55) return 'High';
  if (value >= 30) return 'Rising';
  return 'Low';
}

export function planWord(plan: WarPlan | undefined): string {
  if (!plan) return 'No plan set';
  const option = WAR_PLAN_OPTIONS.find((item) => item.id === plan);
  return option ? option.label : plan.replace(/_/g, ' ');
}

export function countryName(war: WarRecord): string {
  const found: WarCountry | undefined = warCountry(war.targetId);
  return found ? found.name : war.targetId.replace(/_/g, ' ');
}

export interface RegionView {
  id: string;
  name: string;
  control: WarRegionState['control'];
  controlWord: string;
}

export interface WarView {
  id: string;
  country: string;
  theatre: string;
  goal: WarGoal;
  goalText: string;
  goalHint: string;
  phase: WarPhase;
  phaseText: string;
  planText: string;
  turn: number;
  budgetWeeks: number;
  supply: number;
  supplyWord: string;
  morale: number;
  moraleWord: string;
  enemy: number;
  enemyWord: string;
  player: number;
  playerWord: string;
  weariness: number;
  wearinessWord: string;
  casualties: number;
  regions: RegionView[];
  taken: number;
  lost: number;
  /** The engine's public conditions for terms: talks open, weariness bites, or the enemy is weak. */
  peaceOpen: boolean;
  peaceOffered: boolean;
  canPlan: boolean;
  turnReason?: string;
}

export interface EndedWarView {
  id: string;
  country: string;
  outcome: string;
  casualties: number;
}

function viewOf(sim: Sim, war: WarRecord): WarView {
  const campaign = war.campaign;
  const regions: RegionView[] = (campaign?.regions ?? []).map((region) => ({
    id: region.id,
    name: region.name,
    control: region.control,
    controlWord: controlWord(region.control),
  }));
  const taken = regions.filter((region) => region.control === 'taken').length;
  const lost = regions.filter((region) => region.control === 'lost').length;
  const phase: WarPhase = campaign?.phase ?? 'opening';
  const peaceOpen = Boolean(campaign && (campaign.peaceOffered || phase === 'peace_talks' || war.weariness >= 45 || campaign.enemyStrength <= 40));
  const canPlan = canPlanWar(sim);
  let turnReason: string | undefined;
  if (phase === 'peace_talks' || phase === 'ended') turnReason = 'The campaign is waiting on peace talks.';
  return {
    id: war.id,
    country: countryName(war),
    theatre: campaign?.theatre ?? 'Frontier theatre',
    goal: campaign?.goal ?? 'force_terms',
    goalText: goalWord(campaign?.goal ?? 'force_terms'),
    goalHint: goalHint(campaign?.goal ?? 'force_terms'),
    phase,
    phaseText: phaseWord(phase),
    planText: planWord(campaign?.plan),
    turn: campaign?.turn ?? 0,
    budgetWeeks: campaign?.budgetWeeks ?? 6,
    supply: campaign?.supply ?? 0,
    supplyWord: strengthWord(campaign?.supply ?? 0),
    morale: campaign?.morale ?? 0,
    moraleWord: strengthWord(campaign?.morale ?? 0),
    enemy: campaign?.enemyStrength ?? 50,
    enemyWord: strengthWord(campaign?.enemyStrength ?? 50),
    player: campaign?.playerStrength ?? 50,
    playerWord: strengthWord(campaign?.playerStrength ?? 50),
    weariness: Math.round(war.weariness),
    wearinessWord: wearinessWord(war.weariness),
    casualties: war.casualties,
    regions,
    taken,
    lost,
    peaceOpen,
    peaceOffered: Boolean(campaign?.peaceOffered),
    canPlan,
    ...(turnReason ? { turnReason } : {}),
  };
}

/** Wars the country is fighting now, and wars already settled on the record. */
export function warViews(sim: Sim): { active: WarView[]; ended: EndedWarView[] } {
  const wars = sim.state.world?.wars ?? [];
  const active: WarView[] = [];
  const ended: EndedWarView[] = [];
  for (const war of wars) {
    if (war.endedDay === undefined) active.push(viewOf(sim, war));
    else {
      ended.push({
        id: war.id,
        country: countryName(war),
        outcome: outcomeWord(war.campaign?.outcome),
        casualties: war.casualties,
      });
    }
  }
  return { active, ended };
}

export interface PlanOptionView {
  id: WarPlan;
  label: string;
  hint: string;
  lawful: boolean;
  chosen: boolean;
  reason?: string;
}

/** Every campaign plan, lawful and unlawful, with the engine's own lock reasons. */
export function planOptions(sim: Sim, view: WarView): PlanOptionView[] {
  let reason: string | undefined;
  if (!view.canPlan) reason = 'Only a commander or the defence minister can plan the campaign.';
  else if (view.phase === 'peace_talks') reason = 'Peace talks are open; a new plan can wait.';
  else if (view.phase === 'ended') reason = 'The war is over.';
  return WAR_PLAN_OPTIONS.map((option) => ({
    id: option.id,
    label: option.label,
    hint: option.hint,
    lawful: option.lawful,
    chosen: view.planText === option.label,
    ...(reason ? { reason } : {}),
  }));
}

export type PeaceTerms = 'ceasefire' | 'status_quo' | 'victory';

export interface PeaceOptionView {
  id: PeaceTerms;
  label: string;
  hint: string;
  reason?: string;
}

/** The three peace terms. When neither side is ready, all three are locked with a plain reason. */
export function peaceOptions(view: WarView): PeaceOptionView[] {
  const locked = view.peaceOpen ? undefined : 'Neither side is ready for terms yet. Keep fighting or build more pressure.';
  return [
    {
      id: 'ceasefire',
      label: 'Sign a ceasefire',
      hint: 'Ends the war before total defeat. The guns stop; nobody calls it a victory.',
      ...(locked ? { reason: locked } : {}),
    },
    {
      id: 'status_quo',
      label: 'Peace on the lines held',
      hint: 'Nobody gains; the front freezes where it stands.',
      ...(locked ? { reason: locked } : {}),
    },
    {
      id: 'victory',
      label: 'Peace on your terms',
      hint: 'Signed only when the campaign’s goals are met and the other side accepts defeat.',
      ...(locked ? { reason: locked } : {}),
    },
  ];
}

/** Who plans the campaign, in plain words for the header. */
export function commandNote(sim: Sim): string {
  return canPlanWar(sim) ? 'You can plan the campaign.' : 'Politics and commanders plan the war.';
}

export function warStatus(sim: Sim): { active: number; ended: number; tension: string; canPlan: boolean } {
  const { active, ended } = warViews(sim);
  const tension = sim.state.world?.tension ?? 20;
  return {
    active: active.length,
    ended: ended.length,
    tension: tension >= 70 ? 'High' : tension >= 40 ? 'Rising' : 'Calm',
    canPlan: canPlanWar(sim),
  };
}

export function campaignOf(war: WarRecord): WarCampaign | undefined {
  return war.campaign;
}

export function stateWithWar(s: GameState): WarRecord[] {
  return s.world?.wars ?? [];
}
