/** The Run — everything there is to know about a drive in progress. Pure data, advanced by logic.ts. */
import type { BotWarning } from '../kit/bot';
import type { MinigameInput } from '../types';
import type { City, OnEdge, PathLine, Prop, Pt, Rect } from './city';
import type { RouteSkin, StopKind } from './skins';
import type { Vehicle } from './vehicle';

/** Something that just happened, for the eyes and ears. The simulation never reads these back. */
export type CueKind =
  | 'horn' | 'bump' | 'crash' | 'slide' | 'boost' | 'leap' | 'board' | 'glass' | 'cheer' | 'siren' | 'lost' | 'seen' | 'knock' | 'splash'
  | 'late' | 'door' | 'beat' | 'whistle' | 'pole' | 'jolt' | 'spill' | 'near' | 'kerb' | 'last' | 'served' | 'geyser';
export interface Cue { readonly kind: CueKind; readonly x: number; readonly y: number; readonly n: number; readonly a: number }

export interface Speech { text: string; atMs: number; untilMs: number; /** Where in the street, or null for someone in the vehicle. */ at: Pt | null }

export type CarLook = 'car' | 'cab' | 'van' | 'lorry' | 'milk' | 'bus' | 'tram' | 'police';
export interface TrafficCar {
  readonly id: number; readonly look: CarLook; readonly len: number; readonly wid: number; readonly z: number; readonly tint: number; readonly want: number;
  edge: number; dir: 1 | -1; s: number; v: number;
  /** Sideways place in the road, measured from its middle towards the kerb it drives by. */
  lat: number; latTo: number;
  turn: { t: number; len: number; p0: Pt; p1: Pt; p2: Pt; edge: number; dir: 1 | -1 } | null;
  /** Shunted this far from where it was going, and spinning. */
  ox: number; oy: number; oa: number; ova: number;
  x: number; y: number; h: number;
  waitMs: number; pullMs: number; blink: -1 | 0 | 1; honkMs: number;
  /** Parked at the kerb, about to pull out: when it will go, or -1. */
  goesAtMs: number; parked: boolean; asked: boolean; askMs: number; passed: boolean;
}

export type PedMode = 'walk' | 'leap' | 'fist' | 'stand';
export interface Ped { readonly id: number; readonly seed: number; block: number; s: number; dir: 1 | -1; readonly sp: number; x: number; y: number; h: number; mode: PedMode; t: number; lx: number; ly: number; phase: number }

export type HazardKind = 'reader' | 'dog' | 'glass' | 'pullout' | 'patrol' | 'bobby';
export interface Hazard {
  readonly id: number; readonly kind: HazardKind; readonly seed: number;
  /** Where it started, and the way across the road. */
  readonly x0: number; readonly y0: number; readonly cx: number; readonly cy: number; readonly roadHalf: number;
  x: number; y: number; h: number; t: number; crossed: number;
  phase: 'cross' | 'leap' | 'done'; carId: number;
  answered: boolean; hit: boolean; warned: boolean;
}

export interface Stop {
  readonly id: number; readonly kind: StopKind; readonly final: boolean; readonly weight: number;
  readonly edge: number; readonly dir: 1 | -1; readonly x: number; readonly y: number; readonly h: number;
  /** The kerb beside it. */
  readonly kx: number; readonly ky: number; readonly seed: number;
  readonly setAtMs: number; readonly parMs: number; readonly dueMs: number; readonly goneMs: number;
  waiting: number; readonly crowd: number;
  phase: 'ahead' | 'serving' | 'done' | 'missed'; sinceMs: number; accuracy: number; early: number; sulk: number;
}

export type ClosureKind = 'main' | 'parade' | 'roadblock' | 'checkpoint';
export interface Closure { readonly kind: ClosureKind; readonly edge: number; readonly x: number; readonly y: number; readonly horizontal: boolean; readonly half: number; readonly len: number; readonly atMs: number; readonly bars: { rect: Rect; broken: boolean }[]; lift: number; passed: boolean }

export type CopMode = 'chase' | 'search' | 'stunned' | 'tail';
export interface Cop { readonly id: number; car: Vehicle; mode: CopMode; sees: boolean; line: PathLine | null; from: number; planMs: number; was: -1 | 0 | 1; stunMs: number; stuckMs: number; on: OnEdge; wanders: number; reverseMs: number }

export interface Rival { line: PathLine | null; s: number; v: number; x: number; y: number; h: number; stopId: number; phase: 'going' | 'loading' | 'waiting'; sinceMs: number; took: number; pulled: number }

export interface Tally {
  crashes: number; scrapes: number; knocked: number; leaps: number; reflexes: number; near: number; slides: number; horns: number;
  jolts: number; boarded: number; offered: number; spotted: number; redLights: number; nabbed: number; lostThem: number; rivalTook: number; polite: number;
  /** Moments that asked something of the driver, and how sharply they were met. */
  asked: number; sharp: number;
}

export interface RunState {
  readonly input: MinigameInput; readonly skin: RouteSkin; readonly city: City;
  readonly rng: () => number;
  readonly durationMs: number; readonly difficulty: number;
  /** 0–1: visible attributes and mastery. Makes the car more forgiving; never drives it. */
  readonly skill: number; readonly calm: number;
  ms: number; steps: number;
  /** Time borrowed by freezes and slow motion, so warnings carry the time on the wall. */
  borrowedMs: number;
  me: Vehicle; on: OnEdge; facing: 1 | -1;
  cam: { x: number; y: number; h: number; tall: number };
  line: PathLine | null; lineEdges: Set<number>; lineS: number; lineD: number; planMs: number; was: -1 | 0 | 1; stuckMs: number; backMs: number; waitMs: number; offMs: number;
  wish: { up: boolean; down: boolean; left: boolean; right: boolean };
  corner: { d: number; bend: number; x: number; y: number; key: string; hot: boolean };
  stops: Stop[]; stop: Stop | null; nextKind: number;
  cars: TrafficCar[]; peds: Ped[]; hazards: Hazard[]; cops: Cop[]; rival: Rival | null; closures: Closure[];
  geysers: { x: number; y: number; atMs: number }[]; puddles: { x: number; y: number; r: number }[];
  ids: number; hazardAtMs: number; hazardIdx: number; warned: Set<string>; asks: { action: string; atMs: number }[]; pressed: Record<'confirm' | 'alt' | 'down', number>; warnings: BotWarning[]; twists: number;
  rain: number; fog: number; beatMs: number; hands: { hand: boolean; brake: boolean };
  /** How the people and things in the back are leaning, and how they feel about it. */
  sway: { x: number; y: number; vx: number; vy: number }; comfort: number; load: number; loadMax: number; joltMs: number; flingMs: number;
  aboard: number;
  notice: number; heldMs: number; seenMs: number; unseenMs: number; nabMs: number; clean: boolean; watched: boolean;
  condition: number; injured: boolean; hitMs: number; hitBy: string; hornMs: number; pushMs: number; surface: string;
  cabin: Speech | null; street: Speech | null; lines: number;
  cues: Cue[]; skids: { x: number; y: number; a: number; w: number }[];
  tally: Tally;
  /** When it was all over bar the picture, and how it went. */
  arrivedMs: number; seenArriving: boolean; pictureMs: number; outcome: 'won' | 'soso' | 'lost' | null;
  touched: Prop[];
}
export function cue(s: RunState, kind: CueKind, x: number, y: number, n = 1, a = 0): void {
  if (s.cues.length > 96) s.cues.splice(0, 48);
  s.cues.push({ kind, x, y, n, a });
}
/** Is a point on the player's screen? (The narrowest screen we support, so nobody is warned of what they cannot see.) */
export function onScreen(s: RunState, x: number, y: number, pad = 0): boolean {
  const dx = x - s.cam.x; const dy = y - s.cam.y; const f = Math.cos(s.cam.h); const g = Math.sin(s.cam.h);
  const up = dx * f + dy * g; const across = -dx * g + dy * f;
  return up < s.cam.tall * CAR_AT - pad && up > -s.cam.tall * (1 - CAR_AT) + pad && Math.abs(across) < s.cam.tall * 0.8 - pad;
}
/** How far down the screen the vehicle sits. */
export const CAR_AT = 0.66;
/** Forward and sideways distance from the player's nose. */
export function relative(s: RunState, x: number, y: number): { f: number; l: number } {
  const c = s.me; const cf = Math.cos(c.h); const cg = Math.sin(c.h); const dx = x - c.x; const dy = y - c.y;
  return { f: dx * cf + dy * cg, l: -dx * cg + dy * cf };
}
