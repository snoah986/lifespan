/**
 * Evidence Builder — case skins.
 *
 * One deduction board, four workplaces: a police caseboard, a legal brief, a newsroom fact-check
 * and a corporate/tax audit. Skins change the documents, wording and palette, never the rules.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';
import { CAMPUS_CASE } from './campusSkin';
import { COVERUP } from './coverupSkin';

export type EvidenceSkinId = 'detective' | 'courtroom' | 'journalism' | 'audit' | 'campus_case' | 'coverup';

export interface EvidencePalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly card: string;
  readonly cardAlt: string;
  readonly ink: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly line: string;
}

export interface DocTemplate {
  readonly group: string;
  readonly title: string;
  readonly text: string;
}

export interface EvidenceSkin {
  readonly id: EvidenceSkinId;
  readonly venue: string;
  readonly caseLabel: string;
  readonly questionLead: string;
  readonly fileLabel: string;
  readonly groups: readonly string[];
  readonly caseTitles: readonly string[];
  readonly questions: readonly string[];
  readonly names: readonly string[];
  readonly places: readonly string[];
  readonly objects: readonly string[];
  readonly events: readonly string[];
  readonly factTemplates: readonly DocTemplate[];
  readonly redTemplates: readonly DocTemplate[];
  readonly conflictATemplates: readonly DocTemplate[];
  readonly conflictBTemplates: readonly DocTemplate[];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: EvidencePalette;
}

const DETECTIVE_PALETTE: EvidencePalette = {
  bg: '#1f2a26',
  bgDeep: '#141d1a',
  panel: '#2c3a33',
  card: '#f0e6cf',
  cardAlt: '#e2d5b8',
  ink: '#101512',
  text: '#e9efe6',
  dim: '#9fb0a4',
  accent: '#d9a441',
  accentSoft: '#f2cf87',
  good: '#6bc07a',
  warn: '#e2b13c',
  bad: '#d9544a',
  line: '#42544a',
};

const COURT_PALETTE: EvidencePalette = {
  bg: '#2a2420',
  bgDeep: '#1c1816',
  panel: '#3a302a',
  card: '#f3ead8',
  cardAlt: '#e6dac2',
  ink: '#1a1512',
  text: '#f4ece0',
  dim: '#c0ad97',
  accent: '#a3462f',
  accentSoft: '#d98a6e',
  good: '#5f9c63',
  warn: '#cf9a35',
  bad: '#b23a2c',
  line: '#544740',
};

const JOURNAL_PALETTE: EvidencePalette = {
  bg: '#232b33',
  bgDeep: '#161c22',
  panel: '#303b45',
  card: '#eef0ee',
  cardAlt: '#dde3e3',
  ink: '#121619',
  text: '#e8eef2',
  dim: '#9dabb6',
  accent: '#c2452f',
  accentSoft: '#ec8b6d',
  good: '#4fa877',
  warn: '#d9a83a',
  bad: '#cf3a2e',
  line: '#46535e',
};

const AUDIT_PALETTE: EvidencePalette = {
  bg: '#242a2e',
  bgDeep: '#171b1e',
  panel: '#313940',
  card: '#f2eddf',
  cardAlt: '#e3dccb',
  ink: '#15181a',
  text: '#ecf0f2',
  dim: '#a3afb6',
  accent: '#2f6f9e',
  accentSoft: '#7db5d8',
  good: '#4f9c6a',
  warn: '#cfa136',
  bad: '#c8453a',
  line: '#49545c',
};

const DETECTIVE: EvidenceSkin = {
  id: 'detective',
  venue: 'INCIDENT ROOM · CASEBOARD',
  caseLabel: 'Case',
  questionLead: 'What the board has to prove:',
  fileLabel: 'File the case',
  groups: ['Statement', 'Exhibit', 'Timeline', 'Scene log', 'Interview'],
  caseTitles: [
    'The Aldgate warehouse break',
    'The Lamb & Flag petty cash',
    'The docklands van job',
    'The Camden lock-up fire',
  ],
  questions: [
    'Who moved the goods, and when?',
    'When did the money leave the safe?',
    'Which van left the yard, and at what time?',
    'Who had keys to the lock-up that night?',
  ],
  names: ['Ada Mills', 'Ray Fenner', 'Nell Hobbs', 'Ted Vardy', 'Susan Okoro', 'Danny Pike'],
  places: ['the Aldgate yard', 'the Lamb & Flag cellar', 'the docklands shed', 'the Camden lock-up'],
  objects: ['the strongbox', 'the crate of cigarettes', 'the payroll tin', 'the tool bag'],
  events: ['the handover', 'the loading', 'the lock-up', 'the collection'],
  factTemplates: [
    { group: 'Statement', title: 'Statement — {name}', text: '{name} says {object} was still inside {place} at {timeA}, and that nobody signed for it that night.' },
    { group: 'Exhibit', title: 'Exhibit {amount}', text: 'A delivery docket for {object}, stamped {date}. It never left {place} on the night of {event}.' },
    { group: 'Timeline', title: 'Timeline — {date}', text: '{timeA}: {name} arrives at {place}. The log shows no entry for {object} until the following morning.' },
    { group: 'Scene log', title: 'Scene log — {date}', text: 'The rear door of {place} was bolted from the inside. {object} was photographed where it stood.' },
    { group: 'Interview', title: 'Interview — {name}', text: '{name} confirms {event} was finished well before {timeA}, and stayed at {place} until closing.' },
  ],
  redTemplates: [
    { group: 'Statement', title: 'Statement — {name}', text: '{name} complains about a broken window at {place} and an old quarrel over parking. Nothing to do with {event}.' },
    { group: 'Exhibit', title: 'Exhibit {amount}', text: 'A dry-cleaning ticket dated {date}, found in a coat pocket. No connection to {object}.' },
    { group: 'Interview', title: 'Interview — {name}', text: '{name} spends the interview on a dispute about overtime. Mentions {event} only in passing.' },
    { group: 'Scene log', title: 'Scene log — weather', text: 'Rain recorded all evening at {place}. The yard was muddy; no footprints near {object} were usable.' },
  ],
  conflictATemplates: [
    { group: 'Statement', title: 'Statement — {name}', text: '{name} insists {event} was over by {timeA}: {object} left {place} on the van at exactly {timeA}.' },
    { group: 'Timeline', title: 'Timeline — {date}', text: '{timeA} — {name} signs {object} out of {place}. The van is recorded leaving immediately afterwards.' },
  ],
  conflictBTemplates: [
    { group: 'Duty log', title: 'Duty log — {date}', text: 'The van was still at {place} at {timeA}. {object} did not leave until {timeB}, according to the gate log.' },
    { group: 'Statement', title: 'Statement — {name}', text: '{name} says {object} stayed at {place} until {timeB}, long after the {timeA} handover described elsewhere.' },
  ],
  attributes: ['analytical', 'memory', 'empathy'],
  palette: DETECTIVE_PALETTE,
};

const COURTROOM: EvidenceSkin = {
  id: 'courtroom',
  venue: 'CHAMBERS · BRIEF & DISCOVERY',
  caseLabel: 'Brief',
  questionLead: 'The point the brief must settle:',
  fileLabel: 'Serve the brief',
  groups: ['Affidavit', 'Discovery', 'Bundle', 'Transcript', 'Exhibit'],
  caseTitles: [
    'Harrow v. Pell: the unpaid invoice',
    'The Bywater contract dispute',
    'Re: the Marlow lease',
    'The Ashcombe partnership split',
  ],
  questions: [
    'When was the contract actually signed?',
    'Was the invoice ever paid, and on what date?',
    'Who held the keys when the lease began?',
    'Which version of the agreement was relied on?',
  ],
  names: ['Mr Harrow', 'Ms Pell', 'Mr Bywater', 'Mrs Marlow', 'Mr Ashcombe', 'Miss Rook'],
  places: ['the Gray’s Inn offices', 'the Bywater works', 'the Marlow premises', 'the Ashcombe studio'],
  objects: ['the signed contract', 'the invoice', 'the lease', 'the partnership deed'],
  events: ['the signing', 'the completion meeting', 'the handover', 'the exchange'],
  factTemplates: [
    { group: 'Affidavit', title: 'Affidavit — {name}', text: '{name} deposes that {object} was executed at {place} on {date}, in the presence of two witnesses.' },
    { group: 'Discovery', title: 'Discovery {amount}', text: 'A copy of {object} disclosed by {name}. The covering letter is dated {date}.' },
    { group: 'Bundle', title: 'Bundle p. {amount}', text: 'Correspondence confirming {event} took place at {place}; {object} was retained by {name} afterwards.' },
    { group: 'Transcript', title: 'Transcript — {date}', text: 'Counsel reads {object} into the record. {name} agrees the {date} date is correct.' },
    { group: 'Exhibit', title: 'Exhibit {amount}', text: 'A receipt for {object}, issued at {place} on {date}. Both parties accept it.' },
  ],
  redTemplates: [
    { group: 'Discovery', title: 'Discovery — correspondence', text: 'An exchange about a delayed train and a missed lunch. It does not mention {object} or {event}.' },
    { group: 'Affidavit', title: 'Affidavit — {name}', text: '{name} gives evidence about the state of {place} in a different year entirely. Irrelevant to {event}.' },
    { group: 'Transcript', title: 'Transcript — aside', text: 'A long argument about costs and who should pay for copying. No bearing on {object}.' },
    { group: 'Bundle', title: 'Bundle — index', text: 'An index page referring to documents that were never disclosed. Nothing on {event}.' },
  ],
  conflictATemplates: [
    { group: 'Affidavit', title: 'Affidavit — {name}', text: '{name} swears {object} was signed at {place} at {timeA} on {date}, before the meeting broke up.' },
    { group: 'Transcript', title: 'Transcript — {date}', text: 'On oath, {name} says {event} concluded at {timeA} and {object} was handed over then.' },
  ],
  conflictBTemplates: [
    { group: 'Discovery', title: 'Discovery {amount}', text: 'The disclosure statement records {object} still unsigned at {timeA}; the signatures are timed {timeB}.' },
    { group: 'Bundle', title: 'Bundle p. {amount}', text: 'A attendance note puts {name} at {place} until {timeB}; {event} cannot have happened at {timeA}.' },
  ],
  attributes: ['analytical', 'memory', 'languageAptitude'],
  palette: COURT_PALETTE,
};

const JOURNALISM: EvidenceSkin = {
  id: 'journalism',
  venue: 'NEWSROOM · FACT-CHECK DESK',
  caseLabel: 'Story',
  questionLead: 'What the piece has to stand up:',
  fileLabel: 'File the copy',
  groups: ['Source note', 'Document', 'Emails', 'Timeline', 'Clipping'],
  caseTitles: [
    'The council contract leak',
    'The care-home closures story',
    'The developer’s donations',
    'The hospital waiting-list figures',
  ],
  questions: [
    'Was the contract awarded before the vote?',
    'Who signed off the closures, and when?',
    'When was the donation actually paid?',
    'Do the published figures match the source data?',
  ],
  names: ['Jo Kearns', 'Priya Shah', 'Marek Nowak', 'Ellen Fry', 'Sam Otieno', 'Ruth Calder'],
  places: ['the town hall', 'the care-home trust', 'the developer’s office', 'the hospital board'],
  objects: ['the contract', 'the closure notice', 'the donation receipt', 'the waiting-list spreadsheet'],
  events: ['the vote', 'the sign-off', 'the payment', 'the publication'],
  factTemplates: [
    { group: 'Source note', title: 'Source note — {name}', text: '{name} confirms {object} crossed their desk at {place} on {date}. They kept a copy.' },
    { group: 'Document', title: 'Document {amount}', text: 'A stamped copy of {object}, dated {date}. The reference number matches the one in the story.' },
    { group: 'Emails', title: 'Emails — {date}', text: 'A thread between {name} and the press office about {event}. {object} is attached.' },
    { group: 'Timeline', title: 'Timeline — {date}', text: '{timeA}: {name} arrives at {place}. {object} is mentioned in the minutes the same day.' },
    { group: 'Clipping', title: 'Clipping — {date}', text: 'The paper’s own report of {event}; it says {object} was tabled, not approved.' },
  ],
  redTemplates: [
    { group: 'Source note', title: 'Source note — background', text: 'A source gossips about a office party and a parking row. Nothing on {event} or {object}.' },
    { group: 'Emails', title: 'Emails — personal', text: 'A chain about lunch and a holiday rota. It never mentions {object}.' },
    { group: 'Document', title: 'Document {amount}', text: 'A draft press release that was never issued. It predates {event} and says nothing useful.' },
    { group: 'Clipping', title: 'Clipping — letters page', text: 'A reader complains about bin collections. No bearing on the story.' },
  ],
  conflictATemplates: [
    { group: 'Source note', title: 'Source note — {name}', text: '{name} is certain {event} happened at {timeA}: {object} was signed at {place} before the meeting ended.' },
    { group: 'Timeline', title: 'Timeline — {date}', text: '{timeA} — {name} records {object} being approved at {place}. The email goes out minutes later.' },
  ],
  conflictBTemplates: [
    { group: 'Document', title: 'Document {amount}', text: 'The official record shows {object} still unsigned at {timeA}; the approval is timestamped {timeB}.' },
    { group: 'Emails', title: 'Emails — {date}', text: 'A message from {name} at {timeB} says {object} has only just been signed, hours after the claimed {timeA} approval.' },
  ],
  attributes: ['analytical', 'languageAptitude', 'memory'],
  palette: JOURNAL_PALETTE,
};

const AUDIT: EvidenceSkin = {
  id: 'audit',
  venue: 'AUDIT ROOM · LEDGERS & RECEIPTS',
  caseLabel: 'File',
  questionLead: 'What the audit has to establish:',
  fileLabel: 'Sign off the file',
  groups: ['Ledger', 'Receipt', 'Invoice', 'Memo', 'Bank statement'],
  caseTitles: [
    'The Regent Supplies expenses',
    'The quarterly stock write-off',
    'The Wexford payroll variance',
    'The Meridian petty-cash account',
  ],
  questions: [
    'Was the invoice paid before year end?',
    'Who authorised the stock write-off?',
    'Do the payroll totals reconcile?',
    'When did the petty cash leave the account?',
  ],
  names: ['A. Whitlock', 'B. Nkemelu', 'C. Pearce', 'D. Rossi', 'E. Fairbairn', 'F. Osei'],
  places: ['the Regent office', 'the Wexford depot', 'the Meridian branch', 'the central stores'],
  objects: ['invoice 4471', 'the stock adjustment', 'the payroll journal', 'the petty-cash float'],
  events: ['the payment run', 'the year-end close', 'the stock count', 'the cash reconciliation'],
  factTemplates: [
    { group: 'Ledger', title: 'Ledger — {date}', text: '{object} is posted to the nominal ledger on {date}, authorised by {name} at {place}.' },
    { group: 'Receipt', title: 'Receipt {amount}', text: 'A till receipt for {object}, dated {date}, from {place}. It agrees with the ledger entry.' },
    { group: 'Invoice', title: 'Invoice {amount}', text: '{name} raises {object} on {date}. The purchase order matches the amount.' },
    { group: 'Memo', title: 'Memo — {name}', text: '{name} confirms {event} was completed before {timeA}. The supporting file is at {place}.' },
    { group: 'Bank statement', title: 'Bank statement — {date}', text: 'The statement shows {object} clearing on {date}, matching the ledger to the penny.' },
  ],
  redTemplates: [
    { group: 'Memo', title: 'Memo — stationery', text: 'A note about ordering more headed paper. No link to {object} or {event}.' },
    { group: 'Receipt', title: 'Receipt {amount}', text: 'A taxi receipt with no cost centre. It cannot be matched to {object}.' },
    { group: 'Ledger', title: 'Ledger — suspense', text: 'An old suspense account entry from a previous year. Nothing to do with {event}.' },
    { group: 'Invoice', title: 'Invoice {amount}', text: 'A duplicate copy of an invoice already credited. Irrelevant to the period under review.' },
  ],
  conflictATemplates: [
    { group: 'Ledger', title: 'Ledger — {date}', text: '{object} is marked paid at {timeA} on {date}, with {name} as the authorising signatory at {place}.' },
    { group: 'Memo', title: 'Memo — {name}', text: '{name} states {event} was completed at {timeA}; {object} was released from {place} that morning.' },
  ],
  conflictBTemplates: [
    { group: 'Bank statement', title: 'Bank statement — {date}', text: 'The bank shows {object} still uncleared at {timeA}; the payment leaves the account at {timeB}.' },
    { group: 'Receipt', title: 'Receipt {amount}', text: 'A stamped receipt times {object} at {timeB}, hours after the {timeA} entry in the ledger.' },
  ],
  attributes: ['analytical', 'mathAptitude', 'memory'],
  palette: AUDIT_PALETTE,
};

export const EVIDENCE_SKINS: Readonly<Record<EvidenceSkinId, EvidenceSkin>> = {
  detective: DETECTIVE,
  courtroom: COURTROOM,
  journalism: JOURNALISM,
  audit: AUDIT,
  campus_case: CAMPUS_CASE,
  coverup: COVERUP,
};

/** Skin id/job id → the desk this session is set at. Unknown desks fall back to an audit. */
export function resolveEvidenceSkin(input: MinigameInput): EvidenceSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/dissertation|thesis|moot|campus|university|college|postgrad|student/.test(key)) return CAMPUS_CASE;
  if (/forensic|alibi|cover.?up|evidence_lock|lab_audit/.test(key)) return COVERUP;
  if (/police|detective|constab|inspector|caseboard|crime|investigat/.test(key)) return DETECTIVE;
  if (/law|legal|court|solicit|barrister|brief|chamber|judge/.test(key)) return COURTROOM;
  if (/journal|report|news|press|editor|fact|media/.test(key)) return JOURNALISM;
  return AUDIT;
}
