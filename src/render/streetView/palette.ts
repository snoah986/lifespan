/**
 * Era, season and weather palettes for the street view.
 *
 * Pure data + pure colour maths so palettes can be unit-tested without Pixi. Every colour is a
 * 24-bit RGB number; buildings, cars and pedestrians are coloured from here, never from images.
 */
import type { Era, Season, Weather } from '../../contracts/render';
import type { City } from '../../world/historyTypes';

export interface EraPalette {
  readonly id: Era;
  readonly label: string;
  readonly sky: number;
  readonly skyLow: number;
  readonly sun: number;
  readonly cloud: number;
  readonly farBuilding: number;
  readonly farBuildingAlt: number;
  readonly wall: number;
  readonly wallAlt: number;
  readonly brick: number;
  readonly mortar: number;
  readonly trim: number;
  readonly roof: number;
  readonly roofDark: number;
  readonly door: number;
  readonly window: number;
  readonly windowDark: number;
  readonly windowLit: number;
  readonly pavement: number;
  readonly kerb: number;
  readonly road: number;
  readonly roadLine: number;
  readonly foliage: number;
  readonly foliageDark: number;
  readonly grass: number;
  readonly trunk: number;
  readonly carColors: readonly number[];
  readonly coatColors: readonly number[];
  readonly skinColors: readonly number[];
  readonly awning: number;
  readonly sign: number;
  readonly accent: number;
  readonly ink: number;
  /** Era furniture available to the artist. */
  readonly props: {
    readonly gasLamp: boolean;
    readonly aerials: boolean;
    readonly satelliteDish: boolean;
    readonly solarPanels: boolean;
    readonly ledLamps: boolean;
    readonly wheelieBins: boolean;
    readonly phoneBox: boolean;
    readonly parkedCarShape: 'rounded' | 'angular' | 'boxy' | 'modern';
  };
}

export interface ResolvedPalette extends EraPalette {
  /** City the street belongs to; changes walls, street furniture and road markings. */
  readonly city: City;
  readonly sky: number;
  readonly skyLow: number;
  readonly cloud: number;
  readonly foliage: number;
  readonly foliageDark: number;
  readonly grass: number;
  readonly blossom: number;
  readonly rain: number;
  readonly snow: number;
  readonly brightness: number;
  readonly groundTint: number;
  readonly season: Season;
  readonly weather: Weather;
}

export const ERAS: readonly Era[] = [
  '1940s',
  '1950s',
  '1960s',
  '1970s',
  '1980s',
  '1990s',
  '2000s',
  '2010s',
  '2020s',
  'future',
];

export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const WEATHERS: readonly Weather[] = ['clear', 'overcast', 'rain', 'snow'];
export const STREET_CITIES: readonly City[] = ['london', 'new_york', 'berlin'];

/** City tints mixed lightly over the era palette so each decade keeps its identity. London is the base look. */
interface CityTint {
  readonly wall: number;
  readonly wallAlt: number;
  readonly brick: number;
  readonly trim: number;
  readonly door: number;
  readonly pavement: number;
  readonly road: number;
  readonly awning: number;
  readonly sign: number;
  readonly accent: number;
  readonly extraCars: readonly number[];
}

export const CITY_TINTS: Readonly<Record<City, CityTint | null>> = {
  london: null,
  new_york: {
    wall: 0xb08260,
    wallAlt: 0xc6a07a,
    brick: 0x8f5440,
    trim: 0x3f5a4a,
    door: 0x5a3526,
    pavement: 0xa1988c,
    road: 0x44413d,
    awning: 0x2f6b4f,
    sign: 0x24302a,
    accent: 0xe0b23a,
    extraCars: [0xe0b23a, 0x2a2a2a],
  },
  berlin: {
    wall: 0xd2ccbc,
    wallAlt: 0xb4ac9a,
    brick: 0x8a6a55,
    trim: 0x4a4f56,
    door: 0x46525e,
    pavement: 0x9c9a94,
    road: 0x464645,
    awning: 0xc9782a,
    sign: 0x2a2d30,
    accent: 0xd9902a,
    extraCars: [0xd8d2c0, 0x6a7f8a, 0xc9782a],
  },
};

function cityPalette(base: EraPalette, city: City): EraPalette {
  const tint = CITY_TINTS[city] ?? null;
  if (!tint) return base;
  const t = 0.42;
  return {
    ...base,
    wall: mix(base.wall, tint.wall, t),
    wallAlt: mix(base.wallAlt, tint.wallAlt, t),
    brick: mix(base.brick, tint.brick, t),
    trim: mix(base.trim, tint.trim, t),
    door: mix(base.door, tint.door, t),
    pavement: mix(base.pavement, tint.pavement, t),
    road: mix(base.road, tint.road, t),
    awning: mix(base.awning, tint.awning, t),
    sign: mix(base.sign, tint.sign, t),
    accent: mix(base.accent, tint.accent, 0.65),
    carColors: [...base.carColors.map((color) => mix(color, tint.wall, 0.18)), ...tint.extraCars],
  };
}

const INK = 0x14100c;

function basePalette(id: Era, values: Omit<EraPalette, 'id' | 'ink'>): EraPalette {
  return { id, ink: INK, ...values };
}

const TERRACE = ['1940s', '1950s', '1960s', '1970s', '1980s', '1990s', '2000s', '2010s', '2020s'] as const;

export const ERA_PALETTES: Readonly<Record<Era, EraPalette>> = {
  '1940s': basePalette('1940s', {
    label: '1940s',
    sky: 0xb4bec0,
    skyLow: 0xd0d3ca,
    sun: 0xe8dfc4,
    cloud: 0xd9dcd4,
    farBuilding: 0x8d969b,
    farBuildingAlt: 0x9fa6a6,
    wall: 0xd8cbb0,
    wallAlt: 0xc3b193,
    brick: 0x7d5a45,
    mortar: 0xa89279,
    trim: 0x5c574d,
    roof: 0x4c4b4d,
    roofDark: 0x353638,
    door: 0x3d4a3a,
    window: 0x9fb0ae,
    windowDark: 0x53605d,
    windowLit: 0xe4c98a,
    pavement: 0x9a958c,
    kerb: 0x7f7a72,
    road: 0x4a4845,
    roadLine: 0xc9c4b4,
    foliage: 0x5f7a48,
    foliageDark: 0x445a33,
    grass: 0x6f8a52,
    trunk: 0x5a4531,
    carColors: [0x2f3436, 0x4b2f2a, 0x3d4a3a, 0x6b6357],
    coatColors: [0x3e3a33, 0x5a4a3a, 0x4a4a52, 0x6d5b47],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0x6f7a5a,
    sign: 0x3c4438,
    accent: 0x8a6b3f,
    props: {
      gasLamp: true,
      aerials: false,
      satelliteDish: false,
      solarPanels: false,
      ledLamps: false,
      wheelieBins: false,
      phoneBox: false,
      parkedCarShape: 'rounded',
    },
  }),

  '1950s': basePalette('1950s', {
    label: '1950s',
    sky: 0xc3ced0,
    skyLow: 0xdfe0d5,
    sun: 0xf0e4bf,
    cloud: 0xe2e3da,
    farBuilding: 0x94a0a3,
    farBuildingAlt: 0xa6aeaa,
    wall: 0xe3d7bb,
    wallAlt: 0xcbbd9c,
    brick: 0x8a5f47,
    mortar: 0xb09a80,
    trim: 0x4f7a5c,
    roof: 0x50535a,
    roofDark: 0x373a40,
    door: 0x2f5a45,
    window: 0xa4b6b2,
    windowDark: 0x55635f,
    windowLit: 0xf0d193,
    pavement: 0xa29c90,
    kerb: 0x878176,
    road: 0x4e4c48,
    roadLine: 0xd6d0bd,
    foliage: 0x63804b,
    foliageDark: 0x466036,
    grass: 0x789457,
    trunk: 0x5f4934,
    carColors: [0x2b3134, 0x6b3a34, 0x33513f, 0xc8c2ae],
    coatColors: [0x4a4338, 0x6a5340, 0x3f4a5a, 0x8a6b4a],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0xa83b2e,
    sign: 0x2e3a33,
    accent: 0xc9a227,
    props: {
      gasLamp: true,
      aerials: false,
      satelliteDish: false,
      solarPanels: false,
      ledLamps: false,
      wheelieBins: false,
      phoneBox: true,
      parkedCarShape: 'rounded',
    },
  }),

  '1960s': basePalette('1960s', {
    label: '1960s',
    sky: 0xbcd3da,
    skyLow: 0xe3e2d2,
    sun: 0xf4e8c2,
    cloud: 0xeae9de,
    farBuilding: 0x98a5a6,
    farBuildingAlt: 0xaeb4ac,
    wall: 0xe8dcbe,
    wallAlt: 0xd2c4a3,
    brick: 0x9a6047,
    mortar: 0xbfa488,
    trim: 0x3f6f8a,
    roof: 0x53555c,
    roofDark: 0x3a3c43,
    door: 0xb04a35,
    window: 0xb4c6c2,
    windowDark: 0x5d6a66,
    windowLit: 0xf6dba0,
    pavement: 0xa9a293,
    kerb: 0x8d8678,
    road: 0x504e49,
    roadLine: 0xe0d9c3,
    foliage: 0x6a8a4d,
    foliageDark: 0x4a6837,
    grass: 0x7f9c58,
    trunk: 0x624c36,
    carColors: [0xd06a2a, 0x3f6f8a, 0x9a4a3a, 0xd9d3c0],
    coatColors: [0x8a4a35, 0x3f5a6b, 0x6a7a4a, 0xc9b48a],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0xd06a2a,
    sign: 0x333c3e,
    accent: 0xe0a030,
    props: {
      gasLamp: false,
      aerials: false,
      satelliteDish: false,
      solarPanels: false,
      ledLamps: false,
      wheelieBins: false,
      phoneBox: true,
      parkedCarShape: 'angular',
    },
  }),

  '1970s': basePalette('1970s', {
    label: '1970s',
    sky: 0xb7b2a0,
    skyLow: 0xdcc9a8,
    sun: 0xe6c98a,
    cloud: 0xd8cdb4,
    farBuilding: 0x8f8778,
    farBuildingAlt: 0xa39a88,
    wall: 0xd9b98a,
    wallAlt: 0xb89263,
    brick: 0x96603f,
    mortar: 0xb08d68,
    trim: 0x8a4a22,
    roof: 0x53392a,
    roofDark: 0x3a271c,
    door: 0x7a3a1e,
    window: 0xa8b09a,
    windowDark: 0x5a6047,
    windowLit: 0xf0c06a,
    pavement: 0xa39a86,
    kerb: 0x8a8070,
    road: 0x4c4640,
    roadLine: 0xd8c9a4,
    foliage: 0x6d7a3a,
    foliageDark: 0x4d582a,
    grass: 0x7d8446,
    trunk: 0x5c462f,
    carColors: [0xd8792a, 0x8a5a2a, 0xbfae86, 0x5a3f2a],
    coatColors: [0x8a5a2a, 0x6a3f22, 0xa88a4a, 0x4a5a3a],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0x8a4a22,
    sign: 0x3a2a1c,
    accent: 0xe0a030,
    props: {
      gasLamp: false,
      aerials: true,
      satelliteDish: false,
      solarPanels: false,
      ledLamps: false,
      wheelieBins: false,
      phoneBox: true,
      parkedCarShape: 'angular',
    },
  }),

  '1980s': basePalette('1980s', {
    label: '1980s',
    sky: 0xa8b4bb,
    skyLow: 0xd3d6cf,
    sun: 0xded3b4,
    cloud: 0xd9dcd6,
    farBuilding: 0x8a938f,
    farBuildingAlt: 0x9fa49c,
    wall: 0xc9c2b2,
    wallAlt: 0xaea89a,
    brick: 0x8f5a45,
    mortar: 0xa8927c,
    trim: 0x3f4a52,
    roof: 0x4a4d52,
    roofDark: 0x33363a,
    door: 0x3a5a6b,
    window: 0x9fb0ad,
    windowDark: 0x525f5c,
    windowLit: 0xe8cf94,
    pavement: 0x9c988d,
    kerb: 0x807c72,
    road: 0x484642,
    roadLine: 0xd0cbb8,
    foliage: 0x5f7a44,
    foliageDark: 0x425633,
    grass: 0x748a4e,
    trunk: 0x574430,
    carColors: [0xb03a30, 0xcfcfc4, 0x2f3a44, 0x6a6a62],
    coatColors: [0x4a4f52, 0x7a4a3a, 0x3a4a3a, 0x8a8a7a],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0xb03a30,
    sign: 0x2f3438,
    accent: 0xd0453a,
    props: {
      gasLamp: false,
      aerials: true,
      satelliteDish: false,
      solarPanels: false,
      ledLamps: false,
      wheelieBins: false,
      phoneBox: true,
      parkedCarShape: 'boxy',
    },
  }),

  '1990s': basePalette('1990s', {
    label: '1990s',
    sky: 0xa9c2d6,
    skyLow: 0xd9ddd6,
    sun: 0xe4dcc4,
    cloud: 0xe0e3dc,
    farBuilding: 0x8c9aa0,
    farBuildingAlt: 0xa3adaa,
    wall: 0xd8cfbf,
    wallAlt: 0xbdb4a4,
    brick: 0x9c5a44,
    mortar: 0xb09579,
    trim: 0x2f6fb0,
    roof: 0x4a4d52,
    roofDark: 0x33363a,
    door: 0x2f5a8a,
    window: 0xa8bdbd,
    windowDark: 0x566868,
    windowLit: 0xf0d9a0,
    pavement: 0xa6a196,
    kerb: 0x8a8578,
    road: 0x4b4945,
    roadLine: 0xd8d3c2,
    foliage: 0x5f8a4a,
    foliageDark: 0x426836,
    grass: 0x75995a,
    trunk: 0x5b4632,
    carColors: [0x2f6fb0, 0xc7c9c4, 0xa03a3a, 0x3a4a52],
    coatColors: [0x3a4a5a, 0x8a3a3a, 0x4a5a4a, 0x9a8a6a],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0x2f6fb0,
    sign: 0x2b3038,
    accent: 0x2f7fd1,
    props: {
      gasLamp: false,
      aerials: true,
      satelliteDish: true,
      solarPanels: false,
      ledLamps: false,
      wheelieBins: true,
      phoneBox: false,
      parkedCarShape: 'boxy',
    },
  }),

  '2000s': basePalette('2000s', {
    label: '2000s',
    sky: 0xb6cfe2,
    skyLow: 0xdfe4dd,
    sun: 0xe8e0c8,
    cloud: 0xe6e9e2,
    farBuilding: 0x8f9da4,
    farBuildingAlt: 0xa6afac,
    wall: 0xe0d6c4,
    wallAlt: 0xc6bcaa,
    brick: 0xa35a42,
    mortar: 0xb89b7d,
    trim: 0x3d7f5c,
    roof: 0x4c4f54,
    roofDark: 0x35383c,
    door: 0x2f4a6b,
    window: 0xadc2c2,
    windowDark: 0x5a6c6c,
    windowLit: 0xf2dba4,
    pavement: 0xaaa498,
    kerb: 0x8d877a,
    road: 0x4d4b47,
    roadLine: 0xdad5c4,
    foliage: 0x5c8a48,
    foliageDark: 0x406835,
    grass: 0x739958,
    trunk: 0x5d4834,
    carColors: [0xc9cbc6, 0x2f4a6b, 0xa8503a, 0x3f6f5a],
    coatColors: [0x3a4a5a, 0x8a5a4a, 0x4a6a5a, 0xa89a7a],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0x3d7f5c,
    sign: 0x2b3038,
    accent: 0x2f7fd1,
    props: {
      gasLamp: false,
      aerials: true,
      satelliteDish: true,
      solarPanels: false,
      ledLamps: false,
      wheelieBins: true,
      phoneBox: false,
      parkedCarShape: 'modern',
    },
  }),

  '2010s': basePalette('2010s', {
    label: '2010s',
    sky: 0xb5cbdb,
    skyLow: 0xdee2de,
    sun: 0xe6e0cc,
    cloud: 0xe4e7e2,
    farBuilding: 0x8d9ba2,
    farBuildingAlt: 0xa4adaa,
    wall: 0xd6d3cb,
    wallAlt: 0xbcb8ae,
    brick: 0x9a5a44,
    mortar: 0xb29579,
    trim: 0x4a5561,
    roof: 0x4a4d52,
    roofDark: 0x33363a,
    door: 0x2f3f4a,
    window: 0xaec4c8,
    windowDark: 0x5a6e72,
    windowLit: 0xf2ddb0,
    pavement: 0xaaa69c,
    kerb: 0x8e897e,
    road: 0x4b4a47,
    roadLine: 0xd8d4c6,
    foliage: 0x5a8a46,
    foliageDark: 0x3f6834,
    grass: 0x729756,
    trunk: 0x5c4835,
    carColors: [0xb9bcc0, 0x2f3a44, 0x9a3a3a, 0x4a5f6b],
    coatColors: [0x2f3a44, 0x7a3a3a, 0x4a5a4a, 0x9a9a8a],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0x3a4a5a,
    sign: 0x262b30,
    accent: 0x1f8fd6,
    props: {
      gasLamp: false,
      aerials: true,
      satelliteDish: true,
      solarPanels: false,
      ledLamps: true,
      wheelieBins: true,
      phoneBox: false,
      parkedCarShape: 'modern',
    },
  }),

  '2020s': basePalette('2020s', {
    label: '2020s',
    sky: 0xb8d2e4,
    skyLow: 0xe0e5df,
    sun: 0xe9e3cf,
    cloud: 0xe6eae4,
    farBuilding: 0x8f9ea6,
    farBuildingAlt: 0xa6b0ad,
    wall: 0xdad8d0,
    wallAlt: 0xc0bcb2,
    brick: 0x8f5642,
    mortar: 0xa89277,
    trim: 0x2f3a44,
    roof: 0x484b50,
    roofDark: 0x313438,
    door: 0x27323c,
    window: 0xb2c8cc,
    windowDark: 0x5c7074,
    windowLit: 0xf2deb4,
    pavement: 0xaca79c,
    kerb: 0x908b80,
    road: 0x4a4946,
    roadLine: 0xd9d5c7,
    foliage: 0x588a44,
    foliageDark: 0x3d6832,
    grass: 0x709754,
    trunk: 0x5c4835,
    carColors: [0xc7cacd, 0x2b3a46, 0x8a3a3a, 0x4a6b7a],
    coatColors: [0x27323c, 0x6a3a3a, 0x3f5a4a, 0x9a9a8c],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0x2f3a44,
    sign: 0x22272c,
    accent: 0x1f8fd6,
    props: {
      gasLamp: false,
      aerials: true,
      satelliteDish: true,
      solarPanels: true,
      ledLamps: true,
      wheelieBins: true,
      phoneBox: false,
      parkedCarShape: 'modern',
    },
  }),

  future: basePalette('future', {
    label: '2030s',
    sky: 0xbfe0e6,
    skyLow: 0xe4eae6,
    sun: 0xeef0e2,
    cloud: 0xeaf0ec,
    farBuilding: 0x93a5a8,
    farBuildingAlt: 0xaab6b4,
    wall: 0xe2e6e4,
    wallAlt: 0xc6cecc,
    brick: 0x7f8a8a,
    mortar: 0x9aa4a2,
    trim: 0x3a7f86,
    roof: 0x4a5254,
    roofDark: 0x323a3c,
    door: 0x2f5f66,
    window: 0xb8d6d8,
    windowDark: 0x5e7678,
    windowLit: 0xf2e6bc,
    pavement: 0xadb2ad,
    kerb: 0x919691,
    road: 0x4a504f,
    roadLine: 0xd8ddd4,
    foliage: 0x548a52,
    foliageDark: 0x3a663a,
    grass: 0x6c9968,
    trunk: 0x5a4a3c,
    carColors: [0xd2d8d6, 0x2f5f66, 0x3a7f86, 0x6a7a78],
    coatColors: [0x2f3a3c, 0x3a6a6e, 0x5a7a6a, 0xb0b8b0],
    skinColors: [0xd9b192, 0xc79a78, 0x9a6a4a, 0x6b4630],
    awning: 0x3a7f86,
    sign: 0x252b2c,
    accent: 0x24c6c0,
    props: {
      gasLamp: false,
      aerials: false,
      satelliteDish: true,
      solarPanels: true,
      ledLamps: true,
      wheelieBins: true,
      phoneBox: false,
      parkedCarShape: 'modern',
    },
  }),
};

/* --------------------------------------------------------------- colour ops */

export function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function rgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

export function hex(red: number, green: number, blue: number): number {
  return (clampByte(red) << 16) | (clampByte(green) << 8) | clampByte(blue);
}

export function mix(a: number, b: number, t: number): number {
  const amount = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  return hex(ar + (br - ar) * amount, ag + (bg - ag) * amount, ab + (bb - ab) * amount);
}

export function luminance(color: number): number {
  const [r, g, b] = rgb(color);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function shade(color: number, amount: number): number {
  return amount < 0 ? mix(color, 0x000000, -amount) : mix(color, 0xffffff, amount);
}

/* ------------------------------------------------------------------ seasons */

interface SeasonLook {
  readonly foliage: number;
  readonly foliageDark: number;
  readonly grass: number;
  readonly blossom: number;
  readonly ground: number;
  readonly groundAlpha: number;
}

export const SEASON_LOOKS: Readonly<Record<Season, SeasonLook>> = {
  spring: { foliage: 0x8fc46a, foliageDark: 0x5f9448, grass: 0x86b45c, blossom: 0xf2b7c6, ground: 0x000000, groundAlpha: 0 },
  summer: { foliage: 0x4f8f3f, foliageDark: 0x35702c, grass: 0x5f9a44, blossom: 0x000000, ground: 0x000000, groundAlpha: 0 },
  autumn: { foliage: 0xd98a2b, foliageDark: 0x9a5a22, grass: 0x8a7a44, blossom: 0xb8452e, ground: 0x6b4a22, groundAlpha: 0.12 },
  winter: { foliage: 0x8a8478, foliageDark: 0x6b675e, grass: 0x7c7a6c, blossom: 0x000000, ground: 0xd8dcdc, groundAlpha: 0.18 },
};

interface WeatherLook {
  readonly sky: number;
  readonly skyLow: number;
  readonly mixSky: number;
  readonly mixLow: number;
  readonly cloud: number;
  readonly brightness: number;
  readonly rain: number;
}

export const WEATHER_LOOKS: Readonly<Record<Weather, WeatherLook>> = {
  clear: { sky: 0x000000, skyLow: 0x000000, mixSky: 0, mixLow: 0, cloud: 0.5, brightness: 1, rain: 0 },
  overcast: { sky: 0x9aa3a8, skyLow: 0xb4bab8, mixSky: 0.5, mixLow: 0.5, cloud: 0.92, brightness: 0.9, rain: 0 },
  rain: { sky: 0x6f7b85, skyLow: 0x8b9599, mixSky: 0.62, mixLow: 0.55, cloud: 1, brightness: 0.78, rain: 1 },
  snow: { sky: 0xc9d3d8, skyLow: 0xe8eded, mixSky: 0.45, mixLow: 0.7, cloud: 0.85, brightness: 0.94, rain: 0 },
};

export function resolvePalette(era: Era, season: Season, weather: Weather, city: City = 'london'): ResolvedPalette {
  const base = cityPalette(ERA_PALETTES[era] ?? ERA_PALETTES['2020s'], city);
  const seasonLook = SEASON_LOOKS[season] ?? SEASON_LOOKS.summer;
  const weatherLook = WEATHER_LOOKS[weather] ?? WEATHER_LOOKS.clear;

  return {
    ...base,
    city,
    sky: weatherLook.mixSky > 0 ? mix(base.sky, weatherLook.sky, weatherLook.mixSky) : base.sky,
    skyLow:
      weatherLook.mixLow > 0 ? mix(base.skyLow, weatherLook.skyLow, weatherLook.mixLow) : base.skyLow,
    cloud: mix(base.cloud, weatherLook.sky, weatherLook.mixSky * 0.6),
    foliage: seasonLook.foliage,
    foliageDark: seasonLook.foliageDark,
    grass: seasonLook.grass,
    blossom: seasonLook.blossom,
    rain: 0x9fb4c4,
    snow: 0xf2f6f8,
    brightness: weatherLook.brightness,
    groundTint: seasonLook.ground,
    season,
    weather,
  };
}

/** Sky colour for a bare (seasonless) draw, used by the sky gradient. */
export function skyGradient(palette: ResolvedPalette): [number, number, number] {
  return [palette.sky, palette.skyLow, palette.brightness];
}
