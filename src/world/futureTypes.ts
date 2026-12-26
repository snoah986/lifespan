/** The generated future (owner request: speculative future engine). Data shapes only. */
import type { Day } from '../engine/calendar';
import type { GameState } from '../engine/state';

/** Slow forces, 0–100. Everything after 2026 follows from where these stand. */
export type Axis = 'watch' | 'water' | 'machines' | 'fairness' | 'order' | 'fear';
export type DecadeId = 'watched' | 'flooded' | 'rebuilt' | 'boom' | 'idle' | 'fair' | 'angry' | 'wartime' | 'ordinary';
export interface DecadeRecord { from: number; id: DecadeId; causes: string[] }
export interface FutureLeader { office: string; name: string; party: string; from: Day; to?: Day }
export interface FutureState {
  /** The last calendar year that has been worked out. */
  year: number;
  axes: Record<Axis, number>;
  decade?: DecadeRecord & { applied: Partial<GameState['policyModifiers']> };
  past: DecadeRecord[];
  leaders: FutureLeader[];
  /** Happenings already used, `decade:happening`. */
  used: string[];
}
