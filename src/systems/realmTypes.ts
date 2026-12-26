/** What a leader's country remembers between months (systems/realm.ts). Plain data, so it saves with everything else. */
import type { Day } from '../engine/calendar';
import type { GameState } from '../engine/state';
import type { Country } from '../world/historyTypes';

export type Dept = 'health' | 'schools' | 'police' | 'army' | 'works';
export type NationId = 'us' | 'uk' | 'france' | 'germany' | 'russia' | 'china' | 'india' | 'japan';
export type ProjectId = 'motorway' | 'dam' | 'homes' | 'rail' | 'network' | 'space' | 'bomb' | 'capital';
export type Level = 0 | 1 | 2 | 3 | 4;

export interface RegionState {
  mood: number; jobs: number; crime: number;
  /** Goodwill or resentment from something you did there. It fades. */
  boost: number;
  /** Work brought by something you built there. It stays. */
  built: number;
  /** What you told them you would do, and by when. */
  promise?: { dept: Dept; by: Day };
  occupied?: boolean;
}
export interface MinisterState { npcId: string; since: Day; skill: number; loyal: number }
export interface ProjectState { id: ProjectId; regionId?: string; started: Day; paid: number; needs: number; paused?: boolean; late: number }
export interface NationState {
  trust: number;
  trade?: boolean; ally?: boolean;
  /** Who has cut whom off. */
  ban?: 'you' | 'them';
  /** Which leader you last dealt with, so a new face can be noticed. */
  term: number;
  memory: { day: Day; text: string }[];
}
export interface RealmState {
  country: Country;
  since: Day;
  budget: Record<Dept, Level>;
  /** How well each part works, 0–100. It follows the money slowly. */
  quality: Record<Dept, number>;
  /** In hundredths of an ordinary month's income: 100 is one month's worth. */
  bank: number;
  owed: number;
  /** How far printed money has pushed prices up, 0–100. */
  prices: number;
  regions: Record<string, RegionState>;
  ministers: Partial<Record<Dept, MinisterState>>;
  projects: ProjectState[];
  done: { id: ProjectId; day: Day; regionId?: string }[];
  nations: Partial<Record<NationId, NationState>>;
  /** Big personal moves used this month. */
  moves: { month: number; used: number };
  /** Months in a row that people have had enough. */
  bad: number;
  /** What happened last month, newest first. */
  news: { day: Day; text: string; good?: boolean }[];
  /** What this has moved in the wider game, so leaving puts it back. */
  applied: Partial<GameState['policyModifiers']>;
  lastCard: Day;
  /** The day somebody was seen counting your ships. */
  warned?: Day;
}
