/**
 * Where everything is. Each district of a city has one plan, made from its name and nothing else: the same roads, the
 * same buildings and the same doors in 1955 and in 2055, in every life. What changes is what is behind the door, and that
 * lives in the save (systems/city). Positions of districts are their real centres, approximately.
 *
 * Pure: no state, no rolls from a life's streams, no DOM.
 */
import type { Building, CityPlace, DistrictPlan, PlaceKind, Road, Spot } from '../contracts/city';
import type { City } from './historyTypes';
import { byCity, byRegion, regionOfCity, type Region } from './countries';
import { LONDON_DISTRICT_ROAD_NAMES } from './map/londonRoadNames';

/** [lat, lon] of each neighbourhood's centre, approximately. */
export const COORDS: Record<City, Record<string, [number, number]>> = {
  london: {
    Bermondsey: [51.498, -0.064], 'Bethnal Green': [51.527, -0.055], Deptford: [51.478, -0.026], Walworth: [51.488, -0.093],
    Hackney: [51.545, -0.055], Stepney: [51.517, -0.046], Peckham: [51.474, -0.069], Battersea: [51.47, -0.17], Brixton: [51.461, -0.115],
    Poplar: [51.508, -0.017], Camberwell: [51.474, -0.093], Tottenham: [51.6, -0.068], Lewisham: [51.461, -0.01], Walthamstow: [51.584, -0.02],
    Ealing: [51.513, -0.305], Croydon: [51.372, -0.1], 'Wood Green': [51.597, -0.11], Streatham: [51.428, -0.131], Finchley: [51.6, -0.19],
    Catford: [51.445, -0.02], Eltham: [51.451, 0.052], Wembley: [51.555, -0.296], Hampstead: [51.556, -0.178], Chelsea: [51.487, -0.168],
    Kensington: [51.499, -0.193], Dulwich: [51.445, -0.085], Richmond: [51.461, -0.303], Highgate: [51.571, -0.147], Blackheath: [51.466, 0.009],
    Barnes: [51.472, -0.245],
  },
  new_york: {
    'East Harlem': [40.795, -73.939], Brownsville: [40.663, -73.91], 'Bedford-Stuyvesant': [40.687, -73.941], 'Lower East Side': [40.715, -73.984],
    'South Bronx': [40.816, -73.917], 'Sunset Park': [40.645, -74.01], 'Red Hook': [40.676, -74.01], 'Crown Heights': [40.669, -73.944],
    Astoria: [40.764, -73.923], 'Jackson Heights': [40.756, -73.883], 'Forest Hills': [40.719, -73.845], 'Bay Ridge': [40.626, -74.03],
    'Park Slope': [40.671, -73.977], Flushing: [40.767, -73.833], 'Rego Park': [40.726, -73.862], 'Washington Heights': [40.84, -73.94],
    'Upper East Side': [40.774, -73.957], 'Brooklyn Heights': [40.696, -73.994], Riverdale: [40.89, -73.912], 'Carnegie Hill': [40.785, -73.955],
    'Cobble Hill': [40.686, -73.996], 'Upper West Side': [40.787, -73.975], Tribeca: [40.716, -74.009], 'Sutton Place': [40.758, -73.961],
  },
  // From each locality's English Wikipedia coordinates (Dec 2026).
  berlin: {
    Kreuzberg: [52.4875, 13.3833], Wedding: [52.55, 13.3425], Moabit: [52.5333, 13.3333], Neukölln: [52.483, 13.45], 'Märkisches Viertel': [52.6, 13.3583],
    Schöneberg: [52.4861, 13.3556], Steglitz: [52.4569, 13.3206], Tempelhof: [52.4667, 13.3833], Mariendorf: [52.4333, 13.3667], Friedenau: [52.4722, 13.3297],
    Lichterfelde: [52.4333, 13.3167], Spandau: [52.55, 13.2], Reinickendorf: [52.567, 13.333], Dahlem: [52.4581, 13.2875], Grunewald: [52.4833, 13.2658],
    Zehlendorf: [52.433, 13.2], Frohnau: [52.6333, 13.3], Westend: [52.5167, 13.2833], Wannsee: [52.4167, 13.15], Charlottenburg: [52.5167, 13.3],
    Wilmersdorf: [52.4833, 13.3167], Gesundbrunnen: [52.5486, 13.3903], Rixdorf: [52.4776, 13.4421], Siemensstadt: [52.5406, 13.2631],
    'Prenzlauer Berg': [52.5392, 13.4242], Friedrichshain: [52.5158, 13.4542],
  },
};

/** A steady number from words. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}
/** 0–1, steady for the same words. */
export const chanceOf = (text: string): number => (seedOf(text) % 100_000) / 100_000;

/** Kilometres in a straight line; a district nobody has measured is taken to be the other side of town. */
export function kilometresBetween(city: City, a: string, b: string): number {
  if (a === b) return 0;
  const p = COORDS[city][a];
  const q = COORDS[city][b];
  if (!p || !q) return 8;
  const north = (p[0] - q[0]) * 111.2;
  const east = (p[1] - q[1]) * 111.2 * Math.cos((p[0] * Math.PI) / 180);
  return Math.hypot(north, east);
}

export const placeId = (city: City, district: string, kind: PlaceKind): string => `${city}:${district}:${kind}`;

const ROAD_NAMES: Record<Region, string[]> = {
  uk: ['Station Road', 'Albert Road', 'Church Lane', 'Mill Street', 'Victoria Road', 'Chapel Street', 'Orchard Road', 'King Street', 'Laurel Grove', 'Tanner Street', 'Nelson Road', 'Alma Road'],
  us: ['Maple Street', 'Franklin Avenue', 'Water Street', 'Lincoln Place', 'Prospect Avenue', 'Union Street', 'Clinton Street', 'Grove Street', 'Madison Place', 'Willow Street', 'Jefferson Avenue', 'Bergen Street'],
  de: ['Gartenstraße', 'Bahnhofstraße', 'Schulstraße', 'Lindenstraße', 'Mühlenweg', 'Kirchstraße', 'Ringstraße', 'Bergstraße', 'Goethestraße', 'Rosenweg', 'Marktstraße', 'Ahornallee'],
};

const NAMES: Record<PlaceKind, Record<Region, string[]>> = {
  home: { uk: ['Your home'], us: ['Your home'], de: ['Your home'] },
  work: { uk: ['Work'], us: ['Work'], de: ['Work'] },
  school: { uk: ['Park Lane School', 'St Anne’s School', 'Mill Road School'], us: ['PS 114', 'Lincoln School', 'Franklin School'], de: ['Lindenschule', 'Schule am Park', 'Goetheschule'] },
  shop: { uk: ['Patterson’s', 'Hadley’s Stores', 'Corner Stores'], us: ['Lou’s Grocery', 'Marino’s Market', 'Corner Deli'], de: ['Kiosk Brandt', 'Laden Krüger', 'Feinkost Lange'] },
  cafe: { uk: ['Rosa’s Café', 'The Copper Kettle', 'Maria’s Café'], us: ['Sal’s Luncheonette', 'The Blue Cup', 'Dot’s Diner'], de: ['Café Winter', 'Café Linde', 'Bäckerei Vogel'] },
  pub: { uk: ['The Red Lion', 'The Railway Arms', 'The Ship'], us: ['Murphy’s', 'The Anchor Bar', 'Kowalski’s'], de: ['Zur Linde', 'Zum Anker', 'Eckkneipe Wolf'] },
  park: { uk: ['Victoria Gardens', 'The Rec', 'Coronation Park'], us: ['Lincoln Park', 'Veterans Park', 'Willow Park'], de: ['Volkspark', 'Stadtgarten', 'Lindenpark'] },
  library: { uk: ['The library'], us: ['The library'], de: ['The library'] },
  youth_club: { uk: ['St Mark’s Youth Club', 'The Arches', 'Mill Road Boys and Girls'], us: ['The Settlement House', 'Eastside Youth Center', 'Boys and Girls Hall'], de: ['Jugendhaus Mitte', 'Jugendklub am Park', 'Haus der Jugend'] },
  allotment: { uk: ['The allotments'], us: ['The community garden'], de: ['The Schrebergärten'] },
  pitch: { uk: ['The football pitch'], us: ['The ball field'], de: ['The football pitch'] },
  hospital: { uk: ['The General Hospital'], us: ['Mercy Hospital'], de: ['The hospital'] },
  police: { uk: ['The police station'], us: ['The precinct house'], de: ['The police station'] },
  station: { uk: ['The station'], us: ['The subway station'], de: ['The station'] },
  garage: { uk: ['Doyle’s Garage', 'Bridge Street Motors'], us: ['Gus’s Auto', 'Bridge Motors'], de: ['Autohaus Keller', 'Werkstatt Braun'] },
};

const WIDE: Partial<Record<PlaceKind, number>> = { school: 30, hospital: 34, station: 28, library: 20, police: 18, work: 26, garage: 20, youth_club: 18 };
const HEIGHT: Partial<Record<PlaceKind, number>> = { school: 9, hospital: 15, station: 8, library: 8, police: 9, work: 13, garage: 5, youth_club: 6, shop: 7, cafe: 7, pub: 8 };
const INDOORS: PlaceKind[] = ['home', 'work', 'school', 'shop', 'cafe', 'pub', 'library', 'youth_club', 'hospital', 'police', 'station', 'garage'];

const PAVEMENT = 3.2;
const PLANS = new Map<string, DistrictPlan>();

/** One district's streets. Built once and kept: it never changes. */
export function districtPlan(city: City, district: string): DistrictPlan {
  const key = `${city}:${district}`;
  const have = PLANS.get(key);
  if (have) return have;
  const region = regionOfCity(city);
  const roll = (what: string): number => chanceOf(`${key}:${what}`);
  const roadWidth = 8;
  const half = 150;

  // Five roads each way, never evenly spaced, so no two districts are the same grid.
  const lines = (axis: string): number[] => {
    const gaps = [0, 1, 2, 3].map((i) => 54 + roll(`${axis}${i}`) * 26);
    const total = gaps.reduce((a, b) => a + b, 0);
    const out = [-total / 2];
    for (const g of gaps) out.push(out.at(-1)! + g);
    return out;
  };
  const xs = lines('x');
  const zs = lines('z');
  const pool = byCity(city, { london: LONDON_DISTRICT_ROAD_NAMES[district], new_york: undefined, berlin: undefined }) ?? byRegion(region, ROAD_NAMES);
  const start = seedOf(`${key}:roads`) % pool.length;
  const width = xs[4]! - xs[0]! + roadWidth;
  const depth = zs[4]! - zs[0]! + roadWidth;
  const roads: Road[] = [
    ...zs.map((z, i): Road => ({ x: (xs[0]! + xs[4]!) / 2, z, length: width, along: 'x', name: pool[(start + i) % pool.length]! })),
    ...xs.map((x, i): Road => ({ x, z: (zs[0]! + zs[4]!) / 2, length: depth, along: 'z', name: pool[(start + 5 + i) % pool.length]! })),
  ];

  const blocks = [0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].map((j) => ({ i, j })));
  const order = [...blocks].sort((a, b) => roll(`b${a.i}${a.j}`) - roll(`b${b.i}${b.j}`));
  const greenKinds = ['park', 'pitch', 'allotment'] as const;
  const inner = (b: { i: number; j: number }) => {
    const pad = roadWidth / 2 + PAVEMENT;
    return { x0: xs[b.i]! + pad, x1: xs[b.i + 1]! - pad, z0: zs[b.j]! + pad, z1: zs[b.j + 1]! - pad };
  };

  const greens: DistrictPlan['greens'] = [];
  const places: CityPlace[] = [];
  const trees: Spot[] = [];
  const buildings: Building[] = [];
  const named = (kind: PlaceKind): string => { const list = byRegion(region, NAMES[kind]); return list[seedOf(`${key}:${kind}:name`) % list.length]!; };

  order.slice(0, 3).forEach((b, n) => {
    const kind = greenKinds[n]!;
    const r = inner(b);
    greens.push({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0, kind });
    places.push({ id: placeId(city, district, kind), kind, name: named(kind), district, door: { x: (r.x0 + r.x1) / 2, z: r.z1 + PAVEMENT / 2 } });
    for (let t = 0; t < (kind === 'park' ? 16 : 7); t++) {
      const edge = kind !== 'park';
      const u = roll(`t${n}${t}u`);
      const v = roll(`t${n}${t}v`);
      trees.push({ x: r.x0 + 3 + u * (r.x1 - r.x0 - 6), z: edge ? (t % 2 ? r.z0 + 2 : r.z1 - 3) : r.z0 + 3 + v * (r.z1 - r.z0 - 6) });
    }
  });

  // Two terraces to a block, back to back, each facing its own road. One place at most to a terrace, so they are spread out.
  const rows = order.slice(3).flatMap((b) => [{ ...b, side: 0 }, { ...b, side: 1 }]).sort((a, b) => roll(`r${a.i}${a.j}${a.side}`) - roll(`r${b.i}${b.j}${b.side}`));
  rows.forEach((row, n) => {
    const r = inner(row);
    const north = row.side === 0;
    const kind = INDOORS[n];
    const wide = kind ? (WIDE[kind] ?? 9) : 0;
    const deep = Math.min(13, (r.z1 - r.z0) / 2 - 2);
    const z = north ? r.z0 + deep / 2 : r.z1 - deep / 2;
    const doorZ = north ? r.z0 - PAVEMENT / 2 : r.z1 + PAVEMENT / 2;
    let x = r.x0;
    let k = 0;
    const placeAt = kind ? r.x0 + roll(`p${n}`) * Math.max(0, r.x1 - r.x0 - wide) : Infinity;
    let placed = false;
    const base = 6.5 + roll(`h${row.i}${row.j}${row.side}`) * 5;
    while (r.x1 - x > 4) {
      const here = kind && !placed && (x >= placeAt - 4 || r.x1 - x - 9 < wide);
      const w = here ? Math.min(wide, r.x1 - x) : Math.min(7 + roll(`w${n}:${k}`) * 5, r.x1 - x);
      const b: Building = { x: x + w / 2, z, w: w - 0.15, d: deep, h: here ? (HEIGHT[kind] ?? base) : base + (roll(`v${n}:${k}`) - 0.5) * 1.6, seed: seedOf(`${key}:${n}:${k}`) };
      if (here) {
        placed = true;
        b.placeId = placeId(city, district, kind);
        places.push({ id: b.placeId, kind, name: named(kind), district, door: { x: b.x, z: doorZ } });
      }
      buildings.push(b);
      x += w;
      k++;
    }
    if (n % 2 === 0) trees.push({ x: r.x0 + 2, z: doorZ }, { x: r.x1 - 2, z: doorZ });
  });

  const plan: DistrictPlan = { city, district, half, roadWidth, roads, buildings, greens, trees, places };
  PLANS.set(key, plan);
  return plan;
}

export const placeIn = (plan: DistrictPlan, kind: PlaceKind): CityPlace => plan.places.find((p) => p.kind === kind)!;
