/**
 * A new life in a world that has already been lived in (owner request: baked-in history). Everything public carries on:
 * laws, wars, the economy, what became of each area, unsolved cases, firms and the future being worked out. Everything
 * private belongs to whoever died. The people who knew them are still about, a year or twenty older.
 */
import type { LoadedContent } from '../content/loader';
import { advanceFuture } from '../world/future';
import { recordLife, universeOf, type PastLife } from '../world/record';
import { dayFromYmd, yearOfDay } from './calendar';
import { createLifeState, type BabyOption, type CreationOptions, previewFamily } from './creation';
import { createRngSet } from './rng';
import { fullName, newId, type Sim } from './sim';
import type { GameState, Npc } from './state';
import { Economy } from '../world/economy';
import { RepetitionMemory } from '../writing/render';

export type Newcomer = 'stranger' | 'rival';
export interface NextLifeOptions extends Pick<CreationOptions, 'city' | 'sex' | 'socialClass'> {
  who: Newcomer;
  /** Years between the last death and this birth. */
  gap: 1 | 20;
}

/** Whoever would be glad they are dead, if anybody would. */
export const rivalOf = (state: GameState): PastLife['enemies'][number] | undefined => {
  const life = state.universe?.lives.at(-1);
  const living = life?.enemies ?? Object.values(state.npcs).filter((n) => n.deathDay === undefined && (n.nemesis || n.grudge >= 12)).map((n) => ({ name: n.firstName, surname: n.surname, sex: n.sex, born: n.birthDay }));
  return living[0];
};

const simOf = (state: GameState, content: LoadedContent, seed: string): Sim => ({ state, content, economy: new Economy(content.economics), rng: createRngSet(seed), textMemory: new RepetitionMemory() });

/** Move what is public from one life's save into another's. */
function carryWorld(from: GameState, to: GameState): void {
  const keep = structuredClone({
    universe: from.universe, statutes: from.statutes, policyModifiers: from.policyModifiers, lawOverrides: from.lawOverrides, brokenAnchors: from.brokenAnchors, anchorLog: from.anchorLog,
    headlines: from.headlines, world: from.world, warHistory: from.warHistory, worldEconomy: from.worldEconomy, worldEconomyTickMonth: from.worldEconomyTickMonth, worldEconomyShockProgress: from.worldEconomyShockProgress, footballWorld: from.footballWorld,
  });
  for (const [key, value] of Object.entries(keep)) if (value !== undefined) (to as unknown as Record<string, unknown>)[key] = value;
  if (from.city === to.city && from.crimeWorld?.areas.length) to.crimeWorld = { areas: structuredClone(from.crimeWorld.areas), cells: [], crews: [] };
  // The laws of another country do not follow anybody to this one.
  if (from.country !== to.country) for (const [key, value] of Object.entries(from.policyModifiers)) {
    const laid = Object.values(from.statutes?.[from.country] ?? {}).reduce((n, e) => n + (e.applied[key as keyof GameState['policyModifiers']] ?? 0), 0) - Object.values(to.statutes?.[to.country] ?? {}).reduce((n, e) => n + (e.applied[key as keyof GameState['policyModifiers']] ?? 0), 0);
    to.policyModifiers[key as keyof GameState['policyModifiers']] = value - laid;
  }
}

/** Somebody from the old life, met as a stranger. */
function meet(sim: Sim, who: { name: string; surname: string; sex: 'female' | 'male'; born: number }, extra: Partial<Npc>): Npc {
  const { state } = sim;
  const base = Object.values(state.npcs).find((n) => n.relation === 'mother' || n.relation === 'father')!;
  const npc: Npc = {
    ...structuredClone(base), id: newId(sim, 'p'), firstName: who.name, surname: who.surname, sex: who.sex, pronouns: who.sex === 'female' ? 'she' : 'he', birthDay: who.born,
    relation: undefined, bond: 'acquaintance', context: 'neighbourhood', metDay: state.day, relationship: 0, favour: 0, grudge: 0, nemesis: false, occupation: undefined, isBoss: undefined, tier: 'background', ...extra,
  };
  delete npc.parentIds;
  delete npc.inheritance;
  state.npcs[npc.id] = npc;
  return npc;
}

/** Build one newborn in the world `old` left behind. */
export function createNextLife(old: GameState, opts: NextLifeOptions, content: LoadedContent, seed: string): GameState {
  if (!old.ended) throw new Error('This life has to end before another can start in the same world.');
  const world = structuredClone(old);
  recordLife(simOf(world, content, `${seed}:close`));
  const last = universeOf(world).lives.at(-1)!;
  const from = yearOfDay(last.died);
  const year = from + opts.gap;
  const rival = opts.who === 'rival' ? rivalOf(world) : undefined;
  // The world goes round without anybody watching until the new birth.
  world.day = dayFromYmd(year, 1, 1);
  if (opts.gap > 3) for (const war of world.world?.wars ?? []) if (war.endedDay === undefined) { war.endedDay = dayFromYmd(from + 3, 6, 1); if (war.campaign) { war.campaign.phase = 'ended'; war.campaign.outcome ??= 'ceasefire'; } }
  advanceFuture(simOf(world, content, `${seed}:gap`), year);

  const next = createLifeState(seed, { year, city: opts.city ?? old.city, sex: opts.sex, socialClass: opts.socialClass, mode: old.mode, laterWorld: true, ...(rival ? { familyName: rival.surname } : {}) }, content);
  carryWorld(world, next);
  const sim = simOf(next, content, `${seed}:people`);
  const alive = (born: number, limit: number) => (next.day - born) / 365.25 < limit;
  if (rival) {
    const parent = Object.values(next.npcs).find((n) => n.relation === (rival.sex === 'female' ? 'mother' : 'father'));
    const grandparent = Object.values(next.npcs).find((n) => n.relation === 'grandparent');
    const age = (next.day - rival.born) / 365.25;
    // The enemy is your mother or father if the years allow it, otherwise a grandparent, otherwise a photograph.
    const them = age >= 18 && age <= 48 ? parent : age <= 95 ? grandparent : undefined;
    if (them) {
      them.firstName = rival.name; them.surname = rival.surname; them.sex = rival.sex; them.pronouns = rival.sex === 'female' ? 'she' : 'he'; them.birthDay = rival.born;
      const row = next.legacy.find((m) => m.id === them.id);
      if (row) { row.name = fullName(them); row.birthDay = them.birthDay; }
    }
    next.player.flags.push('rival_house');
    next.log.push({ day: next.day, age: 0, kind: 'milestone', title: 'The family you were born into', text: `Your family could not stand ${last.name}, ${last.as}. You will hear about it over dinner for years.`, significance: 4 });
  }
  // The old family lives in the same city, and may be met.
  for (const kin of last.family.filter((k) => alive(k.born, 88)).slice(0, 3)) {
    meet(sim, kin, { relationship: rival ? -25 : 5, grudge: rival ? 6 : 0, context: 'neighbourhood', occupation: last.standing >= 70 ? 'company director' : undefined });
  }
  next.player.flags.push('later_life');
  return next;
}

/** A few newborns to choose from, all in the same world. */
export function rollNextLives(old: GameState, opts: NextLifeOptions, content: LoadedContent, seed: string, count = 3): BabyOption[] {
  return Array.from({ length: count }, (_, i) => {
    const babySeed = `${seed}:${i}`;
    const state = createNextLife(old, opts, content, babySeed);
    const p = state.player;
    return { seed: babySeed, name: fullName(p), sex: p.sex, birthDay: p.birthDay, socialClass: p.socialClass, neighbourhood: p.neighbourhood, family: previewFamily(state), state };
  });
}
