/** What a case is made of. Every contradiction comes from facts, so a test can find it the way a player does. */
import type { CastOptions } from './cast';
import type { PropId } from './props';
export type { Mode } from './skins';

/** What a line claims or a picture shows: the same subject with a different answer is a contradiction. */
export type Facts = Readonly<Record<string, string>>;

/** People who can be photographed: the easy witness, the one who matters, the client, and two others. */
export type Part = 'a' | 'b' | 'c' | 'x' | 'y';
export interface ItemOptions {
  readonly who?: Part;
  readonly pose?: 'stand' | 'sit' | 'walk' | 'run' | 'dance' | 'throw' | 'point' | 'sleep' | 'write' | 'reach' | 'wave' | 'crutches' | 'carry' | 'lift' | 'umbrella' | 'kneel';
  readonly mood?: 'happy' | 'sad' | 'neutral' | 'shock' | 'smug' | 'worried' | 'ashamed' | 'cross' | 'asleep';
  readonly turn?: number;
  readonly flip?: boolean;
  /** Hours and minutes for clocks; a count or level for everything else. */
  readonly h?: number;
  readonly m?: number;
  readonly n?: number;
  readonly tint?: string;
  readonly is?: string;
}
export type Item = readonly [prop: PropId, x: number, y: number, size: number, options?: ItemOptions];
export type Backdrop = 'none' | 'day' | 'night' | 'dusk' | 'wet' | 'snow' | 'room' | 'dim' | 'cell' | 'paper';
export interface Picture { readonly bg: Backdrop; readonly items: readonly Item[] }

export interface Exhibit {
  readonly id: string;
  /** What the witness calls it when you hold up the wrong one. */
  readonly noun: string;
  readonly kind: 'photo' | 'thing';
  readonly pic: Picture;
  readonly shows: Facts;
  /** Whether the point is in the picture itself, or in a number or word written on it. */
  readonly clue: 'look' | 'read';
}
export type Line = readonly [say: string, claims?: Facts];
export interface Statement {
  readonly lines: readonly Line[];
  /** The lie again, sworn to, when you ask for more. */
  readonly swear: string;
  /** What is left of it when the exhibit goes up. */
  readonly crack: string;
}
export interface Witness { readonly name: string; readonly look: CastOptions; readonly statements: readonly Statement[] }
interface CaseBase { readonly id: string; readonly from?: number; readonly until?: number; readonly client: CastOptions; readonly x?: CastOptions; readonly easy: Witness; readonly hard: Witness }

export interface DefenceCase extends CaseBase { readonly mode: 'defence'; readonly exhibits: readonly Exhibit[] }
/** The pictures are the story, listed in the order it happened; `sign` is what changes in each as time passes. */
export interface ProsecutionCase extends CaseBase { readonly mode: 'prosecution'; readonly exhibits: readonly Exhibit[]; readonly sign: 'candle' | 'snow' | 'cake' }
export interface Spot { readonly id: string; readonly x: number; readonly y: number; readonly shows: Facts }
export interface Paper { readonly id: string; readonly noun: string; readonly items: readonly Item[]; readonly spots: readonly Spot[]; readonly statements: readonly Statement[] }
export interface TribunalCase extends CaseBase { readonly mode: 'tribunal'; readonly easyPaper: Paper; readonly hardPapers: readonly Paper[] }
export interface Answer { readonly pic: Picture; readonly claims: Facts; readonly say: string }
/** A question from the board. They hold up a photograph from the file; one of your memories agrees with it. */
export interface Question { readonly ask: string; readonly photo: Picture; readonly shows: Facts; readonly answers: readonly Answer[] }
export interface HearingCase { readonly mode: 'hearing'; readonly board: 'parole' | 'appeal'; readonly id: string; readonly from?: number; readonly until?: number; readonly client: CastOptions; readonly others: { readonly x: CastOptions; readonly y: CastOptions }; readonly gentle: readonly Question[]; readonly worst: readonly Question[]; readonly baits: readonly string[] }
export type Case = DefenceCase | ProsecutionCase | TribunalCase | HearingCase;

export function clashes(claims: Facts | undefined, shows: Facts | undefined): boolean {
  if (!claims || !shows) return false;
  return Object.keys(claims).some((k) => shows[k] !== undefined && shows[k] !== claims[k]);
}
export function agrees(claims: Facts, shows: Facts): boolean {
  return Object.keys(shows).every((k) => claims[k] === shows[k]);
}
