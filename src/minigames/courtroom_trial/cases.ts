/** The criminal briefs: four to defend and three to prosecute. Nobody in them is real, and nobody is badly hurt. */
import type { DefenceCase, ProsecutionCase, Statement } from './caseTypes';

const S = (lines: Statement['lines'], swear: string, crack: string): Statement => ({ lines, swear, crack });

export const DEFENCE: readonly DefenceCase[] = [
  {
    mode: 'defence', id: 'jeweller', x: { female: true, age: 0.45, dress: 'frock', style: 'waves', hat: 'none', top: '#7a3f55', specs: 0 }, client: { female: false, age: 0.3, dress: 'jumper', style: 'crop', tash: 0, specs: 0 },
    exhibits: [
      { id: 'specs', noun: 'a pair of spectacles', kind: 'thing', clue: 'look', shows: { glasses: 'broken' }, pic: { bg: 'none', items: [['spectacles', 0, 0, 0.8, { is: 'broken' }]] } },
      { id: 'leg', noun: 'a man on crutches', kind: 'photo', clue: 'look', shows: { leg: 'plaster' }, pic: { bg: 'day', items: [['bench', -0.22, 0.24, 0.42], ['person', 0.08, 0.4, 0.78, { who: 'c', pose: 'crutches', mood: 'sad' }]] } },
      { id: 'dance', noun: 'a very nice dance', kind: 'photo', clue: 'look', shows: { evening: 'dancing' }, pic: { bg: 'room', items: [['clock', 0.26, -0.27, 0.3, { h: 11, m: 10 }], ['bunting', -0.12, -0.37, 0.7], ['person', -0.16, 0.44, 0.72, { who: 'b', pose: 'dance', mood: 'happy' }], ['person', 0.17, 0.44, 0.66, { who: 'x', pose: 'dance', mood: 'happy' }]] } },
      { id: 'glass', noun: 'a broken window', kind: 'photo', clue: 'look', shows: { glass: 'pavement' }, pic: { bg: 'night', items: [['shopfront', 0, -0.08, 0.86, { is: 'broken' }], ['shards', 0, 0.36, 0.7]] } },
      { id: 'wife', noun: 'a lady at breakfast', kind: 'photo', clue: 'look', shows: { necklace: 'at home' }, pic: { bg: 'room', items: [['person', -0.1, 0.72, 1.24, { who: 'x', pose: 'sit', mood: 'happy' }], ['necklace', -0.1, 0.17, 0.3], ['newspaper', 0.26, 0.26, 0.42, { is: 'window' }], ['cup', -0.38, 0.4, 0.18]] } },
    ],
    easy: { name: 'Mr Cobb', look: { female: false, age: 0.75, dress: 'cardigan', style: 'tufts', specs: 0, tash: 1, nose: 1 }, statements: [
      S([['I was at my window.'], ['I had my glasses on.', { glasses: 'worn' }], ['I saw him plain as day.']], 'On my nose. Like always.', 'They were... being mended.'),
      S([['I heard the glass go.'], ['It was gone midnight.'], ['He ran like a hare.', { leg: 'running' }]], 'Two good legs, going like pistons.', 'A slower sort of hare.'),
    ] },
    hard: { name: 'Mr Vane', look: { female: false, age: 0.55, dress: 'suit', style: 'slick', specs: 0, tash: 1, flower: '#d8443a', top: '#5d3550', nose: 2, w: 0.74, hair: '#1d1713' }, statements: [
      S([['I locked up at six.'], ['I was in bed by nine.', { evening: 'asleep' }], ['The noise woke my wife.']], 'By nine. With a hot drink.', 'It was... a long waltz.'),
      S([['I came straight down.'], ['He smashed it from the street.', { glass: 'shop floor' }], ['The case was empty.']], 'From outside. Glass all over my carpet.', 'Glass... bounces.'),
      S([['It was my finest piece.'], ['I never saw it again.', { necklace: 'stolen' }], ['I wept, I may say.']], 'Never. Not from that night to this.', '...'),
    ] },
  },
  {
    mode: 'defence', id: 'boathouse', client: { female: false, age: 0.5, dress: 'overall', style: 'side', tash: 2, specs: 0 },
    exhibits: [
      { id: 'wet', noun: 'an umbrella', kind: 'photo', clue: 'look', shows: { weather: 'pouring' }, pic: { bg: 'wet', items: [['boathouse', -0.2, -0.02, 0.5], ['person', 0.18, 0.42, 0.74, { who: 'a', pose: 'umbrella', mood: 'cross' }], ['puddle', 0.1, 0.42, 0.6]] } },
      { id: 'ticket', noun: 'a bus ticket', kind: 'thing', clue: 'read', shows: { bus: '14' }, pic: { bg: 'none', items: [['ticket', 0, 0, 0.86, { n: 14 }]] } },
      { id: 'hands', noun: 'two men being civil', kind: 'photo', clue: 'look', shows: { met: 'shook hands' }, pic: { bg: 'day', items: [['boat', 0.02, 0.0, 0.62], ['person', -0.2, 0.42, 0.74, { who: 'b', pose: 'reach', mood: 'happy' }], ['person', 0.22, 0.42, 0.74, { who: 'c', pose: 'reach', mood: 'happy', flip: true }]] } },
      { id: 'violin', noun: 'a motor car', kind: 'photo', clue: 'look', shows: { violin: 'in the car' }, pic: { bg: 'dusk', items: [['smoke', -0.28, -0.2, 0.42], ['boathouse', -0.28, 0.02, 0.36], ['car', 0.1, 0.24, 0.72, { is: 'open' }], ['violin', 0.31, 0.02, 0.34], ['person', -0.32, 0.45, 0.6, { who: 'b', pose: 'walk', mood: 'smug' }]] } },
      { id: 'coat', noun: 'a coat', kind: 'thing', clue: 'look', shows: { matches: 'in his pocket' }, pic: { bg: 'none', items: [['coat', 0, 0, 0.94, { is: 'matches' }]] } },
    ],
    easy: { name: 'Mrs Pym', look: { female: true, age: 0.7, dress: 'coat', hat: 'cloche', style: 'bun', top: '#5e7355', tie: '#c9452f', nose: 1 }, statements: [
      S([['He had a can with him.'], ['It was a bone-dry night.', { weather: 'dry' }], ['Up it went, like paper.']], 'Dry as toast. Not a drop.', 'There was... some damp.'),
      S([['I was on my way home.'], ['I had been at choir.'], ['The number nine, as always.', { bus: '9' }]], 'The nine. I know my buses.', 'They all look alike.'),
    ] },
    hard: { name: 'Mr Lisle', look: { female: false, age: 0.5, dress: 'suit', style: 'side', hair: '#b07f42', flower: '#f0ead8', top: '#54606b', tash: 0, jaw: 0.9, nose: 3 }, statements: [
      S([['It was my father’s boathouse.'], ['I never met that man.', { met: 'never' }], ['I lock it every night.']], 'Never set eyes on him.', 'I meet so many people.'),
      S([['I ran for water.'], ['My violin burned with it.', { violin: 'burned' }], ['A sad evening.']], 'Burned. I heard the strings go.', 'That’s... another violin.'),
      S([['The wind did the rest.'], ['I don’t carry matches.', { matches: 'none' }], ['It was a tragedy.']], 'Never have. Filthy habit.', '...'),
    ] },
  },
  {
    mode: 'defence', id: 'safe', client: { female: false, age: 0.35, dress: 'waistcoat', style: 'mop', build: 0.8, w: 0.7, tash: 0, specs: 1 },
    exhibits: [
      { id: 'moon', noun: 'a calendar', kind: 'thing', clue: 'look', shows: { moon: 'none' }, pic: { bg: 'none', items: [['almanac', 0, 0, 0.92]] } },
      { id: 'boots', noun: 'a shoe', kind: 'thing', clue: 'look', shows: { feet: 'small' }, pic: { bg: 'none', items: [['bootprint', -0.16, 0, 0.9], ['shoe', 0.27, 0.22, 0.36]] } },
      { id: 'dog', noun: 'a dog', kind: 'photo', clue: 'look', shows: { dog: 'asleep' }, pic: { bg: 'room', items: [['safe', 0.2, -0.05, 0.52, { is: 'open' }], ['dog', -0.14, 0.34, 0.56, { is: 'asleep' }], ['slippers', 0.2, 0.42, 0.26]] } },
      { id: 'clock', noun: 'a clock', kind: 'thing', clue: 'look', shows: { hour: 'twenty past two' }, pic: { bg: 'none', items: [['mantelclock', 0, 0.02, 0.86, { h: 2, m: 20, is: 'broken' }]] } },
      { id: 'chain', noun: 'a birthday', kind: 'photo', clue: 'look', shows: { key: 'on his chain' }, pic: { bg: 'room', items: [['person', 0, 0.74, 1.3, { who: 'b', pose: 'sit', mood: 'smug' }], ['keychain', 0.03, 0.27, 0.36], ['cake', 0.35, 0.36, 0.3, { n: 4 }]] } },
    ],
    easy: { name: 'Mr Tibbs', look: { female: false, age: 0.5, dress: 'overall', hat: 'flatcap', style: 'side', top: '#d9dfe2', tash: 0, nose: 1, build: 1.15 }, statements: [
      S([['I was on my round.'], ['There was a full moon.', { moon: 'full' }], ['I saw his face.']], 'Big as a dinner plate, it was.', 'There was a lamp. Somewhere.'),
      S([['He went over the wall.'], ['Great big feet, he had.', { feet: 'big' }], ['He trod on my foot.']], 'Enormous. Like two boats.', 'Big for a small man.'),
    ] },
    hard: { name: 'Mr Auden', look: { female: false, age: 0.3, dress: 'suit', style: 'waves', hair: '#d2a860', top: '#3c5563', tash: 0, specs: 0, nose: 2, w: 0.74 }, statements: [
      S([['I sleep at the top.'], ['The dog went for him.', { dog: 'awake' }], ['I came down at once.']], 'Barking, teeth, everything.', 'He’s... a deep sleeper.'),
      S([['I heard the safe go.'], ['The clock struck five.', { hour: 'five' }], ['Then I rang the police.']], 'Five. I counted them.', 'It runs a little slow.'),
      S([['Uncle trusts nobody.'], ['There’s only one key.'], ['I’ve never had it.', { key: 'never' }]], 'Never held it. Never seen it.', '...'),
    ] },
  },
  {
    mode: 'defence', id: 'carpark', from: 2009, client: { female: false, age: 0.45, dress: 'hoodie', style: 'bald', tash: 3, specs: 0 },
    exhibits: [
      { id: 'still', noun: 'a chair', kind: 'photo', clue: 'look', shows: { guard: 'away' }, pic: { bg: 'dim', items: [['screens', 0, -0.17, 0.62], ['officechair', 0, 0.22, 0.46], ['cup', 0.3, 0.1, 0.18]] } },
      { id: 'hair', noun: 'someone’s birthday', kind: 'photo', clue: 'look', shows: { hair: 'none' }, pic: { bg: 'room', items: [['person', 0, 0.66, 1.2, { who: 'c', pose: 'sit', mood: 'happy' }], ['cake', 0, 0.34, 0.4, { n: 4 }]] } },
      { id: 'map', noun: 'a telephone', kind: 'thing', clue: 'look', shows: { evening: 'car park' }, pic: { bg: 'none', items: [['mapphone', 0, 0, 0.94]] } },
      { id: 'cups', noun: 'two cups', kind: 'photo', clue: 'look', shows: { company: 'two' }, pic: { bg: 'dim', items: [['cafetable', 0, 0.22, 0.9], ['cup', -0.2, 0.06, 0.32], ['cup', 0.2, 0.06, 0.32, { is: 'lipstick' }]] } },
      { id: 'fuel', noun: 'a dashboard', kind: 'photo', clue: 'look', shows: { tank: 'empty' }, pic: { bg: 'dim', items: [['gauge', 0, 0, 0.9, { n: 0 }]] } },
    ],
    easy: { name: 'Mr Doyle', look: { female: false, age: 0.55, dress: 'police', style: 'tufts', build: 1.2, tash: 1, specs: 0 }, statements: [
      S([['I watch the screens.'], ['I never left my chair.', { guard: 'sitting' }], ['Ten years I’ve done it.']], 'Not once. Eyes like a hawk.', 'Call of nature. A long one.'),
      S([['He came up the ramp.'], ['Long hair, down to here.', { hair: 'long' }], ['He was whistling.']], 'Lovely hair. Conditioned.', 'He may have had it cut.'),
    ] },
    hard: { name: 'Ms Carrow', look: { female: true, age: 0.4, dress: 'suit', style: 'bob', hair: '#b07f42', top: '#7a2f4c', specs: 0, nose: 2 }, statements: [
      S([['That car was my baby.'], ['I was at home all night.', { evening: 'home' }], ['I saw it on the news.']], 'All night. In my slippers.', 'My phone goes out without me.'),
      S([['I had a quiet coffee.'], ['Just me.', { company: 'alone' }], ['Then an early night.']], 'Alone. I like my own company.', 'I was... thirsty.'),
      S([['It was a lovely car.'], ['I’d just filled the tank.', { tank: 'full' }], ['It went up like a rocket.']], 'To the brim. That very day.', '...'),
    ] },
  },
];

export const PROSECUTION: readonly ProsecutionCase[] = [
  {
    mode: 'prosecution', id: 'lodger', sign: 'candle', client: { female: false, age: 0.45, dress: 'waistcoat', style: 'slick', tash: 1, specs: 1, top: '#6b5a41', w: 0.72, nose: 2 },
    exhibits: [
      { id: 'case', noun: 'him, arriving', kind: 'photo', clue: 'look', shows: { luggage: 'a trunk' }, pic: { bg: 'dim', items: [['door', -0.27, 0.06, 0.6], ['person', 0, 0.44, 0.76, { who: 'c', pose: 'walk', mood: 'neutral' }], ['trunk', 0.24, 0.3, 0.32]] } },
      { id: 'press', noun: 'a machine', kind: 'photo', clue: 'look', shows: { noise: 'a press' }, pic: { bg: 'dim', items: [['press', 0.12, 0.08, 0.62], ['person', -0.22, 0.44, 0.74, { who: 'c', pose: 'reach', mood: 'neutral' }]] } },
      { id: 'line', noun: 'a washing line', kind: 'photo', clue: 'look', shows: { washing: 'banknotes' }, pic: { bg: 'dim', items: [['notesline', 0, -0.16, 0.94], ['person', 0, 0.46, 0.66, { who: 'c', pose: 'lift', mood: 'happy' }]] } },
      { id: 'pay', noun: 'the rent', kind: 'photo', clue: 'look', shows: { rent: 'paid' }, pic: { bg: 'dim', items: [['person', -0.2, 0.44, 0.74, { who: 'c', pose: 'reach', mood: 'smug' }], ['person', 0.22, 0.44, 0.7, { who: 'a', pose: 'reach', mood: 'happy', flip: true }], ['banknote', 0.01, 0.03, 0.2]] } },
      { id: 'stove', noun: 'a stove', kind: 'photo', clue: 'look', shows: { stove: 'lit' }, pic: { bg: 'dim', items: [['stove', 0.18, 0.12, 0.62, { is: 'lit' }], ['person', -0.2, 0.46, 0.68, { who: 'c', pose: 'reach', mood: 'worried' }]] } },
    ],
    easy: { name: 'Mrs Rudge', look: { female: true, age: 0.65, dress: 'frock', style: 'bun', build: 1.15, nose: 1 }, statements: [] },
    hard: { name: 'the lodger', look: {}, statements: [
      S([['I paid for my room.'], ['Only shirts on my line.', { washing: 'shirts' }], ['I am a tidy man.']], 'Shirts. Two white, one blue.', 'They were... in the pockets.'),
      S([['I kept very quiet.'], ['I brought no luggage.', { luggage: 'none' }], ['I read a good deal.']], 'The clothes I stood up in.', 'That’s my mother’s trunk.'),
      S([['I like the cold.'], ['I never lit that stove.', { stove: 'cold' }], ['Coal costs money.']], 'Not once. All winter.', '...'),
    ] },
  },
  {
    mode: 'prosecution', id: 'snow', sign: 'snow', x: { female: false, age: 0.35, dress: 'suit', style: 'curls', hat: 'none', tash: 0 }, client: { female: false, age: 0.4, dress: 'coat', hat: 'flatcap', style: 'side', tash: 2, specs: 0, top: '#4a5a6a', jaw: 0.9, build: 1.1 },
    exhibits: [
      { id: 'wait', noun: 'a man in a street', kind: 'photo', clue: 'look', shows: { waited: 'an hour' }, pic: { bg: 'dusk', items: [['bank', 0.05, -0.1, 0.8], ['person', -0.26, 0.45, 0.66, { who: 'c', pose: 'stand', mood: 'neutral' }]] } },
      { id: 'ladder', noun: 'a ladder', kind: 'photo', clue: 'look', shows: { heights: 'up a ladder' }, pic: { bg: 'dusk', items: [['bank', 0.05, -0.1, 0.8], ['ladder', 0.06, 0.02, 0.72], ['person', 0.06, 0.16, 0.5, { who: 'c', pose: 'lift', mood: 'worried' }]] } },
      { id: 'sack', noun: 'a sack', kind: 'photo', clue: 'look', shows: { hands: 'a sack' }, pic: { bg: 'dusk', items: [['bank', 0.05, -0.1, 0.8], ['sack', 0.18, 0.06, 0.24], ['person', -0.12, 0.46, 0.64, { who: 'c', pose: 'lift', mood: 'happy' }]] } },
      { id: 'pair', noun: 'two men', kind: 'photo', clue: 'look', shows: { company: 'two' }, pic: { bg: 'dusk', items: [['bank', 0.16, -0.14, 0.7], ['person', -0.24, 0.45, 0.66, { who: 'c', pose: 'carry', mood: 'neutral' }], ['person', 0.18, 0.45, 0.68, { who: 'x', pose: 'carry', mood: 'worried' }], ['sack', -0.02, 0.18, 0.26]] } },
      { id: 'car', noun: 'a car', kind: 'photo', clue: 'look', shows: { home: 'by car' }, pic: { bg: 'dusk', items: [['bank', -0.12, -0.16, 0.6], ['car', 0.08, 0.24, 0.78, { who: 'c' }]] } },
    ],
    easy: { name: 'Mr Finch', look: { female: false, age: 0.35, dress: 'suit', style: 'side', specs: 1, w: 0.72, tash: 0 }, statements: [] },
    hard: { name: 'the accused', look: {}, statements: [
      S([['I was out for air.'], ['I walked home in that.', { home: 'on foot' }], ['My feet were frozen.']], 'Every step. Ask my boots.', 'I may have had a lift.'),
      S([['I know nobody there.'], ['I was on my own.', { company: 'alone' }], ['It was a quiet night.']], 'Just me and the snow.', 'He was walking... my way.'),
      S([['I sell fish.'], ['I can’t abide heights.', { heights: 'never' }], ['Ask my wife.']], 'I go dizzy on a kerb.', '...'),
    ] },
  },
  {
    mode: 'prosecution', id: 'will', sign: 'cake', x: { female: true, age: 0.9, dress: 'frock', style: 'curls', hat: 'none', specs: 1, top: '#8a6a8c' }, client: { female: true, age: 0.4, dress: 'blouse', style: 'bun', specs: 1, top: '#4f6a55', nose: 2, w: 0.74 },
    exhibits: [
      { id: 'sign', noun: 'her birthday', kind: 'photo', clue: 'look', shows: { aunt: 'signed' }, pic: { bg: 'room', items: [['person', 0.1, 0.5, 0.86, { who: 'x', pose: 'write', mood: 'happy' }], ['desk', 0.02, 0.3, 0.86], ['document', -0.2, 0.17, 0.2]] } },
      { id: 'drawer', noun: 'a drawer', kind: 'photo', clue: 'look', shows: { drawer: 'open' }, pic: { bg: 'room', items: [['dresser', 0.18, 0.1, 0.62, { is: 'open' }], ['person', -0.2, 0.46, 0.74, { who: 'c', pose: 'reach', mood: 'worried' }]] } },
      { id: 'write', noun: 'a lamp', kind: 'photo', clue: 'look', shows: { hand: 'writing' }, pic: { bg: 'dim', items: [['person', 0.08, 0.5, 0.86, { who: 'c', pose: 'write', mood: 'neutral' }], ['desk', 0.02, 0.3, 0.86], ['lamp', 0.34, 0.06, 0.34], ['document', -0.16, 0.17, 0.2]] } },
      { id: 'swap', noun: 'an old lady asleep', kind: 'photo', clue: 'look', shows: { aunt: 'asleep' }, pic: { bg: 'dim', items: [['armchair', 0.16, 0.14, 0.7], ['person', 0.16, 0.42, 0.7, { who: 'x', pose: 'sleep', mood: 'asleep' }], ['person', -0.24, 0.46, 0.72, { who: 'c', pose: 'carry', mood: 'smug' }], ['document', -0.1, 0.13, 0.17]] } },
      { id: 'burn', noun: 'a fire', kind: 'photo', clue: 'look', shows: { grate: 'burning paper' }, pic: { bg: 'dim', items: [['fireplace', 0.12, 0.05, 0.76, { is: 'paper' }], ['person', -0.28, 0.46, 0.7, { who: 'c', pose: 'reach', mood: 'happy' }]] } },
    ],
    easy: { name: 'Nurse Bell', look: { female: true, age: 0.35, dress: 'cardigan', style: 'bob', specs: 0, nose: 0 }, statements: [] },
    hard: { name: 'the niece', look: {}, statements: [
      S([['She left me everything.'], ['I never opened that drawer.', { drawer: 'shut' }], ['I was her favourite.']], 'I wouldn’t dream of it.', 'I was looking for string.'),
      S([['She wrote it all herself.'], ['I couldn’t hold a pen.', { hand: 'bandaged' }], ['She had lovely handwriting.']], 'Couldn’t hold a teaspoon.', 'It was... a shopping list.'),
      S([['It was a warm night.'], ['The grate was cold.', { grate: 'cold' }], ['I went to bed early.']], 'Stone cold. Swept, too.', '...'),
    ] },
  },
];
