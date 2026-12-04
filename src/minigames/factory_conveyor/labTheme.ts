import type { EraTheme } from './skins';

const HEADING = '"Arial Black", "Helvetica Neue", Impact, sans-serif';
const BODY = '"Helvetica Neue", Arial, "Segoe UI", sans-serif';
const MONO = '"Courier New", "Consolas", monospace';

/** Campus engineering lab: clean benches, cyan instrumentation and prototype crates. */
export const LAB: EraTheme = {
  id: 'lab',
  decadeLabel: 'CAMPUS LAB · BUILD BAY',
  lineName: 'ENGINEERING LAB · BUILD BAY',
  hint: 'SAFETY GLASSES · PROTOTYPE RUN',
  productNames: ['GEAR', 'CIRCUIT', 'MOTOR', 'SENSOR', 'FRAME'],
  bg: 0xe8eef0,
  bgDeep: 0xd2dde1,
  wall: 0xdde7ea,
  floor: 0x8a9ba1,
  panel: 0xf1f6f7,
  panelDeep: 0xc9d6da,
  machine: 0x3f7f8c,
  machineDark: 0x285763,
  machineLight: 0x9fc9d1,
  belt: 0x2b3438,
  beltSlat: 0x4f5e63,
  beltEdge: 0x1b2225,
  ink: 0x11181a,
  accent: 0x2f9fb5,
  accentSoft: 0x83d5e2,
  steel: 0xa8b5ba,
  glass: 0xbfe9ef,
  good: 0x3f9a60,
  bad: 0xc04438,
  warn: 0xd39a2b,
  text: 0x152126,
  textDim: 0x61747a,
  glow: 0xa8f0f5,
  signBg: 0x143037,
  signText: 0xd9f7f8,
  crateColors: [0xc4d4d8, 0x9fb8bd, 0xd6e2e4],
  headingFont: HEADING,
  bodyFont: BODY,
  monoFont: MONO,
  props: { rivets: false, stripLights: true, scanner: true, pulley: false, caution: true },
};
