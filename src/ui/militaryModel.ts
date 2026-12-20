/**
 * Military screen model (B-WS-03, docs/WORLD_SYSTEMS.md §4): turn the service state and the systems/military.ts
 * rules into plain-word views for the screen. Pure: no React, no game writes, so every view is tested headlessly.
 * Rules live in systems/military.ts and systems/service.ts; this file only reads them.
 */
import type { Sim } from '../engine/sim';
import { playerAge } from '../engine/sim';
import type { GameState, ServiceBranch } from '../engine/state';
import {
  COMMAND_RANK,
  MILITARY_BRANCHES,
  POSTINGS,
  militaryEra,
  militaryRanks,
  militaryRules,
  promotionBoardReady,
  rankName,
} from '../systems/military';
import { SERVICE_BRANCH_LABELS, SERVICE_OPS, type ServiceOp } from '../systems/service';

export const BRANCH_BLURBS: Record<ServiceBranch, string> = {
  army: 'Soldiers and postings in the field.',
  navy: 'Ships, sea time and long deployments.',
  air_force: 'Squadrons, flight hours and readiness.',
  intel: 'Analysis, stations and covert work. Opens the Spy game.',
};

export const ERA_WORDS: Record<ReturnType<typeof militaryEra>, string> = {
  world_wars: 'World wars',
  cold_war: 'Cold War',
  modern: 'Modern era',
};

export function branchWord(branch: ServiceBranch): string {
  return SERVICE_BRANCH_LABELS[branch] ?? 'Service';
}

export function eraWord(s: GameState): string {
  return ERA_WORDS[militaryEra(s)] ?? 'Modern era';
}

/** A 0–100 meter in plain words (words before numbers). */
export function standingWord(value: number): string {
  if (value >= 75) return 'High';
  if (value >= 50) return 'Steady';
  if (value >= 25) return 'Low';
  return 'Critical';
}

export interface EnlistOptionView {
  branch: ServiceBranch;
  label: string;
  hint: string;
  startRank: string;
  reason?: string;
}

/** The four branches to enlist in, with the era's age rule as the lock reason. */
export function enlistOptions(sim: Sim): EnlistOptionView[] {
  const s = sim.state;
  const rules = militaryRules(sim);
  const age = playerAge(sim);
  let reason: string | undefined;
  if (s.service?.active) reason = 'You are already serving.';
  else if (age < rules.minAge) reason = `Recruitment starts at ${rules.minAge} in this era.`;
  else if (age > rules.maxAge) reason = `Recruitment closes at ${rules.maxAge}.`;
  return MILITARY_BRANCHES.map((branch) => ({
    branch,
    label: `Enlist in the ${branchWord(branch)}`,
    hint: BRANCH_BLURBS[branch],
    startRank: rankName(sim, branch, 0),
    ...(reason ? { reason } : {}),
  }));
}

export function joinWords(sim: Sim): string {
  const rules = militaryRules(sim);
  return `Ages ${rules.minAge} to ${rules.maxAge} in this era. You start at the bottom rank.`;
}

export interface PostingView {
  id: string;
  label: string;
  note: string;
  current: boolean;
}

/** Postings for the player's branch, with the current one marked. */
export function postingsFor(s: GameState): PostingView[] {
  const service = s.service;
  if (!service?.active) return [];
  return POSTINGS[service.branch].map((posting) => ({
    id: posting.id,
    label: posting.label,
    note: posting.note,
    current: service.postingId === posting.id || (!service.postingId && service.station === posting.label),
  }));
}

export interface OpView {
  id: ServiceOp;
  label: string;
  hint: string;
  reason?: string;
}

/** The four operations, with the engine's own lock reason for covert work. */
export function operationOptions(s: GameState): OpView[] {
  const service = s.service;
  return SERVICE_OPS.map((op) => {
    let reason: string | undefined;
    if (!service?.active) reason = 'You are not serving.';
    else if (op.id === 'covert' && service.branch !== 'intel' && service.rank < 3) {
      reason = 'Only intelligence or senior command runs covert operations.';
    }
    return { id: op.id, label: op.label, hint: op.hint, ...(reason ? { reason } : {}) };
  });
}

export interface PromotionView {
  next?: string;
  ready: boolean;
  needs: string[];
  daysToBoard: number;
  canSit: boolean;
  reason?: string;
  command: boolean;
  label: string;
}

/** The next rung, what the board wants, and when it sits. */
export function promotionView(sim: Sim): PromotionView {
  const s = sim.state;
  const service = s.service;
  if (!service?.active) {
    return { ready: false, needs: ['Join the armed forces'], daysToBoard: 0, canSit: false, command: false, label: 'Join the armed forces' };
  }
  const ready = promotionBoardReady(sim);
  if (service.rank >= COMMAND_RANK) {
    return { ready: false, needs: [], daysToBoard: 0, canSit: false, command: true, label: 'You hold command' };
  }
  const next = ready.next || rankName(sim, service.branch, service.rank + 1);
  const since = service.lastBoardDay ?? service.startDay ?? s.day;
  const daysToBoard = Math.max(0, 365 - (s.day - since));
  return {
    next,
    ready: ready.ready,
    needs: ready.needs,
    daysToBoard,
    canSit: daysToBoard === 0,
    ...(daysToBoard > 0 ? { reason: `The next board sits in ${daysToBoard} days.` } : {}),
    command: false,
    label: `Sit the promotion board for ${next}`,
  };
}

export interface LadderRung {
  name: string;
  current: boolean;
  reached: boolean;
}

/** The branch's rank ladder for the player's country and era, with the current rung marked. */
export function rankLadder(sim: Sim): LadderRung[] {
  const service = sim.state.service;
  if (!service?.active) return [];
  return militaryRanks(sim, service.branch).map((name, index) => ({
    name,
    current: index === service.rank,
    reached: index <= service.rank,
  }));
}

export function commandWords(s: GameState): { label: string; hint: string; held: boolean } {
  const held = Boolean(s.service?.active && s.service.command);
  if (held) {
    return { label: 'In command', hint: 'You hold command of a formation. When your country fights a war, you can plan the campaign from the War page.', held };
  }
  return { label: 'Not in command', hint: 'Command comes with the top rank, after four promotion boards.', held };
}

/** The branch's uniform, in one plain line for the page banner. */
export function uniformWords(branch: ServiceBranch): string {
  return `You wear the uniform of the ${branchWord(branch)}.`;
}
