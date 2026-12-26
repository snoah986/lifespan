/**
 * Everything with an engine you can buy, and how each one drives. Prices are weeks of average local pay, so they hold in
 * any year and country. Makers are invented. Masses, power and top speeds are modelled on ordinary cars of each sort.
 */
export type CarBody = 'hatch' | 'saloon' | 'estate' | 'suv' | 'luxury' | 'coupe' | 'super' | 'moped' | 'bike' | 'sportbike';
export type CarClass = 'everyday' | 'family' | 'luxury' | 'sport' | 'moped' | 'motorbike';

export interface DriveSpec {
  /** Kilograms with somebody in it, kilowatts, and metres a second flat out. */
  mass: number; power: number; top: number;
  gears: number; redline: number;
  /** How well it holds the road: 1 is an ordinary tyre in the dry. */
  grip: number;
  drive: 'front' | 'rear' | 'all';
  electric?: boolean;
}
export interface CarModel extends DriveSpec {
  id: string; name: string; make: string; class: CarClass; body: CarBody;
  line: string;
  weeks: number; upkeep: number;
  /** Sold new, or found used, between these years. */
  from: number; to: number;
}

export const CLASS_LABEL: Record<CarClass, string> = { everyday: 'Everyday', family: 'Family', luxury: 'Luxury', sport: 'Sports', moped: 'Mopeds', motorbike: 'Motorbikes' };
export const CLASSES = Object.keys(CLASS_LABEL) as CarClass[];

const M = (id: string, make: string, name: string, cls: CarClass, body: CarBody, weeks: number, upkeep: number, years: [number, number], d: [number, number, number, number, number, number, DriveSpec['drive']], line: string, electric = false): CarModel =>
  ({ id, make, name, class: cls, body, weeks, upkeep, from: years[0], to: years[1], mass: d[0], power: d[1], top: d[2], gears: d[3], redline: d[4], grip: d[5], drive: d[6], line, ...(electric ? { electric: true } : {}) });

const EVER = 9999;
export const CARS: readonly CarModel[] = [
  M('runabout', 'Second-hand', 'Used runabout', 'everyday', 'hatch', 8, 0.015, [1945, EVER], [880, 40, 40, 4, 6000, 0.88, 'front'], 'Cheap to buy, cheap to insure. The rust is part of the deal.'),
  M('pip', 'Halden', 'Halden Pip', 'everyday', 'hatch', 16, 0.018, [1959, EVER], [980, 60, 46, 5, 6500, 0.95, 'front'], 'Small, honest and easy to park. Nobody has ever stolen one twice.'),
  M('pip_e', 'Halden', 'Halden Pip Electric', 'everyday', 'hatch', 32, 0.014, [2013, EVER], [1480, 100, 42, 1, 14000, 0.98, 'front'], 'Quick off the lights and silent about it. Needs somewhere to charge.', true),
  M('family', 'Halden', 'Family car', 'family', 'saloon', 22, 0.025, [1945, EVER], [1320, 88, 53, 5, 6200, 0.96, 'front'], 'Room for everyone and a boot that actually closes.'),
  M('estate', 'Norrland', 'Norrland Estate', 'family', 'estate', 34, 0.028, [1956, EVER], [1520, 110, 55, 5, 6200, 0.97, 'front'], 'Takes a wardrobe, two dogs or a whole holiday. Sometimes all three.'),
  M('ridgeway', 'Norrland', 'Norrland Ridgeway', 'family', 'suv', 48, 0.036, [1994, EVER], [1850, 135, 53, 6, 6000, 0.93, 'all'], 'Tall, heavy and calm. It has never seen a ridge.'),
  M('counsel', 'Merrow', 'Merrow Counsel', 'luxury', 'luxury', 95, 0.07, [1952, EVER], [1880, 210, 66, 6, 6300, 1.02, 'rear'], 'Quiet enough to hear the clock. People hold doors for it.'),
  M('regent', 'Merrow', 'Merrow Regent', 'luxury', 'suv', 150, 0.095, [2002, EVER], [2380, 300, 68, 8, 6000, 1.0, 'all'], 'The size of a small kitchen, and better finished.'),
  M('sovereign', 'Ashdown & Vane', 'Vane Sovereign', 'luxury', 'luxury', 420, 0.2, [1950, EVER], [2450, 380, 69, 8, 5800, 1.02, 'rear'], 'Made slowly, by people who wear gloves. The umbrella comes with it.'),
  M('sports', 'Corvane', 'Sports car', 'sport', 'coupe', 45, 0.05, [1948, EVER], [1240, 150, 64, 6, 7200, 1.1, 'rear'], 'Fast, loud and expensive to keep on the road.'),
  M('corvane_gt', 'Corvane', 'Corvane GT', 'sport', 'coupe', 130, 0.1, [1963, EVER], [1480, 300, 78, 6, 7500, 1.18, 'rear'], 'Two seats, and a third that is for a coat. The back end has its own ideas in the wet.'),
  M('saetta', 'Bellandi', 'Bellandi Saetta', 'sport', 'super', 340, 0.24, [1966, EVER], [1390, 470, 91, 7, 8600, 1.32, 'rear'], 'You will hear it before you see it, and so will everybody you know.'),
  M('volta', 'Bellandi', 'Bellandi Volta', 'sport', 'super', 520, 0.22, [2020, EVER], [1950, 750, 94, 1, 18000, 1.34, 'all'], 'All of it, at once, without a sound. Hold on to something.', true),
  M('moped', 'Zanzetta', 'Zanzetta 50', 'moped', 'moped', 3.5, 0.005, [1949, EVER], [170, 3, 13.5, 3, 7500, 0.95, 'rear'], 'Thirty miles an hour, downhill, with a following wind.'),
  M('moped_e', 'Zanzetta', 'Zanzetta Elettra', 'moped', 'moped', 5, 0.004, [2016, EVER], [185, 5, 15, 1, 9000, 0.96, 'rear'], 'Charges in the hall. Hums.', true),
  M('commuter', 'Tamura', 'Tamura 125', 'motorbike', 'bike', 6.5, 0.01, [1955, EVER], [215, 11, 31, 5, 9500, 1.0, 'rear'], 'Learner-friendly, and gets through any traffic ever made.'),
  M('bonfire', 'Whitlock', 'Whitlock Bonfire', 'motorbike', 'bike', 17, 0.02, [1950, EVER], [290, 50, 50, 5, 7200, 1.04, 'rear'], 'An old-fashioned twin with a lot of chrome and a slight limp when cold.'),
  M('kestrel', 'Tamura', 'Tamura Kestrel 1000', 'motorbike', 'sportbike', 27, 0.034, [1984, EVER], [275, 145, 83, 6, 13500, 1.18, 'rear'], 'Quicker than nearly everything on this page, and with less of it around you.'),
];
const BY_ID = new Map(CARS.map((c) => [c.id, c]));
export const carModel = (id: string | undefined): CarModel => BY_ID.get(id ?? '') ?? BY_ID.get('family')!;
export const isMoped = (id: string | undefined): boolean => BY_ID.get(id ?? '')?.class === 'moped';
export const isTwoWheeled = (id: string | undefined): boolean => ['moped', 'bike', 'sportbike'].includes(BY_ID.get(id ?? '')?.body ?? '');
export const carsIn = (year: number): CarModel[] => CARS.filter((c) => year >= c.from && year <= c.to);

/** The colours it comes in. */
export const PAINTS: readonly { id: string; label: string; hex: string }[] = [
  { id: 'sand', label: 'Mustard', hex: '#e0a92e' }, { id: 'red', label: 'Red', hex: '#a7262b' }, { id: 'blue', label: 'Blue', hex: '#1f4f8c' }, { id: 'green', label: 'Racing green', hex: '#1f4d3a' },
  { id: 'black', label: 'Black', hex: '#1b1d22' }, { id: 'silver', label: 'Silver', hex: '#b9bfc4' }, { id: 'white', label: 'White', hex: '#eeece4' },
];
export const paintHex = (id: string | undefined): string => (PAINTS.find((p) => p.id === id) ?? PAINTS[0]!).hex;

/** The working vehicles, driven on a shift. */
export const WORKING: Record<'police' | 'ambulance' | 'fire', DriveSpec> = {
  police: { mass: 1700, power: 170, top: 62, gears: 6, redline: 6300, grip: 1.05, drive: 'rear' },
  ambulance: { mass: 3600, power: 125, top: 44, gears: 6, redline: 4600, grip: 0.9, drive: 'rear' },
  fire: { mass: 11500, power: 210, top: 34, gears: 6, redline: 2900, grip: 0.86, drive: 'rear' },
};
/** 0–60 mph in seconds, near enough, for the window sticker. */
export const zeroToSixty = (c: DriveSpec): number | undefined => (c.top < 27.5 ? undefined : Math.max(2.6, Math.round(((0.5 * c.mass * 26.8 ** 2) / (c.power * 1000 * (c.electric ? 0.72 : 0.56)) + 1.2) * 10) / 10));
