/**
 * Map mode, as data (docs/UI_DESIGN.md): the life's city as districts, each with the readings a life cares about.
 * Pure: positions are real approximate centres of the game's neighbourhoods, projected to the unit square; layer values
 * come from the simulation's own neighbourhood profiles, rents and the life's people and holdings. No DOM.
 *
 * This is a life sim's map, not a strategy map: it answers "where could I live, where are my people, where is my
 * business, where is it dangerous, what is near".
 */
import { rentText } from '../../systems/homeMarket';
import { household } from '../../systems/homeState';
import type { Game } from '../../engine/game';
import type { Money } from '../../engine/money';

import { yearOfDay } from '../../engine/calendar';
import { ageOf, isAlive } from '../../engine/sim';
import type { City } from '../../world/historyTypes';
import { neighbourhoodProfile } from '../../world/neighbourhoods';
import { areaNow } from '../../world/areas';
import type { SocialClass } from '../../data/london';
import { rentFor } from '../../systems/housing';
import { fnv } from '../../render/portrait';
import { neighbourhoodsOf } from '../../world/countries';
import { COORDS } from '../../world/places';
import { districtStreets } from './streetLayer';

/** Rivers as [lat, lon] polylines, drawn over the districts. */
export const RIVERS: Record<City, [number, number][][]> = {
  london: [[
    [51.461, -0.31], [51.478, -0.27], [51.49, -0.232], [51.468, -0.215], [51.481, -0.18], [51.483, -0.16], [51.487, -0.125], [51.5, -0.121],
    [51.508, -0.113], [51.508, -0.09], [51.505, -0.075], [51.505, -0.05], [51.508, -0.033], [51.498, -0.03], [51.486, -0.02], [51.486, -0.004],
    [51.502, 0.0], [51.505, 0.008], [51.497, 0.015], [51.492, 0.035], [51.5, 0.065],
  ]],
  new_york: [
    [[40.69, -74.03], [40.71, -74.02], [40.75, -74.01], [40.78, -73.99], [40.82, -73.963], [40.87, -73.93], [40.91, -73.917]],
    [[40.695, -74.0], [40.708, -73.978], [40.735, -73.972], [40.75, -73.962], [40.77, -73.943], [40.79, -73.93], [40.806, -73.933], [40.83, -73.932], [40.87, -73.913]],
    [[40.70, -74.03], [40.67, -74.025], [40.64, -74.04], [40.61, -74.05]],
  ],
  // The Spree, joined through landmarks on its banks (Wikipedia coordinates): Spandau Citadel, Charlottenburg Palace,
  // Bellevue Palace, Moltke Bridge, Reichstag, Mühlendamm, Jannowitz Bridge, Oberbaum Bridge, Treptower Park.
  berlin: [[
    [52.5414, 13.2122], [52.5209, 13.2957], [52.5175, 13.3533], [52.5219, 13.3686], [52.5186, 13.3761], [52.5153, 13.4069],
    [52.5145, 13.4177], [52.5019, 13.4456], [52.4883, 13.4697],
  ]],
};

export type LayerId = 'live' | 'people' | 'business' | 'danger' | 'services';

export const LAYERS: { id: LayerId; label: string; hint: string }[] = [
  { id: 'live', label: 'Where to live', hint: 'Rent for a place like yours, and what the street is like. Pick one to move.' },
  { id: 'people', label: 'Your people', hint: 'Where the people in your life are usually to be found.' },
  { id: 'business', label: 'Business & property', hint: 'What you own and run, and where.' },
  { id: 'danger', label: 'Turf & heat', hint: 'How rough each district is, which crew holds which streets, and where that is being argued about.' },
  { id: 'services', label: 'Getting about', hint: 'Transport links and the work within reach.' },
];

export interface District {
  name: string;
  cls: SocialClass;
  /** 0–1 across the map. */
  x: number;
  y: number;
  /** Where the name is written: on the district, or nudged up or down so names do not sit on each other. */
  labelY: number;
  rent: Money;
  rentText: string;
  /** 0–1 per layer, for colour. */
  values: Record<LayerId, number>;
  words: { label: string; value: string }[];
  home: boolean;
  people: string[];
  holdings: { kind: 'company' | 'property'; id: string; label: string }[];
  /** The player's crew holds streets here. */
  turf: boolean;
  /** Who holds streets here, short enough for a pin. */
  crewPin?: string;
  streetLines: string[];
  seat: boolean;
}

export interface CityMap {
  city: City;
  /** Width over height of the projected area. */
  aspect: number;
  districts: District[];
  rivers: { x: number; y: number }[][];
  project: (lat: number, lon: number) => { x: number; y: number };
}

export function classAreaLabel(cls: SocialClass): string {
  return cls === 'working' ? 'Working-class area' : cls === 'middle' ? 'Middle-class area' : 'Upper-class area';
}

function word(bp: number, words: [string, string, string, string]): string {
  return bp >= 1500 ? words[3] : bp >= 600 ? words[2] : bp >= 0 ? words[1] : words[0];
}

export function cityMap(game: Game): CityMap {
  const s = game.state;
  const city = s.city;
  const coords = COORDS[city];
  const lists = neighbourhoodsOf(city, yearOfDay(s.day));
  const names = (Object.keys(lists) as SocialClass[]).flatMap((cls) => lists[cls].map((name) => ({ name, cls }))).filter((d) => coords[d.name]);
  const lats = names.map((d) => coords[d.name]![0]);
  const lons = names.map((d) => coords[d.name]![1]);
  const pad = 0.12;
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const minX = Math.min(...lons) * kx;
  const maxX = Math.max(...lons) * kx;
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const w = (maxX - minX) * (1 + 2 * pad);
  const h = (maxY - minY) * (1 + 2 * pad);
  const aspect = w / h;
  const project = (lat: number, lon: number) => ({
    x: (lon * kx - minX + (maxX - minX) * pad) / w,
    y: 1 - (lat - minY + (maxY - minY) * pad) / h,
  });

  const year = yearOfDay(s.day);
  const home = s.player.neighbourhood;
  const rents = names.map((d) => rentFor(game.sim, d.name));
  const rentUnits = rents.map((r) => Number(r.units));
  const rentMin = Math.min(...rentUnits);
  const rentMax = Math.max(...rentUnits);

  // Where people are usually found: family and partners at home; others near home, or near work for colleagues.
  const nearHome = [...names].sort((a, b) => dist(coords[a.name]!, coords[home] ?? coords[a.name]!) - dist(coords[b.name]!, coords[home] ?? coords[b.name]!));
  const people: Record<string, string[]> = {};
  const born = s.player.birthplace;
  const shared = new Set(household(s).map((h) => h.npc.id));
  for (const n of Object.values(s.npcs)) {
    if (!isAlive(n) || (!n.relation && n.bond === 'acquaintance' && n.context !== 'work')) continue;
    // An address the game knows comes first: who you live with, a grown child's flat, the house you were born in.
    const known = shared.has(n.id) ? home : n.livesIn ?? (n.relation === 'mother' || n.relation === 'father' ? born?.city === s.city ? born.area : undefined : undefined);
    if (known && coords[known]) {
      (people[known] ??= []).push(n.id);
      continue;
    }
    // Family left behind in another country is not on this map.
    if (born && born.city !== s.city && n.relation && n.relation !== 'child' && n.relation !== 'grandchild') continue;
    const atHome = n.relation === 'mother' || n.relation === 'father' || n.bond === 'spouse' || (n.relation === 'sibling' && game.age < 20) || (n.relation === 'child' && ageOf(n, s.day) < 18);
    const pool = atHome ? [nearHome[0]!] : n.context === 'work' ? names : nearHome.slice(0, 8);
    const where = pool[fnv(n.id) % pool.length]!.name;
    (people[where] ??= []).push(n.id);
  }

  // Holdings: companies and properties sit where a business of that kind would.
  const holdings: Record<string, District['holdings']> = {};
  for (const c of s.business?.companies ?? []) {
    if (c.status === 'exited') continue;
    const pool = names.filter((d) => (c.sector === 'finance' || c.sector === 'media' ? d.cls !== 'working' : true));
    const where = pool[fnv(c.id) % pool.length]!.name;
    (holdings[where] ??= []).push({ kind: 'company', id: c.id, label: c.name });
  }
  for (const p of s.property?.owned ?? []) {
    const let_ = s.home?.lets[p.id]?.dwelling;
    if (let_ && let_.city !== city) continue;
    const where = let_ && names.some((d) => d.name === let_.area) ? let_.area : nearHome.slice(0, 10)[fnv(p.id) % Math.min(10, nearHome.length)]!.name;
    (holdings[where] ??= []).push({ kind: 'property', id: p.id, label: let_ ? let_.address : p.kind === 'hmo' ? 'Shared house' : p.kind === 'commercial' ? 'Commercial unit' : p.kind === 'flat' ? 'Flat' : 'House' });
  }

  // Turf: the crews and streets the simulation keeps (world/crews.ts), district by district.
  const cityEconomy = s.worldEconomy?.cities.find((entry) => entry.city === city);
  const profiles = names.map((d) => neighbourhoodProfile(city, d.name, year, s.activeLaws, cityEconomy, areaNow(game.sim, d.name)));
  const streets = new Map(names.map((d) => [d.name, districtStreets(game.sim, d.name)]));
  const seatName = s.politics?.campaign?.district;
  const heat = s.player.paths.crime.heat / 100;

  const districts: District[] = names.map((d, i) => {
    const pr = profiles[i]!;
    const [lat, lon] = coords[d.name]!;
    const pos = project(lat, lon);
    const rentRel = rentMax === rentMin ? 0.5 : (rentUnits[i]! - rentMin) / (rentMax - rentMin);
    const crime = Math.max(0, Math.min(1, (pr.crimeExposureBp + 400) / 2200));
    return {
      name: d.name,
      cls: d.cls,
      x: pos.x,
      y: pos.y,
      labelY: pos.y,
      rent: rents[i]!,
      rentText: rentText(rents[i]!, city, s.day),
      values: {
        live: rentRel,
        people: Math.min(1, (people[d.name]?.length ?? 0) / 4),
        business: Math.min(1, (holdings[d.name]?.length ?? 0) / 2),
        danger: Math.min(1, crime * 0.75 + (streets.get(d.name)!.held ? 0.12 : 0) + (streets.get(d.name)!.contested ? 0.15 : 0) + (d.name === home ? heat * 0.3 : 0)),
        services: Math.max(0, Math.min(1, (pr.transitBp + pr.opportunityBp + 600) / 4000)),
      },
      words: [
        { label: 'Rent', value: `${rentText(rents[i]!, city, s.day)} for a room` },
        { label: 'Transport', value: word(pr.transitBp, ['poor', 'patchy', 'good', 'excellent']) },
        { label: 'Work within reach', value: word(pr.opportunityBp, ['scarce', 'some', 'plenty', 'a great deal']) },
        { label: 'Streets', value: word(pr.crimeExposureBp, ['quiet', 'mostly quiet', 'rough in places', 'rough']) },
        ...(streets.get(d.name)!.words ? [{ label: 'Who holds them', value: streets.get(d.name)!.words! }] : []),
        { label: 'Housing', value: word(pr.housingAccessBp, ['closed to many', 'hard to get', 'open', 'open']) },
      ],
      home: d.name === home,
      people: people[d.name] ?? [],
      holdings: holdings[d.name] ?? [],
      turf: streets.get(d.name)!.yours,
      ...(streets.get(d.name)!.pin ? { crewPin: streets.get(d.name)!.pin } : {}),
      streetLines: streets.get(d.name)!.lines,
      seat: Boolean(seatName && seatName.includes(d.name)),
    };
  });

  spreadLabels(districts, aspect);
  return {
    city,
    aspect,
    districts,
    rivers: RIVERS[city].map((r) => r.map(([lat, lon]) => project(lat, lon))),
    project,
  };
}

function dist(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], (a[1] - b[1]) * 0.62);
}

/** Push names apart, up and down, until none overlap. Sizes are shares of a map about 620 pixels wide. */
export function spreadLabels(ds: Pick<District, 'name' | 'x' | 'y' | 'labelY' | 'home'>[], aspect: number): void {
  const width = (d: (typeof ds)[number]) => (d.name.length * 6.8 + 18 + (d.home ? 14 : 0)) / 620;
  const height = (25 / 620) * aspect;
  for (let round = 0; round < 60; round++) {
    let moved = false;
    for (let i = 0; i < ds.length; i++) {
      for (let j = i + 1; j < ds.length; j++) {
        const [a, b] = [ds[i]!, ds[j]!];
        if (Math.abs(a.x - b.x) >= (width(a) + width(b)) / 2) continue;
        const over = height - Math.abs(a.labelY - b.labelY);
        if (over <= 0.0005) continue;
        const [up, down] = a.labelY < b.labelY || (a.labelY === b.labelY && a.y <= b.y) ? [a, b] : [b, a];
        up.labelY = Math.max(height / 2, up.labelY - over / 2);
        down.labelY = Math.min(1 - height / 2, down.labelY + over / 2);
        moved = true;
      }
    }
    if (!moved) return;
  }
}

/**
 * Which district owns each cell of a w×h grid (nearest centre), or -1 for open country beyond the districts' reach.
 * The painter turns this into province shapes with borders.
 */
export function districtGrid(map: CityMap, w: number, h: number, reach = 0.11): Int16Array {
  const out = new Int16Array(w * h);
  const ds = map.districts;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x / (w - 1);
      const py = y / (h - 1);
      let best = -1;
      let bd = Infinity;
      for (let i = 0; i < ds.length; i++) {
        const dx = (px - ds[i]!.x) * map.aspect;
        const dy = py - ds[i]!.y;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      out[y * w + x] = Math.sqrt(bd) <= reach * map.aspect ? best : -1;
    }
  }
  return out;
}
