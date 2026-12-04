/**
 * Evidence Builder — pure deduction board.
 *
 * Each case deals a set of documents: supporting evidence, red herrings, and contradiction pairs
 * that cannot both be true. The player marks the evidence to file and links the contradicting
 * documents before the case clock runs out. No DOM, no clocks: the host feeds frames and actions.
 */
import type { RandomStream } from '../../engine/rng';
import {
  INTENSITIES,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import type { DocTemplate, EvidenceSkin } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const EVIDENCE_BUILDER_ID = 'evidence_builder' as const;
export const MAX_STEP_MS = 100;
/** Correct contradictions are worth most; marked evidence and calm filing fill out the rest. */
export const CASE_WEIGHTS = { contradictions: 0.45, evidence: 0.4, composure: 0.15 } as const;

export const EVIDENCE_PACING: Readonly<
  Record<Intensity, { caseSeconds: number; docBonus: number; attemptBonus: number; redBonus: number }>
> = {
  minimal: { caseSeconds: 1.2, docBonus: -1, attemptBonus: 0, redBonus: -1 },
  standard: { caseSeconds: 1, docBonus: 0, attemptBonus: 1, redBonus: 0 },
  intense: { caseSeconds: 0.85, docBonus: 1, attemptBonus: 2, redBonus: 1 },
};

export interface EvidenceConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly caseCount: number;
  /** Budget for one case. */
  readonly caseSeconds: number;
  readonly docCount: number;
  readonly evidenceCount: number;
  readonly redHerrings: number;
  readonly contradictions: number;
  readonly attempts: number;
  readonly gridCols: number;
  readonly year: number;
  readonly currency: string;
}

export type DocRole = 'evidence' | 'red' | 'conflict';

export interface EvidenceDoc {
  readonly id: number;
  readonly group: string;
  readonly title: string;
  readonly text: string;
  readonly role: DocRole;
  readonly conflictKey?: string;
  readonly conflictSide?: 'A' | 'B';
  marked: boolean;
}

export interface EvidenceCase {
  readonly index: number;
  readonly title: string;
  readonly question: string;
  readonly docs: EvidenceDoc[];
  readonly conflictKeys: readonly string[];
  readonly attempts: number;
  attemptsLeft: number;
  found: string[];
  readonly startedMs: number;
  readonly endsMs: number;
  filed: boolean;
  expired: boolean;
}

export interface CaseRecord {
  readonly index: number;
  readonly filed: boolean;
  readonly expired: boolean;
  readonly found: number;
  readonly expected: number;
  readonly markedTrue: number;
  readonly markedFalse: number;
  readonly totalEvidence: number;
  readonly attemptsLeft: number;
  readonly attempts: number;
  readonly caseScore: number;
}

export interface EvidenceState {
  readonly config: EvidenceConfig;
  readonly skin: EvidenceSkin;
  elapsedMs: number;
  caseIndex: number;
  current: EvidenceCase;
  records: CaseRecord[];
  selected: number;
  pinned: number | null;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
}

export interface EvidenceTick {
  expired: boolean;
  nextCase: boolean;
  finished: boolean;
}

/* ------------------------------------------------------------------ setup */

export function createEvidenceConfig(input: MinigameInput): EvidenceConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = EVIDENCE_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const docCount = Math.round(clamp(6 + difficulty * 4 + pacing.docBonus, 6, 12));
  const contradictions = Math.round(clamp(1 + (difficulty >= 0.7 ? 1 : 0) + (docCount >= 11 ? 1 : 0), 1, 2));
  const redHerrings = Math.round(clamp(1 + difficulty * 2 + pacing.redBonus, 1, 4));
  const evidenceCount = Math.max(2, docCount - redHerrings - contradictions * 2);
  const caseSeconds = Math.round(clamp(lerp(44, 28, difficulty) * pacing.caseSeconds, 18, 90));
  const caseCount = Math.max(1, Math.min(5, Math.floor(sessionSeconds / caseSeconds)));
  const attempts = 3 + pacing.attemptBonus;

  return {
    difficulty,
    intensity,
    sessionSeconds,
    caseCount,
    caseSeconds,
    docCount: evidenceCount + redHerrings + contradictions * 2,
    evidenceCount,
    redHerrings,
    contradictions,
    attempts,
    gridCols: docCount <= 6 ? 3 : docCount <= 8 ? 4 : docCount <= 9 ? 3 : 4,
    year: input.year,
    currency: input.city === 'new_york' ? '$' : '£',
  };
}

/** Deterministic case count for a config (used by scoring and tests). */
export function caseBudget(config: EvidenceConfig): number {
  return config.caseCount;
}

interface TokenSet {
  name: string;
  place: string;
  object: string;
  event: string;
  timeA: string;
  timeB: string;
  amount: string;
  money: string;
  date: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'September', 'October', 'November'];
const TIMES = ['08:20', '09:15', '11:40', '13:05', '16:30', '18:40', '21:10', '23:05'];

function fill(template: string, tokens: TokenSet): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = (tokens as unknown as Record<string, string>)[key];
    return value ?? match;
  });
}

function makeTokens(skin: EvidenceSkin, config: EvidenceConfig, rng: RandomStream): TokenSet {
  const day = rng.int(1, 28);
  const month = MONTHS[rng.int(0, MONTHS.length - 1)]!;
  const year = config.year - rng.int(0, 2);
  const first = rng.int(0, TIMES.length - 1);
  let second = rng.int(0, TIMES.length - 1);
  if (second === first) second = (second + 3) % TIMES.length;
  const amount = String(rng.int(120, 990));
  return {
    name: skin.names[rng.int(0, skin.names.length - 1)]!,
    place: skin.places[rng.int(0, skin.places.length - 1)]!,
    object: skin.objects[rng.int(0, skin.objects.length - 1)]!,
    event: skin.events[rng.int(0, skin.events.length - 1)]!,
    timeA: TIMES[first]!,
    timeB: TIMES[second]!,
    amount,
    money: `${config.currency}${amount}`,
    date: `${day} ${month} ${year}`,
  };
}

function docTitle(skin: EvidenceSkin, template: DocTemplate, tokens: TokenSet): { group: string; title: string } {
  return { group: template.group, title: fill(template.title, tokens) };
}


/** Build one case: evidence, red herrings and contradiction pairs, shuffled. */
export function generateCase(
  skin: EvidenceSkin,
  config: EvidenceConfig,
  index: number,
  rng: RandomStream,
): EvidenceCase {
  const tokens = makeTokens(skin, config, rng);
  const docs: EvidenceDoc[] = [];
  const seenTitles = new Set<string>();

  const add = (
    template: DocTemplate,
    role: DocRole,
    conflict?: { key: string; side: 'A' | 'B' },
  ) => {
    const { group, title } = docTitle(skin, template, tokens);
    let uniqueTitle = title;
    let suffix = 2;
    while (seenTitles.has(uniqueTitle)) uniqueTitle = `${title} (${suffix++})`;
    seenTitles.add(uniqueTitle);
    docs.push({
      id: docs.length + 1,
      group,
      title: uniqueTitle,
      text: fill(template.text, tokens),
      role,
      ...(conflict ? { conflictKey: conflict.key, conflictSide: conflict.side } : {}),
      marked: false,
    });
  };

  const conflictKeys: string[] = [];
  for (let c = 0; c < config.contradictions; c++) {
    const key = `conflict_${index + 1}_${c + 1}`;
    conflictKeys.push(key);
    const a = skin.conflictATemplates[rng.int(0, skin.conflictATemplates.length - 1)]!;
    const b = skin.conflictBTemplates[rng.int(0, skin.conflictBTemplates.length - 1)]!;
    add(a, 'conflict', { key, side: 'A' });
    add(b, 'conflict', { key, side: 'B' });
  }

  for (let i = 0; i < config.evidenceCount; i++) {
    const template = skin.factTemplates[rng.int(0, skin.factTemplates.length - 1)]!;
    add(template, 'evidence');
  }
  for (let i = 0; i < config.redHerrings; i++) {
    const template = skin.redTemplates[rng.int(0, skin.redTemplates.length - 1)]!;
    add(template, 'red');
  }

  for (let i = docs.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const temp = docs[i]!;
    docs[i] = docs[j]!;
    docs[j] = temp;
  }

  return {
    index,
    title: skin.caseTitles[index % skin.caseTitles.length]!,
    question: skin.questions[index % skin.questions.length]!,
    docs,
    conflictKeys,
    attempts: config.attempts,
    attemptsLeft: config.attempts,
    found: [],
    startedMs: 0,
    endsMs: 0,
    filed: false,
    expired: false,
  };
}

/* ------------------------------------------------------------------ state */

function openCase(state: EvidenceState, index: number, rng: RandomStream): void {
  const next = generateCase(state.skin, state.config, index, rng);
  state.caseIndex = index;
  state.current = {
    ...next,
    startedMs: state.elapsedMs,
    endsMs: Math.min(state.elapsedMs + state.config.caseSeconds * 1000, state.config.sessionSeconds * 1000),
  };
  state.selected = 0;
  state.pinned = null;
  state.status =
    index === 0
      ? `Read the ${next.docs.length} documents. Mark evidence (X) and link the two that cannot both be true (Enter).`
      : `New ${state.skin.caseLabel.toLowerCase()} on the desk. ${next.docs.length} documents.`;
  state.lastOutcome = 'neutral';
}

export function createEvidenceState(input: MinigameInput, skin: EvidenceSkin, rng: RandomStream): EvidenceState {
  const config = createEvidenceConfig(input);
  const seedCase = generateCase(skin, config, 0, rng);
  return {
    config,
    skin,
    elapsedMs: 0,
    caseIndex: 0,
    current: { ...seedCase, endsMs: Math.min(config.caseSeconds, config.sessionSeconds) * 1000 },
    records: [],
    selected: 0,
    pinned: null,
    status: `Read the ${seedCase.docs.length} documents. Mark evidence (X) and link the two that cannot both be true (Enter).`,
    lastOutcome: 'neutral',
    finished: false,
  };
}

export function moveSelection(state: EvidenceState, dx: number, dy: number): void {
  if (state.finished || dx === 0) {
    if (dy === 0) return;
  }
  const docs = state.current.docs;
  const cols = state.config.gridCols;
  const rows = Math.ceil(docs.length / cols);
  const row = Math.floor(state.selected / cols);
  const col = state.selected % cols;
  const nextRow = clamp(row + dy, 0, rows - 1);
  const nextCol = clamp(col + dx, 0, cols - 1);
  const index = nextRow * cols + nextCol;
  if (index < docs.length) state.selected = index;
  else if (docs.length > 0) state.selected = docs.length - 1;
}

export function selectDoc(state: EvidenceState, index: number): void {
  if (state.finished) return;
  if (index >= 0 && index < state.current.docs.length) state.selected = index;
}

export function toggleMark(state: EvidenceState): void {
  if (state.finished) return;
  const doc = state.current.docs[state.selected];
  if (!doc) return;
  doc.marked = !doc.marked;
  state.status = doc.marked ? `Marked “${doc.title}” as evidence.` : `Unmarked “${doc.title}”.`;
  state.lastOutcome = 'neutral';
}

export function clearPin(state: EvidenceState): void {
  state.pinned = null;
  state.status = 'Link cleared.';
  state.lastOutcome = 'neutral';
}

/** Pin the selected document, then link it to a second one. A true contradiction scores; a false one costs a challenge. */
export function linkSelected(state: EvidenceState): 'pinned' | 'linked' | 'rejected' | 'none' {
  if (state.finished) return 'none';
  const current = state.current;
  const doc = current.docs[state.selected];
  if (!doc) return 'none';

  if (state.pinned === null) {
    state.pinned = state.selected;
    state.status = `Pinned “${doc.title}”. Now choose the document that contradicts it.`;
    state.lastOutcome = 'neutral';
    return 'pinned';
  }
  if (state.pinned === state.selected) {
    state.pinned = null;
    state.status = 'Link cleared.';
    state.lastOutcome = 'neutral';
    return 'none';
  }

  const pinned = current.docs[state.pinned];
  state.pinned = null;
  const bothConflict =
    pinned !== undefined &&
    pinned.role === 'conflict' &&
    doc.role === 'conflict' &&
    pinned.conflictKey !== undefined &&
    pinned.conflictKey === doc.conflictKey &&
    pinned.conflictSide !== doc.conflictSide;

  if (bothConflict && pinned.conflictKey !== undefined) {
    if (!current.found.includes(pinned.conflictKey)) {
      current.found.push(pinned.conflictKey);
      pinned.marked = true;
      doc.marked = true;
      state.status = 'Contradiction linked — both statements cannot be true.';
      state.lastOutcome = 'good';
      return 'linked';
    }
    state.status = 'Those documents are already linked.';
    state.lastOutcome = 'neutral';
    return 'none';
  }

  current.attemptsLeft = Math.max(0, current.attemptsLeft - 1);
  state.lastOutcome = 'bad';
  state.status =
    current.attemptsLeft > 0
      ? 'No contradiction there. The challenge is spent — read the documents again.'
      : 'No challenges left. File with what you have.';
  return 'rejected';
}

export interface CaseScoreInputs {
  found: number;
  expected: number;
  markedTrue: number;
  markedFalse: number;
  totalEvidence: number;
  attemptsLeft: number;
  attempts: number;
}

/** Shared by live play and auto-resolve so both paths tell the same story. */
export function caseScoreFor(inputs: CaseScoreInputs, expired = false): number {
  const recall = inputs.totalEvidence === 0 ? 0 : inputs.markedTrue / inputs.totalEvidence;
  const marked = inputs.markedTrue + inputs.markedFalse;
  const precision = marked === 0 ? 0 : inputs.markedTrue / marked;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const foundRatio = inputs.expected === 0 ? 1 : inputs.found / inputs.expected;
  const composure = inputs.attempts === 0 ? 0 : inputs.attemptsLeft / inputs.attempts;
  if (expired) return 0;
  return clamp01(
    CASE_WEIGHTS.contradictions * foundRatio +
      CASE_WEIGHTS.evidence * f1 +
      CASE_WEIGHTS.composure * composure,
  );
}

function evaluateCase(current: EvidenceCase, filed: boolean): CaseRecord {
  const evidenceDocs = current.docs.filter((doc) => doc.role === 'evidence');
  const markedTrue = evidenceDocs.filter((doc) => doc.marked).length;
  // Only red herrings count against the file; linked contradictions are the point of the job.
  const markedFalse = current.docs.filter((doc) => doc.role === 'red' && doc.marked).length;
  const totalEvidence = evidenceDocs.length;
  const expired = !filed;
  const caseScore = caseScoreFor(
    {
      found: current.found.length,
      expected: current.conflictKeys.length,
      markedTrue,
      markedFalse,
      totalEvidence,
      attemptsLeft: current.attemptsLeft,
      attempts: current.attempts,
    },
    expired,
  );
  return {
    index: current.index,
    filed,
    expired,
    found: current.found.length,
    expected: current.conflictKeys.length,
    markedTrue,
    markedFalse,
    totalEvidence,
    attemptsLeft: current.attemptsLeft,
    attempts: current.attempts,
    caseScore: round3(caseScore),
  };
}

function finish(state: EvidenceState): void {
  state.finished = true;
}

export function fileCase(state: EvidenceState, rng: RandomStream): EvidenceTick {
  if (state.finished) return { expired: false, nextCase: false, finished: true };
  const record = evaluateCase(state.current, true);
  state.records.push(record);
  state.current.filed = true;
  state.status = `Filed: ${record.found}/${record.expected} contradictions · ${record.markedTrue}/${record.totalEvidence} evidence${
    record.markedFalse > 0 ? ` · ${record.markedFalse} red herring${record.markedFalse === 1 ? '' : 's'}` : ''
  }.`;
  state.lastOutcome = record.caseScore >= 0.6 ? 'good' : record.caseScore >= 0.3 ? 'neutral' : 'bad';

  if (state.records.length >= state.config.caseCount || state.elapsedMs >= state.config.sessionSeconds * 1000) {
    finish(state);
    return { expired: false, nextCase: false, finished: true };
  }
  openCase(state, state.caseIndex + 1, rng);
  return { expired: false, nextCase: true, finished: false };
}

/** Advance the case clock. Expired cases score zero and the next one is dealt automatically. */
export function tickEvidence(state: EvidenceState, deltaMs: number, rng: RandomStream): EvidenceTick {
  if (state.finished) return { expired: false, nextCase: false, finished: true };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_STEP_MS);
  state.elapsedMs += step;
  const sessionEnd = state.config.sessionSeconds * 1000;

  if (state.elapsedMs >= sessionEnd) {
    if (!state.current.filed) {
      state.records.push(evaluateCase(state.current, false));
      state.current.expired = true;
    }
    finish(state);
    return { expired: true, nextCase: false, finished: true };
  }

  if (state.elapsedMs >= state.current.endsMs) {
    state.records.push(evaluateCase(state.current, false));
    state.current.expired = true;
    if (state.records.length >= state.config.caseCount) {
      finish(state);
      return { expired: true, nextCase: false, finished: true };
    }
    openCase(state, state.caseIndex + 1, rng);
    state.status = `The ${state.skin.caseLabel.toLowerCase()} went cold — no file was lodged.`;
    state.lastOutcome = 'bad';
    return { expired: true, nextCase: true, finished: false };
  }

  return { expired: false, nextCase: false, finished: false };
}

/* ------------------------------------------------------------------ scoring */

export function sessionScore(state: EvidenceState): number {
  const total = state.records.reduce((sum, record) => sum + record.caseScore, 0);
  return clamp01(total / Math.max(1, state.config.caseCount));
}

export interface EvidenceSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeEvidence(state: EvidenceState): EvidenceSummary {
  const score = round3(sessionScore(state));
  const records = state.records;
  const casesFiled = records.filter((record) => record.filed).length;
  const casesExpired = records.filter((record) => record.expired).length;
  const contradictionsFound = records.reduce((sum, record) => sum + record.found, 0);
  const contradictionsExpected = records.reduce((sum, record) => sum + record.expected, 0);
  const evidenceMarked = records.reduce((sum, record) => sum + record.markedTrue, 0);
  const falseEvidence = records.reduce((sum, record) => sum + record.markedFalse, 0);
  const attemptsUsed = records.reduce((sum, record) => sum + (record.attempts - record.attemptsLeft), 0);
  const casesComplete = records.length >= state.config.caseCount && casesExpired === 0;
  const incidents: string[] = [];
  if (contradictionsFound > 0 && contradictionsFound === contradictionsExpected && casesExpired === 0) {
    incidents.push('found_the_contradiction');
  }
  if (falseEvidence >= 2) incidents.push('red_herring_filed');
  if (casesExpired > 0) incidents.push('case_went_cold');
  if (score >= 0.85) incidents.push('airtight_file');

  const metrics: Record<string, number> = {
    casesOffered: state.config.caseCount,
    casesFiled,
    casesExpired,
    contradictionsFound,
    contradictionsExpected,
    evidenceMarked,
    falseEvidence,
    attemptsUsed,
    evidenceCount: evidenceMarked + falseEvidence,
    difficulty: state.config.difficulty,
    caseSeconds: state.config.caseSeconds,
  };
  if (records.length > 0) {
    metrics.averageCaseScore = round3(records.reduce((sum, record) => sum + record.caseScore, 0) / records.length);
  }
  return { score, metrics, incidents, masteryGain: casesComplete ? 0.28 : 0.12 };
}

export function buildEvidenceResult(
  state: EvidenceState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeEvidence(state);
  const gains: Partial<Record<string, number>> = {};
  if (!autoResolved) {
    for (const attribute of state.skin.attributes) gains[attribute] = round3(0.05 + 0.3 * summary.score);
  }
  const result: MinigameResult = {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: summary.score,
    grade: gradeForScore(summary.score),
    completed: true,
    autoResolved,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: gains as MinigameResult['attributeGains'],
    masteryGain: summary.masteryGain,
    metrics: summary.metrics,
    incidents: summary.incidents,
  };
  return MinigameResultSchema.parse(result);
}
