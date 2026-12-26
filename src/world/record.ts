/**
 * What the world remembers (owner request: baked-in history). One permanent list of facts, kept in the save and carried
 * into every later life in the same world: laws made and undone, wars, firms, unsolved cases, areas that changed, who
 * ruled, and who lived here. Facts are read off the real state once a year, so no other system has to report to it, and
 * a fact is never removed: it can only end.
 */
import { dayFromYmd, formatDate, yearOfDay, type Day } from '../engine/calendar';
import { fullName, type Sim } from '../engine/sim';
import type { GameState } from '../engine/state';
import { officeById } from '../paths/politicsOffices';
import { statuteById, statuteOption } from '../systems/statutes';
import { warCountry } from '../systems/war';
import { historicalArea, lastSourcedYear } from './areas';
import { cityName, countryProfile } from './countries';
import type { FutureState } from './futureTypes';
import type { City, Country } from './historyTypes';

export type FactKind = 'law' | 'war' | 'business' | 'case' | 'area' | 'leader' | 'history' | 'future' | 'life';
export interface WorldFact {
  /** Where it came from; the same thing seen again updates this fact instead of adding one. */
  ref: string;
  kind: FactKind;
  day: Day;
  country: Country;
  city?: City;
  area?: string;
  title: string;
  text: string;
  /** Still true today: a law in force, a war going on, a firm trading, a case nobody has solved. */
  open?: boolean;
  endedDay?: Day;
  /** Whose life it happened in. */
  lifeId: string;
}
/** A life that was lived here before, for the people who come after. */
export interface PastLife {
  id: string;
  name: string;
  surname: string;
  sex: 'female' | 'male';
  born: Day;
  died: Day;
  city: City;
  area: string;
  /** What they are remembered as, in a few words. */
  as: string;
  /** Standing of the name when they died, 0–100. */
  standing: number;
  /** People who outlived them and may be met. */
  family: { name: string; surname: string; sex: 'female' | 'male'; born: Day; relation: string }[];
  /** People who hated them. */
  enemies: { name: string; surname: string; sex: 'female' | 'male'; born: Day }[];
}
export interface UniverseState {
  /** This world's own luck: the seed of the first life in it. */
  seed: string;
  facts: WorldFact[];
  lives: PastLife[];
  future?: FutureState;
  /** Facts that have already come up in a life, by ref, and when. */
  echoed?: Record<string, Day>;
}

export const universeOf = (state: GameState): UniverseState => (state.universe ??= { seed: state.seed, facts: [], lives: [] });
export const factsOf = (state: Pick<GameState, 'universe'>): readonly WorldFact[] => state.universe?.facts ?? [];

/** One life, told apart from every other: ids start again with each new family. */
export const lifeKey = (p: { id: string; birthDay: Day }): string => `${p.id}:${p.birthDay}`;
/** One family line, from its founder. */
const lineKey = (s: GameState): string => (s.legacy[0] ? `${s.legacy[0].id}:${s.legacy[0].birthDay}` : lifeKey(s.player));
export const firmRef = (s: GameState, id: string): string => `firm:${lineKey(s)}:${id}`;

/** Add a fact, or bring the one with this ref up to date. The day it first happened never moves. */
export function remember(state: GameState, fact: Omit<WorldFact, 'lifeId' | 'country'> & { country?: Country }): WorldFact {
  const { facts } = universeOf(state);
  const old = facts.find((f) => f.ref === fact.ref);
  if (old) {
    old.title = fact.title;
    old.text = fact.text;
    if (fact.open) { old.open = true; delete old.endedDay; } else if (old.open) { delete old.open; old.endedDay = fact.endedDay ?? state.day; }
    return old;
  }
  const next: WorldFact = { ...fact, country: fact.country ?? state.country, lifeId: lifeKey(state.player) };
  facts.push(next);
  return next;
}
export function endFact(state: GameState, ref: string, day: Day = state.day): void {
  const old = state.universe?.facts.find((f) => f.ref === ref);
  if (old?.open) { delete old.open; old.endedDay = day; }
}

const officeLabel = (id: string): string => officeById(id)?.title ?? id.replace(/_/g, ' ');
const lower = (t: string): string => t.replace(/^./, (c) => c.toLowerCase());
const SERIOUS = /murder|manslaughter|robbery|heist|kidnap|arson|shooting|knife|joint_enterprise|fraud|gang/;
const CASE_WORDS: Record<string, string> = { knife_attack: 'stabbing', joint_enterprise: 'killing', gang_conflict: 'street fight', bank_robbery: 'bank robbery' };

function laws(state: GameState): void {
  const live = new Set<string>();
  for (const [country, book] of Object.entries(state.statutes ?? {}) as [Country, NonNullable<GameState['statutes']>[Country]][]) {
    for (const [id, entry] of Object.entries(book ?? {})) {
      const law = statuteById(id);
      const option = law && statuteOption(id, entry.to);
      if (!law || !option || entry.to === 'as_is') continue;
      const ref = `law:${country}:${id}:${entry.to}:${entry.since}`;
      live.add(ref);
      remember(state, { ref, kind: 'law', day: entry.since, country, title: `${law.title}: ${lower(option.label)}`, open: true, text: `${option.does} ${entry.by === 'decree' ? 'It was signed by one person, without a vote.' : 'It was voted through.'}` });
    }
  }
  for (const f of factsOf(state)) if (f.kind === 'law' && f.open && !live.has(f.ref)) endFact(state, f.ref);
}

const WAR_END: Record<string, string> = { victory: 'It was won.', defeat: 'It was lost.', peace: 'It ended at a table.', ceasefire: 'The guns stopped. Nothing was settled.' };
function wars(state: GameState): void {
  for (const war of state.world?.wars ?? []) {
    const name = warCountry(war.targetId)?.name ?? war.targetId.replace(/_/g, ' ');
    const dead = war.casualties > 0 ? ` ${war.casualties.toLocaleString('en-GB')} people were killed or hurt.` : '';
    const taken = war.campaign?.regions.filter((r) => r.control === 'taken').map((r) => r.name) ?? [];
    remember(state, {
      ref: `war:${war.targetId}:${war.startedDay}`, kind: 'war', day: war.startedDay, title: `The war with ${name}`, open: war.endedDay === undefined, endedDay: war.endedDay,
      text: `${war.endedDay === undefined ? `${countryProfile(state.country).name} has been fighting since ${yearOfDay(war.startedDay)}.` : `${WAR_END[war.campaign?.outcome ?? ''] ?? 'It ended.'}`}${dead}${taken.length ? ` ${taken.join(' and ')} changed hands.` : ''}`,
    });
  }
}

const SIZE: Record<string, string> = { neighbourhood: 'one part of town', city: 'the whole city', national: 'the whole country', global: 'half the world' };
function firms(state: GameState): void {
  for (const c of state.business?.companies ?? []) {
    const gone = Boolean(c.folded) || c.status === 'exited';
    // A firm handed down keeps the name of whoever started it.
    const starter = state.universe?.lives.find((l) => l.id === state.universe?.facts.find((f) => f.ref === firmRef(state, c.id))?.lifeId)?.name ?? fullName(state.player);
    remember(state, {
      ref: firmRef(state, c.id), kind: 'business', day: c.founded, city: c.city, area: c.neighbourhood, title: c.name, open: !gone,
      text: `Founded by ${starter} in ${c.neighbourhood}, ${yearOfDay(c.founded)}. ${c.folded ? 'It went under.' : gone ? 'It was sold on.' : `It trades across ${SIZE[c.scaleTier ?? 'neighbourhood'] ?? 'town'} and employs ${c.staff.toLocaleString('en-GB')}.`}`,
    });
  }
}

function cases(state: GameState): void {
  const year = yearOfDay(state.day);
  for (const c of state.justiceLedger ?? []) {
    const ref = `case:${lineKey(state)}:${c.caseId}`;
    const known = factsOf(state).some((f) => f.ref === ref);
    // Two years without an arrest is a cold case. A solved one matters only if it was cold first.
    const cold = (c.status === 'unsolved' || c.status === 'investigating') && year - c.year >= 2;
    if ((!cold && !known) || !SERIOUS.test(c.crimeType)) continue;
    const what = CASE_WORDS[c.crimeType] ?? c.crimeType.replace(/_/g, ' ');
    remember(state, {
      ref, kind: 'case', day: Math.min(state.day, dayFromYmd(c.year, 7, 1)), city: c.city, title: `The ${c.year} ${what}`, open: cold,
      text: cold ? `Nobody was ever charged. The file is still in a box somewhere in ${cityName(c.city)}.` : c.status === 'convicted' ? 'It took years, but somebody went to prison for it.' : 'The file was closed without anybody going to prison.',
    });
  }
}

/** An area is worth a line when it has moved a long way from where the record left it. */
function areas(sim: Sim): void {
  const { state } = sim;
  for (const now of state.crimeWorld?.areas ?? []) {
    if (!now.simulated) continue;
    const then = historicalArea(sim.content, now.city, now.district, lastSourcedYear(sim.content, now.city));
    if (!then) continue;
    const dearer = now.gentrificationBp - then.gentrificationBp;
    const poorer = now.deprivationBp - then.deprivationBp;
    const at = { day: state.day, city: now.city, area: now.district };
    if (dearer >= 900) remember(state, { ...at, ref: `area:${now.city}:${now.district}:dear`, kind: 'area', title: `${now.district} got expensive`, open: true, text: `Coffee, then builders, then rents. A lot of the people who grew up in ${now.district} do not live there any more.` });
    else if (dearer < 500) endFact(state, `area:${now.city}:${now.district}:dear`);
    if (poorer >= 1_000) remember(state, { ...at, ref: `area:${now.city}:${now.district}:hard`, kind: 'area', title: `${now.district} went downhill`, open: true, text: `Shops shut and stayed shut in ${now.district}. The council has a plan with a photograph on the front.` });
    else if (poorer < 500) endFact(state, `area:${now.city}:${now.district}:hard`);
  }
}

function power(state: GameState): void {
  for (const a of state.anchorLog ?? []) {
    remember(state, { ref: `history:${a.anchor}`, kind: 'history', day: a.day, city: a.city, title: a.note ? a.note.split(/(?<=[.!?])\s/)[0]!.replace(/\.$/, '') : `The ${yearOfDay(a.day)} that was not in the books`, text: a.note ?? 'Things went a different way from here on.' });
  }
  for (const t of state.politics?.terms ?? []) {
    const label = officeLabel(t.officeId);
    remember(state, { ref: `leader:${lifeKey(state.player)}:${t.officeId}:${t.from}`, kind: 'leader', day: t.from, title: `${fullName(state.player)}, ${label}`, open: t.to === undefined && !state.ended, endedDay: t.to, text: `In office from ${yearOfDay(t.from)}${t.to === undefined ? '' : ` to ${yearOfDay(t.to)}`}.` });
  }
  const { regime } = state.politics ?? {};
  if (regime) remember(state, { ref: `leader:${lifeKey(state.player)}:rule:${regime.since}`, kind: 'leader', day: regime.since, title: `The rule of ${fullName(state.player)}`, open: !state.ended, text: `No elections from ${yearOfDay(regime.since)}. ${regime.purges > 0 ? 'People disappeared.' : 'People were careful what they said on the telephone.'}` });
}

/** Read this life's marks off the state. Safe to run as often as you like: the same thing is only ever one fact. */
export function recordWorld(sim: Sim): void {
  laws(sim.state);
  wars(sim.state);
  firms(sim.state);
  cases(sim.state);
  areas(sim);
  power(sim.state);
}

/** What somebody is remembered as: the biggest true thing about them. */
export function rememberedAs(state: GameState): string {
  const p = state.player;
  const top = state.politics?.terms?.at(-1);
  const firm = [...(state.business?.companies ?? [])].sort((a, b) => (b.valuation.units > a.valuation.units ? 1 : -1))[0];
  if (factsOf(state).some((f) => f.ref.startsWith(`leader:${lifeKey(p)}:rule:`))) return 'who ruled without a vote';
  if (state.royalty?.active) return 'of the royal family';
  if (top) return `once ${officeLabel(top.officeId)}`;
  if ((state.fameLayer?.reach?.national ?? 0) >= 45) return 'who was famous';
  if (p.paths.crime.rank >= 3) return 'who ran the streets';
  if (firm) return `who started ${firm.name}`;
  if ((p.paths.crime.convictions ?? 0) > 0) return 'who went to prison';
  return `of ${p.neighbourhood}`;
}

/** Close a life's entry in the world's book. Runs at death, once. */
export function recordLife(sim: Sim): void {
  const s = sim.state;
  const u = universeOf(s);
  recordWorld(sim);
  const p = s.player;
  if (u.lives.some((l) => l.id === lifeKey(p))) return;
  const living = Object.values(s.npcs).filter((n) => n.deathDay === undefined);
  const brief = (n: (typeof living)[number]) => ({ name: n.firstName, surname: n.surname, sex: n.sex, born: n.birthDay });
  u.lives.push({
    id: lifeKey(p), name: fullName(p), surname: p.surname, sex: p.sex, born: p.birthDay, died: p.deathDay ?? s.day, city: s.city, area: p.neighbourhood, as: rememberedAs(s),
    standing: s.family?.reputation ?? 50,
    family: living.filter((n) => n.relation === 'child' || n.relation === 'grandchild' || n.relation === 'great_grandchild').slice(0, 12).map((n) => ({ ...brief(n), relation: n.relation! })),
    enemies: living.filter((n) => n.nemesis || n.grudge >= 12).sort((a, b) => Number(b.nemesis) - Number(a.nemesis) || b.grudge - a.grudge).slice(0, 4).map(brief),
  });
  remember(s, { ref: `life:${lifeKey(p)}`, kind: 'life', day: p.birthDay, city: s.city, area: p.neighbourhood, title: `${fullName(p)}, ${rememberedAs(s)}`, text: `Born ${formatDate(p.birthDay, s.region)}. Died ${formatDate(p.deathDay ?? s.day, s.region)}${p.deathCause ? `, ${p.deathCause}` : ''}.` });
  for (const f of u.facts) if (f.kind === 'leader' && f.open && f.lifeId === lifeKey(p)) endFact(s, f.ref);
}
