/** Tribunal cases: the truth is somewhere on the page. Pages are 1.4 wide and 1 high, centred on the origin. */
import type { Statement, TribunalCase } from './caseTypes';

const S = (lines: Statement['lines'], swear: string, crack: string): Statement => ({ lines, swear, crack });

export const TRIBUNAL: readonly TribunalCase[] = [
  {
    mode: 'tribunal', id: 'scaffold', client: { female: false, age: 0.4, dress: 'overall', style: 'side', tash: 1 },
    easy: { name: 'Mr Gudge', look: { female: false, age: 0.5, dress: 'overall', hat: 'flatcap', style: 'side', build: 1.18, tash: 0, nose: 1, top: '#8a5b3a' }, statements: [] },
    hard: { name: 'Mr Stroud', look: { female: false, age: 0.55, dress: 'suit', style: 'slick', tash: 1, specs: 0, top: '#4a4f45', jaw: 0.95, build: 1.12 }, statements: [] },
    easyPaper: {
      id: 'site', noun: 'the site', items: [['scaffold', 0, 0, 1, { is: 'gap' }]],
      spots: [{ id: 'brace', x: 0.12, y: -0.03, shows: { bays: 'one missing' } }, { id: 'hat', x: -0.42, y: 0.32, shows: { hats: 'one without' } }, { id: 'ladder', x: 0.56, y: 0.12, shows: { ladder: 'there' } }],
      statements: [
        S([['It took two days.'], ['Every bay was braced.', { bays: 'all braced' }], ['It’s good English pine.']], 'Every last one. I counted.', 'One must have... walked.'),
        S([['They’re careful men.'], ['Hard hats, all of them.', { hats: 'all of them' }], ['I’d trust them with my life.']], 'Hats on, chins strapped.', 'That one’s... decorative.'),
      ],
    },
    hardPapers: [
      { id: 'book', noun: 'the inspection book', items: [['checksheet', 0, 0, 1]], spots: [{ id: 'gap', x: 0.06, y: 0.05, shows: { checked: 'two days blank' } }, { id: 'ring', x: 0.52, y: -0.3, shows: { tea: 'spilt' } }, { id: 'other', x: 0.36, y: 0.33, shows: { signed: 'two hands' } }], statements: [
        S([['I check it every morning.', { checked: 'every day' }], ['Rain or shine.'], ['Then I have my tea.']], 'Seven o’clock. Every day.', 'I was... unwell. Twice.'),
        S([['I run a tidy site.'], ['I sign it all myself.', { signed: 'one hand' }], ['Nobody else touches it.']], 'That’s my hand on every line.', 'I was in a hurry.'),
      ] },
      { id: 'warning', noun: 'a letter', items: [['sketchletter', 0, 0, 1]], spots: [{ id: 'sketch', x: -0.2, y: 0.1, shows: { warned: 'with a drawing' } }, { id: 'stamp', x: 0.5, y: -0.34, shows: { post: 'arrived' } }], statements: [
        S([['It came as a shock.'], ['Nobody ever warned me.', { warned: 'never' }], ['I’d have stopped the job.']], 'Not a word. Not a hint.', '...'),
      ] },
    ],
  },
  {
    mode: 'tribunal', id: 'knee', client: { female: true, age: 0.6, dress: 'cardigan', style: 'curls' },
    easy: { name: 'Mr Pell', look: { female: false, age: 0.35, dress: 'lab', style: 'side', specs: 1, tash: 0, w: 0.72 }, statements: [] },
    hard: { name: 'Mr Sterne', look: { female: false, age: 0.62, dress: 'suit', style: 'slick', hair: '#7d7a74', specs: 2, tash: 0, flower: '#7a9cc9', top: '#2f3a52', nose: 2 }, statements: [] },
    easyPaper: {
      id: 'xray', noun: 'the X-ray', items: [['xray', 0, 0, 1]],
      spots: [{ id: 'crack', x: -0.24, y: 0.02, shows: { break: 'the left' } }, { id: 'tool', x: 0.32, y: -0.24, shows: { count: 'scissors left in' } }],
      statements: [
        S([['It’s a clear picture.'], ['I took it on Tuesday.'], ['The left one is perfect.', { break: 'not the left' }]], 'Perfect. A lovely knee.', 'Perfect... apart from that.'),
        S([['A routine job.'], ['Nothing was left behind.', { count: 'nothing left in' }], ['We count twice.']], 'We count them out and in.', 'So that’s where they went.'),
      ],
    },
    hardPapers: [
      { id: 'rota', noun: 'the rota', items: [['rota', 0, 0, 1]], spots: [{ id: 'nights', x: 0.1, y: -0.05, shows: { sleep: 'three nights running' } }, { id: 'tally', x: -0.4, y: 0.33, shows: { cases: 'nine' } }], statements: [
        S([['I felt splendid.'], ['I’d slept like a baby.', { sleep: 'well' }], ['I hum while I work.']], 'Eight hours. Clear conscience.', 'I had... a chair.'),
        S([['I never rush.'], ['Just the one patient.', { cases: 'one' }], ['I remember her well.']], 'One patient, all afternoon.', 'One at a time, I meant.'),
      ] },
      { id: 'chart', noun: 'the chart', items: [['bodychart', 0, 0, 1]], spots: [{ id: 'cross', x: 0.11, y: 0.24, shows: { mark: 'wrong knee' } }, { id: 'arrow', x: -0.12, y: 0.24, shows: { sore: 'circled' } }], statements: [
        S([['I drew the cross myself.'], ['I marked the sore knee.', { mark: 'sore knee' }], ['Then I scrubbed up.']], 'A bold cross, on the sore one.', '...'),
      ] },
    ],
  },
  {
    mode: 'tribunal', id: 'ledger', client: { female: true, age: 0.45, dress: 'blouse', style: 'bun' },
    easy: { name: 'Mr Nibley', look: { female: false, age: 0.6, dress: 'waistcoat', style: 'tufts', specs: 1, tash: 0, w: 0.72, build: 0.85 }, statements: [] },
    hard: { name: 'Mr Garland', look: { female: false, age: 0.5, dress: 'suit', style: 'waves', hair: '#b07f42', flower: '#7e3fa0', top: '#33405c', jaw: 0.9, build: 1.12, tash: 0, specs: 0 }, statements: [] },
    easyPaper: {
      id: 'ledger', noun: 'the ledger', items: [['ledgerpage', 0, 0, 1]],
      spots: [{ id: 'rub', x: 0.3, y: -0.08, shows: { rubbed: 'one row' } }, { id: 'ink', x: -0.34, y: 0.27, shows: { hands: 'two' } }],
      statements: [
        S([['It balances to the penny.'], ['Nothing was rubbed out.', { rubbed: 'nothing' }], ['I’m proud of that page.']], 'I don’t own an eraser.', 'It’s a... small eraser.'),
        S([['I do the books alone.'], ['One pen, one hand.', { hands: 'one' }], ['Thirty years now.']], 'My hand. Nobody else’s.', 'He borrowed the pen.'),
      ],
    },
    hardPapers: [
      { id: 'diary', noun: 'a diary', items: [['diary', 0, 0, 1]], spots: [{ id: 'card', x: 0.36, y: -0.2, shows: { august: 'a beach' } }, { id: 'bill', x: 0.34, y: 0.26, shows: { lunch: 'a lobster' } }], statements: [
        S([['I work all summer.'], ['I never left my desk.', { august: 'desk' }], ['Ask my secretary.']], 'Chained to it. All August.', 'It was... a working beach.'),
        S([['I live quite simply.'], ['A sandwich for lunch.', { lunch: 'a sandwich' }], ['I pay my own way.']], 'Cheese. Sometimes pickle.', 'The lobster was a client.'),
      ] },
      { id: 'graph', noun: 'a graph', items: [['graph', 0, 0, 1]], spots: [{ id: 'sold', x: -0.12, y: -0.26, shows: { sold: 'at the top' } }, { id: 'news', x: 0.17, y: 0.33, shows: { news: 'later' } }], statements: [
        S([['We all lost money.'], ['I went down with the ship.', { sold: 'at the bottom' }], ['I feel it as you do.']], 'To the very bottom. With tears.', '...'),
      ] },
    ],
  },
];
