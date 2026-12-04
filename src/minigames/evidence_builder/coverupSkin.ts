import type { EvidenceSkin } from './skins';

/** Crime skin: forensic reports, alibis and a cover-up under audit. */
export const COVERUP: EvidenceSkin = {
  id: 'coverup',
  venue: 'FORENSICS · COVER-UP',
  caseLabel: 'File',
  questionLead: 'What the file has to disprove:',
  fileLabel: 'Close the file',
  groups: ['Forensic report', 'Alibi', 'Witness', 'Chain of custody', 'Scene log'],
  caseTitles: ['The warehouse fire', 'The missing evidence', 'The alibi that moved', 'The lab audit'],
  questions: [
    'Who handled the sample before it was logged?',
    'When did the evidence leave the lock-up?',
    'Does the alibi survive the timeline?',
    'Which result was changed, and by whom?',
  ],
  names: ['Mags', 'Tiny', 'Nell', 'Crowe', 'Sable', 'Vic'],
  places: ['the warehouse', 'the lab bench', 'the evidence lock-up', 'the back room'],
  objects: ['the forensic swab', 'the alibi statement', 'the chain-of-custody log', 'the lab sample'],
  events: ['the raid', 'the cover-up', 'the handover', 'the audit'],
  factTemplates: [
    { group: 'Forensic report', title: 'Forensic report — {date}', text: 'The lab report on {object} is dated {date}. The seal was intact when it reached {place}.' },
    { group: 'Alibi', title: 'Alibi — {name}', text: '{name} says they were at {place} during {event}. Two witnesses place them there at {timeA}.' },
    { group: 'Witness', title: 'Witness — {name}', text: '{name} saw {object} at {place} on {date}. Their statement was taken the same night.' },
    { group: 'Chain of custody', title: 'Chain — {date}', text: 'The chain-of-custody log shows {object} signed into {place} on {date} and out again the next morning.' },
    { group: 'Scene log', title: 'Scene log — {date}', text: 'The scene log records {event} at {timeA}. {object} was photographed where it was found.' },
  ],
  redTemplates: [
    { group: 'Witness', title: 'Witness — weather', text: 'A statement about rain at {place}. It says nothing about {object} or {event}.' },
    { group: 'Alibi', title: 'Alibi — parking', text: '{name} disputes a parking fine. No connection to {event}.' },
    { group: 'Scene log', title: 'Scene log — overtime', text: 'An overtime sheet for the night shift. It never mentions {object}.' },
    { group: 'Forensic report', title: 'Forensic report — old case', text: 'A report from a previous year, already closed. Irrelevant to {event} and {object}.' },
  ],
  conflictATemplates: [
    { group: 'Chain of custody', title: 'Chain — {date}', text: '{name} signed {object} out of {place} at {timeA} on {date}; the seal was recorded as intact.' },
    { group: 'Forensic report', title: 'Forensic report — {date}', text: 'The report says {object} reached the lab at {timeA} on {date}, with {name} as courier.' },
  ],
  conflictBTemplates: [
    { group: 'Witness', title: 'Witness — {name}', text: '{name} saw {object} still sealed at {place} at {timeB}, hours after the {timeA} handover in the log.' },
    { group: 'Scene log', title: 'Scene log — {date}', text: 'The lock-up was not opened until {timeB}. {object} could not have left at the logged {timeA}.' },
  ],
  attributes: ['analytical', 'memory', 'stressTolerance'],
  palette: {
    bg: '#252326', bgDeep: '#171517', panel: '#333034', card: '#e9e5dc', cardAlt: '#d8d2c7',
    ink: '#151315', text: '#f0eceb', dim: '#aea6a4', accent: '#a3573f', accentSoft: '#d5967e',
    good: '#5d9770', warn: '#c99c3f', bad: '#b8443b', line: '#4c4549',
  },
};
