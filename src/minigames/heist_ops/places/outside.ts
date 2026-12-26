/** Yards, quays, corners and walls: more sky than roof. */
import { across, down, floor, good, plan, put, shell, stop, type Plan } from '../plan';

/** Over the wall. Gather what you need at the foot of it, and wait for your moment. */
export const PRISON: Plan = plan('prison', {
  ground: 'gravel', start: { x: 300, y: 215 }, exit: { x: 1330, y: 640, w: 190, h: 150 }, twist: 'second',
  floors: [
    floor('grass', 0, 0, 1600, 900), floor('gravel', 60, 90, 1470, 720), floor('cell', 220, 100, 160, 190, '#8a917e'), floor('cell', 380, 100, 160, 190, '#8a917e'), floor('cell', 540, 100, 160, 190, '#8a917e'), floor('concrete', 220, 290, 620, 110, '#7a8272'), floor('tiles', 700, 100, 330, 190, '#9aa8a4'), floor('concrete', 840, 290, 190, 110, '#7a8272'),
    floor('concrete', 120, 500, 420, 220, '#6d6a5a'),
  ],
  runs: [
    shell({ x: 220, y: 100, w: 810, h: 300 }, { bottom: [[640, 60, 'd'], [920, 60, 'd']], top: [[270, 50, 'w'], [430, 50, 'w'], [590, 50, 'w']] }), across(290, 220, 1030, [270, 56, 'L'], [430, 56, 'd'], [590, 56, 'd'], [860, 56, 'd']), down(380, 100, 290), down(540, 100, 290), down(700, 100, 290), down(840, 290, 400, [312, 60, 'o']),
    shell({ x: 120, y: 500, w: 420, h: 220 }, { right: [[570, 60, 'd']], top: [[240, 90, 'w']] }), across(812, 60, 1540), down(1540, 90, 812), down(60, 90, 812),
  ],
  props: [
    put('bunk', 234, 108), put('loo', 336, 112), put('bunk', 394, 108), put('loo', 496, 112), put('bunk', 554, 108), put('loo', 656, 112), put('shelf', 720, 108, { w: 130 }), put('machine', 870, 108), put('machine', 940, 108), put('sink', 940, 230, { w: 74 }), put('bench', 496, 306, { w: 80 }), put('desk', 740, 300, { w: 80 }),
    put('workbench', 140, 508), put('workbench', 290, 508), put('machine', 460, 520), put('crates', 140, 640), put('shelf', 240, 680, { w: 150 }), put('barrel', 430, 670),
    put('tower', 640, 560), put('cart', 780, 470), put('cart', 1080, 330), put('line', 1080, 200), put('line', 1080, 260), put('crates', 900, 700), put('bench', 780, 700), put('bin', 560, 720), put('fence', 1130, 470, { w: 230 }), put('container', 1150, 560, { w: 130, d: 60 }), put('lamppost', 1040, 440), put('lamppost', 560, 460), put('tree', 1300, 150), put('crates', 1330, 330), put('drum', 1410, 340), put('rope', 1424, 700), put('barrel', 1100, 720), put('crates', 1230, 716),
  ],
  lamps: [{ x: 500, y: 344, r: 260, on: true }, { x: 930, y: 200, r: 220, on: false }, { x: 330, y: 610, r: 240, on: false }, { x: 1040, y: 460, r: 170, on: true }, { x: 560, y: 480, r: 150, on: true }],
  creaks: [{ x: 700, y: 350 }],
  loot: [
    good('blanket', 262, 160, 20, 2), good('blanket', 422, 160, 20, 2), good('blanket', 582, 160, 20, 2), good('blanket', 780, 124, 40, 2, { count: 3 }), good('civvies', 978, 250, 30, 4, { count: 2 }), good('civvies', 1160, 206, 40, 3, { count: 2 }), good('blanket', 1220, 266, 40, 2, { count: 2 }), good('hook', 354, 530, 38, 5, { pins: 2 }), good('rope', 200, 530, 38, 4, { count: 2 }), good('tools', 492, 546, 40, 3), good('rope', 316, 696, 40, 4, { count: 2 }), good('keys', 780, 322, 38, 5, { pins: 2 }), good('carton', 930, 724, 40, 2, { count: 2 }), good('civvies', 1360, 356, 40, 3), good('tools', 1428, 360, 30, 2, { count: 2 }),
    good('silver', 174, 664, 40, 0, { weight: 3, trophy: 'matchship' }),
  ],
  cast: [
    { kind: 'light', seed: 131, range: 84, pace: 140, route: [stop(840, 500), stop(1040, 640), stop(1240, 520), stop(1290, 260), stop(1060, 420)] },
    { kind: 'light', seed: 132, range: 78, pace: 130, route: [stop(600, 480), stop(620, 760), stop(960, 770), stop(1200, 780), stop(840, 620)] },
    { kind: 'screw', seed: 133, torch: true, pace: 74, favour: true, route: [stop(460, 350, 2600, 180), stop(790, 350, 2200, 180), stop(300, 350, 1700, 0)] },
    { kind: 'docker', seed: 134, pace: 62, cart: true, route: [stop(990, 440, 2200, 90), stop(1000, 660, 900, 0), stop(1290, 660, 2600, 0), stop(1040, 540, 900, 270)] },
    { kind: 'screw', seed: 135, torch: true, pace: 80, from: { x: 80, y: 440 }, route: [stop(580, 640, 900, 0), stop(800, 660, 1300, 0), stop(1120, 660, 1100, 300), stop(1080, 420, 1300, 0), stop(600, 440, 900, 180)] },
    { kind: 'dog', seed: 136, late: true, route: [stop(700, 500, 300), stop(1100, 640, 600), stop(900, 440, 500)] },
    { kind: 'screw', seed: 137, torch: true, pace: 92, late: true, route: [stop(700, 440, 400, 0), stop(1080, 520, 700, 0), stop(1280, 480, 700, 90)] },
  ],
});

/** The yard's own trade: the prison laundry and workshop, and what moves inside the sheets. */
export const LAUNDRY: Plan = plan('laundry', {
  ground: 'gravel', start: { x: 1430, y: 220 }, exit: { x: 1330, y: 130, w: 200, h: 170 }, twist: 'inspection', lit: true,
  floors: [floor('gravel', 0, 0, 1600, 900), floor('tiles', 80, 110, 620, 330, '#a2b0a8'), floor('concrete', 700, 110, 540, 330, '#87806a'), floor('concrete', 80, 440, 1160, 100, '#7a8272'), floor('lino', 80, 540, 420, 270, '#a59a7a'), floor('tiles', 500, 540, 740, 270, '#8c9a9e')],
  runs: [shell({ x: 80, y: 110, w: 1160, h: 700 }, { right: [[460, 62, 'd'], [240, 80, 'w'], [650, 80, 'w']], top: [[240, 110, 'w'], [480, 110, 'w'], [880, 110, 'w']] }), across(440, 80, 1240, [330, 58, 'd'], [960, 58, 'd']), across(540, 80, 1240, [260, 58, 'd'], [840, 70, 'o']), down(700, 110, 440, [250, 60, 'o']), down(500, 540, 810)],
  props: [
    put('machine', 110, 118), put('machine', 180, 118), put('machine', 250, 118), put('machine', 420, 118), put('machine', 490, 118), put('machine', 560, 118), put('table', 180, 250, { w: 150 }), put('table', 440, 250, { w: 150 }), put('cart', 340, 330), put('cart', 600, 360), put('line', 160, 360, { w: 140 }), put('sink', 100, 320),
    put('workbench', 740, 118), put('workbench', 900, 118), put('workbench', 1060, 118), put('workbench', 780, 280), put('workbench', 980, 280), put('crates', 1160, 350), put('barrel', 720, 390), put('lockers', 1120, 220, { w: 100 }),
    put('bookcase', 100, 548), put('table', 180, 640), put('cabinet', 400, 548), put('chair', 170, 620), put('desk', 340, 700), put('screen', 380, 640),
    put('table', 560, 620, { w: 130 }), put('table', 740, 620, { w: 130 }), put('table', 920, 620, { w: 130 }), put('table', 560, 730, { w: 130 }), put('table', 740, 730, { w: 130 }), put('table', 920, 730, { w: 130 }), put('counter', 1090, 560, { w: 130 }),
    put('lorry', 1340, 56), put('fence', 1270, 420, { w: 300 }), put('tower', 1430, 560), put('crates', 1290, 340), put('lamppost', 1280, 600), put('bench', 1290, 760),
  ],
  lamps: [], creaks: [],
  loot: [
    good('packet', 146, 142, 30, 3, { count: 2 }), good('packet', 516, 142, 30, 3, { count: 2 }), good('shirt', 256, 272, 34, 1, { count: 4 }), good('packet', 516, 272, 34, 3, { count: 2 }), good('carton', 806, 136, 38, 3, { count: 3 }), good('carton', 1126, 136, 38, 3, { count: 2 }), good('tools', 846, 300, 38, 2, { count: 3 }), good('bottle', 1046, 300, 38, 3, { count: 2 }), good('packet', 1190, 374, 50, 4, { count: 2 }), good('packet', 148, 562, 60, 3, { count: 2 }), good('papers', 422, 562, 60, 5, { pins: 2 }), good('sweets', 226, 662, 34, 1, { count: 3 }), good('packet', 626, 642, 34, 2, { count: 2 }), good('packet', 986, 752, 34, 3, { count: 2 }), good('sweets', 1154, 576, 42, 2, { count: 3 }),
    good('silver', 806, 642, 34, 0, { weight: 2, trophy: 'matchship' }),
  ],
  cast: [
    { kind: 'screw', seed: 141, fov: 66, range: 280, pace: 70, route: [stop(640, 490, 1200, 180), stop(360, 490, 700, 270), stop(380, 220, 2400, 180), stop(650, 300, 1200, 180), stop(870, 230, 2200, 0), stop(990, 490, 900, 90)] },
    { kind: 'screw', seed: 142, fov: 66, range: 280, pace: 66, favour: true, route: [stop(870, 690, 3000, 180), stop(1080, 690, 1800, 180), stop(870, 580, 1500, 270), stop(1180, 490, 1700, 180)] },
    { kind: 'screw', seed: 143, fov: 66, range: 290, pace: 80, from: { x: 1220, y: 490 }, route: [stop(1100, 490, 500, 180), stop(1090, 230, 1700, 180), stop(300, 490, 700, 90), stop(290, 640, 2000, 0), stop(700, 690, 1500, 0)] },
  ],
  extras: [
    { x: 300, y: 220, look: 90, pose: 'stroll', seed: 41, dress: 'prisoner', route: [{ x: 250, y: 220 }, { x: 380, y: 200 }, { x: 380, y: 400 }] }, { x: 570, y: 220, look: 90, pose: 'stroll', seed: 42, dress: 'prisoner', route: [{ x: 570, y: 220 }, { x: 400, y: 220 }, { x: 620, y: 330 }] }, { x: 840, y: 230, look: 270, pose: 'stroll', seed: 43, dress: 'prisoner', route: [{ x: 840, y: 180 }, { x: 1000, y: 210 }, { x: 760, y: 240 }] }, { x: 1000, y: 380, look: 270, pose: 'stroll', seed: 44, dress: 'prisoner', route: [{ x: 1020, y: 380 }, { x: 860, y: 390 }] },
    { x: 620, y: 600, look: 90, pose: 'stand', seed: 45, dress: 'prisoner' }, { x: 800, y: 700, look: 90, pose: 'stroll', seed: 46, dress: 'prisoner', route: [{ x: 720, y: 700 }, { x: 900, y: 700 }, { x: 860, y: 590 }] }, { x: 960, y: 600, look: 90, pose: 'stand', seed: 47, dress: 'prisoner' }, { x: 230, y: 740, look: 270, pose: 'stroll', seed: 48, dress: 'prisoner', route: [{ x: 230, y: 740 }, { x: 310, y: 640 }] }, { x: 500, y: 490, look: 0, pose: 'stroll', seed: 49, dress: 'prisoner', route: [{ x: 500, y: 490 }, { x: 900, y: 490 }] },
  ],
});

/** The shipment: a quay at two in the morning. */
export const DOCKS: Plan = plan('docks', {
  ground: 'concrete', start: { x: 120, y: 790 }, exit: { x: 24, y: 700, w: 210, h: 160 }, twist: 'second',
  floors: [floor('concrete', 0, 0, 1600, 900), floor('water', 0, 0, 1600, 170), floor('cobbles', 0, 170, 1600, 60), floor('boards', 1240, 560, 300, 230, '#7a6a4c'), floor('lino', 60, 300, 230, 190, '#8c9a86')],
  runs: [shell({ x: 1240, y: 560, w: 300, h: 230 }, { left: [[640, 60, 'd']], bottom: [[1340, 100, 'w']] }), shell({ x: 60, y: 300, w: 230, h: 190 }, { right: [[380, 56, 'd']], bottom: [[130, 80, 'w']] })],
  props: [
    put('boat', 380, 60, { w: 420, d: 96 }), put('boat', 980, 70, { w: 330, d: 86 }), put('crane', 860, 176), put('crane', 1420, 176),
    put('crates', 380, 260), put('crates', 450, 260), put('container', 600, 300), put('container', 600, 420), put('container', 900, 300), put('container', 900, 420), put('crates', 1180, 270), put('crates', 1250, 270), put('crates', 1330, 280),
    put('crates', 400, 440), put('barrel', 480, 450), put('barrel', 516, 442), put('container', 420, 620), put('container', 720, 620), put('crates', 1010, 620), put('crates', 1080, 624), put('drum', 1000, 720), put('cart', 1100, 730), put('wagon', 1180, 420), put('barrel', 1440, 430), put('barrel', 1476, 440),
    put('desk', 80, 308), put('cabinet', 200, 308), put('stove', 80, 430), put('crates', 1270, 570), put('crates', 1340, 570), put('safe', 1470, 570), put('table', 1360, 700), put('rug', 1300, 640, { w: 100, d: 60 }), put('lorry', 26, 838, { d: 58 }), put('lamppost', 320, 560), put('lamppost', 860, 560), put('lamppost', 1160, 220), put('lamppost', 560, 210),
  ],
  lamps: [{ x: 180, y: 400, r: 210, on: true }, { x: 320, y: 580, r: 200, on: true }, { x: 860, y: 580, r: 200, on: true }, { x: 1160, y: 240, r: 200, on: true }, { x: 560, y: 230, r: 200, on: true }, { x: 1400, y: 680, r: 230, on: false }],
  creaks: [{ x: 1180, y: 670 }, { x: 840, y: 390 }],
  loot: [
    good('carton', 414, 284, 40, 3, { count: 3 }), good('carton', 484, 284, 40, 3, { count: 2 }), good('parcel', 706, 366, 0, 4, { count: 2, weight: 2 }), good('parcel', 1004, 366, 0, 4, { count: 2, weight: 2 }), good('bottle', 1214, 294, 40, 3, { count: 3 }), good('camera', 1284, 294, 40, 5, { count: 2 }), good('bottle', 500, 470, 30, 3, { count: 2 }), good('parcel', 526, 686, 0, 4, { count: 2, weight: 2 }), good('parcel', 826, 686, 0, 4, { count: 2, weight: 2 }), good('carton', 1044, 642, 40, 3, { count: 3 }), good('parcel', 1292, 486, 0, 5, { pins: 2, count: 2, weight: 2 }), good('watch', 1304, 594, 40, 5, { count: 3 }), good('cash', 1494, 590, 20, 8, { pins: 3, count: 2 }), good('papers', 222, 324, 60, 3),
    good('silver', 1406, 724, 34, 0, { weight: 4, trophy: 'pike' }),
  ],
  cast: [
    { kind: 'light', seed: 151, range: 84, pace: 150, route: [stop(700, 240), stop(860, 480), stop(560, 560), stop(340, 340), stop(1100, 560), stop(1150, 340)] },
    { kind: 'plain', seed: 152, torch: true, pace: 74, route: [stop(240, 400, 3000, 180), stop(350, 400, 700, 0), stop(560, 390, 900, 0), stop(860, 390, 1100, 0), stop(1140, 400, 900, 90), stop(860, 740, 900, 180), stop(340, 580, 900, 270)] },
    { kind: 'docker', seed: 153, pace: 66, route: [stop(1130, 380, 2400, 0), stop(1100, 560, 1500, 90), stop(1190, 670, 700, 0), stop(1400, 660, 3000, 270)] },
    { kind: 'plain', seed: 154, torch: true, pace: 84, from: { x: 1580, y: 520 }, route: [stop(1160, 540, 900, 180), stop(860, 540, 1100, 180), stop(660, 740, 1100, 270), stop(560, 560, 900, 180), stop(860, 230, 900, 0)] },
    { kind: 'dog', seed: 155, late: true, route: [stop(860, 560, 300), stop(400, 400, 500), stop(1130, 400, 500)] },
    { kind: 'police', seed: 156, torch: true, late: true, route: [stop(700, 860, 400, 180), stop(340, 760, 900, 0), stop(660, 560, 900, 270)] },
  ],
});

/** The line: a goods yard between one town and the next. */
export const SIDINGS: Plan = plan('sidings', {
  ground: 'gravel', start: { x: 1470, y: 480 }, exit: { x: 1370, y: 400, w: 200, h: 160 }, twist: 'inspection',
  floors: [floor('gravel', 0, 0, 1600, 900), floor('concrete', 80, 350, 1130, 90), floor('boards', 90, 610, 380, 200, '#8a6a4a'), floor('concrete', 0, 130, 1300, 74, undefined, '#4b443c'), floor('concrete', 0, 240, 1300, 74, undefined, '#4b443c'), floor('concrete', 0, 486, 1300, 74, undefined, '#4b443c'), floor('road', 1340, 0, 260, 900)],
  runs: [shell({ x: 90, y: 610, w: 380, h: 200 }, { right: [[680, 60, 'd']], top: [[220, 100, 'w']] })],
  props: [
    put('wagon', 100, 136, { tone: '#6a4a34' }), put('wagon', 340, 136, { tone: '#4a5a52' }), put('wagon', 700, 136, { tone: '#7a3f34' }), put('wagon', 960, 136, { tone: '#5a5650' }), put('wagon', 60, 246, { tone: '#4a5a52' }), put('wagon', 460, 246, { tone: '#6a4a34' }), put('wagon', 800, 246, { tone: '#4d5f70' }), put('wagon', 160, 490, { tone: '#7a3f34' }), put('wagon', 560, 490, { tone: '#5a5650' }), put('wagon', 940, 490, { tone: '#6a4a34' }),
    put('crates', 180, 360), put('crate', 300, 370), put('crates', 560, 362), put('bench', 700, 370), put('cart', 820, 366), put('crates', 1000, 360), put('barrel', 1090, 370), put('kiosk', 640, 360), put('desk', 120, 618), put('stove', 240, 618), put('lockers', 320, 618), put('table', 200, 720), put('safe', 110, 750), put('tower', 700, 660), put('crates', 940, 690), put('crates', 1010, 694), put('drum', 1100, 720), put('fence', 1330, 90, { w: 10, d: 260 }), put('fence', 1330, 600, { w: 10, d: 260 }), put('lamppost', 520, 590), put('lamppost', 1200, 460), put('lamppost', 1310, 560), put('lorry', 1370, 580, { w: 200 }), put('hedge', 560, 850, { w: 700 }), put('tree', 1250, 800), put('bin', 500, 640),
  ],
  lamps: [{ x: 520, y: 610, r: 200, on: true }, { x: 1200, y: 470, r: 190, on: true }, { x: 280, y: 710, r: 230, on: true }, { x: 1310, y: 575, r: 190, on: true }, { x: 660, y: 420, r: 230, on: false }],
  creaks: [{ x: 420, y: 470 }, { x: 880, y: 470 }, { x: 700, y: 340 }],
  loot: [
    good('parcel', 214, 412, 0, 3, { count: 2 }), good('parcel', 594, 412, 0, 3, { count: 2 }), good('parcel', 210, 208, 10, 4, { count: 2, weight: 2 }), good('parcel', 450, 208, 10, 4, { pins: 2, count: 2, weight: 2 }), good('parcel', 810, 208, 10, 4, { count: 2, weight: 2 }), good('carton', 1070, 208, 10, 5, { pins: 2, count: 3 }), good('parcel', 560, 322, 10, 3, { count: 2, weight: 2 }), good('carton', 910, 322, 10, 3, { count: 3 }), good('parcel', 270, 566, 10, 4, { count: 2, weight: 2 }), good('carton', 670, 566, 10, 3, { count: 2 }), good('parcel', 1050, 566, 10, 5, { pins: 2, count: 2, weight: 2 }), good('carton', 1034, 412, 0, 3, { count: 3 }), good('papers', 170, 640, 38, 3), good('cash', 134, 770, 20, 7, { pins: 3, count: 2 }), good('carton', 974, 736, 0, 3, { count: 2 }),
    good('silver', 246, 744, 34, 0, { weight: 3, trophy: 'engine' }),
  ],
  cast: [
    { kind: 'guard', seed: 161, torch: true, pace: 78, route: [stop(400, 400, 900, 0), stop(900, 400, 1300, 0), stop(1180, 330, 900, 180), stop(700, 222, 900, 180), stop(1240, 460, 900, 180), stop(600, 460, 900, 180)] },
    { kind: 'docker', seed: 162, pace: 62, torch: true, route: [stop(260, 690, 4200, 270), stop(520, 710, 900, 0), stop(480, 580, 900, 0), stop(860, 600, 1700, 270)] },
    { kind: 'light', seed: 163, range: 80, pace: 140, route: [stop(860, 640), stop(860, 330), stop(500, 360), stop(420, 580), stop(1140, 600)] },
    { kind: 'police', seed: 164, torch: true, pace: 84, from: { x: 20, y: 400 }, route: [stop(200, 460, 700, 0), stop(760, 460, 1100, 270), stop(1200, 580, 900, 180), stop(700, 600, 900, 180), stop(60, 400, 900, 0)] },
    { kind: 'dog', seed: 165, late: true, route: [stop(860, 580, 300), stop(400, 460, 500), stop(1200, 400, 500)] },
  ],
});

/** The corner: an estate courtyard, a wall with loose bricks in it, and a patrol that knows your face. */
export const CORNER: Plan = plan('corner', {
  ground: 'pavement', start: { x: 800, y: 800 }, exit: { x: 690, y: 742, w: 220, h: 120 }, twist: 'inspection',
  floors: [floor('pavement', 0, 0, 1600, 900), floor('grass', 460, 300, 680, 230), floor('road', 0, 862, 1600, 38), floor('concrete', 60, 100, 300, 560, '#8a7a64'), floor('concrete', 1240, 100, 300, 560, '#8a7a64'), floor('concrete', 470, 80, 660, 110, '#8a7a64')],
  runs: [
    shell({ x: 60, y: 100, w: 300, h: 560 }, { right: [[200, 60, 'o'], [480, 60, 'o'], [330, 80, 'w']], bottom: [[130, 90, 'w']] }), shell({ x: 1240, y: 100, w: 300, h: 560 }, { left: [[200, 60, 'o'], [480, 60, 'o'], [330, 80, 'w']], bottom: [[1350, 90, 'w']] }), shell({ x: 470, y: 80, w: 660, h: 110 }, { bottom: [[560, 60, 'o'], [980, 60, 'o'], [720, 90, 'w']] }), across(380, 60, 360, [250, 60, 'o']), across(380, 1240, 1540, [1290, 60, 'o']),
  ],
  props: [
    put('swings', 700, 400), put('bench', 540, 480), put('bench', 960, 480), put('tree', 500, 350), put('tree', 1080, 350), put('tree', 880, 330), put('hedge', 470, 280, { w: 130 }), put('hedge', 1000, 280, { w: 130 }), put('bin', 380, 240), put('bin', 412, 236), put('bin', 1190, 240), put('bin', 1160, 236), put('steps', 90, 130), put('steps', 1430, 130), put('pram', 300, 130), put('line', 90, 300, { w: 140 }), put('line', 1360, 300, { w: 150 }), put('sofa', 90, 560), put('crates', 280, 580), put('barrel', 1270, 590), put('crates', 1440, 580), put('kiosk', 420, 690), put('lamppost', 400, 610), put('lamppost', 1190, 610), put('lamppost', 800, 240), put('car', 180, 780), put('car', 1080, 790), put('van', 1300, 780), put('postbox', 640, 700), put('bin', 980, 720), put('hedge', 440, 560, { w: 210 }), put('hedge', 950, 560, { w: 210 }), put('bench', 620, 100, { w: 80 }), put('wardrobe', 1040, 92),
  ],
  lamps: [{ x: 400, y: 630, r: 200, on: true }, { x: 1190, y: 630, r: 200, on: true }, { x: 800, y: 260, r: 210, on: true }, { x: 210, y: 240, r: 200, on: true }, { x: 1390, y: 510, r: 200, on: true }, { x: 800, y: 140, r: 200, on: false }],
  creaks: [{ x: 760, y: 620 }, { x: 420, y: 420 }, { x: 1180, y: 420 }],
  loot: [
    good('packet', 396, 286, 0, 3, { count: 2 }), good('packet', 1174, 286, 0, 3, { count: 2 }), good('packet', 586, 510, 0, 2, { count: 2 }), good('packet', 1006, 510, 0, 2, { count: 2 }), good('packet', 130, 160, 0, 4, { count: 2 }), good('packet', 1470, 160, 0, 4, { count: 2 }), good('packet', 316, 160, 20, 4), good('packet', 152, 606, 0, 4, { count: 2 }), good('packet', 1470, 632, 0, 4, { count: 2 }), good('packet', 660, 128, 0, 4, { count: 2 }), good('notes', 1080, 126, 30, 7, { pins: 3, count: 2 }), good('packet', 516, 380, 0, 3), good('packet', 1096, 380, 0, 3), good('packet', 1284, 624, 0, 3, { count: 2 }), good('packet', 755, 432, 0, 2, { count: 2 }),
    good('silver', 534, 308, 30, 0, { weight: 3, trophy: 'gnome' }),
  ],
  cast: [
    { kind: 'police', seed: 171, torch: true, pace: 78, route: [stop(420, 540, 900, 0), stop(434, 316, 1200, 0), stop(800, 280, 1500, 90), stop(1180, 260, 900, 90), stop(1180, 540, 1300, 180), stop(800, 560, 900, 180)] },
    { kind: 'granny', seed: 172, pace: 40, route: [stop(300, 420, 4200, 0), stop(300, 510, 2600, 0)] },
    { kind: 'plain', seed: 173, pace: 64, range: 240, route: [stop(1010, 220, 3200, 90), stop(660, 240, 2600, 90), stop(700, 350, 1600, 180)] },
    { kind: 'police', seed: 174, torch: true, pace: 88, from: { x: 1580, y: 720 }, route: [stop(1180, 700, 700, 180), stop(1200, 510, 1400, 0), stop(800, 540, 900, 270), stop(420, 510, 1300, 180), stop(400, 700, 700, 0)] },
    { kind: 'dog', seed: 175, late: true, route: [stop(1180, 560, 300), stop(800, 560, 400), stop(420, 420, 400)] },
  ],
});
