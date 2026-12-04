/**
 * Courtroom Trial — case books and skins.
 *
 * Four rooms, one simulation: defence, prosecution, civil/regulatory and parole. Skins supply the
 * exhibits, witnesses and claims; the verdict codes are the shared output contract.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput, MinigameVerdict } from '../types';

export type CourtSkinId =
  | 'criminal_defense'
  | 'prosecution_brief'
  | 'civil_regulatory'
  | 'prison_parole'
  | 'prison_appeal';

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
  readonly panelLabel: string;
  readonly verdictWin: MinigameVerdict;
  readonly verdictLoss: MinigameVerdict;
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

const PROSECUTION_PALETTE: CourtPalette = {
  bg: '#161414',
  bgDeep: '#0d0b0b',
  panel: '#29201f',
  panelAlt: '#382b29',
  wood: '#4f302c',
  woodLight: '#7b4c42',
  text: '#f5eae2',
  dim: '#bca79d',
  accent: '#c96b55',
  accentSoft: '#eba38e',
  good: '#78b28b',
  bad: '#cf5c52',
  warn: '#d4ab52',
  line: '#4e3935',
  grid: '#352a28',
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

const PAROLE_PALETTE: CourtPalette = {
  bg: '#17140f',
  bgDeep: '#0e0c08',
  panel: '#29241c',
  panelAlt: '#383225',
  wood: '#4b3c2a',
  woodLight: '#786344',
  text: '#f4eddf',
  dim: '#b7a98f',
  accent: '#bfa25b',
  accentSoft: '#e4cf93',
  good: '#7eaf81',
  bad: '#c96654',
  warn: '#d4ad50',
  line: '#4a3f2f',
  grid: '#332c22',
};

const APPEAL_PALETTE: CourtPalette = {
  bg: '#141318',
  bgDeep: '#0b0a0f',
  panel: '#221f2b',
  panelAlt: '#2e2a3a',
  wood: '#3d3548',
  woodLight: '#5f5474',
  text: '#f0ecf6',
  dim: '#aaa2bc',
  accent: '#a48fc9',
  accentSoft: '#d3c5e8',
  good: '#7cb08d',
  bad: '#cc5f57',
  warn: '#d4ad52',
  line: '#403a4d',
  grid: '#2a2634',
};

const CRIMINAL: CourtSkin = {
  id: 'criminal_defense',
  venue: 'CROWN COURT · OLD BAILEY',
  role: 'defence counsel',
  subtitle: 'Crown Court and SDNY defence: hold the Crown to its proof.',
  caseLabel: 'THE CROWN v. HALE',
  panelLabel: 'JURY',
  verdictWin: 'acquitted',
  verdictLoss: 'convicted',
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

const PROSECUTION: CourtSkin = {
  id: 'prosecution_brief',
  venue: 'CROWN PROSECUTION SERVICE · COURT 2',
  role: 'prosecuting counsel',
  subtitle: 'Prove the world case beyond reasonable doubt without overreaching the file.',
  caseLabel: 'R v. HALE',
  panelLabel: 'JURY',
  verdictWin: 'convicted',
  verdictLoss: 'acquitted',
  attributes: ['analytical', 'publicSpeaking', 'memory', 'stressTolerance'],
  exhibits: [
    { id: 'chain', label: 'Chain of custody', detail: 'Signed at every transfer, with one courier gap at 02:10.', strength: 0.72, relevance: 0.84, kind: 'document' },
    { id: 'cell', label: 'Cell-site record', detail: 'Puts the handset at the lock-up within a 400m sector.', strength: 0.8, relevance: 0.9, kind: 'data' },
    { id: 'swab', label: 'Forensic swab', detail: 'A mixed profile; the major contributor is not the defendant.', strength: 0.76, relevance: 0.86, kind: 'forensics' },
    { id: 'statement', label: 'Witness statement', detail: 'The eyewitness picked the defendant from a six-person array.', strength: 0.62, relevance: 0.74, kind: 'testimony' },
    { id: 'custody', label: 'Custody log', detail: 'Shows a lawful arrest but a late caution.', strength: 0.55, relevance: 0.58, kind: 'log' },
  ],
  witnesses: [
    { id: 'io', name: 'DS Hale', role: 'investigating officer', credibility: 76, resistance: 72 },
    { id: 'scientist', name: 'Dr Voss', role: 'forensic scientist', credibility: 84, resistance: 64 },
    { id: 'analyst', name: 'Priya Shah', role: 'CCTV analyst', credibility: 68, resistance: 55 },
  ],
  claims: [
    { text: 'The defence says the cell-site sector is too broad to place the defendant.', impact: -7, objectionable: true, kind: 'cell-site' },
    { text: 'The defence accepts the arrest itself was lawful.', impact: -2, objectionable: false, kind: 'stipulation' },
    { text: 'The defence says the swab was contaminated in the lab.', impact: -6, objectionable: true, kind: 'forensics' },
    { text: 'The defence invites the jury to disregard the eyewitness identification.', impact: -5, objectionable: true, kind: 'witness' },
  ],
  palette: PROSECUTION_PALETTE,
};

const CIVIL: CourtSkin = {
  id: 'civil_regulatory',
  venue: 'HIGH COURT · CIVIL / REGULATORY LIST',
  role: 'civil-regulatory advocate',
  subtitle: 'Employment, medical and scaffold negligence, probate and FCA/SEC notices.',
  caseLabel: 'REED v. MERIDIAN / FCA NOTICE',
  panelLabel: 'PANEL',
  verdictWin: 'settled',
  verdictLoss: 'denied',
  attributes: ['analytical', 'empathy', 'publicSpeaking'],
  exhibits: [
    { id: 'contract', label: 'Employment contract', detail: 'Clause 14 limits the notice period to four weeks.', strength: 0.7, relevance: 0.76, kind: 'contract' },
    { id: 'inspection', label: 'Scaffold inspection', detail: 'The last signed inspection predates the accident by nine days.', strength: 0.82, relevance: 0.88, kind: 'inspection' },
    { id: 'medical', label: 'Medical report', detail: 'The consultant links the injury to the fall, with caveats.', strength: 0.64, relevance: 0.74, kind: 'expert' },
    { id: 'memo', label: 'Compliance memo', detail: 'Warns staff about a possible leak three weeks earlier.', strength: 0.72, relevance: 0.8, kind: 'memo' },
    { id: 'tradelog', label: 'Trade log', detail: 'The flagged order precedes the announcement by six minutes.', strength: 0.78, relevance: 0.86, kind: 'data' },
  ],
  witnesses: [
    { id: 'hr', name: 'Marion Bell', role: 'HR director', credibility: 66, resistance: 68 },
    { id: 'foreman', name: 'Terry Shaw', role: 'site foreman', credibility: 72, resistance: 54 },
    { id: 'compliance', name: 'Priya Shah', role: 'compliance officer', credibility: 80, resistance: 66 },
  ],
  claims: [
    { text: 'The defendant says the claimant ignored the safety briefing.', impact: -7, objectionable: true, kind: 'contributory' },
    { text: 'The defendant accepts the scaffold was inspected late.', impact: 4, objectionable: false, kind: 'admission' },
    { text: 'The regulator says the trade log is complete and unaltered.', impact: -6, objectionable: true, kind: 'evidence' },
    { text: 'The defendant says the dismissal was redundancy, not reprisal.', impact: -8, objectionable: true, kind: 'motive' },
  ],
  palette: CIVIL_PALETTE,
};

const PAROLE: CourtSkin = {
  id: 'prison_parole',
  venue: 'PAROLE BOARD · HEARING ROOM 1',
  role: "prisoner's advocate",
  subtitle: 'A parole or disciplinary board: show rehabilitation, risk and a workable plan.',
  caseLabel: 'IN RE: HALE',
  panelLabel: 'BOARD',
  verdictWin: 'paroled',
  verdictLoss: 'denied',
  attributes: ['empathy', 'publicSpeaking', 'stressTolerance'],
  exhibits: [
    { id: 'record', label: 'Prison conduct record', detail: 'Eighteen months without a adjudication; one missed workshop.', strength: 0.74, relevance: 0.82, kind: 'record' },
    { id: 'rehab', label: 'Rehabilitation certificate', detail: 'Completes the violence-reduction programme with a mentor note.', strength: 0.8, relevance: 0.88, kind: 'certificate' },
    { id: 'psych', label: 'Psychiatric report', detail: 'Assesses risk as moderate but falling with structured support.', strength: 0.62, relevance: 0.76, kind: 'expert' },
    { id: 'job', label: 'Employment offer', detail: 'A garage offers supervised work and a stable address.', strength: 0.7, relevance: 0.84, kind: 'support' },
    { id: 'victim', label: 'Victim statement', detail: 'The victim does not oppose release but wants no contact.', strength: 0.48, relevance: 0.58, kind: 'statement' },
  ],
  witnesses: [
    { id: 'officer', name: 'Officer Bell', role: 'prison officer', credibility: 70, resistance: 60 },
    { id: 'probation', name: 'Ruth Adeyemi', role: 'probation officer', credibility: 82, resistance: 58 },
    { id: 'psychologist', name: 'Dr Shaw', role: 'psychologist', credibility: 86, resistance: 68 },
  ],
  claims: [
    { text: 'The board says the index offence involved sustained violence.', impact: -8, objectionable: true, kind: 'risk' },
    { text: 'The board accepts the conduct record is clean for eighteen months.', impact: 4, objectionable: false, kind: 'admission' },
    { text: 'The board says the employment offer is not yet confirmed.', impact: -5, objectionable: true, kind: 'support' },
    { text: 'The board says a release now would undermine public confidence.', impact: -7, objectionable: true, kind: 'public' },
  ],
  palette: PAROLE_PALETTE,
};

const PRISON_APPEAL: CourtSkin = {
  id: 'prison_appeal',
  venue: 'COURT OF APPEAL · CELLBLOCK REVIEW',
  role: 'appeal counsel',
  subtitle: 'Fresh evidence, a hostile bench and a conviction that has to move.',
  caseLabel: 'R v. HALE (APPEAL)',
  panelLabel: 'BENCH',
  verdictWin: 'acquitted',
  verdictLoss: 'denied',
  attributes: ['analytical', 'publicSpeaking', 'memory', 'stressTolerance'],
  exhibits: [
    { id: 'retest', label: 'Forensic re-test', detail: 'A new DNA method excludes the defendant on the original swab.', strength: 0.86, relevance: 0.92, kind: 'fresh' },
    { id: 'affidavit', label: 'Recanting affidavit', detail: 'The eyewitness now says the identification was rushed.', strength: 0.78, relevance: 0.9, kind: 'affidavit' },
    { id: 'disclosure', label: 'Unused disclosure', detail: 'A cell-site report the trial team never received.', strength: 0.82, relevance: 0.88, kind: 'disclosure' },
    { id: 'counsel', label: 'Trial counsel note', detail: 'Advice on a plea, thin on the forensic point.', strength: 0.42, relevance: 0.55, kind: 'note' },
    { id: 'conduct', label: 'Prison conduct record', detail: 'Four years inside with no adjudications.', strength: 0.6, relevance: 0.7, kind: 'record' },
  ],
  witnesses: [
    { id: 'trial_counsel', name: 'Imogen Reed', role: 'trial counsel', credibility: 64, resistance: 70 },
    { id: 'scientist', name: 'Dr Voss', role: 'forensic scientist', credibility: 86, resistance: 62 },
    { id: 'officer', name: 'Officer Bell', role: 'prison officer', credibility: 70, resistance: 56 },
  ],
  claims: [
    { text: 'The Crown says the fresh evidence was available at trial.', impact: -8, objectionable: true, kind: 'fresh' },
    { text: 'The Crown accepts the re-test was properly conducted.', impact: 4, objectionable: false, kind: 'admission' },
    { text: 'The Crown says the recanting witness is not credible.', impact: -6, objectionable: true, kind: 'witness' },
    { text: 'The Crown says the conviction remains safe despite the disclosure.', impact: -7, objectionable: true, kind: 'safety' },
  ],
  palette: APPEAL_PALETTE,
};

export const COURT_SKINS: Readonly<Record<CourtSkinId, CourtSkin>> = {
  criminal_defense: CRIMINAL,
  prosecution_brief: PROSECUTION,
  civil_regulatory: CIVIL,
  prison_parole: PAROLE,
  prison_appeal: PRISON_APPEAL,
};

export function resolveCourtSkin(input: MinigameInput): CourtSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/appeal|appellate|court_of_appeal|fresh_evidence|miscarriage|recant/.test(key)) return PRISON_APPEAL;
  if (/prosecut|cps|district_attorney|da_|crown_prosecution/.test(key)) return PROSECUTION;
  if (/parole|prison|board|disciplinary|probation/.test(key)) return PAROLE;
  if (/civil|regulatory|fca|sec_|negligence|probate|contract|medical|scaffold|employment/.test(key)) return CIVIL;
  if (/criminal|crown|sdny|defen[cs]e|barrister|old_bailey/.test(key)) return CRIMINAL;
  return CIVIL;
}
