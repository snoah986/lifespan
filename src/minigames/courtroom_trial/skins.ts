/**
 * Courtroom Trial — case books and skins.
 *
 * Four rooms, one simulation: a criminal defence, a civil claim, a regulatory hearing and a
 * disciplinary tribunal. Skins supply exhibits, witnesses, opposing claims and the words the
 * verdict uses; the score always means the same thing.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type CourtSkinId = 'criminal_defense' | 'civil_suit' | 'regulatory_hearing' | 'tribunal';

export interface CourtExhibit {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  /** 0–1: how persuasive the document is on its own. */
  readonly strength: number;
  /** 0–1: how directly it answers the current case. */
  readonly relevance: number;
  readonly kind: string;
}

export interface CourtWitness {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  /** 0–100: how much the jury trusts them before cross-examination. */
  readonly credibility: number;
  /** 0–100: pressure needed to produce a concession. */
  readonly resistance: number;
}

export interface CourtClaimTemplate {
  readonly text: string;
  /** Negative impact if it lands; positive if the player lets a helpful point stand. */
  readonly impact: number;
  readonly objectionable: boolean;
  readonly kind: string;
}

export interface CourtPalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly panelAlt: string;
  readonly wood: string;
  readonly woodLight: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly bad: string;
  readonly warn: string;
  readonly line: string;
  readonly grid: string;
}

export interface CourtSkin {
  readonly id: CourtSkinId;
  readonly venue: string;
  readonly role: string;
  readonly subtitle: string;
  readonly caseLabel: string;
  readonly winVerdict: string;
  readonly lossVerdict: string;
  readonly attributes: readonly VisibleAttributeId[];
  readonly exhibits: readonly CourtExhibit[];
  readonly witnesses: readonly CourtWitness[];
  readonly claims: readonly CourtClaimTemplate[];
  readonly palette: CourtPalette;
}

const CRIMINAL_PALETTE: CourtPalette = {
  bg: '#171313',
  bgDeep: '#0e0b0b',
  panel: '#261d1b',
  panelAlt: '#322522',
  wood: '#4b2f25',
  woodLight: '#754a36',
  text: '#f1e8dc',
  dim: '#b6a394',
  accent: '#c9a24b',
  accentSoft: '#e6c77a',
  good: '#76ad7e',
  bad: '#c35c4f',
  warn: '#d2a34b',
  line: '#4b3931',
  grid: '#332823',
};

const CIVIL_PALETTE: CourtPalette = {
  bg: '#15181c',
  bgDeep: '#0c0e11',
  panel: '#222930',
  panelAlt: '#2c353e',
  wood: '#3b4a55',
  woodLight: '#5d707c',
  text: '#eef2f4',
  dim: '#9aacb6',
  accent: '#7bb5c9',
  accentSoft: '#b4dbe6',
  good: '#78b28b',
  bad: '#cf6b5e',
  warn: '#d3ac55',
  line: '#3d4b55',
  grid: '#29333a',
};

const REGULATORY_PALETTE: CourtPalette = {
  bg: '#12171a',
  bgDeep: '#0a0e10',
  panel: '#1d272a',
  panelAlt: '#273438',
  wood: '#2f464a',
  woodLight: '#487075',
  text: '#e6f1ef',
  dim: '#8eaaa5',
  accent: '#5fc0a0',
  accentSoft: '#a3e3cc',
  good: '#5fbf8b',
  bad: '#d05f58',
  warn: '#d3b04f',
  line: '#334a4c',
  grid: '#243537',
};

const TRIBUNAL_PALETTE: CourtPalette = {
  bg: '#1a1713',
  bgDeep: '#100e0b',
  panel: '#2b251d',
  panelAlt: '#393126',
  wood: '#58452f',
  woodLight: '#806743',
  text: '#f3ecdd',
  dim: '#b7a88e',
  accent: '#c6a04f',
  accentSoft: '#e6c982',
  good: '#7dac73',
  bad: '#c4624d',
  warn: '#d2a34b',
  line: '#4d4030',
  grid: '#342d22',
};

const CRIMINAL: CourtSkin = {
  id: 'criminal_defense',
  venue: 'CROWN COURT · OLD BAILEY',
  role: 'defence counsel',
  subtitle: 'Crown Court and SDNY criminal trials: hold the Crown to its proof.',
  caseLabel: 'THE CROWN v. HALE',
  winVerdict: 'ACQUITTED',
  lossVerdict: 'CONVICTED',
  attributes: ['analytical', 'publicSpeaking', 'stressTolerance'],
  exhibits: [
    { id: 'forensic', label: 'Forensic report', detail: 'Seal intact; sample logged two hours late.', strength: 0.74, relevance: 0.82, kind: 'document' },
    { id: 'cctv', label: 'CCTV still', detail: 'Time stamp is 23:10, but the clock was never calibrated.', strength: 0.46, relevance: 0.7, kind: 'image' },
    { id: 'alibi', label: 'Alibi statement', detail: 'Two neighbours place the defendant on the estate.', strength: 0.68, relevance: 0.9, kind: 'testimony' },
    { id: 'character', label: 'Character reference', detail: 'A long employment record, little bearing on the night.', strength: 0.28, relevance: 0.24, kind: 'character' },
  ],
  witnesses: [
    { id: 'officer', name: 'DS Hale', role: 'arresting officer', credibility: 78, resistance: 74 },
    { id: 'analyst', name: 'Dr Voss', role: 'forensic analyst', credibility: 84, resistance: 62 },
    { id: 'eyewitness', name: 'Nadia Reed', role: 'eyewitness', credibility: 58, resistance: 48 },
  ],
  claims: [
    { text: 'The Crown says the defendant was at the lock-up at 23:10.', impact: -8, objectionable: true, kind: 'timeline' },
    { text: 'The Crown accepts the chain of custody was intact.', impact: -3, objectionable: false, kind: 'stipulation' },
    { text: 'A second witness places the defendant at the scene.', impact: -6, objectionable: true, kind: 'witness' },
    { text: 'The Crown asks the jury to draw an adverse inference from silence.', impact: -7, objectionable: true, kind: 'inference' },
  ],
  palette: CRIMINAL_PALETTE,
};

const CIVIL: CourtSkin = {
  id: 'civil_suit',
  venue: 'HIGH COURT · CIVIL LIST',
  role: 'civil advocate',
  subtitle: 'Employment, probate, medical and scaffold negligence claims.',
  caseLabel: 'REED v. MERIDIAN SITE SERVICES',
  winVerdict: 'CLAIM UPHELD',
  lossVerdict: 'CLAIM DISMISSED',
  attributes: ['analytical', 'empathy', 'publicSpeaking'],
  exhibits: [
    { id: 'contract', label: 'Employment contract', detail: 'Clause 14 limits the notice period to four weeks.', strength: 0.7, relevance: 0.76, kind: 'contract' },
    { id: 'inspection', label: 'Scaffold inspection', detail: 'The last signed inspection predates the accident by nine days.', strength: 0.82, relevance: 0.88, kind: 'inspection' },
    { id: 'medical', label: 'Medical report', detail: 'The consultant links the injury to the fall, with caveats.', strength: 0.64, relevance: 0.74, kind: 'expert' },
    { id: 'payroll', label: 'Payroll ledger', detail: 'Shows unpaid overtime but not the disputed dismissal.', strength: 0.38, relevance: 0.32, kind: 'ledger' },
  ],
  witnesses: [
    { id: 'hr', name: 'Marion Bell', role: 'HR director', credibility: 66, resistance: 68 },
    { id: 'foreman', name: 'Terry Shaw', role: 'site foreman', credibility: 72, resistance: 54 },
    { id: 'consultant', name: 'Mr Adeyemi', role: 'medical expert', credibility: 86, resistance: 70 },
  ],
  claims: [
    { text: 'The defendant says the claimant ignored the safety briefing.', impact: -7, objectionable: true, kind: 'contributory' },
    { text: 'The defendant accepts the scaffold was inspected late.', impact: 4, objectionable: false, kind: 'admission' },
    { text: 'The defendant argues the medical report is speculative.', impact: -6, objectionable: true, kind: 'expert' },
    { text: 'The defendant says the dismissal was a redundancy, not a reprisal.', impact: -8, objectionable: true, kind: 'motive' },
  ],
  palette: CIVIL_PALETTE,
};

const REGULATORY: CourtSkin = {
  id: 'regulatory_hearing',
  venue: 'REGULATORY PANEL · FCA / SEC',
  role: 'regulatory counsel',
  subtitle: 'Market conduct, official secrets and compliance hearings.',
  caseLabel: 'FCA v. COBALT GRID plc',
  winVerdict: 'CLEARED',
  lossVerdict: 'SANCTIONED',
  attributes: ['analytical', 'memory', 'stressTolerance'],
  exhibits: [
    { id: 'tradelog', label: 'Trade log', detail: 'The flagged order precedes the public announcement by six minutes.', strength: 0.78, relevance: 0.9, kind: 'data' },
    { id: 'memo', label: 'Compliance memo', detail: 'Warns staff about a possible leak three weeks earlier.', strength: 0.72, relevance: 0.8, kind: 'memo' },
    { id: 'email', label: 'Encrypted email', detail: 'The metadata is incomplete; the body is heavily redacted.', strength: 0.44, relevance: 0.62, kind: 'email' },
    { id: 'privilege', label: 'Privilege log', detail: 'Lists counsel copied on the investigation but not the trading desk.', strength: 0.3, relevance: 0.28, kind: 'log' },
  ],
  witnesses: [
    { id: 'compliance', name: 'Priya Shah', role: 'compliance officer', credibility: 76, resistance: 66 },
    { id: 'regulator', name: 'Inspector Doyle', role: 'regulator', credibility: 82, resistance: 78 },
    { id: 'admin', name: 'Luca Moretti', role: 'IT administrator', credibility: 62, resistance: 45 },
  ],
  claims: [
    { text: 'The regulator says the trade log is complete and unaltered.', impact: -8, objectionable: true, kind: 'evidence' },
    { text: 'The regulator accepts the compliance memo was circulated.', impact: 3, objectionable: false, kind: 'admission' },
    { text: 'The regulator alleges the encrypted email was deliberately deleted.', impact: -7, objectionable: true, kind: 'spoliation' },
    { text: 'The regulator asks the panel to infer intent from the six-minute gap.', impact: -6, objectionable: true, kind: 'inference' },
  ],
  palette: REGULATORY_PALETTE,
};

const TRIBUNAL: CourtSkin = {
  id: 'tribunal',
  venue: 'DISCIPLINARY TRIBUNAL · HEARING ROOM 2',
  role: 'advocate',
  subtitle: 'Sport, union and workplace disciplinary panels.',
  caseLabel: 'NORTHGATE ATHLETIC v. PLAYER R',
  winVerdict: 'APPEAL ALLOWED',
  lossVerdict: 'SANCTION UPHELD',
  attributes: ['publicSpeaking', 'empathy', 'stressTolerance'],
  exhibits: [
    { id: 'match', label: 'Match report', detail: 'The referee recorded the incident after the final whistle.', strength: 0.62, relevance: 0.78, kind: 'report' },
    { id: 'texts', label: 'Text messages', detail: 'Shows a heated exchange, but not the alleged threat.', strength: 0.52, relevance: 0.68, kind: 'messages' },
    { id: 'policy', label: 'HR policy', detail: 'Requires a union representative at every disciplinary interview.', strength: 0.8, relevance: 0.7, kind: 'policy' },
    { id: 'medical', label: 'Medical note', detail: 'Clears the player for training, not contact sessions.', strength: 0.35, relevance: 0.36, kind: 'medical' },
  ],
  witnesses: [
    { id: 'coach', name: 'Coach Mercer', role: 'head coach', credibility: 68, resistance: 58 },
    { id: 'steward', name: 'Aisha Grant', role: 'match steward', credibility: 74, resistance: 64 },
    { id: 'union', name: 'Bill Pryce', role: 'union representative', credibility: 80, resistance: 60 },
  ],
  claims: [
    { text: 'The club says the player refused a lawful instruction.', impact: -7, objectionable: true, kind: 'misconduct' },
    { text: 'The club accepts the union representative arrived late.', impact: 3, objectionable: false, kind: 'admission' },
    { text: 'The club says the text messages prove a threat.', impact: -6, objectionable: true, kind: 'evidence' },
    { text: 'The club asks the panel to ignore the procedural breach.', impact: -8, objectionable: true, kind: 'procedure' },
  ],
  palette: TRIBUNAL_PALETTE,
};

export const COURT_SKINS: Readonly<Record<CourtSkinId, CourtSkin>> = {
  criminal_defense: CRIMINAL,
  civil_suit: CIVIL,
  regulatory_hearing: REGULATORY,
  tribunal: TRIBUNAL,
};

/** Resolve by skin.id / jobId; specific rooms beat the civil fallback. */
export function resolveCourtSkin(input: MinigameInput): CourtSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/criminal|crown|sdny|defen[cs]e|prosecut|barrister|old_bailey/.test(key)) return CRIMINAL;
  if (/regulat|fca|sec_|official_secret|compliance|sanction|hearing/.test(key)) return REGULATORY;
  if (/tribunal|sport|union|disciplinary|doping|appeal|club/.test(key)) return TRIBUNAL;
  if (/civil|employment|probate|negligence|scaffold|medical|claim/.test(key)) return CIVIL;
  return CIVIL;
}
