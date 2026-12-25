/** Where the money is kept, counted or argued over. */
import { across, down, floor, good, plan, put, shell, stop, type Plan } from '../plan';

/** The heist: safe deposit boxes under a private bank. One holds the gate, the other goes through it. */
export const VAULT: Plan = plan('vault', {
  ground: 'cobbles', start: { x: 150, y: 640 }, exit: { x: 24, y: 560, w: 206, h: 170 }, twist: 'bell', alarm: { x: 760, y: 420 },
  floors: [
    floor('cobbles', 0, 0, 260, 900), floor('concrete', 260, 480, 260, 330, '#6f7470'), floor('marble', 520, 470, 1010, 340, '#a08a62'), floor('lino', 260, 110, 420, 370, '#7f8f8a'), floor('tiles', 680, 110, 270, 370, '#8d7a5a'), floor('marble', 950, 110, 580, 360, '#5f6a76'),
  ],
  runs: [
    shell({ x: 260, y: 110, w: 1270, h: 700 }, { left: [[610, 60, 'd'], [240, 80, 'w']], bottom: [[660, 150, 'w'], [980, 120, 'w'], [1260, 150, 'w']] }), across(480, 260, 680, [400, 56, 'd'], [580, 60, 'd']), across(470, 680, 1530, [780, 60, 'd']), down(520, 480, 810, [610, 60, 'd']), down(680, 110, 480, [300, 56, 'd']), down(950, 110, 470, [270, 76, 'G']),
  ],
  props: [
    put('crates', 280, 500), put('crate', 280, 720), put('lockers', 380, 490, { w: 90 }), put('cart', 430, 730), put('barrel', 340, 760),
    put('desk', 300, 160), put('desk', 440, 160), put('cabinet', 560, 118), put('cabinet', 606, 118), put('desk', 300, 300), put('desk', 440, 300), put('chair', 330, 210), put('chair', 480, 210), put('plant', 640, 430), put('bookcase', 340, 118, { w: 90 }),
    put('desk', 720, 180), put('screen', 700, 380), put('safe', 880, 118), put('lever', 912, 366), put('bell', 744, 400), put('cabinet', 700, 118),
    put('boxes', 980, 118, { w: 170 }), put('boxes', 1170, 118, { w: 170 }), put('boxes', 1360, 118, { w: 150 }), put('table', 1120, 270, { w: 130 }), put('table', 1330, 270, { w: 130 }), put('statue', 1480, 420), put('crate', 980, 420), put('boxes', 1120, 444, { w: 250 }),
    put('counter', 700, 600, { w: 300 }), put('counter', 1090, 600, { w: 260 }), put('desk', 1400, 520), put('sofa', 1180, 740), put('plant', 1000, 760), put('plant', 1480, 760), put('longclock', 1040, 478), put('bench', 720, 760), put('rug', 760, 660, { w: 260, d: 80, tone: '#7a2f3a' }), put('statue', 560, 500),
    put('van', 40, 742), put('bin', 60, 300), put('lamppost', 220, 470), put('crates', 40, 180), put('ladder', 236, 330),
  ],
  levers: [{ x: 925, y: 372 }],
  lamps: [{ x: 1250, y: 300, r: 380, on: false }, { x: 1050, y: 640, r: 420, on: false }, { x: 470, y: 260, r: 300, on: false }, { x: 800, y: 260, r: 260, on: true }, { x: 390, y: 640, r: 240, on: false }, { x: 220, y: 490, r: 200, on: true }],
  creaks: [],
  loot: [
    good('cash', 1040, 134, 50, 4, { count: 3 }), good('jewels', 1110, 134, 50, 6, { pins: 2, count: 2 }), good('bars', 1230, 134, 50, 5, { weight: 3, count: 3 }), good('jewels', 1300, 134, 50, 7, { pins: 3, count: 2 }), good('cash', 1430, 134, 50, 4, { count: 3 }), good('cash', 1184, 290, 34, 3, { count: 3 }), good('bars', 1394, 290, 34, 5, { count: 2, weight: 3 }), good('papers', 1240, 462, 40, 3, { count: 2 }),
    good('cash', 904, 138, 20, 6, { pins: 3, count: 2 }), good('papers', 348, 182, 38, 2, { count: 2 }), good('stamp', 488, 182, 38, 2, { count: 2 }), good('cash', 850, 616, 42, 3, { count: 2 }), good('cash', 1220, 616, 42, 3, { count: 2 }),
    good('silver', 1496, 436, 60, 0, { weight: 4, trophy: 'bust' }),
  ],
  cast: [
    { kind: 'guard', seed: 71, torch: true, pace: 80, route: [stop(1400, 690, 2200, 180), stop(1050, 690, 900, 180), stop(620, 690, 2200, 180), stop(810, 540, 700, 270), stop(810, 340, 2300, 180), stop(810, 540, 400, 90), stop(1250, 540, 1400, 0)] },
    { kind: 'guard', seed: 72, torch: true, pace: 72, route: [stop(600, 390, 3000, 180), stop(400, 250, 1800, 180), stop(430, 540, 700, 90), stop(420, 680, 2300, 180), stop(610, 440, 900, 90)] },
    { kind: 'guard', seed: 73, torch: true, pace: 92, late: true, route: [stop(1400, 560, 500, 180), stop(820, 690, 700, 180), stop(610, 560, 700, 180), stop(610, 400, 900, 180)] },
    { kind: 'police', seed: 74, torch: true, late: true, route: [stop(1300, 850, 500, 180), stop(820, 850, 900, 270), stop(420, 850, 1600, 270)] },
  ],
});

/** The operation: a bonded warehouse, bottles and cartons to the roof. */
export const WAREHOUSE: Plan = plan('warehouse', {
  ground: 'concrete', start: { x: 1450, y: 800 }, exit: { x: 1330, y: 770, w: 240, h: 110 }, twist: 'bell', alarm: { x: 700, y: 170 },
  floors: [floor('concrete', 60, 100, 1220, 640, '#6b7066'), floor('lino', 60, 100, 300, 240, '#8c9a86'), floor('boards', 60, 520, 330, 220, '#7a5c40'), floor('gravel', 1280, 0, 320, 900), floor('road', 0, 830, 1290, 70)],
  runs: [shell({ x: 60, y: 100, w: 1220, h: 640 }, { right: [[590, 84, 'd'], [200, 90, 'w']], bottom: [[160, 100, 'w'], [900, 110, 'w']] }), down(360, 100, 340, [210, 56, 'd']), across(340, 60, 360), across(520, 60, 390), down(390, 520, 740, [590, 76, 'G'])],
  props: [
    put('desk', 90, 108), put('cabinet', 220, 108), put('safe', 290, 108), put('chair', 120, 160), put('stove', 80, 280), put('lockers', 200, 300, { w: 100 }),
    put('crates', 430, 110), put('crates', 500, 110), put('crates', 570, 110), put('shelf', 800, 108, { w: 150 }), put('shelf', 970, 108, { w: 150 }), put('barrel', 1140, 116), put('barrel', 1180, 124), put('barrel', 1220, 112),
    put('shelf', 460, 290, { w: 200 }), put('shelf', 720, 290, { w: 200 }), put('shelf', 980, 290, { w: 200 }), put('shelf', 460, 430, { w: 200 }), put('shelf', 720, 430, { w: 200 }), put('shelf', 980, 430, { w: 200 }),
    put('crates', 430, 640), put('crate', 510, 690), put('cart', 640, 600), put('cart', 900, 580), put('crates', 760, 680), put('barrel', 1000, 700), put('barrel', 1040, 692), put('crates', 1180, 420), put('drum', 1200, 690), put('lever', 412, 556), put('bell', 684, 150),
    put('barrel', 90, 540), put('barrel', 130, 540), put('barrel', 170, 540), put('crates', 240, 530), put('crates', 310, 530), put('crate', 90, 680), put('table', 200, 660), put('lorry', 1346, 690), put('fence', 1300, 120, { w: 280 }), put('lamppost', 1310, 560), put('bin', 1300, 300), put('lamppost', 640, 846),
  ],
  levers: [{ x: 425, y: 564 }],
  lamps: [{ x: 210, y: 220, r: 230, on: true }, { x: 820, y: 360, r: 420, on: false }, { x: 560, y: 600, r: 300, on: false }, { x: 1060, y: 600, r: 320, on: false }, { x: 220, y: 640, r: 230, on: false }, { x: 1310, y: 580, r: 220, on: true }],
  creaks: [{ x: 700, y: 390 }, { x: 440, y: 480 }],
  loot: [
    good('bottle', 560, 306, 40, 2, { count: 3 }), good('carton', 820, 306, 40, 2, { count: 3 }), good('bottle', 1080, 306, 40, 2, { count: 3 }), good('carton', 560, 446, 40, 2, { count: 3 }), good('bottle', 820, 446, 40, 2, { count: 3 }), good('carton', 1080, 446, 40, 2, { count: 3 }), good('bottle', 1044, 124, 40, 2, { count: 3 }), good('carton', 876, 124, 40, 2, { count: 2 }), good('cash', 314, 128, 20, 6, { pins: 3, count: 2 }), good('papers', 140, 130, 38, 2),
    good('bottle', 150, 556, 40, 6, { count: 4, weight: 2 }), good('fur', 274, 552, 50, 6, { count: 3, weight: 2 }), good('silver', 246, 684, 34, 6, { count: 3, weight: 2 }), good('carton', 110, 700, 30, 5, { count: 3 }),
    good('silver', 344, 552, 60, 0, { weight: 3, trophy: 'gnome' }),
  ],
  cast: [
    { kind: 'guard', seed: 81, torch: true, pace: 78, route: [stop(210, 230, 3600, 270), stop(690, 240, 700, 0), stop(1110, 240, 1200, 180), stop(1220, 380, 700, 180), stop(690, 390, 900, 180), stop(410, 440, 700, 90)] },
    { kind: 'docker', seed: 82, pace: 70, torch: true, route: [stop(1110, 640, 2600, 200), stop(700, 540, 900, 180), stop(560, 560, 2100, 90), stop(930, 500, 900, 0)] },
    { kind: 'dog', seed: 83, asleep: true, route: [stop(870, 640), stop(700, 540, 2000, 180), stop(1100, 540, 1600, 0)] },
    { kind: 'guard', seed: 84, torch: true, pace: 90, late: true, route: [stop(210, 230, 300, 270), stop(700, 240, 600, 90), stop(700, 530, 800, 90), stop(1130, 530, 700, 0)] },
    { kind: 'police', seed: 85, torch: true, late: true, route: [stop(400, 800, 500, 0), stop(1000, 800, 1200, 0), stop(1200, 790, 900, 0)] },
  ],
});

/** Syndicate business: a rival's card club, with the rival in it. */
export const CLUB: Plan = plan('club', {
  ground: 'cobbles', start: { x: 130, y: 260 }, exit: { x: 24, y: 180, w: 190, h: 170 }, twist: 'blackout',
  floors: [
    floor('cobbles', 0, 0, 240, 900), floor('boards', 240, 120, 330, 330, '#6a5340'), floor('carpet', 570, 120, 560, 330, '#7a2f38', '#5e1f2c'), floor('carpet', 1130, 120, 400, 330, '#3f5a4c', '#2f4438'), floor('carpet', 240, 450, 1290, 90, '#6a3a3a', '#4b2430'), floor('boards', 240, 540, 420, 270, '#4c5c6a'), floor('tiles', 660, 540, 280, 270, '#8a9a9a'), floor('carpet', 940, 540, 590, 270, '#70584a', '#43505e'),
  ],
  runs: [
    shell({ x: 240, y: 120, w: 1290, h: 690 }, { left: [[220, 60, 'd']], bottom: [[1200, 60, 'd'], [330, 100, 'w']], top: [[320, 90, 'w']] }), across(450, 240, 1530, [380, 58, 'd'], [800, 90, 'o'], [1300, 56, 'L']), across(540, 240, 1530, [420, 58, 'd'], [770, 54, 'd'], [1190, 80, 'o']), down(570, 120, 450, [210, 56, 'd']), down(1130, 120, 450), down(660, 540, 810), down(940, 540, 810),
  ],
  props: [
    put('stove', 262, 128), put('sink', 330, 128), put('fridge', 500, 128), put('crates', 260, 360), put('barrel', 330, 400), put('barrel', 368, 404), put('table', 380, 260), put('shelf', 420, 128, { w: 70 }),
    put('cards', 680, 210), put('cards', 900, 290), put('counter', 640, 128, { w: 200 }), put('shelf', 900, 128, { w: 150 }), put('sofa', 590, 390), put('plant', 1090, 400), put('lamp', 1080, 160),
    put('desk', 1240, 220, { w: 130 }), put('safe', 1450, 128), put('bookcase', 1180, 128), put('cabinet', 1290, 128), put('armchair', 1160, 370), put('curtain', 1360, 128), put('chair', 1290, 196), put('rug', 1220, 290, { w: 190, d: 90, tone: '#23382e' }),
    put('pool', 300, 650), put('pool', 490, 610, { w: 130 }), put('rail', 260, 548), put('bench', 300, 780), put('loo', 690, 556), put('loo', 740, 556), put('sink', 820, 548), put('loo', 890, 700), put('screen', 700, 700),
    put('piano', 980, 548), put('sofa', 1000, 740), put('table', 1090, 650, { w: 60 }), put('table', 1360, 640, { w: 60 }), put('counter', 1350, 548, { w: 160 }), put('plant', 960, 770), put('plant', 1490, 770), put('screen', 1300, 760),
    put('car', 40, 360), put('bin', 60, 520), put('bin', 100, 524), put('lamppost', 220, 640), put('crates', 30, 700),
  ],
  lamps: [{ x: 850, y: 280, r: 330, on: true }, { x: 900, y: 494, r: 300, on: true }, { x: 1320, y: 290, r: 280, on: false }, { x: 400, y: 260, r: 250, on: false }, { x: 440, y: 670, r: 260, on: false }, { x: 1230, y: 680, r: 300, on: true }, { x: 220, y: 660, r: 190, on: true }],
  creaks: [{ x: 500, y: 496 }, { x: 1120, y: 496 }, { x: 420, y: 340 }],
  loot: [
    good('ledger', 1304, 242, 38, 5, { count: 2 }), good('cash', 1474, 148, 20, 8, { pins: 3, count: 3 }), good('papers', 1310, 142, 60, 3, { count: 2 }), good('bottle', 454, 142, 40, 2, { count: 2 }), good('cash', 740, 144, 42, 4, { count: 2 }), good('carton', 292, 384, 40, 2, { count: 3 }), good('bottle', 974, 142, 40, 2, { count: 3 }), good('fur', 306, 560, 40, 4, { count: 2, weight: 2 }), good('silver', 1036, 566, 60, 3, { weight: 2 }), good('cash', 1430, 566, 42, 4, { count: 2 }), good('watch', 370, 686, 34, 3), good('ledger', 1226, 142, 60, 3),
    good('silver', 554, 646, 34, 0, { weight: 2, trophy: 'pike' }),
  ],
  cast: [
    { kind: 'boss', seed: 91, pace: 60, route: [stop(870, 240, 5200, 130), stop(860, 494, 700, 180), stop(810, 620, 2600, 270), stop(1220, 494, 900, 180)] },
    { kind: 'guard', seed: 92, pace: 74, route: [stop(1230, 494, 1700, 180), stop(1230, 640, 2600, 90), stop(700, 494, 1800, 180), stop(450, 620, 1700, 90)] },
    { kind: 'assistant', seed: 93, pace: 84, route: [stop(740, 184, 2400, 90), stop(600, 240, 300, 180), stop(500, 300, 1500, 270), stop(640, 340, 1900, 0)] },
    { kind: 'guard', seed: 94, pace: 88, torch: true, late: true, route: [stop(1230, 600, 300, 270), stop(1000, 494, 500, 180), stop(500, 494, 900, 180), stop(420, 360, 900, 180)] },
  ],
  extras: [
    { x: 700, y: 196, look: 90, pose: 'sit', seed: 31 }, { x: 780, y: 196, look: 90, pose: 'sit', seed: 32 }, { x: 664, y: 256, look: 0, pose: 'sit', seed: 33 }, { x: 740, y: 316, look: 270, pose: 'sit', seed: 34 },
    { x: 930, y: 280, look: 90, pose: 'sit', seed: 35 }, { x: 1046, y: 336, look: 180, pose: 'sit', seed: 36 }, { x: 960, y: 396, look: 270, pose: 'sit', seed: 37 }, { x: 1040, y: 724, look: 270, pose: 'sit', seed: 38 },
  ],
});

/** Cooking the books: the front's own office, the night before the auditor. */
export const COUNTING: Plan = plan('counting', {
  ground: 'pavement', start: { x: 820, y: 830 }, exit: { x: 700, y: 794, w: 260, h: 90 }, twist: 'home',
  floors: [
    floor('road', 0, 860, 1600, 40), floor('tiles', 120, 470, 1360, 310, '#a8c0bc'), floor('lino', 120, 120, 500, 350, '#a58f66'), floor('carpet', 620, 120, 420, 350, '#6a7a86', '#3f4f5c'), floor('boards', 1040, 120, 440, 350, '#8a7450'),
  ],
  runs: [shell({ x: 120, y: 120, w: 1360, h: 660 }, { bottom: [[180, 200, 'w'], [440, 200, 'w'], [790, 70, 'd'], [980, 200, 'w'], [1240, 180, 'w']], top: [[300, 90, 'w'], [780, 90, 'w']] }), across(470, 120, 1480, [420, 56, 'd'], [800, 58, 'd'], [1230, 56, 'd']), down(620, 120, 470, [230, 56, 'd']), down(1040, 120, 470, [330, 56, 'L'])],
  props: [
    put('machine', 150, 480), put('machine', 220, 480), put('machine', 290, 480), put('machine', 540, 480), put('machine', 610, 480), put('machine', 680, 480), put('machine', 910, 480), put('machine', 980, 480), put('machine', 1050, 480), put('machine', 1330, 480), put('machine', 1400, 480), put('bench', 300, 650, { w: 180 }), put('bench', 1000, 650, { w: 180 }), put('cart', 560, 650), put('cart', 1260, 660), put('plant', 1440, 730), put('tills', 640, 690, { w: 130 }), put('machine', 150, 720), put('machine', 220, 720),
    put('desk', 160, 180), put('desk', 320, 180), put('desk', 160, 320), put('desk', 320, 320), put('cabinet', 480, 128), put('cabinet', 528, 128), put('cabinet', 574, 128), put('chair', 200, 226), put('chair', 360, 226), put('shelf', 160, 128, { w: 140 }), put('bin', 580, 420),
    put('desk', 760, 210, { w: 130 }), put('safe', 660, 128), put('bookcase', 910, 128), put('armchair', 660, 390), put('curtain', 790, 128), put('plant', 1000, 420), put('lamp', 720, 140),
    put('shelf', 1070, 128, { w: 180 }), put('shelf', 1280, 128, { w: 170 }), put('crates', 1400, 300), put('crate', 1400, 390), put('table', 1160, 300), put('drum', 1080, 420), put('car', 440, 832), put('lamppost', 1100, 846), put('lamppost', 300, 846), put('postbox', 1180, 800),
  ],
  lamps: [{ x: 370, y: 270, r: 320, on: true }, { x: 830, y: 290, r: 270, on: false }, { x: 800, y: 600, r: 420, on: false }, { x: 1250, y: 300, r: 270, on: false }, { x: 330, y: 620, r: 260, on: false }, { x: 300, y: 860, r: 170, on: true }, { x: 1100, y: 860, r: 170, on: true }],
  creaks: [{ x: 1200, y: 420 }, { x: 860, y: 420 }],
  loot: [
    good('ledger', 208, 202, 38, 3, { count: 2 }), good('ledger', 368, 202, 38, 3, { count: 2 }), good('papers', 208, 342, 38, 2, { count: 2 }), good('ledger', 368, 342, 38, 3), good('papers', 502, 144, 60, 2, { count: 3 }), good('ledger', 596, 144, 60, 4, { pins: 2, count: 2 }), good('ledger', 824, 232, 38, 5, { count: 2 }), good('cash', 684, 148, 20, 7, { pins: 3, count: 3 }), good('papers', 956, 142, 60, 2, { count: 2 }), good('cash', 1206, 324, 34, 6, { count: 3 }), good('notes', 1160, 142, 40, 4, { count: 2 }), good('notes', 1364, 142, 40, 4, { count: 2 }), good('cash', 704, 706, 42, 3, { count: 2 }), good('shirt', 594, 670, 30, 1, { count: 3 }),
    good('silver', 1426, 410, 36, 0, { weight: 3, trophy: 'duck' }),
  ],
  cast: [
    { kind: 'cleaner', seed: 101, pace: 58, route: [stop(300, 430, 2600, 0), stop(450, 620, 2200, 0), stop(850, 600, 2600, 180), stop(1260, 610, 2400, 0), stop(1250, 420, 2200, 270)] },
    { kind: 'clerk', seed: 102, pace: 66, route: [stop(360, 270, 5200, 270), stop(530, 200, 2200, 270), stop(670, 260, 500, 0), stop(820, 300, 2600, 270), stop(440, 430, 900, 180)] },
    { kind: 'boss', seed: 103, torch: true, pace: 80, from: { x: 826, y: 850 }, route: [stop(826, 620, 900, 270), stop(826, 400, 900, 270), stop(820, 300, 3600, 270), stop(1000, 420, 900, 0), stop(1130, 590, 1500, 0)] },
    { kind: 'police', seed: 104, torch: true, late: true, route: [stop(1300, 826, 500, 180), stop(1050, 826, 1500, 270)] },
  ],
});

/** The scam: an insurance office full of other people's names, typists' covers on, one light burning. */
export const INSURANCE: Plan = plan('insurance', {
  ground: 'pavement', start: { x: 130, y: 470 }, exit: { x: 30, y: 380, w: 180, h: 180 }, twist: 'inspection',
  floors: [floor('concrete', 0, 0, 230, 900), floor('carpet', 230, 120, 900, 420, '#9a9f86', '#66705e'), floor('lino', 230, 540, 520, 270, '#a89a7c'), floor('carpet', 750, 540, 380, 270, '#7c6a8a', '#4f4560'), floor('boards', 1130, 120, 400, 330, '#7a4f3e'), floor('tiles', 1130, 450, 400, 360, '#8fa3a8')],
  runs: [shell({ x: 230, y: 120, w: 1300, h: 690 }, { left: [[440, 60, 'd']], top: [[330, 120, 'w'], [560, 120, 'w'], [790, 120, 'w'], [1240, 100, 'w']], bottom: [[330, 110, 'w'], [860, 110, 'w'], [1250, 110, 'w']] }), across(540, 230, 1130, [380, 58, 'd'], [880, 56, 'd']), down(750, 540, 810, [680, 56, 'd']), down(1130, 120, 810, [300, 60, 'd'], [600, 60, 'd']), across(450, 1130, 1530, [1420, 56, 'd'])],
  props: [
    put('desk', 330, 200), put('desk', 480, 200), put('desk', 630, 200), put('desk', 780, 200), put('desk', 930, 200), put('desk', 330, 350), put('desk', 480, 350), put('desk', 630, 350), put('desk', 780, 350), put('desk', 930, 350), put('chair', 360, 246), put('chair', 510, 246), put('chair', 810, 246), put('chair', 960, 246), put('chair', 360, 396), put('chair', 660, 396), put('chair', 810, 396), put('plant', 250, 140), put('plant', 1090, 490), put('cabinet', 1050, 128), put('cabinet', 1000, 128), put('screen', 560, 490), put('screen', 740, 490),
    put('cabinet', 250, 548), put('cabinet', 296, 548), put('cabinet', 460, 548), put('cabinet', 506, 548), put('cabinet', 552, 548), put('cabinet', 598, 548), put('table', 420, 690), put('bookcase', 640, 548), put('bin', 700, 770), put('crate', 260, 750),
    put('desk', 900, 640, { w: 120 }), put('safe', 1060, 548), put('sofa', 780, 760), put('plant', 1090, 770), put('curtain', 930, 548, { w: 60 }),
    put('table', 1230, 260, { w: 190, d: 80 }), put('chair', 1210, 250), put('chair', 1420, 280), put('bookcase', 1420, 128), put('lamp', 1150, 140), put('dresser', 1160, 128),
    put('sink', 1200, 458), put('fridge', 1300, 458), put('table', 1260, 620), put('chair', 1240, 600), put('chair', 1360, 660), put('lockers', 1160, 760, { w: 120 }), put('cart', 1420, 720), put('bin', 60, 250), put('car', 40, 600), put('lamppost', 200, 680), put('steps', 130, 500),
  ],
  lamps: [{ x: 440, y: 300, r: 300, on: false }, { x: 830, y: 300, r: 320, on: true }, { x: 470, y: 670, r: 280, on: false }, { x: 950, y: 670, r: 250, on: false }, { x: 1330, y: 290, r: 260, on: false }, { x: 1330, y: 620, r: 270, on: false }, { x: 200, y: 700, r: 190, on: true }],
  creaks: [{ x: 1200, y: 400 }, { x: 410, y: 600 }],
  loot: [
    good('papers', 378, 222, 38, 2, { count: 2 }), good('stamp', 528, 222, 38, 3), good('papers', 678, 222, 38, 2, { count: 2 }), good('ledger', 828, 222, 38, 3), good('stamp', 978, 222, 38, 3), good('papers', 378, 372, 38, 2, { count: 2 }), good('ledger', 528, 372, 38, 3), good('papers', 828, 372, 38, 2, { count: 2 }), good('ledger', 272, 564, 60, 4, { pins: 2, count: 2 }), good('ledger', 576, 564, 60, 4, { count: 3 }), good('papers', 466, 712, 34, 2, { count: 3 }), good('stamp', 960, 662, 38, 5, { count: 2 }), good('notes', 1084, 568, 20, 7, { pins: 3, count: 3 }), good('papers', 1324, 296, 34, 2, { count: 3 }), good('silver', 1196, 142, 46, 3, { weight: 2 }),
    good('silver', 1306, 644, 34, 0, { weight: 1, trophy: 'mug' }),
  ],
  cast: [
    { kind: 'clerk', seed: 111, pace: 64, route: [stop(840, 262, 5200, 270), stop(1040, 200, 1800, 270), stop(1180, 330, 400, 0), stop(1240, 560, 2600, 270), stop(700, 300, 900, 180)] },
    { kind: 'cleaner', seed: 112, pace: 58, route: [stop(420, 470, 2400, 0), stop(420, 640, 2600, 90), stop(800, 700, 2200, 0), stop(700, 460, 1800, 180)] },
    { kind: 'guard', seed: 113, torch: true, pace: 82, from: { x: 60, y: 470 }, route: [stop(300, 470, 700, 0), stop(700, 470, 1100, 270), stop(1090, 440, 800, 270), stop(1200, 380, 1500, 270), stop(1190, 700, 1500, 0), stop(910, 610, 1700, 90)] },
    { kind: 'police', seed: 114, torch: true, late: true, route: [stop(220, 760, 500, 270), stop(180, 620, 1200, 270)] },
  ],
});

/** The motor: a multi-storey or a back-street garage, and an attendant with a wireless. */
export const GARAGE: Plan = plan('garage', {
  ground: 'concrete', start: { x: 120, y: 770 }, exit: { x: 24, y: 700, w: 200, h: 160 }, twist: 'second',
  floors: [floor('concrete', 0, 0, 1600, 900), floor('concrete', 240, 110, 1290, 700, '#74777a'), floor('lino', 1280, 110, 250, 230, '#8f9a7a'), floor('road', 0, 700, 240, 200)],
  runs: [shell({ x: 240, y: 110, w: 1290, h: 700 }, { left: [[690, 100, 'o'], [220, 80, 'w']], bottom: [[900, 110, 'w']] }), down(1280, 110, 340, [250, 56, 'd']), across(340, 1280, 1530)],
  props: [
    put('car', 290, 160, { tone: '#7a2f34' }), put('car', 470, 160, { tone: '#3d5a6e' }), put('car', 650, 160, { tone: '#c9bfa4' }), put('car', 830, 160, { tone: '#2f4a3a' }), put('car', 1010, 160, { tone: '#5a5148' }),
    put('car', 330, 400, { tone: '#c08a3a', flip: true }), put('car', 520, 400, { tone: '#8a8f92', flip: true }), put('car', 710, 400, { tone: '#4a3a5a', flip: true }), put('van', 900, 394, { tone: '#5c7a84' }), put('car', 1120, 400, { tone: '#9a3f34', flip: true }),
    put('car', 400, 610, { tone: '#2f3f55' }), put('car', 590, 610, { tone: '#b9b2a0' }), put('car', 780, 610, { tone: '#6a7a3f' }), put('car', 970, 610, { tone: '#1f2326' }), put('car', 1170, 610, { tone: '#8a5a2f' }),
    put('drum', 1240, 130), put('workbench', 1360, 640), put('crates', 1450, 440), put('drum', 1460, 540), put('ladder', 1410, 640), put('bin', 260, 580), put('desk', 1330, 118), put('chair', 1360, 168), put('sofa', 1390, 290), put('cabinet', 1470, 118), put('drum', 660, 740), put('crate', 1100, 740), put('kiosk', 180, 640), put('lamppost', 40, 660),
  ],
  lamps: [{ x: 1400, y: 230, r: 230, on: true }, { x: 420, y: 330, r: 260, on: true }, { x: 900, y: 330, r: 280, on: false }, { x: 1180, y: 530, r: 290, on: true }, { x: 650, y: 550, r: 280, on: false }, { x: 60, y: 700, r: 210, on: true }],
  creaks: [{ x: 640, y: 330 }, { x: 1000, y: 540 }],
  loot: [
    good('keys', 356, 220, 8, 4, { pins: 2 }), good('handbag', 536, 220, 8, 3), good('keys', 716, 220, 8, 6, { pins: 3 }), good('camera', 896, 220, 8, 4), good('keys', 1076, 220, 8, 5, { pins: 2 }), good('keys', 396, 460, 8, 5, { pins: 2 }), good('wireless', 586, 460, 8, 3, { weight: 2 }), good('keys', 776, 460, 8, 7, { pins: 3 }), good('tools', 970, 462, 8, 3, { count: 3, weight: 2 }), good('watch', 1186, 460, 8, 4), good('wireless', 466, 670, 8, 3, { weight: 2 }), good('keys', 656, 670, 8, 5, { pins: 2 }), good('carton', 846, 670, 8, 2, { count: 2 }), good('keys', 1036, 670, 8, 8, { pins: 3 }), good('handbag', 1236, 670, 8, 3), good('keys', 1492, 134, 60, 6, { count: 3 }), good('wheel', 1482, 560, 20, 2, { count: 3, weight: 3 }),
    good('silver', 1424, 660, 38, 0, { weight: 2, trophy: 'dice' }),
  ],
  cast: [
    { kind: 'guard', seed: 121, torch: true, pace: 74, route: [stop(1400, 220, 4600, 270), stop(1180, 300, 800, 180), stop(620, 320, 900, 180), stop(300, 330, 900, 90), stop(300, 540, 1000, 0), stop(1080, 540, 1300, 0), stop(1300, 420, 900, 270)] },
    { kind: 'cleaner', seed: 122, pace: 56, route: [stop(1330, 560, 3600, 0), stop(1080, 760, 2600, 270), stop(560, 760, 2200, 270)] },
    { kind: 'guard', seed: 123, torch: true, pace: 82, from: { x: 200, y: 780 }, route: [stop(330, 740, 700, 0), stop(720, 550, 1200, 90), stop(1090, 320, 1200, 180), stop(840, 540, 900, 180), stop(300, 320, 900, 0)] },
    { kind: 'police', seed: 124, torch: true, late: true, route: [stop(280, 760, 900, 0), stop(760, 760, 900, 0), stop(300, 540, 700, 0)] },
  ],
});
