/**
 * Character creation: roll a handful of babies (DESIGN.md §3). Each option is a complete starting state generated from
 * its own seed, so choosing one starts exactly the life that was previewed.
 */
import { dayFromYmd, yearOfDay, type Day } from './calendar';
import { createRngSet, type RngStreamName } from './rng';
import { money } from './money';
import { ageOf, createNpc, createPerson, fullName, birthDayForAge, type Sim } from './sim';
import { SAVE_VERSION, type GameState, type Npc, type Player, type Sex } from './state';
import type { LoadedContent } from '../content/loader';
import { LONDON_NEIGHBOURHOODS, parentOccupation, type SocialClass } from '../data/london';
import { NEW_YORK_NEIGHBOURHOODS } from '../data/locations';
import { givenName, surname as randomSurname } from '../data/names';
import { RepetitionMemory } from '../writing/render';
import { Economy } from '../world/economy';
import type { City, Country } from '../world/historyTypes';
import { emptyPaths } from '../paths/types';
import { royalBirth } from '../systems/royalty';

export const MIN_BIRTH_YEAR = 1945;
export const MAX_BIRTH_YEAR = 2026;
export type OriginPreset = 'standard' | 'street' | 'affluent' | 'royal';

export interface CreationOptions {
  year: number;
  city?: City;
  sex?: Sex;
  socialClass?: SocialClass;
  background?: OriginPreset;
  mode?: 'ironman' | 'free';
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
  const country: Country = city === 'new_york' ? 'US' : 'UK';
  return {
    version: SAVE_VERSION,
    seed,
    mode,
    city,
    country,
    region: country === 'US' ? 'us' : 'uk',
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
    world: {},
    business: { companies: [], positions: [] },
    politics: { bills: [] },
    justiceLedger: [],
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
  if (opts.year < MIN_BIRTH_YEAR || opts.year > MAX_BIRTH_YEAR) throw new Error(`birth year must be ${MIN_BIRTH_YEAR}–${MAX_BIRTH_YEAR}`);
  const city = opts.city ?? 'london';
  const region = city === 'new_york' ? 'us' : 'uk';
  const country: Country = region === 'us' ? 'US' : 'UK';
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
  const neighbourhood = r.pick((city === 'new_york' ? NEW_YORK_NEIGHBOURHOODS : LONDON_NEIGHBOURHOODS)[socialClass]);
  const familyName = randomSurname(region, r);
  const year = yearOfDay(birthDay);

  const motherAge = r.int(socialClass === 'working' ? 18 : 22, socialClass === 'working' ? 36 : 39);
  const mother = createNpc(sim, r, {
    sex: 'female',
    birthDay: birthDayForAge(sim, r, motherAge),
    surname: familyName,
    relation: 'mother',
    bond: 'family',
    context: 'family',
    relationship: 60,
    occupation: region === 'uk' ? parentOccupation(socialClass, 'female', year, r) : r.pick(['nurse', 'teacher', 'shop worker', 'factory worker', 'office clerk', 'home health aide', 'transit worker']),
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
        occupation: region === 'uk' ? parentOccupation(socialClass, 'male', year, r) : r.pick(['driver', 'teacher', 'machinist', 'office clerk', 'postal worker', 'construction worker', 'shopkeeper']),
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
    for (let tries = 0; usedNames.has(sib.firstName) && tries < 10; tries++) sib.firstName = givenName(region, sib.sex, yearOfDay(sib.birthDay), r);
    usedNames.add(sib.firstName);
  }

  // A grandparent or two still around.
  const grandparents = r.int(0, 2);
  for (let i = 0; i < grandparents; i++) {
    createNpc(sim, r, {
      birthDay: birthDayForAge(sim, r, motherAge + r.int(20, 32)),
      surname: i === 0 ? familyName : undefined,
      relation: 'grandparent',
      bond: 'family',
      context: 'family',
      relationship: 50,
    });
  }

  const person = createPerson(sim, r, { sex: opts.sex, birthDay, surname: familyName, parents });
  for (let tries = 0; usedNames.has(person.firstName) && tries < 10; tries++) person.firstName = givenName(region, person.sex, year, r);
  const zero = money(country === 'US' ? 'USD' : 'GBP', 0n);
  state.player = {
    ...person,
    socialClass,
    neighbourhood,
    money: zero,
    education: { level: 0, stage: 'none' },
    retired: false,
    flags: [],
    memoryCards: [],
    peakMoney: zero,
    paths: emptyPaths(),
    assets: {
      housing: { tenure: 'renting', homeValue: zero, mortgageBalance: zero, rateType: 'variable', yearsLeft: 0 },
      savings: zero, indexFund: zero, pensionPot: zero, lastValuationDay: birthDay,
    },
  };
  state.legacy.push({ id: state.player.id, name: `${state.player.firstName} ${state.player.surname}`, relation: 'founder', generation: 0, birthDay });
  for (const npc of Object.values(state.npcs).filter((person) => person.relation)) {
    const relation = npc.relation === 'sibling' ? 'sibling' : 'ancestor';
    const generation = npc.relation === 'grandparent' ? -2 : npc.relation === 'sibling' ? 0 : -1;
    state.legacy.push({ id: npc.id, name: fullName(npc), relation, generation, birthDay: npc.birthDay, parentId: state.player.id });
  }
  if (country === 'UK' && (opts.background === 'royal' || rng.creation.chance(0.02))) royalBirth(sim);
  for (const name of Object.keys(rng) as RngStreamName[]) state.rng[name] = rng[name].getState();
  return state;
}

export function previewFamily(state: GameState): FamilyMemberPreview[] {
  const order = ['mother', 'father', 'sibling', 'grandparent'];
  return Object.values(state.npcs)
    .filter((n) => n.relation)
    .sort((a, b) => order.indexOf(a.relation!) - order.indexOf(b.relation!) || a.birthDay - b.birthDay)
    .map((n) => ({ relation: n.relation!, name: fullName(n), age: ageOf(n, state.day), occupation: n.occupation }));
}

/** Roll `count` babies to choose from. */
export function rollBabies(seed: string, opts: CreationOptions, content: LoadedContent, count = 4): BabyOption[] {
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
