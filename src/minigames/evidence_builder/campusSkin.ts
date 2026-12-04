import type { EvidenceSkin } from './skins';

/** University skin: dissertation chapters and moot-court case bundles. */
export const CAMPUS_CASE: EvidenceSkin = {
  id: 'campus_case',
  venue: 'UNIVERSITY · CASE ROOM',
  caseLabel: 'Problem',
  questionLead: 'What the file has to establish:',
  fileLabel: 'Submit the file',
  groups: ['Chapter', 'Case note', 'Source', 'Draft', 'Committee'],
  caseTitles: ['The thesis defence', 'The moot problem', 'The lab report inquiry', 'The ethics review'],
  questions: [
    'Does the draft chapter survive the viva?',
    'Which authority decides the moot point?',
    'Were the results recorded before publication?',
    'Who approved the study, and when?',
  ],
  names: ['R. Adeyemi', 'J. Whitcombe', 'S. Nair', 'M. Bell', 'K. Osei', 'L. Fenn'],
  places: ['the graduate library', 'the moot court', 'the supervisor’s office', 'the faculty board'],
  objects: ['the draft chapter', 'the case bundle', 'the data appendix', 'the citation record'],
  events: ['the submission', 'the viva', 'the moot', 'the review'],
  factTemplates: [
    { group: 'Chapter', title: 'Chapter — {date}', text: 'The draft chapter on {object} was lodged at {place} on {date}. The supervisor’s note is attached.' },
    { group: 'Case note', title: 'Case note — {amount}', text: 'A case note for {object}, prepared for {event}. It cites the authority discussed at {place}.' },
    { group: 'Source', title: 'Source — {name}', text: '{name} confirms the source for {object} was checked at {place} on {date}.' },
    { group: 'Draft', title: 'Draft — {date}', text: 'The marked draft of {object} was returned on {date}. The examiner queries the result, not the method.' },
    { group: 'Committee', title: 'Committee — {date}', text: 'The faculty committee minutes record {event} at {timeA}. {object} is listed as received.' },
  ],
  redTemplates: [
    { group: 'Draft', title: 'Draft — reading list', text: 'An old reading list for a different module. It never mentions {object} or {event}.' },
    { group: 'Source', title: 'Source — social', text: '{name} asks about the department dinner. Nothing to do with {object}.' },
    { group: 'Case note', title: 'Case note — superseded', text: 'A superseded note on an unrelated authority. It predates {event} and carries no weight.' },
    { group: 'Committee', title: 'Committee — room booking', text: 'A room booking for {place}. No bearing on {event} or {object}.' },
  ],
  conflictATemplates: [
    { group: 'Chapter', title: 'Chapter — {date}', text: '{object} was signed off at {timeA} on {date}, according to {name} at {place}.' },
    { group: 'Case note', title: 'Case note — {name}', text: '{name} records {event} as settled at {timeA}; {object} was lodged at {place} before the hearing.' },
  ],
  conflictBTemplates: [
    { group: 'Committee', title: 'Committee — {date}', text: 'The committee log shows {object} still outstanding at {timeA}; it was only received at {timeB}.' },
    { group: 'Source', title: 'Source — {name}', text: '{name} says {object} arrived at {timeB}, hours after the {timeA} sign-off claimed elsewhere.' },
  ],
  attributes: ['analytical', 'languageAptitude', 'memory'],
  palette: {
    bg: '#202a32', bgDeep: '#151c22', panel: '#2c3943', card: '#eef0e8', cardAlt: '#dde2d6',
    ink: '#11171a', text: '#eaf0f2', dim: '#a1b1b8', accent: '#b48a3f', accentSoft: '#e2c586',
    good: '#579b6c', warn: '#cfa23d', bad: '#bd4b40', line: '#42535c',
  },
};
