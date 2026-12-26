/**
 * What a family hands down. Everybody in it carries genes from the two people they were born to: single genes by
 * Mendel's rules, the rest as a leaning that is half one parent and half the other. The genes, the year and how a person
 * lives decide what they fall ill with, and what they are ill with decides what they die of.
 *
 * Rolls come from streams keyed by the family and the person, so none of this can shift another system's roll, and an
 * older save works out the same family every time it is asked. Nothing here is ever shown as a number.
 */
import { yearOfDay, type Day } from '../engine/calendar';
import { createRng, type RandomStream } from '../engine/rng';
import { ageOf, clamp, fullName, personSeed, type Sim } from '../engine/sim';
import type { GameState, Npc, Person, Sex } from '../engine/state';
import { givenName } from '../data/names';
import { baseAnnualMortality, causesAt, type CauseWeight } from '../systems/mortality';
import { byRegion } from '../world/countries';

export const ILLS = ['heart', 'pressure', 'diabetes', 'breast', 'ovary', 'bowel', 'dementia', 'depression', 'glaucoma', 'huntington', 'cystic'] as const;
export type Ill = (typeof ILLS)[number];
/** Leanings: many small genes, none of them anything alone. */
const POLY = ['heart', 'pressure', 'diabetes', 'breast', 'bowel', 'dementia', 'depression', 'glaucoma'] as const;
type Poly = (typeof POLY)[number];
/**
 * Single genes, by how common the altered copy is. Huntington's, BRCA and Lynch are met here a little more often than
 * in life, so that a player of many lives meets them at all. Sickle cell is left out: who carries it depends on where
 * a family comes from, and the game does not record that, nor should it guess from a surname.
 */
const FREQ = { hd: 1 / 600, cf: 1 / 50, brca: 1 / 400, lynch: 1 / 500, fh: 1 / 500, cb: 0.08 } as const;
export type Locus = keyof typeof FREQ;
const LOCI = Object.keys(FREQ) as Locus[];

/** Copies of each altered gene (0–2; a man has one X, so 0–1 for colour blindness), and the leanings around 0. */
export interface Genes { poly: Record<Poly, number>; one: Partial<Record<Locus, number>> }
export interface Illness {
  since: Day;
  /** When the person themselves was told. Relatives know from the start; the player finds out. */
  known?: Day;
  /** They have not said so to the family. */
  hush?: boolean;
  treated?: Day;
  /** Found before it could be felt. */
  early?: boolean;
}
export interface KinRecord {
  /** Names a person in rolls, fixed when the record is made, since people change their names. */
  key: string;
  /** By birth. */
  parents: string[];
  /** Who brought them up, where that is not the same people. */
  raisedBy?: string[];
  g: Genes;
  ill: Partial<Record<Ill, Illness>>;
  /** The age up to which their health has been worked out. */
  upTo: number;
  /** Somebody who is nobody's page in the save: a grandparent dead before you, or the parent you were last life. */
  self?: Pick<Person, 'firstName' | 'sex' | 'birthDay' | 'deathDay' | 'deathCause'>;
  /** Told what runs in the family, and looked after accordingly. */
  warned?: boolean;
  /** Tests that said yes, in a life that has been played. */
  tested?: Test[];
}
export type Test = 'hd' | 'brca' | 'lynch' | 'cf';
/** What the living player has done about it. A new life starts this again. */
export interface OwnHealth {
  /** How many relatives the doctor has heard about. */
  history?: number;
  advised: Ill[];
  /** Tablets taken to keep a thing away. */
  guard?: Day;
  tests: Partial<Record<Test, { due: Day; came?: Day; answer?: boolean; torn?: boolean }>>;
  surgery?: Day;
  /** Screening accepted, by programme; asked, whether or not it was. */
  screens: ('breast' | 'bowel')[];
  asked: string[];
  lastLook?: Day;
  scoped?: Day;
  /** How many things have been said to them. */
  toldSiblings?: number;
  toldChildren?: number;
  /** The checks found the kind of cholesterol that is handed down. */
  high?: boolean;
  couple?: { npcId: string; both: boolean };
  /** Children born after this were looked at before they were anybody. */
  careful?: { since: Day; loci: Locus[] };
  lastCard?: Day;
}
/** An illness, how somebody died, or that a test said yes to them. */
export type Fact = Ill | 'story' | 'gene';
export interface KinState {
  /** Survives from one life to the next, as the save's own seed does not. */
  root: string;
  people: Record<string, KinRecord>;
  /** Things found out that were not there to be seen: an illness, or how somebody died ("story"). */
  known: Record<string, Fact[]>;
  own: OwnHealth;
  /** Newly ill relatives, waiting to be heard about. */
  news: { id: string; c: Ill }[];
}

export const freshOwn = (): OwnHealth => ({ advised: [], tests: {}, screens: [], asked: [] });
const freshKin = (s: GameState): KinState => ({ root: s.seed, people: {}, known: {}, own: freshOwn(), news: [] });

// ---------------------------------------------------------------------------------------------------------------------
// Genes

const round = (n: number): number => Math.round(n * 100) / 100;
const normal = (rng: RandomStream): number => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
const copies = (g: Genes | undefined, l: Locus): number => g?.one[l] ?? 0;

/** Somebody whose parents are nobody in this story. */
export function founder(rng: RandomStream, sex: Sex): Genes {
  const poly = {} as Record<Poly, number>;
  for (const p of POLY) poly[p] = round(normal(rng));
  const one: Genes['one'] = {};
  for (const l of LOCI) {
    const n = Number(rng.chance(FREQ[l])) + Number(rng.chance(FREQ[l]) && !(l === 'cb' && sex === 'male'));
    if (n) one[l] = n;
  }
  return { poly, one };
}
/** One child of two people. Each parent passes on one of their two copies; a father gives his X only to daughters. */
export function born(rng: RandomStream, mother: Genes, father: Genes, sex: Sex): Genes {
  const poly = {} as Record<Poly, number>;
  for (const p of POLY) poly[p] = round((mother.poly[p] + father.poly[p]) / 2 + normal(rng) * Math.SQRT1_2);
  const one: Genes['one'] = {};
  for (const l of LOCI) {
    const mum = Number(rng.chance(copies(mother, l) / 2));
    const roll = rng.chance(copies(father, l) / (l === 'cb' ? 1 : 2));
    const n = mum + Number(roll && !(l === 'cb' && sex === 'male'));
    if (n) one[l] = n;
  }
  return { poly, one };
}
/** Whether a gene does anything to the person who has it: one copy for most, two for cystic fibrosis. */
export const affected = (g: Genes, l: Locus, sex: Sex): boolean => copies(g, l) >= (l === 'cf' || (l === 'cb' && sex === 'female') ? 2 : 1);
export const carries = (g: Genes, l: Locus): boolean => copies(g, l) > 0;

// ---------------------------------------------------------------------------------------------------------------------
// Falling ill

/** New cases a year at 60, women and men, and how steeply age adds to them. Rounded from published incidence. */
const RATE: Record<Exclude<Ill, 'huntington' | 'cystic'>, { f: number; m: number; b: number; from: number; pull: number }> = {
  heart: { f: 0.0036, m: 0.007, b: 0.07, from: 30, pull: 0.7 },
  pressure: { f: 0.028, m: 0.03, b: 0.04, from: 32, pull: 0.6 },
  diabetes: { f: 0.0065, m: 0.008, b: 0.05, from: 30, pull: 0.8 },
  breast: { f: 0.003, m: 0, b: 0.03, from: 26, pull: 0.5 },
  ovary: { f: 0.0004, m: 0, b: 0.03, from: 35, pull: 0 },
  bowel: { f: 0.0011, m: 0.0015, b: 0.08, from: 28, pull: 0.5 },
  dementia: { f: 0.0016, m: 0.0014, b: 0.13, from: 48, pull: 0.8 },
  depression: { f: 0.006, m: 0.0035, b: 0, from: 15, pull: 0.7 },
  glaucoma: { f: 0.0012, m: 0.0012, b: 0.05, from: 40, pull: 0.9 },
};
function rate(c: Ill, sex: Sex, age: number, year: number): number {
  if (c === 'huntington' || c === 'cystic') return 0;
  const r = RATE[c];
  if (age < r.from) return 0;
  // Sugar came with cars and chairs.
  const era = c === 'diabetes' ? clamp(0.5 + (year - 1960) / 65, 0.5, 1.5) : 1;
  return (sex === 'female' ? r.f : r.m) * Math.exp(r.b * (age - 60)) * era;
}
/** What the player's own life adds or takes away. */
export interface Habits { drink?: number; fitness: number; stress?: number; guard?: boolean; surgery?: boolean; scoped?: boolean; warned?: boolean; /** Going without what makes them happy. */ without?: boolean }
/** The chance that a person falls ill with a thing in a year of their life. */
export function onset(c: Ill, g: Genes, sex: Sex, age: number, year: number, how: Habits): number {
  if (c === 'cystic') return affected(g, 'cf', sex) ? 1 : 0;
  if (c === 'huntington') return carries(g, 'hd') && age >= 18 ? 0.012 * Math.exp(0.085 * (age - 25)) : 0;
  const { pull } = RATE[c];
  let h = rate(c, sex, age, year) * (pull ? Math.exp(pull * g.poly[c as Poly] - (pull * pull) / 2) : 1);
  if (carries(g, 'brca') && (c === 'breast' || c === 'ovary')) h *= c === 'ovary' ? 30 : age < 50 ? 25 : age < 65 ? 10 : 5;
  if (carries(g, 'lynch') && c === 'bowel') h *= age < 60 ? 20 : 8;
  const fh = c === 'heart' && carries(g, 'fh');
  if (fh) h *= age < 60 ? 12 : 4;
  if (c === 'heart' || c === 'diabetes') h *= Math.exp((10 - how.fitness) * 0.05);
  if ((how.drink ?? 0) >= 40 && ['pressure', 'breast', 'bowel', 'depression'].includes(c)) h *= 1.4;
  if ((how.stress ?? 0) >= 65 && ['heart', 'depression'].includes(c)) h *= 1.3;
  if (how.without && c === 'depression') h *= 1.7;
  if (how.guard && c === 'heart') h *= fh ? 0.3 : 0.65;
  if (how.surgery && (c === 'breast' || c === 'ovary')) h *= 0.07;
  if (how.scoped && c === 'bowel') h *= 0.45;
  if (how.warned && c === 'heart') h *= 0.8;
  return h;
}

/** Things people did not say, by illness and year. The word itself was the trouble. */
function hushed(c: Ill, year: number): number {
  switch (c) {
    case 'breast': case 'ovary': case 'bowel': return year < 1970 ? 0.6 : year < 1985 ? 0.3 : 0.1;
    case 'huntington': return year < 1995 ? 0.8 : 0.4;
    case 'dementia': return year < 1985 ? 0.5 : 0.12;
    case 'depression': return year < 1970 ? 0.8 : year < 1995 ? 0.6 : 0.3;
    default: return 0.04;
  }
}
export const SERIOUS: readonly Ill[] = ['huntington', 'ovary', 'breast', 'bowel', 'cystic', 'dementia', 'heart'];

type Body = Pick<Person, 'sex' | 'birthDay'> & { fitness: number };
/** One year of one life. Every illness takes its two draws whatever happens, so the years cannot disturb each other. */
export function yearOfHealth(root: string, rec: KinRecord, who: Body, age: number, how: Omit<Habits, 'fitness'>, today: Day): Ill[] {
  const rng = createRng(`${root}:ill:${rec.key}:${age}`, 'health');
  const start = who.birthDay + Math.round(age * 365.25);
  const year = yearOfDay(start);
  const fresh: Ill[] = [];
  for (const c of ILLS) {
    const roll = rng.next();
    const quiet = rng.next();
    const h = onset(c, rec.g, who.sex, age, year, { ...how, fitness: who.fitness, warned: rec.warned });
    if (rec.ill[c] || roll >= h) continue;
    const since = Math.min(today, c === 'cystic' ? who.birthDay : start + Math.floor((roll / h) * 364));
    rec.ill[c] = { since, known: since, ...(age >= 16 && quiet < hushed(c, year) ? { hush: true } : {}) };
    fresh.push(c);
  }
  return fresh;
}

// ---------------------------------------------------------------------------------------------------------------------
// Dying of it

const table = new Map<string, number>();
/** How many people of an age have a thing, so that those who have it can carry its deaths and the total stays put. */
export function common(c: Ill, sex: Sex, age: number, year: number): number {
  const decade = Math.floor(year / 10) * 10;
  const key = `${c}:${sex}:${age}:${decade}`;
  let p = table.get(key);
  if (p === undefined) {
    let sum = 0;
    for (let a = 15; a <= age; a++) sum += rate(c, sex, a, decade - (age - a));
    p = clamp((1 - Math.exp(-sum)) * 0.92, 0.0005, 0.9);
    table.set(key, p);
  }
  return p;
}
/** Cystic fibrosis: from a childhood illness to one that people grow old with, inside one lifetime. */
const cysticRisk = (year: number): number => (year < 1950 ? 0.35 : year < 1965 ? 0.18 : year < 1980 ? 0.09 : year < 2000 ? 0.045 : year < 2020 ? 0.022 : 0.007);
/** The first years after a cancer are the dangerous ones. */
const fade = (years: number): number => (years < 6 ? 1.7 : years < 12 ? 0.5 : 0.12);

/** Turns "what people die of" into "what this person dies of", for one year. `q` is the chance from the life table. */
export function fate(rec: KinRecord | undefined, sex: Sex, q: number, age: number, year: number, day: Day, yours = false): { q: number; causes: CauseWeight[] } {
  const base = causesAt(age, year);
  if (!rec) return { q, causes: base };
  const total = base.reduce((n, c) => n + c.weight, 0);
  /** How much treatment, early finding and being watched take off, against most people of the year. */
  const care = (il: Illness): number => (il.early ? 0.6 : 1) * (il.treated !== undefined ? 0.75 : yours ? 1.25 : 1) * (rec.warned ? 0.8 : 1);
  /** `bare`: how often it still kills somebody it was never found in. */
  const share = (c: Ill, bare: number, fades = false): number => {
    const p = common(c, sex, age, year);
    const il = rec.ill[c];
    return il ? ((1 - bare * (1 - p)) / p) * care(il) * (fades ? fade((day - il.since) / 365) : 1) : bare;
  };
  const sugar = (rec.ill.diabetes ? 1.5 * care(rec.ill.diabetes) : 1) / (1 + 0.5 * common('diabetes', sex, age, year));
  const causes: CauseWeight[] = base.flatMap((c) => {
    switch (c.item) {
      case 'of heart disease': return [{ ...c, weight: c.weight * share('heart', 0.5) * sugar }];
      case 'after a stroke': return [{ ...c, weight: c.weight * share('pressure', 0.5) * sugar }];
      case 'with dementia': return [{ ...c, weight: c.weight * share('dementia', 0) }];
      case 'of cancer': {
        const breast = sex === 'female' ? 0.17 : 0; const ovary = sex === 'female' ? 0.05 : 0; const bowel = 0.1;
        return [
          { item: c.item, weight: c.weight * (1 - breast - ovary - bowel) },
          ...(breast ? [{ item: 'of breast cancer', weight: c.weight * breast * share('breast', 0, true) }, { item: 'of ovarian cancer', weight: c.weight * ovary * share('ovary', 0, true) * 1.3 }] : []),
          { item: 'of bowel cancer', weight: c.weight * bowel * share('bowel', 0, true) },
        ];
      }
      default: return [c];
    }
  });
  const now = causes.reduce((n, c) => n + c.weight, 0);
  let chance = q * (now / total);
  const extra = (item: string, h: number): void => { causes.push({ item, weight: (h / Math.max(q, 1e-9)) * total }); chance += h; };
  const { huntington: hd, cystic, dementia } = rec.ill;
  if (hd) extra('of Huntington’s disease', 0.01 + 0.006 * Math.max(0, (day - hd.since) / 365));
  if (cystic) extra('of cystic fibrosis', cysticRisk(year) * (cystic.treated !== undefined ? 0.75 : 1));
  // A cancer that has been found, and left. The life table is made of people who mostly went back.
  if (yours) for (const [c, item] of [['breast', 'of breast cancer'], ['ovary', 'of ovarian cancer'], ['bowel', 'of bowel cancer']] as const) {
    const il = rec.ill[c];
    if (il?.known !== undefined && il.treated === undefined && day - il.known > 180) extra(item, 0.16);
  }
  // It takes the young ones faster, and the table does not expect them.
  if (dementia && age < 70) extra('with dementia', 0.07);
  return { q: Math.min(0.9, chance), causes };
}

// ---------------------------------------------------------------------------------------------------------------------
// Who belongs to whom

export type Who = Pick<Person, 'firstName' | 'sex' | 'birthDay' | 'deathDay' | 'deathCause'>;
export const personOf = (s: GameState, k: KinState, id: string): Who | undefined => (id === s.player.id ? s.player : s.npcs[id] ?? k.people[id]?.self);

const mateOf = (s: GameState): Npc | undefined => {
  const all = Object.values(s.npcs).filter((n) => n.sex !== s.player.sex && (n.bond === 'spouse' || n.bond === 'partner' || n.bond === 'ex_partner'));
  return all.find((n) => n.bond !== 'ex_partner' && n.deathDay === undefined) ?? all.find((n) => n.bond === 'spouse') ?? all[0];
};
const inherits = (s: GameState): Npc[] => Object.values(s.npcs).filter((n) => n.relation || n.bond === 'spouse' || n.bond === 'partner');

/** The people somebody was born to, as far as the save says or an older one implies. */
function birthParents(s: GameState, k: KinState, id: string): string[] {
  const p = id === s.player.id ? s.player : s.npcs[id];
  const there = (list: (string | undefined)[]): string[] => list.filter((x): x is string => Boolean(x && x !== id && personOf(s, k, x)));
  if (!p) return [];
  if (p.parentIds?.length) return there(p.parentIds);
  const parents = Object.values(s.npcs).filter((n) => n.relation === 'mother' || n.relation === 'father');
  const record = s.legacy.find((m) => m.id === id);
  if (id === s.player.id) {
    // The parent you were last life has no page of their own, only a line in the family record.
    const old = record?.parentId;
    if (old && !personOf(s, k, old)) {
      const line = s.legacy.find((m) => m.id === old);
      if (line) k.people[old] = { ...blank(s, `${line.name}:${line.birthDay}`), self: { firstName: line.name.split(' ')[0]!, sex: parents[0]?.sex === 'female' ? 'male' : 'female', birthDay: line.birthDay, ...(line.deathDay !== undefined ? { deathDay: line.deathDay } : {}) } };
    }
    return there([old, ...parents.map((n) => n.id)]).slice(0, 2);
  }
  const relation = s.npcs[id]!.relation;
  if (relation === 'sibling') return parents.map((n) => n.id);
  if (relation === 'child') return s.ordinary?.adopted.some((a) => a.npcId === id) ? [] : there([s.player.id, mateOf(s)?.id]);
  if (relation === 'grandchild' || relation === 'great_grandchild' || relation === 'descendant') return there([record?.parentId]);
  const yours = birthParentsOfPlayer(s, k);
  if (!yours.includes(id)) return [];
  // The save keeps no side for a grandparent, so each is given one, and stays on it.
  const taken = new Map<string, Sex[]>();
  const mine: string[] = [];
  for (const gp of Object.values(s.npcs).filter((n) => n.relation === 'grandparent').sort((a, b) => a.birthDay - b.birthDay || a.id.localeCompare(b.id))) {
    const open = yours.filter((x) => personOf(s, k, x)!.birthDay - gp.birthDay > 15 * 365 && !(taken.get(x) ?? []).includes(gp.sex));
    if (!open.length) continue;
    const side = open[Math.floor(createRng(`${k.root}:side:${personSeed(gp)}`, 'npc').next() * open.length)]!;
    taken.set(side, [...(taken.get(side) ?? []), gp.sex]);
    if (side === id) mine.push(gp.id);
  }
  return mine;
}
const birthParentsOfPlayer = (s: GameState, k: KinState): string[] => k.people[s.player.id]?.parents ?? birthParents(s, k, s.player.id);

function blank(s: GameState, key: string): KinRecord {
  return { key, parents: [], g: founder(createRng(`${s.kin?.root ?? s.seed}:genes:${key}`, 'npc'), 'female'), ill: {}, upTo: -1 };
}

/** A parent nobody in the save is. Theirs is a whole life all the same, since somebody will be asked how it ended. */
function unseen(s: GameState, k: KinState, id: string, childKey: string, childBorn: Day, sex: Sex, surname: string | undefined, before?: Day): string {
  if (k.people[id]) return id;
  const rng = createRng(`${k.root}:unseen:${childKey}:${sex}`, 'npc');
  const birthDay = childBorn - rng.int(22 * 365, (sex === 'female' ? 36 : 42) * 365);
  const self: NonNullable<KinRecord['self']> = { firstName: givenName(s.region, sex, yearOfDay(birthDay), rng, surname), sex, birthDay };
  const rec: KinRecord = { key: `${childKey}:${sex}`, parents: [], g: founder(rng, sex), ill: {}, upTo: 110, self };
  k.people[id] = rec;
  const body = { sex, birthDay, fitness: 10 };
  const least = Math.ceil((childBorn - birthDay) / 365.25) + 1;
  const end = (day: Day, age: number): void => {
    self.deathDay = day;
    const year = yearOfDay(day);
    const war = sex === 'male' && age < 50 && year >= 1940 && year <= 1945 && rng.chance(0.6);
    self.deathCause = war ? 'in the war' : rng.weighted(fate(rec, sex, baseAnnualMortality(age, year), age, year, day).causes);
  };
  for (let age = 0; age <= 110 && self.deathDay === undefined; age++) {
    const day = birthDay + Math.round(age * 365.25);
    if (before !== undefined && day > before) break;
    yearOfHealth(k.root, rec, body, age, {}, day + 364);
    const year = yearOfDay(day);
    if (age >= least && rng.chance(fate(rec, sex, baseAnnualMortality(age, year), age, year, day).q)) end(day + rng.int(0, 364), age);
  }
  // Still going, in a save that has never mentioned them: they died before there was anybody to remember it.
  if (before !== undefined && (self.deathDay === undefined || self.deathDay >= before)) {
    const last = Math.max(childBorn + 30, before - rng.int(40, Math.max(41, Math.min(20 * 365, before - childBorn))));
    end(last, Math.floor((last - birthDay) / 365.25));
  }
  for (const c of ILLS) if (rec.ill[c] && self.deathDay !== undefined && rec.ill[c]!.since > self.deathDay) delete rec.ill[c];
  return id;
}

/** Everybody the family needs a record of, made if there is none. Parents come before children. */
function ensure(s: GameState, k: KinState, id: string): KinRecord | undefined {
  const have = k.people[id];
  if (have) return have;
  const p = id === s.player.id ? s.player : s.npcs[id];
  if (!p) return undefined;
  const npc = s.npcs[id];
  const key = personSeed(p);
  const parents = birthParents(s, k, id);
  for (const x of parents) ensure(s, k, x);
  const adopted = npc?.relation === 'child' && s.ordinary?.adopted.some((a) => a.npcId === id);
  const upward = !adopted && npc?.relation !== 'grandparent' && (npc?.relation === 'mother' || npc?.relation === 'father' || npc?.bond === 'spouse' || npc?.bond === 'partner' || npc?.bond === 'ex_partner');
  if (upward) {
    // A mother has a mother. Yours were gone before you came, or you would have met them.
    const before = npc?.relation === 'mother' || npc?.relation === 'father' ? s.player.birthDay : undefined;
    const has = (sex: Sex) => parents.some((x) => personOf(s, k, x)?.sex === sex);
    for (const sex of ['female', 'male'] as const) if (!has(sex)) parents.push(unseen(s, k, `v:${key}:${sex}`, key, p.birthDay, sex, p.surname, before));
  } else if (parents.length === 1) {
    // Brothers and sisters with one parent on record have the same other one.
    const one = personOf(s, k, parents[0]!)!;
    const sex: Sex = one.sex === 'female' ? 'male' : 'female';
    parents.push(unseen(s, k, `v:${k.people[parents[0]!]!.key}:mate`, `${k.people[parents[0]!]!.key}:mate`, p.birthDay, sex, p.surname));
  }
  const rec: KinRecord = { key, parents, g: genesFor(s, k, key, parents, p), ill: {}, upTo: -1, ...(adopted ? { raisedBy: [s.player.id, ...(mateOf(s) ? [mateOf(s)!.id] : [])] } : {}) };
  k.people[id] = rec;
  catchUp(s, k, id, rec, p, npc);
  return rec;
}
function genesFor(s: GameState, k: KinState, key: string, parents: string[], p: Pick<Person, 'sex' | 'birthDay'>, salt = ''): Genes {
  const mother = parents.find((x) => personOf(s, k, x)?.sex === 'female');
  const father = parents.find((x) => x !== mother && personOf(s, k, x));
  const careful = k.own.careful && parents.includes(s.player.id) && p.birthDay > k.own.careful.since ? k.own.careful.loci : [];
  for (let i = 0; ; i++) {
    const rng = createRng(`${k.root}:genes:${key}${salt}${i ? `:${i}` : ''}`, 'npc');
    const [a, b] = [mother, father].map((x) => (x ? k.people[x]?.g : undefined));
    const g = a || b ? born(rng, a ?? founder(rng, 'female'), b ?? founder(rng, 'male'), p.sex) : founder(rng, p.sex);
    if (i >= 60 || !careful.some((l) => affected(g, l, p.sex))) return g;
  }
}
/** The years a person had before anybody was counting, kept in step with how an older save says they died. */
function catchUp(s: GameState, k: KinState, id: string, rec: KinRecord, p: Person, npc: Npc | undefined): void {
  const today = p.deathDay ?? s.day;
  const age = Math.max(0, ageOf(p, s.day));
  const body = { sex: p.sex, birthDay: p.birthDay, fitness: p.attributes.fitness };
  for (let a = 0; a <= age; a++) yearOfHealth(k.root, rec, body, a, {}, today);
  rec.upTo = age;
  const of: Record<string, Ill> = { 'of heart disease': 'heart', 'after a stroke': 'pressure', 'with dementia': 'dementia' };
  const c = npc && p.deathCause ? of[p.deathCause] : undefined;
  if (c) {
    if (!rec.ill[c]) rec.ill[c] = { since: today - 900, known: today - 900 };
    rec.g.poly[c as Poly] = round(Math.max(rec.g.poly[c as Poly], 0.7));
  }
  // What an older save's player already had, they were never told. Nothing sets in on the day a save is opened.
  if (id === s.player.id) rec.ill = rec.ill.cystic ? { cystic: rec.ill.cystic } : {};
  // The one illness that is there on the first day.
  else if (npc && near(npc) && age <= 1 && rec.ill.cystic) k.news.push({ id, c: 'cystic' });
}

function settle(s: GameState, k: KinState): void {
  ensure(s, k, s.player.id);
  for (const n of inherits(s)) ensure(s, k, n.id);
  // The secrets page decides who your father is. The blood follows it.
  const other = otherFather(s);
  if (other && !k.people[s.player.id]!.raisedBy) anotherFather(s, k);
  if (other?.otherId && k.people[s.player.id]!.parents.some((x) => x.startsWith('v:'))) fatherFound(s, k, other.otherId);
}
const otherFather = (s: GameState) => s.ordinary?.secrets.find((x) => x.kind === 'not_your_father' && !x.mine);
function complete(s: GameState, k: KinState): boolean {
  const you = k.people[s.player.id];
  const other = otherFather(s);
  return Boolean(you) && inherits(s).every((n) => k.people[n.id]) && !(other && (!you!.raisedBy || (other.otherId && you!.parents.some((x) => x.startsWith('v:')))));
}

/** Before anything that changes the world: everybody in the family has a record. */
export function settleKin(sim: Sim): KinState {
  const k = (sim.state.kin ??= freshKin(sim.state));
  if (!complete(sim.state, k)) settle(sim.state, k);
  return k;
}
/** The same for a page, which only looks: an unfinished record is finished on a copy. */
export function kinView(s: GameState): KinState {
  if (s.kin && complete(s, s.kin)) return s.kin;
  const k = s.kin ? structuredClone(s.kin) : freshKin(s);
  settle(s, k);
  return k;
}

// ---------------------------------------------------------------------------------------------------------------------
// A year in the world

const habits = (s: GameState, k: KinState): Omit<Habits, 'fitness'> => ({
  drink: s.vice?.habits?.drink?.level, stress: s.player.stress, guard: k.own.guard !== undefined, surgery: k.own.surgery !== undefined,
  scoped: k.own.scoped !== undefined && s.day - k.own.scoped < 6 * 365,
});
/** The people whose good days and bad days the player would hear about. */
export const near = (n: Npc): boolean => n.relation === 'mother' || n.relation === 'father' || n.relation === 'sibling' || n.relation === 'child' || n.bond === 'spouse' || n.bond === 'partner';

export function kinYear(sim: Sim, p: Person, age: number, without = false): void {
  const s = sim.state;
  const k = s.kin;
  const rec = k?.people[p.id];
  if (!k || !rec) return;
  const you = p.id === s.player.id;
  for (let a = rec.upTo + 1; a <= age; a++) {
    for (const c of yearOfHealth(k.root, rec, { sex: p.sex, birthDay: p.birthDay, fitness: p.attributes.fitness }, a, you ? habits(s, k) : { without }, s.day)) {
      const il = rec.ill[c]!;
      if (you) { delete il.known; delete il.hush; continue; }
      p.health = clamp(p.health - (SERIOUS.includes(c) ? 6 : 2), 5, 100);
      if (c === 'depression') p.happiness = clamp(p.happiness - 15, 0, 100);
      if (near(s.npcs[p.id]!)) k.news.push({ id: p.id, c });
    }
  }
  rec.upTo = Math.max(rec.upTo, age);
}

const PLAIN = 'of complications after an illness';
const CAUSE_OF: Record<string, Ill> = { 'of heart disease': 'heart', 'of breast cancer': 'breast', 'of ovarian cancer': 'ovary', 'of bowel cancer': 'bowel', 'of colon cancer': 'bowel', 'with dementia': 'dementia', 'of Huntington’s disease': 'huntington', 'of cystic fibrosis': 'cystic' };
/** What somebody was known to have, from the words they died with. */
export const illOfCause = (cause: string | undefined): Ill | undefined => (cause ? CAUSE_OF[cause] : undefined);

/** The year's chance of dying, what of, and how the family will put it. */
export function fateOf(sim: Sim, id: string, q: number, age: number, year: number): { q: number; causes: CauseWeight[]; said: (cause: string) => string } {
  const s = sim.state;
  const rec = s.kin?.people[id];
  const p = id === s.player.id ? s.player : s.npcs[id];
  const f = fate(rec, p?.sex ?? 'male', q, age, year, s.day, id === s.player.id);
  const causes = f.causes.map((c) => (c.item === 'of bowel cancer' ? { ...c, item: byRegion(s.region, { uk: c.item, us: 'of colon cancer', de: c.item }) } : c));
  return { q: f.q, causes, said: (cause) => { const c = illOfCause(cause); return c && rec?.ill[c]?.hush ? PLAIN : cause; } };
}

// ---------------------------------------------------------------------------------------------------------------------
// What this life knows

/** Being adopted, or somebody else's child, is only known once it is known. */
function truthKnown(s: GameState): boolean {
  return !(s.ordinary?.secrets ?? []).some((x) => !x.mine && !x.known && (x.kind === 'adopted' || x.kind === 'not_your_father'));
}
/** The parents a person is thought to have: for the player, the ones who brought them up until they learn otherwise. */
export function parentsOf(s: GameState, k: KinState, id: string): string[] {
  const rec = k.people[id];
  if (!rec) return [];
  return id === s.player.id && rec.raisedBy && !truthKnown(s) ? rec.raisedBy : rec.parents;
}
export const bloodKnownOther = (s: GameState, k: KinState): boolean => Boolean(k.people[s.player.id]?.raisedBy) && truthKnown(s);

/** Illnesses the player knows somebody has or had: seen in the house, found out, or read off how they died. */
export function knownIlls(s: GameState, k: KinState, id: string): Ill[] {
  const rec = k.people[id];
  if (!rec) return [];
  if (id === s.player.id) return ILLS.filter((c) => rec.ill[c]?.known !== undefined);
  const told = k.known[id] ?? [];
  const seen = Boolean(s.npcs[id]) || !id.startsWith('v:');
  // Somebody out of sight has a whole life worked out already. What they will die of is nobody's to know.
  const p = personOf(s, k, id);
  const died = p?.deathDay !== undefined && p.deathDay <= s.day ? illOfCause(p.deathCause) : undefined;
  return ILLS.filter((c) => { const il = rec.ill[c]; return (il && il.since <= s.day && (told.includes(c) || (seen && !il.hush))) || (died === c && (seen || told.includes('story')) && !rec.ill[c]?.hush); });
}
/** Something serious a relative has and has not said. */
export const unsaidIll = (s: GameState, id: string): Ill | undefined => {
  const rec = s.kin?.people[id];
  return rec && SERIOUS.find((c) => rec.ill[c]?.hush && rec.ill[c]!.since <= s.day && !(s.kin!.known[id] ?? []).includes(c));
};
/** Something the player has been told they have, and has decided to keep to themselves. */
export const unsaidOwn = (s: GameState): Ill | undefined => { const ill = s.kin?.people[s.player.id]?.ill; return ill && SERIOUS.find((c) => ill[c]?.hush && ill[c]!.known !== undefined && s.day - ill[c]!.known! > 120); };
export function learn(k: KinState, id: string, what: Fact): void {
  const list = (k.known[id] ??= []);
  if (!list.includes(what)) list.push(what);
}

/** Said out loud to the brothers and sisters, or to the children: they are looked after differently from then on. */
export function tellFamily(sim: Sim, to: 'sibling' | 'child'): Npc[] {
  const s = sim.state;
  const k = settleKin(sim);
  const told = Object.values(s.npcs).filter((n) => n.relation === to && n.deathDay === undefined && ageOf(n, s.day) >= 12);
  // An adopted child is told as well. It is only that it is not theirs.
  for (const n of told) if (k.people[n.id]?.parents.length) k.people[n.id]!.warned = true;
  const n = sayable(s, k).length;
  if (to === 'child') {
    k.own.toldChildren = n;
    for (const il of Object.values(k.people[s.player.id]!.ill)) delete il.hush;
    for (const x of s.ordinary?.secrets ?? []) if (x.kind === 'illness' && x.mine) x.told = true;
  } else k.own.toldSiblings = n;
  return told;
}
/** Things the player knows about the family's health that the rest of it may not. */
export function sayable(s: GameState, k: KinState): Ill[] {
  const gene: Partial<Record<Test, Ill>> = { hd: 'huntington', brca: 'breast', lynch: 'bowel' };
  const out = new Set<Ill>();
  for (const [t, x] of Object.entries(k.own.tests)) { const c = gene[t as Test]; if (x.answer && c) out.add(c); }
  for (const c of SERIOUS) if (c !== 'cystic' && k.people[s.player.id]?.ill[c]?.known !== undefined) out.add(c);
  for (const r of relatives(s, k)) for (const c of k.known[r.id] ?? []) if (c !== 'story' && c !== 'gene' && k.people[r.id]?.ill[c]?.hush && SERIOUS.includes(c)) out.add(c);
  return [...out];
}

export interface Relative { id: string; who: string; steps: number; side?: string }
const PARENT = (sex: Sex): string => (sex === 'female' ? 'mother' : 'father');
/** The family as the player would name it, nearest first. Blood only, or what is taken for it. */
export function relatives(s: GameState, k: KinState): Relative[] {
  const you = s.player.id;
  const out: Relative[] = [];
  const put = (id: string, who: string, steps: number, side?: string) => { if (id !== you && !out.some((r) => r.id === id) && personOf(s, k, id)) out.push({ id, who, steps, ...(side ? { side } : {}) }); };
  const sexOf = (id: string): Sex => personOf(s, k, id)?.sex ?? 'male';
  const mine = parentsOf(s, k, you);
  const word = (id: string): string => { const w = PARENT(sexOf(id)); return bloodKnownOther(s, k) ? `${w} by birth` : w; };
  for (const p of mine) put(p, `Your ${word(p)}`, 1, p);
  const kidsOf = (list: string[]): string[] => Object.keys(k.people).filter((id) => id !== you && list.some((x) => parentsOf(s, k, id).includes(x)));
  for (const id of kidsOf(mine)) {
    const full = mine.every((x) => parentsOf(s, k, id).includes(x));
    put(id, `Your ${full ? '' : 'half-'}${sexOf(id) === 'female' ? 'sister' : 'brother'}`, full ? 1 : 2);
  }
  for (const id of kidsOf([you])) put(id, `Your ${sexOf(id) === 'female' ? 'daughter' : 'son'}`, 1);
  for (const p of mine) {
    const up = parentsOf(s, k, p);
    for (const g of up) put(g, `Your ${PARENT(sexOf(p))}’s ${PARENT(sexOf(g))}`, 2, p);
    for (const id of kidsOf(up)) put(id, `Your ${PARENT(sexOf(p))}’s ${sexOf(id) === 'female' ? 'sister' : 'brother'}`, 2, p);
  }
  for (const c of kidsOf([you])) for (const id of kidsOf([c])) put(id, `Your ${sexOf(id) === 'female' ? 'granddaughter' : 'grandson'}`, 2);
  for (const p of mine) for (const g of parentsOf(s, k, p)) for (const gg of parentsOf(s, k, g)) put(gg, `Your ${PARENT(sexOf(p))}’s ${PARENT(sexOf(g))}’s ${PARENT(sexOf(gg))}`, 3, p);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// When the family turns out to be another one, and when the next one begins

/** The player is somebody else's child on one side. What has already shown itself stays as it was. */
function anotherFather(s: GameState, k: KinState): void {
  const rec = k.people[s.player.id];
  const mum = rec?.parents.find((x) => personOf(s, k, x)?.sex === 'female');
  if (!rec || !mum || rec.raisedBy) return;
  rec.raisedBy = rec.parents;
  rec.parents = [mum, unseen(s, k, `v:${rec.key}:father`, `${rec.key}:father`, s.player.birthDay, 'male', undefined)];
  const was = rec.g;
  rec.g = genesFor(s, k, rec.key, rec.parents, s.player, ':other');
  for (const l of ['cf', 'cb'] as const) { if (was.one[l]) rec.g.one[l] = was.one[l]; else delete rec.g.one[l]; }
}
/** …and he has a name after all: the person who was found is the one the genes came from. */
function fatherFound(s: GameState, k: KinState, npcId: string): void {
  const rec = k.people[s.player.id];
  const v = rec?.parents.find((x) => x.startsWith('v:'));
  const n = s.npcs[npcId];
  if (!rec || !v || !n) return;
  const found: KinRecord = { ...k.people[v]!, key: personSeed(n), ill: {}, upTo: -1 };
  delete found.self;
  k.people[npcId] = found;
  delete k.people[v];
  rec.parents = rec.parents.map((x) => (x === v ? npcId : x));
  catchUp(s, k, npcId, found, n, n);
}

/** The heir keeps the genes they were born with, and what was said aloud at home. The rest went with the parent. */
export function inheritKin(old: GameState, heirId: string): KinState {
  const k = structuredClone(kinView(old));
  const p = old.player;
  const rec = k.people[p.id]!;
  rec.self = { firstName: p.firstName, sex: p.sex, birthDay: p.birthDay, ...(p.deathDay !== undefined ? { deathDay: p.deathDay } : {}), ...(p.deathCause ? { deathCause: p.deathCause } : {}) };
  const spoke = k.own.toldChildren !== undefined;
  for (const c of ILLS) {
    const il = rec.ill[c];
    if (!il) continue;
    // Tablets by the kettle need no announcement; the word on a hospital letter does.
    il.hush = il.known === undefined || (Boolean(il.hush) && !spoke && illOfCause(p.deathCause) !== c);
    if (!il.hush) delete il.hush;
  }
  if (rec.tested && spoke) learn(k, p.id, 'gene');
  const heir = k.people[heirId];
  if (heir) for (const [c, il] of Object.entries(heir.ill)) {
    il.known ??= il.since;
    delete il.hush;
    // Whatever was found before you were them, they went back about.
    if (c === 'breast' || c === 'ovary' || c === 'bowel') il.treated ??= il.known;
  }
  for (const [id, list] of Object.entries(k.known)) {
    k.known[id] = list.filter((c) => c === 'story' || c === 'gene' || spoke || !k.people[id]?.ill[c]?.hush);
    if (!k.known[id]!.length) delete k.known[id];
  }
  k.own = freshOwn();
  k.news = [];
  return k;
}

/** For the sealed record, when there is nobody left to spare: what the person carried, in words. */
export function carriedInWords(s: GameState): string[] {
  const k = s.kin;
  const rec = k?.people[s.player.id];
  if (!k || !rec) return [];
  const p = s.player;
  const lines: string[] = [];
  const had = (l: Locus): boolean => carries(rec.g, l);
  if (had('hd')) lines.push(rec.ill.huntington ? 'The gene for Huntington’s was there from the start, from one parent.' : 'Carried the gene for Huntington’s, and died of something else first.');
  if (had('brca')) lines.push('Carried one of the genes behind breast and ovarian cancer.');
  if (had('lynch')) lines.push('Carried a gene that makes bowel cancer likely, and early.');
  if (had('fh')) lines.push('Was born with a cholesterol that no diet would have mended.');
  if (had('cf') && !rec.ill.cystic) lines.push('Carried one copy of the cystic fibrosis gene, as about one person in twenty-five does, with no sign of it.');
  if (affected(rec.g, 'cb', p.sex)) lines.push('Could not tell some reds from some greens.');
  const never = ILLS.filter((c) => rec.ill[c] && rec.ill[c]!.known === undefined);
  if (never.includes('heart')) lines.push('Had a bad heart for some time, and was never told.');
  if (never.includes('pressure')) lines.push('Had high blood pressure for years, and never knew.');
  if (rec.raisedBy) lines.push('None of it came from the people who did the bringing up.');
  const strong = POLY.filter((c) => rec.g.poly[c] > 1.3).slice(0, 2);
  const word: Record<Poly, string> = { heart: 'heart disease', pressure: 'high blood pressure', diabetes: 'diabetes', breast: 'breast cancer', bowel: 'bowel cancer', dementia: 'dementia', depression: 'depression', glaucoma: 'glaucoma' };
  const leaning = strong.filter((c) => c !== 'breast' || p.sex === 'female');
  if (leaning.length) lines.push(`Leaned, by birth, towards ${leaning.map((c) => word[c]).join(' and ')}. Leaning is not falling.`);
  return lines;
}
