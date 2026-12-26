/**
 * Big jobs held as an ordinary job (DECISIONS #86): seven rungs each with its own work, things that land on the desk, and
 * choices that change something outside it. Pure data; the rules are systems/bigJobs.ts.
 *
 * In the text, {n} {full} {he} {him} {his} {He} stand for the person it is about.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { GameState, SeatId } from '../../engine/state';
import type { Country } from '../../world/historyTypes';
import type { IncidentKind } from '../../contracts/incidents';

type PolicyModifiers = GameState['policyModifiers'];
export type Rung = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type BigJobId = 'doctor' | 'police_officer' | 'journalist' | 'teacher' | 'scientist' | 'bank_teller';

/** What comes of something. Money is in weeks of average pay. */
export interface Effect {
  text: string;
  /** What people in the trade think of you, and what would come out if somebody looked. */
  name?: number;
  dirt?: number;
  cash?: number;
  stress?: number;
  happy?: number;
  health?: number;
  /** The person it was about. */
  liking?: number;
  grudge?: number;
  favour?: number;
  /** Police interest in you. */
  heat?: number;
  /** The country's dials, for good. */
  mods?: Partial<PolicyModifiers>;
  /** The papers print it. */
  news?: 'good' | 'bad';
}
export interface Way {
  id: string;
  label: string;
  hint: string;
  good: Effect;
  /** Chance of `good` for an ordinary person; without it `good` always happens. */
  odds?: number;
  bad?: Effect;
}
/** Something on the desk. */
export interface Matter {
  id: string;
  from: Rung;
  to: Rung;
  who: string;
  ages: readonly [number, number];
  /** Only where the story needs it. */
  sex?: 'female' | 'male';
  title: string;
  body: string;
  ways: readonly Way[];
}
export type PowerGroup = 'climb' | 'country' | 'quiet';
export interface Power extends Way {
  group: PowerGroup;
  from: Rung;
  days: number;
  /** Costs this many weeks of pay up front. */
  cost?: number;
  /** Handled in systems/bigJobs.ts, because it touches somebody or something real. */
  real?: 'solve' | 'bury' | 'expose' | 'treat' | 'own_child' | 'loan_friend';
}
export interface BigJob {
  id: BigJobId;
  titles: Record<Country, readonly [string, string, string, string, string, string, string]>;
  work: readonly [string, string, string, string, string, string, string];
  /** Pay on each rung against the job's own three grades. Modelled: docs/research/PAY.md. */
  pay: readonly [number, number, number, number, number, number, number];
  /** What helps, when something is a gamble. */
  knack: readonly [VisibleAttributeId, VisibleAttributeId];
  matters: readonly Matter[];
  powers: readonly Power[];
  /** What it is called when the hidden things come out. */
  fall: string;
}

/**
 * The same desk and choices for a life that has its own page and its own ranks: sport, spying, performing, crime, the
 * crown, a company. Where somebody stands comes from that page; the rules are systems/seats.ts.
 */
export type { SeatId };
export interface SeatMatter extends Matter { lanes?: readonly string[] }
export interface SeatPower extends Way { group: PowerGroup; from: Rung; to?: Rung; days: number; cost?: number }
export interface Seat {
  id: SeatId;
  /** What it is in court when it comes out, and what it is called when it does. */
  crime: readonly [IncidentKind, string];
  fall: string;
  knack: readonly [VisibleAttributeId, VisibleAttributeId];
  /** Why something is not open yet, by the rung it opens on. */
  later: Partial<Record<Rung, string>>;
  matters: readonly SeatMatter[];
  powers: readonly SeatPower[];
}
