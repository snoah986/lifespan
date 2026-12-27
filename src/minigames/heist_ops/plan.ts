/**
 * The Break-In: how a building is described. A plan is walls, doors, furniture, things worth having and the people who
 * live or work there, on a floor 1600 by 900. Pure data and geometry: the sim walks it and the painter draws it.
 */
export interface Pt { readonly x: number; readonly y: number }
export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export type FloorKind = 'boards' | 'tiles' | 'carpet' | 'lino' | 'concrete' | 'marble' | 'pavement' | 'road' | 'cobbles' | 'grass' | 'gravel' | 'water' | 'cell';
export interface Floor extends Box { readonly kind: FloorKind; readonly paper?: string; readonly tone?: string }

export type PropKind =
  | 'bed' | 'double' | 'bunk' | 'cot' | 'wardrobe' | 'dresser' | 'nightstand' | 'sofa' | 'armchair' | 'table' | 'dining' | 'chair' | 'telly' | 'fireplace'
  | 'piano' | 'bookcase' | 'stove' | 'sink' | 'fridge' | 'bath' | 'loo' | 'plant' | 'rug' | 'lamp' | 'longclock' | 'desk' | 'counter' | 'shelf' | 'rail'
  | 'mannequin' | 'crate' | 'crates' | 'barrel' | 'van' | 'car' | 'lorry' | 'stall' | 'bin' | 'lamppost' | 'kiosk' | 'bench' | 'postbox' | 'safe'
  | 'cabinet' | 'boxes' | 'vault' | 'cart' | 'workbench' | 'machine' | 'tower' | 'cards' | 'pool' | 'statue' | 'case' | 'hedge' | 'tree' | 'line' | 'drum'
  | 'screen' | 'curtain' | 'basket' | 'lockers' | 'fence' | 'container' | 'boat' | 'crane' | 'wagon' | 'pram' | 'lever' | 'bell' | 'ladder' | 'tills' | 'arch' | 'steps' | 'swings' | 'rope';

/** Width, depth and height, then what it does: s stops you, t hides what is behind it, h is somewhere to hide. */
export const PROPS: Readonly<Record<PropKind, readonly [number, number, number, string]>> = {
  bed: [60, 92, 20, 's'], double: [92, 94, 22, 's'], bunk: [56, 88, 58, 's'], cot: [44, 48, 28, 's'], wardrobe: [78, 30, 88, 'sth'], dresser: [78, 28, 46, 's'], nightstand: [28, 24, 28, 's'],
  sofa: [122, 42, 36, 's'], armchair: [52, 42, 38, 's'], table: [92, 50, 34, 's'], dining: [150, 78, 34, 's'], chair: [26, 24, 40, ''], telly: [58, 30, 46, 's'], fireplace: [112, 24, 76, 's'],
  piano: [112, 36, 64, 's'], bookcase: [92, 26, 90, 'st'], stove: [52, 36, 44, 's'], sink: [74, 34, 40, 's'], fridge: [46, 34, 80, 's'], bath: [100, 46, 28, 's'], loo: [32, 40, 34, 's'], plant: [28, 24, 56, 's'],
  rug: [160, 100, 0, ''], lamp: [22, 18, 80, 's'], longclock: [36, 24, 96, 's'], desk: [98, 42, 38, 's'], counter: [160, 34, 42, 's'], shelf: [130, 28, 74, 'st'], rail: [92, 26, 60, 'sth'],
  mannequin: [28, 22, 76, 's'], crate: [44, 40, 36, 's'], crates: [66, 46, 70, 'st'], barrel: [32, 30, 40, 's'], van: [140, 62, 76, 'st'], car: [132, 54, 46, 's'], lorry: [210, 70, 96, 'st'],
  stall: [140, 46, 88, 's'], bin: [30, 26, 38, 's'], lamppost: [10, 10, 132, 's'], kiosk: [42, 38, 96, 'st'], bench: [92, 24, 26, 's'], postbox: [24, 22, 48, 's'], safe: [50, 38, 54, 's'],
  cabinet: [42, 30, 66, 's'], boxes: [180, 20, 90, 's'], vault: [110, 20, 104, 's'], cart: [66, 40, 44, 'h'], workbench: [130, 40, 38, 's'], machine: [62, 46, 54, 's'], tower: [104, 84, 168, 'st'],
  cards: [130, 88, 34, 's'], pool: [140, 74, 34, 's'], statue: [36, 30, 84, 's'], case: [84, 36, 44, 's'], hedge: [120, 26, 36, 's'], tree: [30, 24, 132, 's'], line: [170, 8, 74, 'th'], drum: [44, 38, 40, 's'],
  screen: [96, 12, 66, 'sth'], curtain: [70, 14, 88, 'h'], basket: [48, 32, 8, ''], lockers: [110, 24, 82, 'st'], fence: [160, 6, 58, 's'], container: [210, 70, 88, 'st'], boat: [230, 74, 40, 's'],
  crane: [70, 60, 190, 's'], wagon: [220, 66, 78, 'st'], pram: [46, 34, 40, 's'], lever: [26, 14, 50, ''], bell: [30, 8, 74, ''], ladder: [30, 10, 90, ''], tills: [170, 36, 44, 's'], arch: [150, 16, 110, 'st'],
  steps: [80, 24, 14, ''], swings: [110, 30, 70, ''], rope: [20, 8, 118, ''],
};

export interface Prop extends Box { readonly kind: PropKind; readonly tall: number; readonly tone?: string; readonly seed: number; readonly flip?: boolean; /** Lights the floor round it when the lights are on. */ readonly glow?: number }

export type GoodKind =
  | 'silver' | 'jewels' | 'cash' | 'camera' | 'vase' | 'painting' | 'fur' | 'watch' | 'bottle' | 'records' | 'carton' | 'handbag' | 'ledger' | 'papers' | 'stamp' | 'parcel'
  | 'tools' | 'keys' | 'rope' | 'blanket' | 'civvies' | 'hook' | 'wireless' | 'shirt' | 'shoes' | 'scent' | 'sweets' | 'bars' | 'notes' | 'photo' | 'clue' | 'packet' | 'wheel' | 'clock';
export interface Loot {
  readonly kind: GoodKind; readonly x: number; readonly y: number; /** How high it sits, for drawing. */ readonly z: number;
  /** What one is worth and how heavy one is, and how many there are. */
  readonly value: number; readonly weight: number; readonly count: number;
  /** Behind a lock: the pins to feel for. */
  readonly pins?: number;
  readonly trophy?: string;
}

export type WatcherKind = 'guard' | 'police' | 'sleeper' | 'child' | 'granny' | 'dog' | 'assistant' | 'doorman' | 'cleaner' | 'clerk' | 'screw' | 'light' | 'camera' | 'boss' | 'plain' | 'docker';
export interface Stop { readonly x: number; readonly y: number; /** How long they stay, ms. */ readonly wait: number; /** Which way they look meanwhile, degrees, 90 is towards us. */ readonly look?: number }
export interface Cast {
  readonly kind: WatcherKind; readonly route: readonly Stop[];
  readonly asleep?: boolean; readonly torch?: boolean; readonly favour?: boolean;
  readonly range?: number; readonly fov?: number; readonly pace?: number; readonly seed: number;
  /** Turns up when the trouble starts, by this way in. */
  readonly from?: Pt;
  /** Only once everybody is awake. */
  readonly late?: boolean;
  /** Pushes a cart you can hide in. */
  readonly cart?: boolean;
}
export interface Extra { readonly x: number; readonly y: number; readonly look: number; readonly pose: 'sit' | 'stand' | 'stroll'; readonly route?: readonly Pt[]; readonly seed: number; readonly dress?: string }

export interface Door extends Box { readonly across: boolean; readonly locked?: boolean; /** Opens only while somebody holds the lever with this name. */ readonly gate?: number }
export interface Wall extends Box { readonly glass?: boolean; readonly outer?: boolean }
export type TwistKind = 'home' | 'blackout' | 'second' | 'bell' | 'inspection';

export interface Plan {
  readonly id: string;
  readonly w: number; readonly h: number;
  readonly ground: FloorKind;
  readonly floors: readonly Floor[];
  readonly walls: readonly Wall[];
  readonly doors: readonly Door[];
  readonly props: readonly Prop[];
  readonly loot: readonly Loot[];
  readonly cast: readonly Cast[];
  readonly extras: readonly Extra[];
  readonly start: Pt;
  readonly exit: Box;
  /** Shops and offices with the lights on; everywhere else is night. */
  readonly lit: boolean;
  readonly lamps: readonly (Pt & { readonly r: number; readonly on: boolean })[];
  readonly creaks: readonly Pt[];
  readonly levers: readonly Pt[];
  readonly alarm?: Pt;
  readonly twist: TwistKind;
}

// ---------------------------------------------------------------------------------------------------------------------
// Writing a plan down

const T = 14;
type Gap = readonly [at: number, size: number, kind: 'd' | 'o' | 'w' | 'L' | 'G'];
export type Run = { readonly walls: Wall[]; readonly doors: Door[] };

function run(across: boolean, at: number, from: number, to: number, gaps: readonly Gap[], outer: boolean): Run {
  const walls: Wall[] = []; const doors: Door[] = [];
  const box = (a: number, b: number): Box => (across ? { x: a, y: at - T / 2, w: b - a, h: T } : { x: at - T / 2, y: a, w: T, h: b - a });
  let cur = across ? from - T / 2 : from - T / 2;
  for (const [g, size, kind] of [...gaps].sort((a, b) => a[0] - b[0])) {
    if (g > cur) walls.push({ ...box(cur, g), outer });
    if (kind === 'd' || kind === 'L') doors.push({ ...box(g, g + size), across, ...(kind === 'L' ? { locked: true } : {}) });
    if (kind === 'G') doors.push({ ...box(g, g + size), across, gate: 0 });
    if (kind === 'w') walls.push({ ...box(g, g + size), glass: true, outer });
    cur = g + size;
  }
  const end = to + T / 2;
  if (end > cur) walls.push({ ...box(cur, end), outer });
  return { walls, doors };
}
/** A wall across the page, and one down it. Gaps: d door, L locked door, G gate worked by a lever, o opening, w window. */
export const across = (y: number, x0: number, x1: number, ...gaps: Gap[]): Run => run(true, y, x0, x1, gaps, false);
export const down = (x: number, y0: number, y1: number, ...gaps: Gap[]): Run => run(false, x, y0, y1, gaps, false);
/** The four outside walls. */
export function shell(b: Box, sides: { top?: Gap[]; bottom?: Gap[]; left?: Gap[]; right?: Gap[] } = {}): Run {
  const runs = [run(true, b.y, b.x, b.x + b.w, sides.top ?? [], true), run(true, b.y + b.h, b.x, b.x + b.w, sides.bottom ?? [], true), run(false, b.x, b.y, b.y + b.h, sides.left ?? [], true), run(false, b.x + b.w, b.y, b.y + b.h, sides.right ?? [], true)];
  return { walls: runs.flatMap((r) => r.walls), doors: runs.flatMap((r) => r.doors) };
}

let serial = 0;
export function put(kind: PropKind, x: number, y: number, o: { w?: number; d?: number; tone?: string; flip?: boolean; glow?: number } = {}): Prop {
  const [w, d, tall] = PROPS[kind];
  serial = (serial * 31 + Math.round(x) * 7 + Math.round(y) * 13 + kind.length) % 99991;
  return { kind, x, y, w: o.w ?? w, h: o.d ?? d, tall, seed: serial, ...(o.tone ? { tone: o.tone } : {}), ...(o.flip ? { flip: true } : {}), ...(o.glow ? { glow: o.glow } : {}) };
}
export const floor = (kind: FloorKind, x: number, y: number, w: number, h: number, paper?: string, tone?: string): Floor => ({ kind, x, y, w, h, ...(paper ? { paper } : {}), ...(tone ? { tone } : {}) });
export const good = (kind: GoodKind, x: number, y: number, z: number, value: number, o: { weight?: number; count?: number; pins?: number; trophy?: string } = {}): Loot => ({ kind, x, y, z, value, weight: o.weight ?? 1, count: o.count ?? 1, ...(o.pins ? { pins: o.pins } : {}), ...(o.trophy ? { trophy: o.trophy } : {}) });
export const stop = (x: number, y: number, wait = 0, look?: number): Stop => ({ x, y, wait, ...(look === undefined ? {} : { look }) });

export function plan(id: string, o: Omit<Partial<Plan>, 'walls' | 'doors'> & Pick<Plan, 'floors' | 'props' | 'loot' | 'cast' | 'start' | 'exit'> & { runs: readonly Run[] }): Plan {
  const { runs, ...rest } = o;
  return { id, w: 1600, h: 900, ground: 'pavement', extras: [], lit: false, lamps: [], creaks: [], levers: [], twist: 'home', ...rest, walls: runs.flatMap((r) => r.walls), doors: runs.flatMap((r) => r.doors) };
}

export const solid = (p: Prop): boolean => PROPS[p.kind][3].includes('s');
export const blocksView = (p: Prop): boolean => PROPS[p.kind][3].includes('t');
export const hides = (p: Prop): boolean => PROPS[p.kind][3].includes('h');
export const mid = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export const within = (b: Box, x: number, y: number, pad = 0): boolean => x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
