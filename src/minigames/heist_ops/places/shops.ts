/** Where things are sold: by day with the assistant looking, and by night with the watchman looking. */
import { across, down, floor, good, plan, put, shell, stop, type Plan } from '../plan';

/** The lift: a department store in the middle of the afternoon. */
export const SHOP: Plan = plan('shop', {
  ground: 'pavement', lit: true, start: { x: 800, y: 838 }, exit: { x: 640, y: 812, w: 320, h: 80 }, twist: 'inspection',
  floors: [
    floor('pavement', 0, 780, 1600, 120), floor('marble', 60, 90, 1480, 690, '#c9b48a'), floor('carpet', 100, 130, 400, 300, '#b88a7a', '#8c4b4b'), floor('carpet', 1100, 130, 400, 300, '#8aa0a8', '#3f6470'), floor('carpet', 640, 420, 320, 200, '#c9b48a', '#7a5a86'),
  ],
  runs: [shell({ x: 60, y: 90, w: 1480, h: 690 }, { bottom: [[140, 200, 'w'], [400, 200, 'w'], [730, 140, 'o'], [1000, 200, 'w'], [1260, 200, 'w']] }), down(520, 90, 300), down(1080, 90, 300)],
  props: [
    put('table', 520, 640, { w: 80, d: 40 }), put('table', 966, 640, { w: 80, d: 40 }), put('rail', 120, 190, { tone: '#b0524a' }), put('rail', 260, 190, { tone: '#4a6a8a' }), put('rail', 120, 310, { tone: '#c9a24a' }), put('rail', 260, 310, { tone: '#5a7a52' }), put('mannequin', 440, 150), put('mannequin', 476, 176), put('screen', 380, 330, { w: 100 }), put('tills', 100, 470, { w: 170 }),
    put('case', 640, 440), put('case', 740, 440), put('case', 840, 440), put('counter', 660, 540, { w: 110 }), put('counter', 830, 540, { w: 110 }), put('shelf', 560, 98, { w: 130 }), put('shelf', 730, 98, { w: 130 }), put('shelf', 900, 98, { w: 130 }), put('counter', 640, 200, { w: 320 }),
    put('shelf', 1110, 98, { w: 130 }), put('shelf', 1290, 98, { w: 130 }), put('table', 1140, 220), put('table', 1290, 220), put('table', 1140, 330), put('table', 1290, 330), put('tills', 1330, 470, { w: 170 }), put('mannequin', 1460, 210),
    put('shelf', 140, 620, { w: 150 }), put('shelf', 340, 620, { w: 150 }), put('shelf', 1080, 620, { w: 150 }), put('shelf', 1290, 620, { w: 150 }), put('plant', 690, 740), put('plant', 890, 740), put('lamppost', 500, 846), put('lamppost', 1120, 846), put('pram', 560, 800), put('bench', 1180, 800),
  ],
  lamps: [], creaks: [],
  loot: [
    good('shirt', 166, 206, 40, 2, { count: 3 }), good('fur', 306, 206, 40, 4, { count: 2, weight: 2 }), good('shirt', 166, 326, 40, 2, { count: 3 }), good('shirt', 306, 326, 40, 2, { count: 3 }), good('watch', 680, 458, 42, 4, { count: 2 }), good('jewels', 780, 458, 42, 5, { pins: 2, count: 2 }), good('watch', 880, 458, 42, 4, { count: 2 }),
    good('scent', 700, 216, 42, 2, { count: 3 }), good('scent', 880, 216, 42, 2, { count: 3 }), good('shoes', 1186, 244, 34, 2, { count: 3 }), good('shoes', 1336, 244, 34, 2, { count: 2 }), good('records', 1186, 354, 34, 1, { count: 4 }), good('camera', 1336, 354, 34, 4, { count: 2 }), good('sweets', 214, 636, 40, 1, { count: 4 }), good('carton', 414, 636, 40, 2, { count: 3 }), good('wireless', 1154, 636, 40, 3, { count: 2, weight: 2 }), good('bottle', 1364, 636, 40, 2, { count: 3 }),
    good('sweets', 560, 662, 34, 2, { count: 3 }), good('records', 1006, 662, 34, 2, { count: 3 }), // by the door, under the doorman’s nose
    good('silver', 1476, 224, 40, 0, { weight: 3, trophy: 'swan' }),
  ],
  cast: [
    { kind: 'assistant', seed: 31, fov: 70, range: 300, route: [stop(720, 160, 2600, 90), stop(660, 160, 2000, 270), stop(900, 160, 2600, 90), stop(840, 160, 1800, 270)] },
    { kind: 'assistant', seed: 32, fov: 70, range: 300, route: [stop(180, 448, 2600, 270), stop(230, 530, 1800, 90), stop(400, 420, 2200, 180)] },
    { kind: 'assistant', seed: 33, fov: 70, range: 300, route: [stop(1420, 448, 2400, 270), stop(1400, 530, 2000, 90), stop(1250, 300, 1800, 0)] },
    { kind: 'doorman', seed: 34, fov: 62, range: 220, route: [stop(700, 700, 3000, 300), stop(900, 700, 3000, 240)] },
    { kind: 'plain', seed: 35, fov: 64, range: 290, pace: 82, from: { x: 1500, y: 560 }, route: [stop(1040, 560, 1100, 200), stop(1040, 380, 1200, 0), stop(560, 400, 1500, 180), stop(330, 550, 1400, 270), stop(800, 660, 1000, 270)] },
  ],
  extras: [
    { x: 340, y: 270, look: 180, pose: 'stroll', seed: 1, route: [{ x: 340, y: 260 }, { x: 230, y: 400 }, { x: 560, y: 340 }] }, { x: 700, y: 400, look: 90, pose: 'stroll', seed: 2, route: [{ x: 700, y: 410 }, { x: 800, y: 300 }, { x: 600, y: 580 }] },
    { x: 860, y: 260, look: 270, pose: 'stroll', seed: 3, route: [{ x: 860, y: 262 }, { x: 760, y: 262 }, { x: 1010, y: 420 }] }, { x: 1240, y: 300, look: 0, pose: 'stroll', seed: 4, route: [{ x: 1240, y: 300 }, { x: 1110, y: 400 }, { x: 1260, y: 430 }] },
    { x: 1200, y: 690, look: 270, pose: 'stroll', seed: 5, route: [{ x: 1200, y: 690 }, { x: 1380, y: 690 }, { x: 1010, y: 600 }] }, { x: 320, y: 700, look: 270, pose: 'stroll', seed: 6, route: [{ x: 320, y: 700 }, { x: 560, y: 690 }, { x: 240, y: 590 }] },
    { x: 180, y: 575, look: 270, pose: 'stand', seed: 7 }, { x: 1420, y: 575, look: 270, pose: 'stand', seed: 8 }, { x: 300, y: 860, look: 0, pose: 'stroll', seed: 9, route: [{ x: 60, y: 862 }, { x: 1540, y: 858 }] }, { x: 1300, y: 850, look: 180, pose: 'stroll', seed: 10, route: [{ x: 1540, y: 880 }, { x: 60, y: 884 }] },
  ],
});

/** The first drop: a street market packing up, and parcels left where only you know to look. */
export const MARKET: Plan = plan('market', {
  ground: 'cobbles', lit: true, start: { x: 110, y: 780 }, exit: { x: 24, y: 700, w: 180, h: 170 }, twist: 'second',
  floors: [floor('pavement', 0, 0, 1600, 150), floor('cobbles', 0, 150, 1600, 750), floor('road', 0, 690, 210, 210)],
  runs: [across(100, 0, 1600, [240, 90, 'w'], [520, 120, 'w'], [860, 90, 'w'], [1180, 120, 'w'], [1420, 90, 'w'])],
  props: [
    put('stall', 240, 230, { tone: '#b2473c' }), put('stall', 470, 230, { tone: '#3f6f8c' }), put('stall', 700, 230, { tone: '#4f7a4a' }), put('stall', 930, 230, { tone: '#c08a3a' }), put('stall', 1160, 230, { tone: '#7a4a78' }), put('stall', 1390, 230, { tone: '#3f6f8c' }),
    put('stall', 300, 460, { tone: '#c08a3a' }), put('stall', 560, 460, { tone: '#4f7a4a' }), put('stall', 820, 460, { tone: '#b2473c' }), put('stall', 1080, 460, { tone: '#3f6f8c' }), put('stall', 1340, 460, { tone: '#b2473c' }),
    put('stall', 420, 680, { tone: '#7a4a78' }), put('stall', 690, 680, { tone: '#3f6f8c' }), put('stall', 960, 680, { tone: '#4f7a4a' }), put('stall', 1230, 680, { tone: '#c08a3a' }),
    put('crates', 410, 236), put('barrel', 640, 244), put('crate', 880, 240), put('barrel', 1110, 244), put('crates', 1318, 240), put('crates', 470, 466), put('barrel', 730, 474), put('crate', 1000, 470), put('cart', 1240, 466), put('crate', 590, 690), put('cart', 860, 690), put('crates', 1130, 684), put('kiosk', 1500, 680), put('lamppost', 220, 620), put('lamppost', 1010, 600), put('lamppost', 1540, 420), put('bin', 60, 190), put('van', 30, 816), put('postbox', 1480, 150),
  ],
  lamps: [], creaks: [],
  loot: [
    good('parcel', 432, 292, 0, 3, { count: 2 }), good('parcel', 652, 284, 0, 3), good('parcel', 1126, 284, 0, 3, { count: 2 }), good('parcel', 1340, 292, 0, 3), good('parcel', 500, 520, 0, 3, { count: 2 }), good('parcel', 746, 516, 0, 3), good('parcel', 1016, 520, 0, 4, { count: 2 }), good('parcel', 1160, 738, 0, 4, { count: 2 }), good('parcel', 612, 742, 0, 2, { count: 2 }), good('parcel', 1520, 730, 0, 5, { pins: 2 }), good('parcel', 900, 286, 0, 2, { count: 2 }), good('parcel', 1360, 520, 0, 3, { count: 2 }),
    good('silver', 1420, 520, 40, 0, { weight: 3, trophy: 'gnome' }),
  ],
  cast: [
    { kind: 'police', seed: 41, fov: 66, range: 300, pace: 78, route: [stop(300, 380, 900, 0), stop(800, 380, 1500, 90), stop(1300, 380, 900, 0), stop(1200, 600, 1600, 180), stop(640, 600, 1300, 90)] },
    { kind: 'plain', seed: 42, fov: 60, range: 260, pace: 66, route: [stop(1500, 330, 2400, 180), stop(1000, 400, 2200, 90), stop(1300, 620, 2600, 200)] },
    { kind: 'docker', seed: 43, fov: 70, range: 210, route: [stop(890, 440, 2800, 90), stop(760, 440, 2400, 270)] },
    { kind: 'police', seed: 44, fov: 66, range: 300, pace: 84, from: { x: 1580, y: 600 }, route: [stop(900, 620, 900, 180), stop(260, 580, 1600, 0), stop(700, 850, 1300, 270), stop(1200, 850, 900, 180)] },
  ],
  extras: [
    { x: 310, y: 330, look: 270, pose: 'stroll', seed: 11, route: [{ x: 310, y: 330 }, { x: 560, y: 340 }, { x: 380, y: 570 }] }, { x: 780, y: 330, look: 270, pose: 'stroll', seed: 12, route: [{ x: 780, y: 330 }, { x: 1010, y: 330 }, { x: 700, y: 400 }] }, { x: 1230, y: 330, look: 270, pose: 'stroll', seed: 13, route: [{ x: 1230, y: 330 }, { x: 1460, y: 330 }, { x: 1160, y: 410 }] },
    { x: 640, y: 560, look: 270, pose: 'stroll', seed: 14, route: [{ x: 640, y: 560 }, { x: 900, y: 570 }, { x: 420, y: 610 }] }, { x: 1160, y: 560, look: 270, pose: 'stroll', seed: 15, route: [{ x: 1160, y: 560 }, { x: 1400, y: 570 }, { x: 1060, y: 640 }] }, { x: 760, y: 790, look: 270, pose: 'stroll', seed: 16, route: [{ x: 760, y: 790 }, { x: 1040, y: 790 }, { x: 480, y: 800 }] },
    { x: 310, y: 218, look: 90, pose: 'stand', seed: 17 }, { x: 540, y: 218, look: 90, pose: 'stand', seed: 18 }, { x: 1000, y: 218, look: 90, pose: 'stand', seed: 19 }, { x: 370, y: 448, look: 90, pose: 'stand', seed: 20 }, { x: 1410, y: 448, look: 90, pose: 'stand', seed: 21 }, { x: 760, y: 668, look: 90, pose: 'stand', seed: 22 }, { x: 1030, y: 668, look: 90, pose: 'stand', seed: 23 },
  ],
});

/** The job: a jeweller's workroom after hours, and the watchman's tea. */
export const JEWELLER: Plan = plan('jeweller', {
  ground: 'pavement', start: { x: 180, y: 170 }, exit: { x: 60, y: 110, w: 190, h: 150 }, twist: 'second',
  floors: [
    floor('cobbles', 0, 0, 300, 900), floor('road', 0, 830, 1600, 70), floor('boards', 300, 110, 420, 330, '#7a5c40'), floor('lino', 720, 110, 340, 330, '#93a38f'), floor('tiles', 1060, 110, 440, 330, '#6a7580'), floor('boards', 300, 440, 1200, 80, '#7a5c40'), floor('carpet', 300, 520, 820, 240, '#8c5a66', '#6a2f3e'), floor('boards', 1120, 520, 380, 240, '#6d7a5e'),
  ],
  runs: [
    shell({ x: 300, y: 110, w: 1200, h: 650 }, { left: [[190, 60, 'd'], [600, 70, 'w']], bottom: [[340, 220, 'w'], [650, 60, 'L'], [760, 260, 'w'], [1200, 130, 'w']], top: [[800, 100, 'w']] }), across(440, 300, 1500, [480, 58, 'd'], [850, 56, 'd'], [1230, 56, 'L']), across(520, 300, 1500, [660, 64, 'o'], [1260, 56, 'd']), down(720, 110, 440), down(1060, 110, 440), down(1120, 520, 760),
  ],
  props: [
    put('workbench', 340, 118), put('workbench', 500, 118, { w: 150 }), put('machine', 320, 330), put('cabinet', 400, 372), put('crate', 670, 380), put('drum', 660, 130), put('chair', 420, 170), put('chair', 560, 170),
    put('sink', 780, 118), put('stove', 740, 118), put('table', 860, 250), put('chair', 846, 232), put('lockers', 930, 118), put('sofa', 760, 370, { w: 90 }),
    put('safe', 1120, 118), put('safe', 1200, 118), put('cabinet', 1300, 118), put('shelf', 1360, 118, { w: 120 }), put('desk', 1240, 300), put('chair', 1276, 278), put('plant', 1450, 380),
    put('case', 340, 580), put('case', 460, 580), put('case', 340, 690), put('case', 460, 690), put('counter', 640, 600, { w: 200 }), put('case', 900, 580), put('case', 1010, 580), put('case', 900, 690), put('longclock', 1080, 528), put('mannequin', 600, 716), put('plant', 820, 720),
    put('desk', 1160, 528), put('bookcase', 1390, 528), put('armchair', 1420, 690), put('screen', 1160, 690), put('van', 40, 280), put('bin', 260, 470), put('lamppost', 560, 846), put('lamppost', 1160, 846), put('crates', 30, 620), put('ladder', 270, 640), put('car', 1300, 836),
  ],
  lamps: [{ x: 890, y: 290, r: 260, on: true }, { x: 900, y: 480, r: 330, on: false }, { x: 500, y: 260, r: 280, on: false }, { x: 1270, y: 250, r: 300, on: false }, { x: 700, y: 640, r: 380, on: false }, { x: 1310, y: 640, r: 260, on: false }, { x: 560, y: 860, r: 170, on: true }, { x: 1160, y: 860, r: 170, on: true }],
  creaks: [{ x: 610, y: 480 }, { x: 1040, y: 480 }, { x: 540, y: 300 }, { x: 1360, y: 620 }],
  loot: [
    good('tools', 390, 136, 38, 1, { count: 2 }), good('bars', 580, 136, 38, 4, { weight: 2, count: 2 }), good('jewels', 420, 384, 60, 5, { pins: 2, count: 2 }), good('watch', 382, 598, 44, 3, { count: 2 }), good('watch', 502, 598, 44, 3, { count: 2 }), good('jewels', 382, 708, 44, 4), good('jewels', 942, 598, 44, 4, { count: 2 }), good('watch', 1052, 598, 44, 3), good('cash', 740, 616, 42, 3), good('silver', 942, 708, 44, 3, { weight: 2, count: 2 }),
    good('jewels', 1144, 138, 20, 7, { pins: 3, count: 2 }), good('bars', 1224, 138, 20, 7, { pins: 3, count: 2, weight: 2 }), good('papers', 1206, 548, 38, 1), good('clock', 1436, 542, 70, 3, { weight: 2 }), good('silver', 1410, 134, 60, 2, { count: 2 }),
    good('silver', 900, 276, 34, 0, { weight: 2, trophy: 'teapot' }),
  ],
  cast: [
    { kind: 'guard', seed: 51, torch: true, pace: 78, route: [stop(850, 330, 4200, 250), stop(880, 480, 400, 0), stop(1290, 480, 500, 0), stop(1290, 640, 1700, 90), stop(690, 480, 500, 180), stop(700, 690, 1900, 180), stop(510, 480, 400, 180), stop(510, 300, 1700, 180)] },
    { kind: 'dog', seed: 52, asleep: true, route: [stop(1290, 350), stop(1260, 480, 1600, 180), stop(700, 480, 2000, 90)] },
    { kind: 'guard', seed: 53, torch: true, pace: 84, from: { x: 690, y: 800 }, route: [stop(690, 690, 900, 270), stop(980, 660, 1800, 270), stop(890, 480, 700, 270), stop(890, 340, 2400, 270), stop(400, 480, 1100, 180)] },
    { kind: 'police', seed: 54, torch: true, late: true, route: [stop(1400, 810, 700, 180), stop(700, 806, 1300, 270), stop(340, 806, 1500, 270)] },
  ],
});

/** The fence: shift the hot goods out of the arch before the men in the parked car get bored. */
export const ARCHES: Plan = plan('arches', {
  ground: 'cobbles', start: { x: 1450, y: 760 }, exit: { x: 1340, y: 690, w: 230, h: 130 }, twist: 'second',
  floors: [
    floor('cobbles', 0, 0, 1600, 900), floor('concrete', 70, 130, 420, 350, '#7d5a44'), floor('concrete', 490, 130, 420, 350, '#7d5a44'), floor('concrete', 910, 130, 420, 350, '#7d5a44'), floor('road', 0, 830, 1600, 70), floor('concrete', 70, 480, 1260, 10),
  ],
  runs: [shell({ x: 70, y: 130, w: 1260, h: 350 }, { bottom: [[210, 120, 'o'], [650, 70, 'd'], [1060, 120, 'o']] }), down(490, 130, 480, [300, 56, 'd']), down(910, 130, 480, [220, 56, 'd'])],
  props: [
    put('shelf', 90, 138, { w: 150 }), put('shelf', 260, 138, { w: 150 }), put('crates', 90, 380), put('piano', 90, 280), put('sofa', 330, 330), put('statue', 430, 150), put('rug', 220, 360, { w: 120, d: 70 }), put('longclock', 446, 400),
    put('desk', 560, 138), put('cabinet', 680, 138), put('safe', 740, 138), put('rail', 800, 330), put('table', 560, 300), put('lamp', 530, 420), put('mannequin', 860, 150), put('crate', 790, 420),
    put('car', 990, 180), put('workbench', 1160, 138), put('drum', 940, 140), put('drum', 950, 410), put('crates', 1240, 380), put('machine', 1240, 260), put('ladder', 1150, 470),
    put('arch', 200, 126, { w: 160 }), put('lorry', 1356, 826), put('car', 330, 760), put('bin', 540, 500), put('bin', 580, 504), put('crates', 900, 500), put('lamppost', 760, 700), put('lamppost', 120, 690), put('barrel', 1300, 510), put('cart', 640, 700), put('crate', 1010, 720), put('crates', 1060, 716), put('fence', 1360, 480, { w: 230 }), put('tree', 1500, 300), put('hedge', 1360, 200, { w: 220 }),
  ],
  lamps: [{ x: 640, y: 260, r: 280, on: true }, { x: 280, y: 280, r: 280, on: false }, { x: 1110, y: 300, r: 290, on: false }, { x: 760, y: 720, r: 230, on: true }, { x: 120, y: 710, r: 210, on: true }],
  creaks: [{ x: 700, y: 440 }, { x: 440, y: 380 }],
  loot: [
    good('wireless', 160, 154, 40, 3, { count: 3, weight: 2 }), good('carton', 330, 154, 40, 2, { count: 4 }), good('silver', 124, 404, 40, 3, { count: 2, weight: 2 }), good('clock', 462, 412, 40, 3, { weight: 2 }), good('painting', 380, 350, 30, 4, { weight: 2 }), good('cash', 764, 158, 20, 7, { pins: 3, count: 2 }), good('fur', 846, 344, 40, 4, { count: 2, weight: 2 }), good('watch', 604, 324, 34, 3, { count: 3 }), good('ledger', 610, 158, 38, 2),
    good('tools', 1224, 156, 38, 2, { count: 3 }), good('wheel', 960, 430, 20, 3, { count: 2, weight: 3 }), good('camera', 1272, 400, 40, 4, { count: 2 }), good('carton', 1034, 738, 20, 2, { count: 2 }),
    good('silver', 448, 164, 60, 0, { weight: 4, trophy: 'pike' }),
  ],
  cast: [
    { kind: 'plain', seed: 61, torch: true, pace: 70, route: [stop(420, 720, 3400, 300), stop(270, 560, 1500, 270), stop(700, 600, 2200, 270), stop(1110, 580, 1800, 270), stop(860, 740, 1500, 200)] },
    { kind: 'boss', seed: 62, pace: 62, route: [stop(610, 230, 4200, 270), stop(690, 400, 2000, 90), stop(300, 310, 1700, 180), stop(780, 260, 2600, 0)] },
    { kind: 'dog', seed: 63, asleep: true, route: [stop(1130, 420), stop(1120, 540, 1800, 90), stop(700, 560, 1800, 180)] },
    { kind: 'plain', seed: 64, torch: true, pace: 80, from: { x: 40, y: 800 }, route: [stop(270, 600, 700, 270), stop(270, 400, 2200, 270), stop(700, 660, 900, 0), stop(1120, 390, 2100, 270)] },
    { kind: 'police', seed: 65, torch: true, late: true, route: [stop(300, 800, 600, 0), stop(900, 800, 900, 270), stop(1120, 560, 1200, 270), stop(300, 580, 900, 270)] },
  ],
});
