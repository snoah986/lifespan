/**
 * Crews as living groups of people (docs/CRIME_REDESIGN.md §5): they form where a place has been bad for years, take
 * in the young, promote, quarrel with the crew next door, lose people to prison, better jobs and worse nights, move
 * when the rents do, and end. All names are invented; the ground is real.
 *
 * One pass a year over a dozen or so crews in the player's own city. Rolls come from a stream seeded by save, city and
 * year, so nothing here can shift a roll elsewhere in the life. A member the player has not met is a light record
 * (`StreetPerson`); meeting one makes an ordinary NPC of them.
 *
 * Pure. Reads and writes GameState.crimeWorld / GameState.streets.
 */
import type { AreaFigures, Crew, CrewMember, CrimeErasPack, TurfCellsPack } from '../contracts/crime';
import type { LoadedContent } from '../content/parse';
import { addYears, yearOfDay, yearsBetween, type Day } from '../engine/calendar';
import { multiply } from '../engine/money';
import { createRng, type RandomStream } from '../engine/rng';
import { createNpc, textContext, type Sim } from '../engine/sim';
import type { Npc } from '../engine/state';
import { givenName, surname } from '../data/names';
import { renderTemplate } from '../writing/render';
import { regionOfCountry, countryOfCity } from './countries';
import { areaNow } from './areas';
import type { City } from './historyTypes';
import type { StreetPerson, StreetState } from './streetState';

export type TurfCell = TurfCellsPack['cells'][number];
export type CrimeEra = CrimeErasPack['eras'][number];

/** Styles whose members are mostly young and mostly stop. */
const YOUNG = new Set<Crew['style']>(['gang', 'crew']);
export const isYoungStyle = (crew: Pick<Crew, 'style'>): boolean => YOUNG.has(crew.style);

export function cellsOf(content: Pick<LoadedContent, 'turfCells'>, city: City): TurfCell[] {
  return content.turfCells.find((p) => p.city === city)?.cells ?? [];
}
export function cellById(content: Pick<LoadedContent, 'turfCells'>, city: City, id: string): TurfCell | undefined {
  return cellsOf(content, city).find((c) => c.id === id);
}

/** The crime of a city in a year. After the last pack era the last one goes on. */
export function eraAt(content: Pick<LoadedContent, 'crimeEras'>, city: City, year: number): CrimeEra | undefined {
  const eras = content.crimeEras.find((p) => p.city === city)?.eras ?? [];
  return eras.find((e) => year >= e.from && year <= (e.to ?? 9999)) ?? eras.at(-1);
}

export function ladderOf(content: Pick<LoadedContent, 'crimeEras'>, crew: Pick<Crew, 'city' | 'ladderId'>): string[] {
  for (const e of content.crimeEras.find((p) => p.city === crew.city)?.eras ?? []) {
    const l = e.ladders.find((x) => x.id === crew.ladderId);
    if (l) return l.ranks;
  }
  return ['member', 'member', 'member'];
}
export function rankName(content: Pick<LoadedContent, 'crimeEras'>, crew: Pick<Crew, 'city' | 'ladderId'>, rank: number, sex?: string): string {
  const l = ladderOf(content, crew);
  const name = l[Math.max(0, Math.min(l.length - 1, rank))]!;
  return sex === 'female' ? name.replace(/brother/, 'sister') : name;
}

/** How likely a place is to hold a crew, in bp. Hardship and violence make it; money, and somewhere to go, unmake it. */
export function crewPressure(a: AreaFigures): number {
  return Math.round(a.deprivationBp * 0.45 + a.violenceBp * 0.45 + a.estateShareBp * 0.15 + a.drugMarket.demandBp * 0.2 - a.youthServicesBp * 0.15 - a.gentrificationBp * 0.12);
}
/** Above this for three years running, a crew can form. Below the second, one starts to lose its ground. */
export const FORM_AT = 3_750;
export const FADE_AT = 3_000;
/** Grown men's firms and families need a poor district with work passing through it, not a violent one. */
const OLD_STYLE_EASE = 800;
/** What it takes in an era: youth crews need real trouble, older kinds of organisation less of it. */
export const easeOf = (era: CrimeEra, city: City): number => (era.styles.some((s) => YOUNG.has(s)) ? 0 : OLD_STYLE_EASE) + CITY_EASE[city];
/** Modelled: crews form on less trouble in cities whose worst districts are calmer than London's or have changed hands. */
const CITY_EASE: Record<City, number> = { london: 0, new_york: 250, berlin: 500 };
const YEARS_TO_FORM = 3;

// ---------------------------------------------------------------------------------------------------------------------
// People

export interface StreetFace {
  id: string;
  firstName: string;
  surname: string;
  sex: 'female' | 'male';
  birthDay: Day;
  deathDay?: Day;
  /** Set when the player knows them as an ordinary person in their life. */
  npc?: Npc;
}

/** A member's name and age, whoever they are. */
export function faceOf(sim: Pick<Sim, 'state'>, id: string): StreetFace | undefined {
  const npc = sim.state.npcs[id];
  if (npc) return { id, firstName: npc.firstName, surname: npc.surname, sex: npc.sex, birthDay: npc.birthDay, deathDay: npc.deathDay, npc };
  const p = sim.state.streets?.people[id];
  return p ? { ...p } : undefined;
}

export const activeMembers = (crew: Crew): CrewMember[] => crew.members.filter((m) => m.status === 'active');
export function leaderOf(crew: Crew): CrewMember | undefined {
  return activeMembers(crew).reduce<CrewMember | undefined>((best, m) => (!best || m.rank > best.rank || (m.rank === best.rank && m.joinedDay < best.joinedDay) ? m : best), undefined);
}

function newPerson(sim: Sim, st: StreetState, rng: RandomStream, city: City, age: number, opts: { surname?: string; cousin?: boolean } = {}): StreetPerson {
  const region = regionOfCountry(countryOfCity(city));
  const sex = rng.chance(0.86) ? 'male' : 'female';
  const birthDay = addYears(sim.state.day, -age) - rng.int(0, 364);
  const last = opts.surname ?? surname(region, rng);
  const p: StreetPerson = { id: `sp${(st.nextId++).toString(36)}`, firstName: givenName(region, sex, yearOfDay(birthDay), rng, last), surname: last, sex, birthDay };
  for (let i = 0; i < 4 && p.firstName === last; i++) p.firstName = givenName(region, sex, yearOfDay(birthDay), rng, last);
  if (opts.cousin) p.cousin = true;
  st.people[p.id] = p;
  return p;
}

/** The player meets somebody from a crew: from now on they are a person in this life, with the same name and age. */
export function meetPerson(sim: Sim, id: string, opts: { relationship?: number; context?: Npc['context'] } = {}): Npc {
  const known = sim.state.npcs[id];
  if (known) return known;
  const st = sim.state.streets!;
  const p = st.people[id];
  if (!p) throw new Error(`Unknown street person ${id}`);
  if (p.npcId) return sim.state.npcs[p.npcId]!;
  const rng = createRng(`${sim.state.seed}:meet:${p.firstName}:${p.surname}:${p.birthDay}`, 'npc');
  const npc = createNpc(sim, rng, {
    birthDay: p.birthDay, sex: p.sex, surname: p.surname, bond: p.cousin ? 'family' : 'acquaintance', context: opts.context ?? (p.cousin ? 'family' : 'neighbourhood'),
    relationship: opts.relationship ?? (p.cousin ? 35 : 5), occupation: undefined,
  });
  npc.firstName = p.firstName;
  if (p.deathDay !== undefined) {
    npc.deathDay = p.deathDay;
    npc.tier = 'frozen';
  }
  p.npcId = npc.id;
  for (const crew of sim.state.crimeWorld?.crews ?? []) for (const m of crew.members) if (m.npcId === id) m.npcId = npc.id;
  return npc;
}

function killMember(sim: Sim, m: CrewMember, cause: string): void {
  m.status = 'dead';
  const npc = sim.state.npcs[m.npcId];
  if (npc && npc.deathDay === undefined) {
    npc.deathDay = sim.state.day;
    npc.deathCause = cause;
    npc.tier = 'frozen';
  }
  const p = sim.state.streets?.people[m.npcId];
  if (p) p.deathDay = sim.state.day;
}

// ---------------------------------------------------------------------------------------------------------------------
// Crews

export function crewById(sim: Pick<Sim, 'state'>, id: string | undefined): Crew | undefined {
  return id ? sim.state.crimeWorld?.crews.find((c) => c.id === id) : undefined;
}
export function liveCrews(sim: Pick<Sim, 'state'>, city: City = sim.state.city): Crew[] {
  return (sim.state.crimeWorld?.crews ?? []).filter((c) => c.city === city && c.foldedDay === undefined);
}
export function crewsIn(sim: Sim, district: string): Crew[] {
  const ids = new Set(cellsOf(sim.content, sim.state.city).filter((c) => c.district === district).map((c) => c.id));
  return liveCrews(sim).filter((c) => c.homeCellIds.some((id) => ids.has(id)));
}
export function crewsNear(sim: Sim, district: string): Crew[] {
  const cells = cellsOf(sim.content, sim.state.city);
  const near = new Set(cells.filter((c) => c.district === district).flatMap((c) => [c.id, ...c.neighbours]));
  return liveCrews(sim).filter((c) => c.homeCellIds.some((id) => near.has(id)));
}
/** Where a crew lives, in words: "N17 Tottenham and N22 Wood Green". */
export function groundOf(sim: Pick<Sim, 'content'>, crew: Crew): string {
  const names = crew.homeCellIds.map((id) => cellById(sim.content, crew.city, id)?.label ?? id);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? 'nowhere any more';
}

/** A crew's name says what kind of crew it is: firms and families go by a surname, the young by a place. */
const NAMED_LIKE: Partial<Record<Crew['style'], RegExp>> = { firm: /firm$|brothers$/, family: /family$/, clan: /house$/ };
/** "the Tallow House lot" and "the Tallow House boys" would be the same people. */
const nameCore = (name: string) => name.replace(/^the /, '').replace(/ (lot|boys|gang|bunch|crew|firm|brothers|family|house|set|side|bande|ring)$/i, '');

function crewName(sim: Sim, rng: RandomStream, era: CrimeEra, style: Crew['style'], city: City): string {
  const used = new Set((sim.state.crimeWorld?.crews ?? []).map((c) => nameCore(c.name)));
  const like = NAMED_LIKE[style];
  let fits = '';
  for (let i = 0; i < 60; i++) {
    const name = renderTemplate(`{{@${era.crewNameRule}}}`, { ...textContext(sim), rng, memory: undefined }).text;
    if (like ? !like.test(name) : Object.values(NAMED_LIKE).some((r) => r.test(name))) continue;
    if (!used.has(nameCore(name))) return name;
    fits = name;
  }
  // Every name of the era has been used once: somebody revives one.
  const names = new Set((sim.state.crimeWorld?.crews ?? []).map((c) => c.name));
  const plain = (fits || `the ${surname(regionOfCountry(countryOfCity(city)), rng)} ${style}`).replace(/^the /, '');
  for (const word of ['new', 'other', 'last', 'little', 'far']) if (!names.has(`the ${word} ${plain}`)) return `the ${word} ${plain}`;
  return `the ${surname(regionOfCountry(countryOfCity(city)), rng)} ${style}`;
}

function memberAge(rng: RandomStream, style: Crew['style'], rank: number): number {
  return YOUNG.has(style) ? rng.int(14, 17) + rank * rng.int(2, 3) : rng.int(20, 28) + rank * rng.int(6, 10);
}

/** Start a crew on a cell. `ageYears` backdates it, for a city that had crews before the player was looking. */
export function formCrew(sim: Sim, rng: RandomStream, city: City, cellId: string, era: CrimeEra, opts: { ageYears?: number; members?: CrewMember[]; style?: Crew['style'] } = {}): Crew {
  const s = sim.state;
  const st = s.streets!;
  const world = s.crimeWorld!;
  const ladder = opts.style ? era.ladders.find((l) => l.style === opts.style) ?? era.ladders[0]! : rng.weighted(era.ladders.map((l, i) => ({ item: l, weight: i === 0 ? 3 : 1 })));
  const formedDay = addYears(s.day, -(opts.ageYears ?? 0));
  const crew: Crew = {
    id: `crew${(st.nextId++).toString(36)}`, name: crewName(sim, rng, era, ladder.style, city), city, style: ladder.style, ladderId: ladder.id,
    homeCellIds: [cellId], members: opts.members ?? [], alliances: [], beefs: [], reputation: 25 + rng.int(0, 20) + Math.min(20, (opts.ageYears ?? 0) * 2),
    money: multiply(sim.economy.averageWeeklyEarnings(countryOfCity(city), s.day), 20 + rng.int(0, 60)), formedDay,
  };
  if (!opts.members) {
    // The ones people could name: one at the top, one or two beneath, the rest starting out.
    for (const rank of [ladder.ranks.length - 1, 2, 1, ...(rng.chance(0.6) ? [1] : []), 0, ...(rng.chance(0.5) ? [0] : [])]) {
      const p = newPerson(sim, st, rng, city, memberAge(rng, crew.style, rank));
      crew.members.push({ npcId: p.id, rank: Math.min(rank, ladder.ranks.length - 1), joinedDay: Math.max(formedDay, s.day - (rank * 2 + 1) * 365), status: 'active' });
    }
  }
  world.crews.push(crew);
  const cell = world.cells.find((c) => c.cellId === cellId);
  if (cell) cell.ownerCrewId = crew.id;
  return crew;
}

function news(sim: Sim, st: StreetState, crew: Crew, weight: 1 | 2 | 3, text: string): void {
  const district = cellById(sim.content, crew.city, crew.homeCellIds[0] ?? '')?.district ?? '';
  st.news.push({ day: sim.state.day, text, district, crewId: crew.id, weight });
  if (st.news.length > 60) st.news.splice(0, st.news.length - 60);
}

/** Set out a city's cells and, the first time, the crews that were already there. */
export function seedCity(sim: Sim, city: City, year: number): void {
  const world = sim.state.crimeWorld!;
  const st = sim.state.streets!;
  const cells = cellsOf(sim.content, city);
  const known = new Set(world.cells.map((c) => c.cellId));
  for (const c of cells) if (!known.has(c.id)) world.cells.push({ cellId: c.id, contested: false, heat: 0 });
  const era = eraAt(sim.content, city, year);
  if (!era || world.crews.some((c) => c.city === city)) return;
  const rng = createRng(`${sim.state.seed}:crews:${city}:seed`, 'world');
  for (const c of cells) {
    const area = areaNow(sim, c.district, city);
    if (!area) continue;
    const over = crewPressure(area) + easeOf(era, city) - FORM_AT;
    if (over > 0) {
      st.pressureYears[c.id] = YEARS_TO_FORM;
      if (rng.chance(Math.min(0.75, 0.3 + over / 4_000))) formCrew(sim, rng, city, c.id, era, { ageYears: rng.int(1, 9) });
    }
  }
}

export const beefWith = (crew: Crew, otherId: string) => crew.beefs.find((b) => b.crewId === otherId);

/** Raise (or start) a quarrel between two crews, on both sides. */
export function stirBeef(sim: Sim, a: Crew, b: Crew, heat: number, incidentId?: string): void {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    let beef = beefWith(x, y.id);
    if (!beef) x.beefs.push((beef = { crewId: y.id, sinceDay: sim.state.day, heat: 0, incidentIds: [] }));
    beef.heat = Math.min(100, beef.heat + heat);
    if (incidentId) beef.incidentIds.push(incidentId);
    x.alliances = x.alliances.filter((id) => id !== y.id);
  }
}

function setBeefHeat(a: Crew, b: Crew, heat: number): void {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const beef = beefWith(x, y.id);
    if (!beef) continue;
    beef.heat = Math.max(0, Math.min(100, Math.round(heat)));
    if (beef.heat <= 4) x.beefs = x.beefs.filter((k) => k !== beef);
  }
}

/** Two crews with ground that touches. */
export function adjacent(sim: Pick<Sim, 'content'>, a: Crew, b: Crew): boolean {
  const near = new Set(a.homeCellIds.flatMap((id) => cellById(sim.content, a.city, id)?.neighbours ?? []));
  return b.homeCellIds.some((id) => near.has(id) || a.homeCellIds.includes(id));
}

function fold(sim: Sim, st: StreetState, crew: Crew, text: string): void {
  crew.foldedDay = sim.state.day;
  news(sim, st, crew, 2, text);
  for (const cell of sim.state.crimeWorld!.cells) if (cell.ownerCrewId === crew.id) {
    cell.ownerCrewId = undefined;
    cell.contested = false;
  }
  for (const other of sim.state.crimeWorld!.crews) {
    other.beefs = other.beefs.filter((b) => b.crewId !== crew.id);
    other.alliances = other.alliances.filter((id) => id !== crew.id);
  }
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Crew names written as a plural group: "the Pettifer firm" / "Tallow Yard" both take "they". */
export const crewTitle = (crew: Pick<Crew, 'name'>): string => cap(crew.name);

/** One year in the life of a city's crews. The player's crew is one of them; `keepId` protects it from quiet accidents. */
export function tickCrews(sim: Sim, city: City, year: number, keepId?: string): void {
  const s = sim.state;
  const world = s.crimeWorld!;
  const st = s.streets!;
  const era = eraAt(sim.content, city, year);
  if (!era) return;
  const rng = createRng(`${s.seed}:crews:${city}:${year}`, 'world');
  const cells = cellsOf(sim.content, city);
  const cellState = new Map(world.cells.map((c) => [c.cellId, c]));
  const pressure = new Map<string, number>();
  const area = new Map<string, AreaFigures>();
  for (const c of cells) {
    const a = areaNow(sim, c.district, city);
    if (!a) continue;
    area.set(c.id, a);
    const p = crewPressure(a) + easeOf(era, city);
    pressure.set(c.id, p);
    st.pressureYears[c.id] = p >= FORM_AT ? Math.min(20, (st.pressureYears[c.id] ?? 0) + 1) : 0;
  }
  const weekly = sim.economy.averageWeeklyEarnings(countryOfCity(city), s.day);
  const knives = era.knifeCarryBp / 10_000;

  for (const crew of liveCrews(sim, city)) {
    const young = YOUNG.has(crew.style);
    const home = area.get(crew.homeCellIds[0] ?? '');
    const top = ladderOf(sim.content, crew).length - 1;
    const hottest = Math.max(0, ...crew.beefs.map((b) => b.heat));

    // The people. Prison, a job, a baby, a funeral; and time, which gets most of them out.
    for (const m of crew.members) {
      const face = faceOf(sim, m.npcId);
      if (!face) continue;
      if (face.deathDay !== undefined && m.status !== 'dead') m.status = 'dead';
      if (m.status === 'jailed' && rng.chance(0.45)) m.status = rng.chance(young ? 0.55 : 0.75) ? 'active' : 'left';
      if (m.status !== 'active') continue;
      const age = yearsBetween(face.birthDay, s.day);
      const name = `${face.firstName} ${face.surname}`;
      if (rng.chance((young ? 0.004 : 0.003) + (hottest > 60 ? 0.012 + knives * 0.05 : 0) + (age > 60 ? (age - 60) * 0.004 : 0))) {
        const violent = hottest > 60 && age < 60;
        killMember(sim, m, violent ? 'after an attack in the street' : 'suddenly');
        news(sim, st, crew, 3, violent ? `${name}, ${age}, was killed. Flowers on the railings, and a mother on the local news.` : `${name}, who ran with ${crew.name}, has died.`);
        for (const b of violent ? crew.beefs : []) { const o = crewById(sim, b.crewId); if (o) stirBeef(sim, crew, o, 12); }
        continue;
      }
      if (rng.chance(((home?.policingBp ?? 5_000) / 10_000) * (young ? 0.11 : 0.07) * (hottest > 50 ? 1.4 : 1))) {
        m.status = 'jailed';
        if (m.rank >= 2) news(sim, st, crew, 2, `${name} of ${crew.name} was sent down.`);
        continue;
      }
      const restless = young ? (age >= 26 ? 0.35 : age >= 21 ? 0.12 : 0.05) : age >= 66 ? 0.4 : 0.03;
      if (rng.chance(m.rank === top ? restless * 0.5 : restless)) m.status = 'left';
    }

    // Somebody steps up, and somebody younger steps in.
    let act = activeMembers(crew);
    for (let rank = top; rank > 0; rank--) {
      if (act.some((m) => m.rank === rank)) continue;
      const next = act.filter((m) => m.rank < rank).sort((a, b) => b.rank - a.rank || a.joinedDay - b.joinedDay)[0];
      if (next && s.day - next.joinedDay > 300) next.rank = rank === top ? top : next.rank + 1;
    }
    const p = pressure.get(crew.homeCellIds[0] ?? '') ?? 0;
    // A kind of outfit whose day has gone takes nobody new on, and its people retire or go legitimate.
    const dated = !era.styles.includes(crew.style);
    const fading = !dated && !young && crew.style !== era.styles[0] && yearsBetween(crew.formedDay, s.day) > 20;
    if ((dated || fading) && crew.id !== keepId && rng.chance(dated ? 0.14 : 0.07)) {
      fold(sim, st, crew, `${crewTitle(crew)} have retired to a bungalow each. ${yearOfDay(crew.formedDay) < year - 25 ? 'It was another time.' : 'Nobody saw them off; the work went elsewhere.'}`);
      continue;
    }
    const want = dated ? 0 : p >= FORM_AT ? 5 : p >= FADE_AT ? 4 : 2;
    for (let i = act.length; i < want; i++) {
      if (!rng.chance(young ? 0.6 : 0.35)) continue;
      const recruit = newPerson(sim, st, rng, city, memberAge(rng, crew.style, 0));
      crew.members.push({ npcId: recruit.id, rank: 0, joinedDay: s.day, status: 'active' });
    }
    act = activeMembers(crew);

    crew.reputation = Math.max(0, Math.min(100, Math.round(crew.reputation + (act.length - 4) * 2 + rng.int(-5, 5) + crew.homeCellIds.length - (crew.reputation - 40) * 0.12)));
    crew.money = multiply(weekly, Math.max(2, 8 * act.length + crew.reputation * 0.8 + rng.int(0, 20)));

    // The ground. Rents rise, estates come down, and the trade moves to where it still can.
    for (const id of [...crew.homeCellIds]) {
      if ((pressure.get(id) ?? 0) >= FADE_AT || !rng.chance(0.22)) continue;
      const cell = cellById(sim.content, city, id)!;
      const to = cell.neighbours.map((n) => ({ n, p: pressure.get(n) ?? 0 })).filter((x) => x.p >= FORM_AT && !cellState.get(x.n)?.ownerCrewId).sort((x, y) => y.p - x.p)[0];
      const st0 = cellState.get(id);
      if (crew.homeCellIds.length > 1 || to) {
        crew.homeCellIds = crew.homeCellIds.filter((c) => c !== id);
        if (st0) st0.ownerCrewId = undefined;
        if (to && !crew.homeCellIds.length) {
          crew.homeCellIds = [to.n];
          const dest = cellState.get(to.n);
          if (dest) dest.ownerCrewId = crew.id;
          news(sim, st, crew, 2, `${crewTitle(crew)} have been priced off ${cell.label} and turned up in ${cellById(sim.content, city, to.n)?.label}.`);
        }
      } else if (crew.id !== keepId) {
        fold(sim, st, crew, `Nobody talks about ${crew.name} any more. The corner in ${cell.label} ${year >= 2005 ? 'sells flat whites' : 'has gone quiet'}.`);
        break;
      }
    }
    if (crew.foldedDay !== undefined) continue;
    // Nobody stays nineteen: a young crew that has been going a long time grows out of itself.
    if (young && crew.id !== keepId && yearsBetween(crew.formedDay, s.day) > 12 && rng.chance(0.1)) {
      fold(sim, st, crew, `${crewTitle(crew)} have grown up or gone quiet. The little ones have a name of their own now.`);
      continue;
    }
    if (act.length <= 1 && crew.id !== keepId) {
      fold(sim, st, crew, `${crewTitle(crew)} are finished: the ones who are not inside have gone home.`);
      continue;
    }
    if (crew.reputation > 52 && rng.chance(0.12)) {
      const open = crew.homeCellIds.flatMap((id) => cellById(sim.content, city, id)?.neighbours ?? []).filter((n) => (pressure.get(n) ?? 0) >= FORM_AT - 300 && !cellState.get(n)?.ownerCrewId);
      if (open.length && crew.homeCellIds.length < 3) {
        const n = rng.pick(open);
        crew.homeCellIds.push(n);
        cellState.get(n)!.ownerCrewId = crew.id;
        news(sim, st, crew, 2, `${crewTitle(crew)} have spread into ${cellById(sim.content, city, n)?.label}.`);
      }
    }
    // A split: the second name takes the young ones and a corner, and nobody forgives it.
    if (young && act.length >= 5 && crew.homeCellIds.length > 1 && crew.id !== keepId && rng.chance(0.12)) {
      const go = act.filter((m) => m.rank < top).slice(0, 3);
      if (go.length >= 2) {
        const at = crew.homeCellIds.pop()!;
        crew.members = crew.members.filter((m) => !go.includes(m));
        const next = formCrew(sim, rng, city, at, era, { members: go.map((m, i) => ({ ...m, rank: i === 0 ? top : m.rank, joinedDay: s.day })), style: era.styles.includes(crew.style) ? crew.style : undefined });
        stirBeef(sim, crew, next, 55);
        news(sim, st, next, 2, `${crewTitle(crew)} have split. The younger half call themselves ${next.name} now.`);
      }
    }
  }

  // The crew next door.
  const live = liveCrews(sim, city);
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i]!;
    const b = live[j]!;
    if (!adjacent(sim, a, b)) continue;
    const beef = beefWith(a, b.id);
    if (!beef) {
      if (a.alliances.includes(b.id)) { if (rng.chance(0.08)) { a.alliances = a.alliances.filter((x) => x !== b.id); b.alliances = b.alliances.filter((x) => x !== a.id); } }
      else if (a.beefs.length < 3 && b.beefs.length < 3 && rng.chance(0.03 + knives * 0.16)) stirBeef(sim, a, b, 25 + rng.int(0, 25));
      else if (rng.chance(0.04)) { a.alliances.push(b.id); b.alliances.push(a.id); }
    } else if (rng.chance(0.25)) {
      stirBeef(sim, a, b, 20 + rng.int(0, 15));
      if (beef.heat > 65) news(sim, st, a, 2, `Trouble again between ${a.name} and ${b.name}.`);
    } else setBeefHeat(a, b, beef.heat - 16 - rng.int(0, 10));
  }

  // New ones, where it has been bad for long enough and nobody holds the ground.
  for (const c of cells) {
    if ((st.pressureYears[c.id] ?? 0) < YEARS_TO_FORM || cellState.get(c.id)?.ownerCrewId) continue;
    const over = (pressure.get(c.id) ?? 0) - FORM_AT;
    if (!rng.chance(Math.min(0.25, 0.08 + over / 12_000))) continue;
    const crew = formCrew(sim, rng, city, c.id, era);
    news(sim, st, crew, 1, `There is a new name on the walls in ${c.label}: ${crew.name}.`);
  }
  refreshCells(sim, city);
}

/** Who holds each cell, whether it is being fought over, and how closely it is watched. */
export function refreshCells(sim: Sim, city: City): void {
  const world = sim.state.crimeWorld!;
  const live = liveCrews(sim, city);
  for (const cell of world.cells) {
    const def = cellById(sim.content, city, cell.cellId);
    if (!def) continue;
    const owner = live.find((c) => c.homeCellIds.includes(cell.cellId));
    cell.ownerCrewId = owner?.id;
    const beef = owner ? Math.max(0, ...owner.beefs.map((b) => b.heat)) : 0;
    cell.contested = beef > 50;
    const a = areaNow(sim, def.district, city);
    const target = a ? a.violenceBp / 180 + (owner ? 10 : 0) + beef * 0.25 : 0;
    cell.heat = Math.max(0, Math.min(100, Math.round(target)));
  }
}
