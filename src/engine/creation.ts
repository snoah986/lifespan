/**
 * Character creation: roll a handful of babies (DESIGN.md §3). Each option is a complete starting state generated from
 * its own seed, so choosing one starts exactly the life that was previewed.
 */
import { dayFromYmd, yearOfDay, type Day } from './calendar';
import { createRngSet, type RngStreamName } from './rng';
import { money, multiply } from './money';
import { ageOf, createNpc, createPerson, fullName, birthDayForAge, type Sim } from './sim';
import { SAVE_VERSION, type GameState, type Npc, type Player, type Sex } from './state';
import type { LoadedContent } from '../content/loader';
import { parentOccupation, type SocialClass } from '../data/london';
import { berlinParentOccupation } from '../data/berlin';
import { countryOfCity, currencyOfCountry, neighbourhoodsOf, regionOfCountry } from '../world/countries';
import { givenName, surname as randomSurname } from '../data/names';
import { RepetitionMemory } from '../writing/render';
import { Economy } from '../world/economy';
import type { City, Country } from '../world/historyTypes';
import { emptyPaths } from '../paths/types';
import { royalBirth } from '../systems/royalty';
import { createHeirloom } from '../systems/heirlooms';

/**
 * A new life can start in any of the era-decades the core already simulates: the fifties, the seventies, the nineties,
 * the millennium, the mid-noughties, the twenty-tens, the pandemic year or the present. Everything else — money, schooling, the street — follows the
 * year, so the same rules run in every start.
 */
export const START_YEARS = [1950, 1970, 1990, 2000, 2005, 2010, 2020, 2026] as const;
export type StartYear = (typeof START_YEARS)[number];

/** Family preset from the Origin Configurator: a normal roll, a tighter start, a comfortable one, or a royal birth. */
export type OriginPreset = 'standard' | 'street' | 'affluent' | 'royal';

/** The earliest year the simulation core can represent (legacy saves and historical test fixtures). */
export const LEGACY_EARLIEST_YEAR = 1945;
export const MIN_BIRTH_YEAR = START_YEARS[0];
export const MAX_BIRTH_YEAR = START_YEARS[START_YEARS.length - 1]!;

export interface StartOrigin {
  id: 'fifties' | 'seventies' | 'nineties' | 'millennium' | 'noughties' | 'tens' | 'pandemic' | 'present';
  year: StartYear;
  label: string;
  tagline: string;
  blurb: string;
  /** Short mechanic tags shown under the origin card. */
  tags: string[];
}

/** The origins the New Life configurator offers, in order. */
export const START_ORIGINS: readonly StartOrigin[] = [
  {
    id: 'fifties',
    year: 1950,
    label: '1950',
    tagline: 'The austerity generation',
    blurb: 'Born into rationing’s last years, the Festival of Britain and a country rebuilding. Old money, old schools, new health service.',
    tags: ['£sd money', 'Eleven-plus', 'Rationing'],
  },
  {
    id: 'seventies',
    year: 1970,
    label: '1970',
    tagline: 'Decimal and power cuts',
    blurb: 'Born weeks before Decimal Day. Three-day weeks, strikes and inflation, and a grammar school place still worth fighting for.',
    tags: ['Decimal Day', 'O-levels', 'Inflation'],
  },
  {
    id: 'nineties',
    year: 1990,
    label: '1990',
    tagline: 'The poll tax years',
    blurb: 'Born into a recession, the poll tax and the end of the grammar schools’ long shadow. GCSEs, then a mortgage you can just about carry.',
    tags: ['GCSEs', 'Recession', 'Right to buy'],
  },
  {
    id: 'millennium',
    year: 2000,
    label: '2000',
    tagline: 'The turn of the millennium',
    blurb: 'Born into the first year of the new century, with the early web at home and a school life that will change again before you leave it.',
    tags: ['New century', 'GCSEs', 'Early web'],
  },
  {
    id: 'noughties',
    year: 2005,
    label: '2005',
    tagline: 'The credit boom',
    blurb: 'Born into cheap money and a housing ladder that still had rungs. You grow up into the crash.',
    tags: ['Credit boom', 'UCAS', 'ASBOs'],
  },
  {
    id: 'tens',
    year: 2010,
    label: '2010',
    tagline: 'The smartphone decade',
    blurb: 'Born into a world of smartphones, streaming and group chats, with a housing market that has other ideas for your twenties.',
    tags: ['Smartphones', 'Streaming', 'Housing squeeze'],
  },
  {
    id: 'pandemic',
    year: 2020,
    label: '2020',
    tagline: 'The lockdown generation',
    blurb: 'Born into masks, remote school and a shuttered high street. You grow up inside the cost-of-living decade.',
    tags: ['Remote school', 'Gig economy', 'Post-crash housing'],
  },
  {
    id: 'present',
    year: 2026,
    label: 'Present',
    tagline: '2026 · born today',
    blurb: 'Born into the algorithmic present: AI at work, rates on a knife-edge and a world already mid-crisis.',
    tags: ['AI economy', 'Live rates', 'Now'],
  },
] as const;

export function isStartYear(year: number): year is StartYear {
  return (START_YEARS as readonly number[]).includes(year);
}

/** The display name for a start year ("2020" / "Present"). */
export function startYearLabel(year: number): string {
  return START_ORIGINS.find((o) => o.year === year)?.label ?? String(year);
}

export interface CreationOptions {
  year: number;
  city?: City;
  sex?: Sex;
  socialClass?: SocialClass;
  background?: OriginPreset;
  mode?: 'ironman' | 'free';
  /** Born into a world somebody has already lived in, so past the last ordinary start year (engine/newLife.ts). */
  laterWorld?: boolean;
  /** A family already known here. */
  familyName?: string;
}

export interface FamilyMemberPreview {
  relation: string;
  name: string;
  age: number;
  occupation?: string;
}

export interface BabyOption {
  seed: string;
  name: string;
  sex: Sex;
  birthDay: Day;
  socialClass: SocialClass;
  neighbourhood: string;
  family: FamilyMemberPreview[];
  /** The full starting state — pass to `Game.fromState`. */
  state: GameState;
}

function emptyState(seed: string, mode: 'ironman' | 'free', city: City): GameState {
  const country: Country = countryOfCity(city);
  return {
    version: SAVE_VERSION,
    seed,
    mode,
    city,
    country,
    region: regionOfCountry(country),
    day: 0,
    player: undefined as unknown as Player,
    npcs: {},
    memory: [],
    eventHistory: {},
    firedHistory: [],
    brokenAnchors: [],
    activeLaws: [],
    policyModifiers: {
      housingCostBp: 0,
      incomeTaxBp: 0,
      wageBp: 0,
      employmentAccessBp: 0,
      housingAccessBp: 0,
      unrestBp: 0,
      policeHeatBp: 0,
      sentencingBp: 0,
      businessCostBp: 0,
      marketBp: 0,
      healthBp: 0,
      welfareBp: 0,
    },
    lawOverrides: {},
    sessions: [],
    anchorLog: [],
    headlines: [],
    snitchRiskMigrated: true,
    world: {},
    business: { companies: [], positions: [], deals: [], ownershipTransfers: [] },
    politics: { bills: [] },
    justiceLedger: [],
    fines: [],
    legacy: [],
    scheduled: [],
    queue: [],
    log: [],
    inbox: [],
    rng: {} as GameState['rng'],
    textMemory: {},
    nextId: 1,
    settings: { interrupts: { danger: true, people: true, money: true, history: true } },
    ended: false,
    stats: { karmaEvents: 0, nemesesCreated: 0, minigameSessions: 0, missingText: 0 },
  };
}

/** Build a complete starting state for one baby. Deterministic in `seed` + options. */
export function createLifeState(seed: string, opts: CreationOptions, content: LoadedContent, economy?: Economy): GameState {
  if (opts.year < LEGACY_EARLIEST_YEAR || (opts.year > MAX_BIRTH_YEAR && !opts.laterWorld)) throw new Error(`birth year must be ${LEGACY_EARLIEST_YEAR}–${MAX_BIRTH_YEAR}`);
  const city = opts.city ?? 'london';
  const country: Country = countryOfCity(city);
  const region = regionOfCountry(country);
  const state = emptyState(seed, opts.mode ?? 'ironman', city);
  const rng = createRngSet(seed);
  const sim: Sim = { state, content, economy: economy ?? new Economy(content.economics), rng, textMemory: new RepetitionMemory() };
  const r = rng.creation;

  const birthDay = dayFromYmd(opts.year, 1, 1) + r.int(0, 364);
  state.day = birthDay;
  const presetClass = opts.background === 'street' ? 'working' : opts.background === 'affluent' || opts.background === 'royal' ? 'upper' : undefined;
  const socialClass =
    presetClass ??
    opts.socialClass ??
    r.weighted<SocialClass>([
      { item: 'working', weight: 55 },
      { item: 'middle', weight: 35 },
      { item: 'upper', weight: 10 },
    ]);
  const year = yearOfDay(birthDay);
  const neighbourhood = r.pick(neighbourhoodsOf(city, year)[socialClass]);
  const rolledName = randomSurname(region, r);
  const familyName = opts.familyName ?? rolledName;

  const motherAge = r.int(socialClass === 'working' ? 18 : 22, socialClass === 'working' ? 36 : 39);
  const mother = createNpc(sim, r, {
    sex: 'female',
    birthDay: birthDayForAge(sim, r, motherAge),
    surname: familyName,
    relation: 'mother',
    bond: 'family',
    context: 'family',
    relationship: 60,
    occupation: region === 'uk' ? parentOccupation(socialClass, 'female', year, r) : region === 'de' ? berlinParentOccupation(socialClass, 'female', year, r) : r.pick(['nurse', 'teacher', 'shop worker', 'factory worker', 'office clerk', 'home health aide', 'transit worker']),
  });
  const parents: Npc[] = [mother];
  if (r.chance(year < 1970 ? 0.94 : 0.85)) {
    parents.push(
      createNpc(sim, r, {
        sex: 'male',
        birthDay: birthDayForAge(sim, r, Math.max(18, motherAge + r.int(-2, 7))),
        surname: familyName,
        relation: 'father',
        bond: 'family',
        context: 'family',
        relationship: 55,
        occupation: region === 'uk' ? parentOccupation(socialClass, 'male', year, r) : region === 'de' ? berlinParentOccupation(socialClass, 'male', year, r) : r.pick(['driver', 'teacher', 'machinist', 'office clerk', 'postal worker', 'construction worker', 'shopkeeper']),
      }),
    );
  }

  // Older siblings (family size shrinks over the decades).
  const maxSiblings = Math.min(motherAge - 18 < 2 ? 0 : 4, year < 1965 ? 4 : year < 1985 ? 3 : 2);
  const siblingCount = maxSiblings > 0 ? r.int(0, maxSiblings) : 0;
  const usedNames = new Set<string>();
  for (let i = 0; i < siblingCount; i++) {
    const sib = createNpc(sim, r, {
      birthDay: birthDayForAge(sim, r, r.int(1, Math.max(1, motherAge - 18))),
      surname: familyName,
      parents,
      relation: 'sibling',
      bond: 'family',
      context: 'family',
      relationship: 40,
    });
    for (let tries = 0; usedNames.has(sib.firstName) && tries < 10; tries++) sib.firstName = givenName(region, sib.sex, yearOfDay(sib.birthDay), r, familyName);
    usedNames.add(sib.firstName);
  }

  // A grandparent or two still around.
  const grandparents = r.int(0, 2);
  for (let i = 0; i < grandparents; i++) {
    createNpc(sim, r, {
      birthDay: birthDayForAge(sim, r, motherAge + r.int(20, 32)),
      surname: familyName,
      relation: 'grandparent',
      bond: 'family',
      context: 'family',
      relationship: 50,
    });
  }

  const person = createPerson(sim, r, { sex: opts.sex, birthDay, surname: familyName, parents });
  for (let tries = 0; usedNames.has(person.firstName) && tries < 10; tries++) person.firstName = givenName(region, person.sex, year, r, familyName);
  const zero = money(currencyOfCountry(country), 0n);
  state.player = {
    ...person,
    socialClass,
    neighbourhood,
    birthplace: { city, area: neighbourhood },
    money: zero,
    education: { level: 0, stage: 'none' },
    retired: false,
    flags: [],
    memoryCards: [],
    peakMoney: zero,
    paths: emptyPaths(),
    assets: {
      housing: {
        tenure: 'renting', homeValue: zero, mortgageBalance: zero, rateType: 'variable', yearsLeft: 0,
        history: { repossessions: 0, evictions: 0, moves: 0 },
      },
      savings: zero, indexFund: zero, pensionPot: zero, lastValuationDay: birthDay,
    },
  };
  state.legacy.push({ id: state.player.id, name: `${state.player.firstName} ${state.player.surname}`, relation: 'founder', generation: 0, birthDay });
  for (const npc of Object.values(state.npcs).filter((person) => person.relation)) {
    const relation = npc.relation === 'sibling' ? 'sibling' : 'ancestor';
    const generation = npc.relation === 'grandparent' ? -2 : npc.relation === 'sibling' ? 0 : -1;
    state.legacy.push({ id: npc.id, name: fullName(npc), relation, generation, birthDay: npc.birthDay, parentId: state.player.id });
  }
  if (country === 'UK' && (opts.background === 'royal' || royalChance(rng.creation.chance(0.01), socialClass))) royalBirth(sim);
  // One named family object comes into the world with the baby (A-M2-05).
  const week = sim.economy.averageWeeklyEarnings(country, birthDay);
  const keeper = parents[0];
  const familyItem = socialClass === 'upper'
    ? { name: 'Great-grandfather’s signet ring', kind: 'ring' as const, weeks: 4 }
    : socialClass === 'middle'
      ? { name: 'Grandmother’s pearl brooch', kind: 'jewellery' as const, weeks: 2 }
      : { name: 'Brass pocket watch', kind: 'watch' as const, weeks: 1.5 };
  createHeirloom(sim, {
    name: familyItem.name,
    kind: familyItem.kind,
    value: multiply(week, familyItem.weeks),
    how: 'gifted',
    ...(keeper ? { fromId: keeper.id, fromName: `${keeper.firstName} ${keeper.surname}` } : {}),
    note: 'family',
  });
  for (const name of Object.keys(rng) as RngStreamName[]) state.rng[name] = rng[name].getState();
  return state;
}

/** About one British birth in a thousand: the roll, and a family of that class. */
const royalChance = (rolled: boolean, socialClass: SocialClass): boolean => rolled && socialClass === 'upper';

export function previewFamily(state: GameState): FamilyMemberPreview[] {
  const order = ['mother', 'father', 'sibling', 'grandparent'];
  return Object.values(state.npcs)
    .filter((n) => n.relation)
    .sort((a, b) => order.indexOf(a.relation!) - order.indexOf(b.relation!) || a.birthDay - b.birthDay)
    .map((n) => ({ relation: n.relation!, name: fullName(n), age: ageOf(n, state.day), occupation: n.occupation }));
}

/** Roll `count` babies to choose from. */
export function rollBabies(seed: string, opts: CreationOptions, content: LoadedContent, count = 4): BabyOption[] {
  if (!isStartYear(opts.year)) throw new Error(`a new life starts in ${START_YEARS.join(', ')}`);
  const economy = new Economy(content.economics);
  return Array.from({ length: count }, (_, i) => {
    const babySeed = `${seed}:${i}`;
    const state = createLifeState(babySeed, opts, content, economy);
    const p = state.player;
    return {
      seed: babySeed,
      name: fullName(p),
      sex: p.sex,
      birthDay: p.birthDay,
      socialClass: p.socialClass,
      neighbourhood: p.neighbourhood,
      family: previewFamily(state),
      state,
    };
  });
}
