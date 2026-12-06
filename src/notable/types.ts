/**
 * Notable careers: the nine headline tracks that get a purpose-built workspace rather than a generic job table.
 *
 * The engine half of the feature is data-driven (careers.ts) so every track exposes the same hooks — entry scene,
 * load-managed training, a tactical edge and board moves — while the UI can still give each one a distinct board.
 */
import type { AttributeId } from '../engine/attributes';
import type { Day } from '../engine/calendar';
import type { GameState } from '../engine/state';

export const NOTABLE_CAREER_IDS = [
  'footballer',
  'service',
  'politician',
  'lawyer',
  'founder',
  'studio',
  'royalty',
  'syndicate',
  'finance',
] as const;

export type NotableCareerId = (typeof NOTABLE_CAREER_IDS)[number];

/** The Midnight Command domain a notable career belongs to. */
export type NotableDomain = 'football' | 'service' | 'politics' | 'law' | 'founder' | 'studio' | 'royalty' | 'crime' | 'finance';

export type NotableTone = 'good' | 'bad' | 'warn' | 'neutral';

export interface TelemetryItem {
  label: string;
  value: string;
  tone?: NotableTone;
  note?: string;
}

/** One notable career, as saved on the player. */
export interface NotableTrack {
  career: NotableCareerId;
  active: boolean;
  /** Rung on this career's own ladder (0-based). */
  tier: number;
  /** Career standing / reputation, 0–100. */
  standing: number;
  /** Live load gauge, 0–100. Red zone is 75+. */
  load: number;
  /** Coach / facility level: gates the skill ceiling and the best training modules. */
  coach: number;
  entryDay?: Day;
  attempts: number;
  /** A rejected entry cannot be retried until this day. */
  cooldownUntil?: Day;
  /** How often each training module has been run (diminishing returns). */
  training: Record<string, number>;
  /** The one tactical edge locked in for the next milestone. */
  edge?: string;
  edgeUntil?: Day;
  /** Board action id → last day it was used. */
  cooldowns: Record<string, Day>;
  wins: number;
  losses: number;
  setbacks: number;
  /** Career-specific counters (valuation, approval, heat, form, …), all plain numbers. */
  metrics: Record<string, number>;
  /** A setback (injury, burnout, suspension) blocks training until this day. */
  setbackUntil?: Day;
  lastResult?: { day: Day; text: string; tone: NotableTone };
}

/** A scout, whip, VC, label or handler reaching out through a Priority Transmission. */
export interface NotableOutreach {
  career: NotableCareerId;
  day: Day;
  title: string;
  body: string;
  source: string;
  /** The tier the offer would start the player at. */
  tier: number;
}

export interface NotableScenarioRun {
  career: NotableCareerId;
  scenario: string;
  day: Day;
  /** 0 = choice pending, 1 = resolved. */
  step: number;
  edge?: string;
  choices: string[];
}

export interface NotableState {
  tracks: Partial<Record<NotableCareerId, NotableTrack>>;
  /** At most one offer waits at a time. */
  outreach?: NotableOutreach;
  scenarios: Partial<Record<NotableCareerId, NotableScenarioRun>>;
  /** Last day the inbound-scout check ran (weekly at most). */
  lastCheck?: Day;
}

export interface NotableChoiceDef {
  id: string;
  label: string;
  hint: string;
  /** Attributes that raise the score for this choice. */
  skills?: AttributeId[];
  /** Flat score added by the choice itself. */
  bonus?: number;
  /** Only offered when this tactical edge is locked in. */
  edgeOnly?: string;
  tags?: string[];
}

export interface NotableEntryDef {
  kicker: string;
  title: string;
  intro: string;
  choices: NotableChoiceDef[];
  /** Scores at or above these start the player at tier 2 / tier 3. */
  tier2: number;
  tier3: number;
  /** Scores below this are a rejection. */
  pass: number;
}

export interface TrainingModule {
  id: string;
  label: string;
  hint: string;
  attribute?: AttributeId;
  /** Load added by the session. */
  load: number;
  /** Standing gained before diminishing returns. */
  gain: number;
  /** Coach level needed before the module is available. */
  coach: number;
}

export interface EdgeDef {
  id: string;
  label: string;
  hint: string;
  /** Added to the next scenario's score. */
  bonus: number;
  /** Cost in weeks of average earnings. */
  costWeeks: number;
}

export interface NotableEffect {
  standing?: number;
  moneyWeeks?: number;
  load?: number;
  heat?: number;
  tier?: number;
  metric?: Record<string, number>;
  path?: { id: 'crime' | 'fame' | 'military' | 'intelligence'; standing?: number; heat?: number; rank?: number; operations?: number };
  flag?: string;
}

export interface BoardActionDef {
  id: string;
  label: string;
  hint: string;
  cooldownDays: number;
  minTier?: number;
  costWeeks?: number;
  success: { text: string; effect: NotableEffect };
  /** 0–1 chance of the failure outcome. */
  risk?: number;
  fail?: { text: string; effect: NotableEffect };
}

export interface ScenarioChoiceDef {
  id: string;
  label: string;
  hint: string;
  tags?: string[];
  edgeOnly?: string;
  skills?: AttributeId[];
  success: { text: string; effect: NotableEffect };
  failure: { text: string; effect: NotableEffect };
}

export interface ScenarioDef {
  id: string;
  label: string;
  kicker: string;
  title: string;
  body: string;
  cooldownDays: number;
  choices: ScenarioChoiceDef[];
}

export interface NotableCareerDef {
  id: NotableCareerId;
  label: string;
  /** The workspace's own name, e.g. "Pitch & Locker Room". */
  title: string;
  domain: NotableDomain;
  /** CSS accent token used by the workspace chrome. */
  accent: 'emerald' | 'steel' | 'astral' | 'ivory' | 'electric' | 'rose' | 'violet' | 'crimson' | 'amber';
  kicker: string;
  blurb: string;
  /** Age the entry scene opens at. */
  minAge: number;
  /** Age the full board opens at; below it the workspace shows the youth track. */
  fullAge: number;
  youth: { title: string; hint: string; module: string };
  entry: NotableEntryDef;
  training: TrainingModule[];
  edges: EdgeDef[];
  boards: BoardActionDef[];
  scenarios: ScenarioDef[];
  /** Live header pills, read from the track and the wider state. */
  telemetry: (track: NotableTrack, state: GameState) => TelemetryItem[];
}

export interface NotableEntryResult {
  ok: boolean;
  accepted: boolean;
  tier: number;
  score: number;
  text: string;
  cooldownUntil?: Day;
}

export interface NotableActionResult {
  ok: boolean;
  text: string;
  tone?: NotableTone;
}

export const EMPTY_NOTABLE: NotableState = { tracks: {}, scenarios: {} };
