/**
 * Spy screen model (B-WS-04, docs/WORLD_SYSTEMS.md §5): turn the spy state, its missions and its asset NPCs into
 * plain-word views for the screen. Pure reads: nothing here generates a mission or rolls a die. Missions are created
 * by the systems action `requestSpyBriefing`; this file only reads what is already on the books.
 */
import type { GameState, SpyAsset, SpyMission, SpyMissionSource } from '../engine/state';

export const SOURCE_WORDS: Record<SpyMissionSource, string> = {
  war: 'From a war',
  history: 'From the year you live in',
  tension: 'From world tension',
};

export function sourceWord(source: SpyMissionSource): string {
  return SOURCE_WORDS[source] ?? 'From the desk';
}

/** Mission difficulty in plain words (the engine rates it 2 to 4). */
export function difficultyWord(difficulty: number): string {
  if (difficulty >= 4) return 'Very hard';
  if (difficulty === 3) return 'Hard';
  if (difficulty === 2) return 'Steady';
  return 'Easy';
}

export function statusWord(status: SpyMission['status']): string {
  if (status === 'blown') return 'Blown';
  if (status === 'done') return 'Done';
  return 'Open';
}

/** An asset's loyalty in plain words. */
export function assetWord(value: number): string {
  if (value >= 75) return 'High';
  if (value >= 50) return 'Steady';
  if (value >= 25) return 'Low';
  return 'Critical';
}

/** An asset's exposure in plain words: for exposure, low is good. */
export function exposureWord(value: number): string {
  if (value >= 75) return 'High';
  if (value >= 50) return 'Rising';
  if (value >= 25) return 'Steady';
  return 'Low';
}

/** World tension in plain words for the header. */
export function tensionWord(tension: number): string {
  if (tension >= 70) return 'High';
  if (tension >= 40) return 'Rising';
  return 'Calm';
}

export function enemyName(target: string): string {
  return target.replace(/_/g, ' ') || 'a rival power';
}

export interface MissionView {
  id: string;
  title: string;
  brief: string;
  target: string;
  source: string;
  difficulty: string;
  reward: string;
  lawfulOnly: boolean;
}

/** Open taskings on the mission board, in the order the desk generated them. */
export function openMissions(s: GameState): MissionView[] {
  return (s.spy?.missions ?? [])
    .filter((mission) => mission.status === 'open')
    .map((mission) => ({
      id: mission.id,
      title: mission.title,
      brief: mission.brief,
      target: enemyName(mission.target),
      source: sourceWord(mission.source),
      difficulty: difficultyWord(mission.difficulty),
      reward: `Gains ${mission.rewardIntel} points of intelligence`,
      lawfulOnly: mission.source === 'history' && mission.title.includes('Wartime'),
    }));
}

export interface DebriefView {
  id: string;
  title: string;
  target: string;
  status: string;
  blown: boolean;
}

/** Closed missions waiting as debriefs, newest last. */
export function debriefs(s: GameState): DebriefView[] {
  return (s.spy?.missions ?? [])
    .filter((mission) => mission.status !== 'open')
    .map((mission) => ({
      id: mission.id,
      title: mission.title,
      target: enemyName(mission.target),
      status: statusWord(mission.status),
      blown: mission.status === 'blown',
    }));
}

export interface AssetView {
  id: string;
  npcId: string;
  name: string;
  role: string;
  loyalty: number;
  exposure: number;
  loyaltyWord: string;
  exposureWord: string;
  metYear?: number;
}

/** Active assets as named people from the world, not as a row of numbers. */
export function assetViews(s: GameState): AssetView[] {
  return (s.spy?.assets ?? [])
    .filter((asset) => asset.active && s.npcs[asset.npcId])
    .map((asset) => {
      const npc = s.npcs[asset.npcId]!;
      const view: AssetView = {
        id: asset.id,
        npcId: asset.npcId,
        name: `${npc.firstName} ${npc.surname}`,
        role: asset.role,
        loyalty: asset.loyalty,
        exposure: asset.exposure,
        loyaltyWord: assetWord(asset.loyalty),
        exposureWord: exposureWord(asset.exposure),
      };
      return view;
    });
}

/** Assets the service has lost: burned, or no longer in the world. */
export function burnedAssets(s: GameState): number {
  return (s.spy?.assets ?? []).filter((asset) => !asset.active || !s.npcs[asset.npcId]).length;
}

/** Whether an asset can run a mission at all. */
export function runReason(s: GameState, mission: MissionView, method: 'lawful' | 'unlawful'): string | undefined {
  if (!assetViews(s).length) return 'Recruit an asset first. An operation needs a person on the ground.';
  if (method === 'unlawful' && mission.lawfulOnly) {
    return 'In this wartime setting, headquarters will authorise only a lawful method.';
  }
  return undefined;
}

export interface MethodOptionView {
  id: 'lawful' | 'unlawful';
  label: string;
  hint: string;
  reason?: string;
}

/** The lawful and unlawful methods for one mission, always side by side. */
export function methodOptions(s: GameState, mission: MissionView): MethodOptionView[] {
  return [
    {
      id: 'lawful',
      label: 'Run it the lawful way',
      hint: 'Tradecraft and patience. Lower odds, but the asset and the embassy stay calm.',
      ...(runReason(s, mission, 'lawful') ? { reason: runReason(s, mission, 'lawful') } : {}),
    },
    {
      id: 'unlawful',
      label: 'Run it the unlawful way',
      hint: 'Bribery, break-ins or pressure on people. Better odds, more exposure, and a real chance of a diplomatic incident.',
      ...(runReason(s, mission, 'unlawful') ? { reason: runReason(s, mission, 'unlawful') } : {}),
    },
  ];
}

export interface SpyStatusWords {
  intel: number;
  open: number;
  assets: number;
  burned: number;
  tension: string;
  hasBooks: boolean;
}

export function spyStatus(s: GameState): SpyStatusWords {
  const assets = assetViews(s);
  return {
    intel: s.spy?.intel ?? 0,
    open: openMissions(s).length,
    assets: assets.length,
    burned: burnedAssets(s),
    tension: tensionWord(s.world?.tension ?? 20),
    hasBooks: Boolean(s.spy && (s.spy.missions.length > 0 || s.spy.assets.length > 0 || s.spy.intel > 0)),
  };
}
