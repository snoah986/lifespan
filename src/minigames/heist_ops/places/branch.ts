/** The hold-up: a high-street branch at ten to closing. */
import { down, floor, plan, put, shell, type Plan } from '../plan';

export const BRANCH: Plan = plan('branch', {
  ground: 'pavement', lit: true, start: { x: 800, y: 700 }, exit: { x: 640, y: 790, w: 320, h: 96 }, twist: 'second',
  floors: [floor('road', 0, 870, 1600, 30), floor('marble', 140, 110, 1320, 650, '#c4b28a'), floor('carpet', 140, 110, 1320, 190, '#a89a78', '#53685e'), floor('carpet', 620, 480, 360, 170, '#c4b28a', '#7a3f3a')],
  runs: [shell({ x: 140, y: 110, w: 1320, h: 650 }, { bottom: [[200, 190, 'w'], [440, 170, 'w'], [740, 120, 'o'], [1000, 170, 'w'], [1230, 170, 'w']], top: [[330, 120, 'w'], [1130, 120, 'w']] }), down(1160, 110, 300)],
  props: [
    put('counter', 240, 292, { w: 260 }), put('counter', 500, 292, { w: 260 }), put('counter', 760, 292, { w: 260 }), put('safe', 640, 118), put('safe', 700, 118), put('cabinet', 480, 118), put('cabinet', 526, 118), put('cabinet', 572, 118), put('desk', 1240, 150, { w: 120 }), put('bookcase', 1190, 118, { w: 60 }), put('plant', 1420, 130), put('longclock', 800, 118), put('cabinet', 900, 118), put('cabinet', 946, 118), put('desk', 180, 150),
    put('sofa', 180, 470), put('table', 190, 560, { w: 100, d: 44 }), put('plant', 160, 720), put('plant', 1420, 720), put('desk', 1240, 470), put('chair', 1276, 540), put('desk', 1240, 620), put('chair', 1276, 690), put('bench', 380, 720), put('bench', 1080, 720), put('screen', 1170, 420, { w: 66 }), put('plant', 1130, 330), put('statue', 420, 480),
    put('lamppost', 380, 860), put('lamppost', 1220, 860), put('postbox', 480, 800), put('bin', 1120, 806),
  ],
  loot: [], cast: [], creaks: [], lamps: [],
});
