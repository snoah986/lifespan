/** Where people live. */
import { across, down, floor, good, plan, put, shell, stop, type Plan } from '../plan';

/** Burglary: a family asleep, and you know which stair creaks only once you have stood on it. */
export const HOUSE: Plan = plan('house', {
  ground: 'pavement', start: { x: 150, y: 760 }, exit: { x: 34, y: 722, w: 226, h: 74 }, twist: 'home',
  floors: [
    floor('grass', 0, 0, 1600, 806), floor('gravel', 196, 100, 58, 706), floor('gravel', 846, 700, 76, 106), floor('road', 0, 836, 1600, 64),
    floor('boards', 260, 390, 1280, 90, '#8a7a58'), floor('tiles', 260, 110, 330, 280, '#7f9a86'), floor('lino', 590, 110, 170, 280, '#8fb0b4'), floor('carpet', 760, 110, 300, 280, '#c9a65a', '#5d7da0'), floor('carpet', 1060, 110, 480, 280, '#a86f6a', '#8a5560'),
    floor('carpet', 260, 480, 540, 220, '#9a6f45', '#7c4a3a'), floor('tiles', 800, 480, 160, 220, '#8a7a58'), floor('carpet', 960, 480, 290, 220, '#8d8fb0', '#6b6a88'), floor('boards', 1250, 480, 290, 220, '#5f6f5a'),
  ],
  runs: [
    shell({ x: 260, y: 110, w: 1280, h: 590 }, { left: [[406, 60, 'd'], [200, 70, 'w'], [560, 70, 'w']], bottom: [[340, 90, 'w'], [560, 90, 'w'], [854, 58, 'd'], [1050, 90, 'w'], [1350, 80, 'w']], right: [[230, 80, 'w'], [560, 70, 'w']] }),
    across(390, 260, 1540, [440, 56, 'd'], [648, 52, 'd'], [886, 54, 'd'], [1130, 56, 'd']), across(480, 260, 1540, [560, 58, 'd'], [840, 80, 'o'], [1066, 54, 'd'], [1456, 54, 'd']),
    down(590, 110, 390), down(760, 110, 390), down(1060, 110, 390), down(800, 480, 700), down(960, 480, 700), down(1250, 480, 700),
  ],
  props: [
    put('sink', 380, 118), put('stove', 280, 118), put('fridge', 536, 118), put('table', 380, 256, { w: 104, d: 56 }), put('chair', 360, 232), put('chair', 470, 300), put('basket', 512, 330),
    put('bath', 640, 120), put('loo', 602, 186), put('sink', 690, 270, { w: 54 }),
    put('bed', 784, 118, { tone: '#6f9ac4' }), put('dresser', 880, 118), put('rug', 850, 220, { w: 140, d: 90, tone: '#d99a4a' }), put('bookcase', 962, 118, { w: 78 }),
    put('double', 1220, 118, { tone: '#b77a86' }), put('nightstand', 1186, 118), put('nightstand', 1318, 118), put('wardrobe', 1400, 118), put('dresser', 1074, 118), put('rug', 1190, 250, { w: 170, d: 90, tone: '#7a4a56' }), put('armchair', 1470, 300),
    put('fireplace', 440, 488), put('telly', 286, 494), put('sofa', 420, 620), put('armchair', 310, 590), put('rug', 400, 536, { w: 190, d: 76, tone: '#a03f34' }), put('piano', 640, 488), put('plant', 762, 664), put('lamp', 600, 640), put('bookcase', 690, 662, { w: 66 }),
    put('longclock', 912, 488), put('postbox', 60, 640), put('lamppost', 1000, 824), put('lamppost', 330, 824),
    put('bed', 984, 488, { tone: '#c7b2d6' }), put('dresser', 1130, 488), put('armchair', 1186, 620), put('curtain', 1100, 682), put('plant', 976, 654),
    put('desk', 1320, 488), put('bookcase', 1262, 664, { w: 70 }), put('case', 1420, 650), put('cabinet', 1266, 488), put('curtain', 1350, 682), put('rug', 1310, 560, { w: 150, d: 70, tone: '#4e5f46' }),
    put('van', 42, 812), put('hedge', 300, 772, { w: 480 }), put('hedge', 960, 772, { w: 560 }), put('tree', 1190, 730), put('bin', 212, 126), put('line', 20, 300), put('swings', 40, 440),
  ],
  lamps: [{ x: 880, y: 436, r: 330, on: false }, { x: 1300, y: 230, r: 300, on: false }, { x: 430, y: 240, r: 250, on: false }, { x: 520, y: 590, r: 290, on: false }, { x: 1110, y: 590, r: 220, on: false }, { x: 1400, y: 590, r: 230, on: false }, { x: 330, y: 850, r: 190, on: true }, { x: 1000, y: 850, r: 190, on: true }],
  creaks: [{ x: 700, y: 436 }, { x: 1010, y: 440 }, { x: 1240, y: 432 }, { x: 1300, y: 640 }, { x: 420, y: 440 }],
  loot: [
    good('silver', 430, 270, 36, 2, { count: 2 }), good('bottle', 560, 132, 0, 1), good('wireless', 316, 512, 44, 3, { weight: 3 }), good('clock', 496, 498, 74, 2, { weight: 2 }), good('records', 712, 676, 40, 1, { count: 2 }), good('vase', 694, 506, 62, 2),
    good('camera', 1366, 508, 38, 3), good('cash', 1286, 502, 40, 5, { pins: 3 }), good('watch', 1462, 668, 44, 2, { count: 2 }),
    good('jewels', 1110, 132, 46, 4, { count: 2 }), good('watch', 1332, 130, 28, 2), good('fur', 1438, 132, 40, 3, { weight: 2 }), good('handbag', 1168, 502, 44, 2),
    good('silver', 994, 130, 88, 0, { weight: 3, trophy: 'cup' }),
  ],
  cast: [
    { kind: 'sleeper', seed: 11, asleep: true, route: [stop(1244, 160), stop(1150, 300, 900), stop(900, 436, 1300, 180), stop(676, 300, 2600, 270), stop(1150, 436, 700, 0)] },
    { kind: 'granny', seed: 12, asleep: true, route: [stop(1012, 526), stop(1100, 600, 900, 0), stop(880, 436, 1500, 180)] },
    { kind: 'child', seed: 13, asleep: true, route: [stop(812, 158), stop(880, 300, 1200, 90), stop(700, 436, 1400, 180)] },
    { kind: 'dog', seed: 14, asleep: true, route: [stop(536, 344), stop(480, 350, 1500, 90), stop(300, 436, 2200, 0)] },
    { kind: 'sleeper', seed: 15, torch: true, from: { x: 884, y: 790 }, route: [stop(884, 620, 700, 270), stop(480, 436, 500, 270), stop(470, 340, 3400, 270), stop(520, 590, 3600, 200), stop(1300, 436, 1200, 0)] },
    { kind: 'police', seed: 16, torch: true, late: true, route: [stop(1240, 826, 600, 200), stop(700, 822, 900, 270), stop(900, 780, 1400, 270)] },
  ],
});

/** The detective's visit: the suspect is asleep in the next room, and everything must look untouched. */
export const FLAT: Plan = plan('flat', {
  ground: 'pavement', start: { x: 120, y: 520 }, exit: { x: 30, y: 430, w: 190, h: 170 }, twist: 'home',
  floors: [
    floor('concrete', 0, 0, 1600, 900), floor('tiles', 20, 360, 210, 300, '#6b6f6a'), floor('boards', 230, 440, 1000, 110, '#7c6a4c'), floor('carpet', 230, 120, 470, 320, '#a07a4c', '#6e5a40'), floor('tiles', 700, 120, 300, 320, '#9aa886'),
    floor('carpet', 1000, 120, 520, 320, '#7a6a8a', '#544a63'), floor('boards', 230, 550, 480, 270, '#5c6a72'), floor('lino', 710, 550, 260, 270, '#a5bcc0'), floor('carpet', 970, 550, 550, 270, '#94684c', '#6a4634'), floor('boards', 1230, 440, 290, 110, '#7c6a4c'),
  ],
  runs: [
    shell({ x: 230, y: 120, w: 1290, h: 700 }, { left: [[464, 60, 'd'], [220, 90, 'w']], bottom: [[360, 110, 'w'], [1150, 120, 'w']], top: [[430, 100, 'w'], [820, 80, 'w'], [1250, 110, 'w']], right: [[240, 90, 'w'], [650, 90, 'w']] }),
    across(440, 230, 1520, [560, 58, 'd'], [820, 56, 'd'], [1080, 56, 'd']), across(550, 230, 1520, [512, 58, 'd'], [810, 54, 'd'], [1180, 58, 'd']), down(700, 120, 440), down(1000, 120, 440), down(710, 550, 820), down(970, 550, 820), down(20, 360, 660, [470, 60, 'o']), across(360, 20, 230), across(660, 20, 230),
  ],
  props: [
    put('sofa', 380, 330), put('telly', 420, 128), put('bookcase', 250, 128), put('rug', 370, 200, { w: 190, d: 100, tone: '#8a5a34' }), put('plant', 650, 132), put('table', 540, 240, { w: 80, d: 44 }), put('lamp', 260, 380), put('curtain', 560, 128),
    put('sink', 800, 128), put('stove', 720, 128), put('fridge', 930, 128), put('table', 800, 270), put('chair', 780, 250), put('bin', 960, 390),
    put('double', 1240, 128, { tone: '#6b5f8a' }), put('nightstand', 1350, 128), put('wardrobe', 1030, 128), put('dresser', 1420, 128), put('rug', 1200, 260, { w: 180, d: 90, tone: '#473a5e' }), put('armchair', 1040, 360),
    put('desk', 260, 558), put('cabinet', 390, 558), put('cabinet', 440, 558), put('bookcase', 590, 558), put('workbench', 480, 760), put('crate', 260, 760), put('crate', 306, 768), put('screen', 560, 700),
    put('bath', 730, 760), put('loo', 730, 570), put('sink', 860, 558, { w: 56 }), put('dining', 1200, 660), put('piano', 1000, 558), put('dresser', 1420, 558), put('plant', 1480, 770), put('curtain', 1160, 802), put('longclock', 1470, 448), put('steps', 60, 640),
  ],
  lamps: [{ x: 760, y: 494, r: 330, on: false }, { x: 440, y: 260, r: 280, on: false }, { x: 1300, y: 230, r: 280, on: false }, { x: 440, y: 680, r: 260, on: false }, { x: 1250, y: 680, r: 300, on: false }, { x: 850, y: 250, r: 230, on: false }, { x: 110, y: 500, r: 200, on: true }],
  creaks: [{ x: 640, y: 496 }, { x: 960, y: 494 }, { x: 440, y: 650 }, { x: 1130, y: 480 }],
  loot: [
    good('ledger', 308, 578, 40, 4, { count: 2 }), good('clue', 412, 572, 60, 5, { pins: 3 }), good('photo', 462, 572, 60, 3), good('papers', 636, 572, 60, 2, { count: 2 }), good('clue', 545, 780, 38, 3, { count: 2 }), good('keys', 1364, 140, 28, 3), good('photo', 1458, 142, 46, 3, { count: 2 }),
    good('papers', 580, 262, 34, 2, { count: 2 }), good('clue', 846, 296, 34, 2), good('ledger', 296, 142, 60, 2), good('shoes', 1070, 144, 10, 3), good('papers', 1056, 576, 60, 2), good('photo', 1276, 716, 34, 2, { count: 2 }), good('clue', 1458, 572, 44, 4, { pins: 2 }),
    good('silver', 754, 584, 40, 0, { weight: 2, trophy: 'duck' }),
  ],
  cast: [
    { kind: 'sleeper', seed: 21, asleep: true, route: [stop(1264, 168), stop(1180, 330, 900, 180), stop(1108, 494, 700, 180), stop(846, 640, 2600, 270), stop(846, 350, 2400, 270)] },
    { kind: 'dog', seed: 22, asleep: true, route: [stop(1330, 292), stop(1108, 400, 1500, 90), stop(700, 494, 2600, 180)] },
    { kind: 'boss', seed: 23, torch: true, from: { x: 60, y: 500 }, route: [stop(450, 494, 800, 90), stop(450, 680, 3600, 270), stop(590, 380, 2200, 270), stop(1210, 640, 2600, 90), stop(1300, 494, 900, 180)] },
    { kind: 'boss', seed: 24, torch: true, late: true, route: [stop(1300, 494, 900, 180), stop(600, 494, 1200, 0), stop(850, 340, 1500, 270)] },
  ],
});
