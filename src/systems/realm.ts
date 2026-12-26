/**
 * Running a country: its regions, its money, the people you put in charge, what you build and who you fall out with.
 * It belongs to whoever leads (a prime minister, a president, a chancellor, a ruler), and is put away when they stop.
 * Laws stay in systems/statutes.ts, wars in systems/war.ts and a ruler's own troubles in systems/rulerEvents.ts; this
 * reads all three. Rolls come from a stream keyed by the save, the matter and the day. Pure.
 */
import { yearOfDay, ymdFromDay } from '../engine/calendar';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { log, systemCard } from '../engine/events';
import { currencySymbol, toMajor } from '../engine/money';
import { createRng, type RandomStream } from '../engine/rng';
import { ageOf, clamp, fullName, isAlive, playerAge, type Sim } from '../engine/sim';
import type { Card, GameState, Npc } from '../engine/state';
import { byCountry, countryProfile } from '../world/countries';
import { DEPTS, FIXED, LEVELS, TAX, deptOf, nationsFor, projectDef, PROJECTS, regionsIn, type NationDef, type ProjectDef, type RegionDef } from '../data/realm';
import { COUNTRY_SHAPES } from '../data/countryShapes';
import { officeById } from '../paths/politicsOffices';
import { politicsOf, resignOffice } from '../paths/politics';
import { person } from './ordinary/kit';
import { statuteOf } from './statutes';
import { startWarCampaign, warCountry } from './war';
import { land } from './fronts';
import { endRule, lawsInForce } from './lawmaking';
import type { Dept, Level, MinisterState, NationId, NationState, ProjectId, RealmState, RegionState } from './realmTypes';

export const REALM_CARD = 'realm_';
export const MOVES = 2;
export const MOST_OWED = 1200;

export type LeaderKind = 'elected' | 'ruler' | 'crown';
export function leaderKind(s: GameState): LeaderKind | undefined {
  if (s.politics?.regime) return s.royalty?.active && s.royalty.rank === 'monarch' ? 'crown' : 'ruler';
  return officeById(s.politics?.office?.officeId)?.tier === 'executive' ? 'elected' : undefined;
}

const rngOf = (sim: Sim, key: string): RandomStream => createRng(`${sim.state.seed}:realm:${key}:${sim.state.day}`, 'political');
const monthOf = (s: GameState): number => { const d = ymdFromDay(s.day); return d.year * 12 + d.month; };
const live = (s: GameState) => (s.world?.wars ?? []).filter((w) => w.endedDay === undefined);
const near = (from: number, to: number, share: number): number => from + (to - from) * share;

/** A steady number from words, for things nobody has met yet. */
function dice(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function found(s: GameState): RealmState {
  const year = yearOfDay(s.day);
  return {
    country: s.country, since: s.day, budget: { health: 2, schools: 2, police: 2, army: 2, works: 2 }, quality: { health: 50, schools: 50, police: 50, army: 50, works: 48 },
    bank: 150, owed: 300, prices: 6,
    regions: Object.fromEntries(regionsIn(s.country, year).map((r) => [r.id, { mood: Math.round(48 + r.jobs * 0.5 + dice(`${s.seed}:${r.id}:${s.day}`) * 8 - 4), jobs: 50 + r.jobs, crime: 45 + r.crime, boost: 0, built: 0 }])),
    ministers: {}, projects: [], done: [],
    nations: Object.fromEntries(nationsFor(s.country).map((n) => [n.id, { trust: n.base[s.country], term: termOf(s, n), memory: [] }])),
    moves: { month: 0, used: 0 }, bad: 0, news: [], applied: {}, lastCard: s.day,
  };
}

/** Looks without writing, so opening the page never changes a save. */
export const realmView = (s: GameState): RealmState | undefined => (!leaderKind(s) ? undefined : s.realm?.country === s.country ? s.realm : found(s));
const realmOf = (sim: Sim): RealmState => { const s = sim.state; if (s.realm?.country !== s.country) { if (s.realm) unapply(s, s.realm); s.realm = found(s); } return s.realm!; };

const tell = (sim: Sim, r: RealmState, text: string, good?: boolean): void => { r.news = [{ day: sim.state.day, text, ...(good === undefined ? {} : { good }) }, ...r.news].slice(0, 14); };
export const regionName = (s: GameState, id: string | undefined): string => regionsIn(s.country, 9999).find((r) => r.id === id)?.name ?? countryProfile(s.country).name;
const inText = (name: string): string => name.replace(/^The /, 'the ');

// ---------------------------------------------------------------------------------------------------------------------
// Money

const WORKERS = { UK: 25, US: 100, DE: 30 } as const;
/** So many hundredths of a month's income, in the country's own money. */
export function inMoney(sim: Pick<Sim, 'state' | 'economy'>, points: number): string {
  const s = sim.state;
  const pay = sim.economy.averageWeeklyEarnings(s.country, s.day);
  const millions = Math.abs((toMajor(pay, s.day) * 4.33 * byCountry(s.country, WORKERS) * 0.34 * points) / 100);
  const mark = currencySymbol(pay.currency, s.day);
  const [n, word] = millions >= 1000 ? [millions / 1000, 'billion'] : [millions, 'million'];
  return `${points < 0 ? '−' : ''}${mark}${mark.length > 1 ? ' ' : ''}${n >= 100 ? Math.round(n) : n >= 10 ? Math.round(n) : Math.round(n * 10) / 10} ${word}`;
}

const people = (s: GameState): readonly RegionDef[] => regionsIn(s.country, yearOfDay(s.day));
function average(s: GameState, r: RealmState, of: (x: RegionState) => number): number {
  let n = 0; let w = 0;
  for (const d of people(s)) { const x = r.regions[d.id]; if (x) { n += of(x) * d.people; w += d.people; } }
  return w ? n / w : 50;
}
export const nationMood = (s: GameState, r: RealmState): number => average(s, r, (x) => x.mood);

export interface Books { in: { label: string; points: number }[]; out: { label: string; points: number }[]; net: number }
/** One month of the country's money, line by line. */
export function books(s: GameState, r: RealmState): Books {
  const tax = TAX[statuteOf(s, 'income_tax')] ?? TAX.as_is!;
  const jobs = average(s, r, (x) => (x.occupied ? 0 : x.jobs));
  const nations = Object.values(r.nations) as NationState[];
  const trade = nations.filter((n) => n.trade && !n.ban).length * 2.2; const bans = nations.filter((n) => n.ban).length * 2.6 + Math.min(2, s.world?.sanctions?.length ?? 0) * 2.5;
  const income = [{ label: 'Tax', points: 100 * tax.take * (0.62 + jobs * 0.0076) }, ...(trade ? [{ label: 'Trade deals', points: trade }] : [])];
  const wars = live(s).length;
  const out = [
    ...DEPTS.map((d) => ({ label: d.name, points: d.share * LEVELS[r.budget[d.id]]!.cost })), { label: 'Pensions and the rest', points: FIXED },
    ...(r.projects.some((p) => !p.paused) ? [{ label: 'Big projects', points: r.projects.reduce((n, p) => n + (p.paused ? 0 : projectDef(p.id).cost), 0) }] : []),
    ...(wars ? [{ label: wars === 1 ? 'The war' : 'The wars', points: wars * 11 }] : []), ...(bans ? [{ label: 'Lost trade', points: bans }] : []),
    ...(r.owed > 0 ? [{ label: 'Interest', points: r.owed * 0.006 }] : []),
  ];
  return { in: income, out, net: income.reduce((n, x) => n + x.points, 0) - out.reduce((n, x) => n + x.points, 0) };
}

// ---------------------------------------------------------------------------------------------------------------------
// What moves a region

const PROUD: Partial<Record<ProjectId, number>> = { space: 7, capital: 2 };
const YEARS = 365;
const recent = (r: RealmState, s: GameState, years: number): number => r.done.reduce((n, d) => n + (s.day - d.day < years * YEARS ? PROUD[d.id] ?? 0 : 0), 0);
/** Everything that pushes a region's mood up or down, biggest first. The page shows these, so a bad mood is never a mystery. */
export function reasons(s: GameState, r: RealmState, id: string): { text: string; points: number }[] {
  const def = people(s).find((d) => d.id === id); const x = r.regions[id];
  if (!def || !x) return [];
  if (x.occupied) return [{ text: 'there is an army in the streets, and it is not yours', points: -60 }];
  const q = (d: Dept) => r.quality[d] - 50;
  const cared = def.cares === 'jobs' ? 0 : q(def.cares) * 0.42;
  const list: { text: string; points: number }[] = [];
  const add = (points: number, good: string, bad: string): void => { if (Math.abs(points) >= 1) list.push({ text: points > 0 ? good : bad, points }); };
  if (def.cares !== 'jobs') add(cared, deptOf(def.cares).good, deptOf(def.cares).poor);
  for (const d of DEPTS) if (d.id !== def.cares) add(q(d.id) * (d.id === 'army' ? 0.03 : 0.12), d.good, d.poor);
  add((x.jobs - 50) * (def.cares === 'jobs' ? 0.8 : 0.5), 'there is work', x.jobs < 30 ? 'there is no work' : 'there is not enough work');
  add(-(x.crime - 45) * 0.35, 'it is safe', 'there is too much crime');
  add(-r.prices * 0.35, '', 'everything costs too much');
  const tax = TAX[statuteOf(s, 'income_tax')]?.mood ?? 0; add(tax, 'taxes are low', 'taxes are too high');
  add(clamp(lawsInForce(s).filter((l) => l.law.id !== 'income_tax').reduce((n, l) => n + (l.option.approval ?? 0), 0) * 0.6, -14, 10), 'they like your laws', 'they hate your laws');
  add(-live(s).reduce((n, w) => n + w.weariness, 0) * 0.16, '', 'they want the war to end');
  const next = COUNTRY_SHAPES[r.country].regions.find((g) => g.id === id)?.next ?? [];
  const angry = next.filter((n) => (r.regions[n]?.mood ?? 50) < 28);
  if (angry.length) add(-3 * angry.length, '', `the trouble in ${inText(regionName(s, angry[0]))} is spreading`);
  add(x.boost, 'they remember what you did for them', 'they remember what you did');
  add(recent(r, s, 5), 'they are proud of what you built', '');
  if (s.politics?.regime) add(s.politics.regime.martialLaw ? -10 : -4, '', s.politics.regime.martialLaw ? 'there are soldiers on the corner' : 'nobody asked them');
  // Anger the wider game already carries, apart from what this put there itself.
  add(clamp(-((s.policyModifiers.unrestBp - (r.applied.unrestBp ?? 0)) / 220), -9, 5), 'nobody is stirring them up', 'people are angry with the government');
  return list.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
}
export type Temper = 'good' | 'fine' | 'uneasy' | 'angry' | 'riot';
export const temper = (mood: number): Temper => (mood >= 62 ? 'good' : mood >= 45 ? 'fine' : mood >= 30 ? 'uneasy' : mood >= 18 ? 'angry' : 'riot');

function moveRegions(sim: Sim, r: RealmState): void {
  const s = sim.state;
  const tax = TAX[statuteOf(s, 'income_tax')] ?? TAX.as_is!;
  const nations = Object.values(r.nations) as NationState[];
  const abroad = nations.filter((n) => n.trade && !n.ban).length * 1.2 - nations.filter((n) => n.ban).length * 1.6;
  for (const def of people(s)) {
    const x = (r.regions[def.id] ??= { mood: 42, jobs: 50 + def.jobs, crime: 45 + def.crime, boost: 0, built: 0 });
    if (x.occupied) { x.mood = near(x.mood, 4, 0.4); x.jobs = near(x.jobs, 10, 0.3); continue; }
    const was = temper(x.mood);
    const work = 50 + def.jobs + (r.quality.works - 50) * 0.3 + (r.quality.schools - 50) * 0.12 + x.built + abroad + tax.jobs - r.prices * 0.16 + clamp((s.policyModifiers.marketBp - (r.applied.marketBp ?? 0)) / 250, -6, 6) - (was === 'riot' ? 8 : 0);
    x.jobs = clamp(near(x.jobs, work, 0.07), 0, 100);
    const crime = 45 + def.crime - (r.quality.police - 50) * 0.45 - (x.jobs - 50) * 0.35 + (was === 'riot' ? 14 : was === 'angry' ? 5 : 0) - (s.politics?.regime?.martialLaw ? 10 : 0);
    x.crime = clamp(near(x.crime, crime, 0.1), 0, 100);
    const target = 51 + reasons(s, r, def.id).reduce((n, w) => n + w.points, 0);
    x.mood = clamp(near(x.mood, clamp(target, 0, 100), 0.13), 0, 100);
    x.boost *= 0.88; if (Math.abs(x.boost) < 0.4) x.boost = 0;
    const now = temper(x.mood);
    if (now === 'riot' && was !== 'riot') tell(sim, r, `${def.name}: shops shut and windows go in. ${why(s, r, def.id)}`, false);
    else if (now === 'angry' && was !== 'angry' && was !== 'riot') tell(sim, r, `${def.name} has had enough. ${why(s, r, def.id)}`, false);
    else if (now === 'good' && was !== 'good') tell(sim, r, `${def.name} is happy with you. ${why(s, r, def.id)}`, true);
    if (x.promise && s.day >= x.promise.by) {
      const kept = r.quality[x.promise.dept] >= 60;
      x.boost += kept ? 9 : -14;
      tell(sim, r, kept ? `You kept your word in ${inText(def.name)}, and they noticed.` : `You told ${inText(def.name)} the ${deptOf(x.promise.dept).name.toLowerCase()} would be better by now. They are not.`, kept);
      delete x.promise;
    }
  }
}
/** The reasons in one line: what is wrong if the mood is low, what is right if it is high. */
export function why(s: GameState, r: RealmState, id: string): string {
  const low = (r.regions[id]?.mood ?? 50) < 50;
  const top = reasons(s, r, id).filter((x) => (low ? x.points < 0 : x.points > 0)).slice(0, 2).map((x) => x.text);
  if (!top.length) return 'Nothing much to say either way.';
  return `${top.join(', and ').replace(/^./, (c) => c.toUpperCase())}.`;
}

/** Whoever runs the place day to day: a mayor, a governor, a union man. They change every few years. */
export function bossOf(s: GameState, r: RealmState, id: string): { name: string; says: string } {
  const turn = Math.floor((s.day + dice(`${s.seed}:${id}`) * 1600) / 1600); const d = (k: string) => dice(`${s.seed}:boss:${id}:${turn}:${k}`);
  const female = d('sex') < (yearOfDay(s.day) < 1975 ? 0.08 : 0.42);
  const mood = r.regions[id]?.mood ?? 50;
  const says = r.regions[id]?.occupied ? 'has not been heard from since they came' : mood >= 62 ? 'tells everybody you are old friends' : mood >= 45 ? 'answers when you ring' : mood >= 30 ? 'rings you every week to complain' : mood >= 18 ? 'has stopped taking your calls' : 'was seen at the front of the march';
  return { name: `${pickOf(FIRST[female ? 'female' : 'male'], d('first'))} ${pickOf(LAST, d('last'))}`, says };
}

// ---------------------------------------------------------------------------------------------------------------------
// Ministers

export interface Candidate { key: string; name: string; note: string; tags: string[]; known?: string }
interface Spec extends Candidate { skill: number; loyal: number; sex: Npc['sex']; age: number }
const FIRST = { male: ['Edmund', 'Victor', 'Leon', 'Martin', 'Rafi', 'Hugh', 'Conrad', 'Samuel'], female: ['Ruth', 'Imogen', 'Clara', 'Nadia', 'Helen', 'Marta', 'Judith', 'Esther'] } as const;
const LAST = ['Averill', 'Brandt', 'Caldecott', 'Desai', 'Falk', 'Grieve', 'Hollis', 'Kerrigan', 'Lomax', 'Navarro', 'Osei', 'Renner', 'Stanhope', 'Varga', 'Weiss'];
const skillWord = (n: number, dept: Dept): string => (n >= 72 ? `Once ${deptOf(dept).past}, well` : n >= 55 ? 'Has done something like it' : n >= 40 ? 'Will learn on the job' : 'Has never done anything like it');
const pickOf = <T>(list: readonly T[], roll: number): T => list[Math.min(list.length - 1, Math.floor(roll * list.length))]!;

function specs(sim: Sim, dept: Dept): Spec[] {
  const s = sim.state; const r = realmView(s);
  const seated = new Set(Object.values(r?.ministers ?? {}).map((m) => m!.npcId));
  const turn = Math.floor(s.day / 180);
  const strangers = [0, 1].map((i): Spec => {
    const d = (k: string) => dice(`${s.seed}:minister:${dept}:${turn}:${i}:${k}`);
    const sex = d('sex') < (yearOfDay(s.day) < 1975 ? 0.12 : 0.45) ? 'female' as const : 'male' as const;
    const skill = Math.round(i === 0 ? 62 + d('skill') * 28 : 40 + d('skill') * 26); const loyal = Math.round(i === 0 ? 26 + d('loyal') * 26 : 52 + d('loyal') * 28);
    return { key: `new:${i}`, name: `${pickOf(FIRST[sex], d('first'))} ${pickOf(LAST, d('last'))}`, sex, age: 41 + Math.floor(d('age') * 24), skill, loyal, note: `${skillWord(skill, dept)}.`, tags: [i === 0 ? 'Not one of your people' : 'One of your people'] };
  });
  const known = Object.values(s.npcs).filter((n) => isAlive(n) && !seated.has(n.id) && ageOf(n, s.day) >= 25 && ageOf(n, s.day) < 78 && n.relationship >= 25 && (n.relation || n.bond === 'spouse' || n.bond === 'friend' || n.bond === 'partner'))
    .sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id)).slice(0, 3)
    .map((n): Spec => { const skill = Math.round(22 + dice(`${n.id}:${dept}`) * 48); const kin = Boolean(n.relation) || n.bond === 'spouse'; return { key: `npc:${n.id}`, known: n.id, name: fullName(n), sex: n.sex, age: ageOf(n, s.day), skill, loyal: clamp(Math.round(48 + n.relationship / 2), 0, 98), note: `${skillWord(skill, dept)}.`, tags: [kin ? 'Family. The papers will mind' : 'A friend', 'Loyal'] }; });
  return [...strangers, ...known];
}
export const candidates = (sim: Sim, dept: Dept): Candidate[] => specs(sim, dept).map(({ key, name, note, tags, known }) => ({ key, name, note, tags, ...(known ? { known } : {}) }));
export const ministerWord = (m: MinisterState): string => (m.skill >= 72 ? 'Very good at it' : m.skill >= 55 ? 'Good at it' : m.skill >= 40 ? 'Getting by' : 'Out of their depth');
export const loyalWord = (m: MinisterState): string => (m.loyal >= 70 ? 'Would do anything for you' : m.loyal >= 45 ? 'On your side' : m.loyal >= 25 ? 'Keeps looking at your chair' : 'Wants you gone');

// ---------------------------------------------------------------------------------------------------------------------
// Other countries

const TERM = 1900;
const termOf = (s: GameState, n: NationDef): number => Math.floor((s.day + dice(`${s.seed}:${n.id}`) * TERM) / TERM);
/** Who runs it now, and what sort of person they are. */
export function leaderOf(s: GameState, n: NationDef): { name: string; temper: 'warm' | 'cold' | 'proud' } {
  const t = termOf(s, n);
  return { name: `${n.title(yearOfDay(s.day))} ${pickOf(n.names, dice(`${s.seed}:${n.id}:${t}`))}`, temper: pickOf(['warm', 'cold', 'proud'] as const, dice(`${s.seed}:${n.id}:${t}:temper`)) };
}
export const trustWord = (t: number): string => (t >= 60 ? 'A real friend' : t >= 30 ? 'Friendly' : t >= 5 ? 'Polite' : t >= -25 ? 'Cool' : t >= -55 ? 'Hostile' : 'An enemy');
const remember = (sim: Sim, n: NationState, text: string): void => { n.memory = [{ day: sim.state.day, text }, ...n.memory].slice(0, 5); };

// ---------------------------------------------------------------------------------------------------------------------
// What you can do

export type RealmMove = 'budget' | 'borrow' | 'print' | 'repay' | 'visit' | 'send_money' | 'send_police' | 'promise' | 'appoint' | 'sack' | 'build' | 'stop' | 'trade' | 'ally' | 'help' | 'threaten' | 'ban' | 'spy';
export interface MoveArgs { region?: string; dept?: Dept; level?: number; who?: string; project?: ProjectId; nation?: NationId }
/** The ones that take your own time. */
const PERSONAL: ReadonlySet<RealmMove> = new Set(['visit', 'send_money', 'send_police', 'promise', 'trade', 'ally', 'help', 'threaten', 'ban', 'spy']);
export const PRICE: Partial<Record<RealmMove, number>> = { send_money: 22, help: 14, spy: 4 };
export const movesLeft = (s: GameState, r: RealmState): number => MOVES - (r.moves.month === monthOf(s) ? r.moves.used : 0);

/** Why not (undefined = go ahead). */
export function moveBlocker(sim: Sim, what: RealmMove, a: MoveArgs = {}): string | undefined {
  const s = sim.state; const r = realmView(s);
  if (!r) return 'You are not running the country.';
  if (PERSONAL.has(what) && movesLeft(s, r) <= 0) return 'You have done two big things this month. Let some time pass.';
  const cost = PRICE[what] ?? 0;
  if (cost && r.bank < cost) return `It takes ${inMoney(sim, cost)}, and the bank has not got it.`;
  const x = a.region ? r.regions[a.region] : undefined;
  if (['visit', 'send_money', 'send_police', 'promise'].includes(what)) {
    if (!x) return 'There is no such place.';
    if (x.occupied) return 'Another army is there.';
    if (what === 'promise' && x.promise) return 'You have already promised them something.';
  }
  const n = a.nation ? r.nations[a.nation] : undefined;
  if (['trade', 'ally', 'help', 'threaten', 'ban', 'spy'].includes(what)) {
    if (!n) return 'There is no such country.';
    if (what === 'trade' && !n.trade) return n.ban === 'them' ? 'They have cut you off.' : n.trust < 10 ? 'They do not trust you enough yet.' : undefined;
    if (what === 'ally' && !n.ally) return n.trust < 45 ? 'They would need to trust you far more.' : undefined;
    if (what === 'help' && n.ban) return 'Not while you are not speaking.';
  }
  if (what === 'appoint') return !a.dept || !specs(sim, a.dept).some((c) => c.key === a.who) ? 'They are not free any more.' : undefined;
  if (what === 'sack') return a.dept && r.ministers[a.dept] ? undefined : 'There is nobody in that job.';
  if (what === 'print') return s.paced?.realm_print !== undefined && s.day - s.paced.realm_print < 28 ? 'The presses ran this month already.' : undefined;
  if (what === 'borrow') return r.owed + 108 > MOST_OWED ? 'Nobody will lend you any more.' : s.paced?.realm_borrow !== undefined && s.day - s.paced.realm_borrow < 28 ? 'You borrowed this month already.' : undefined;
  if (what === 'repay') return r.owed <= 0 ? 'You owe nothing.' : r.bank < 60 ? `Keep some back. You need ${inMoney(sim, 60)} in the bank first.` : undefined;
  if (what === 'budget') return a.dept && a.level !== undefined && LEVELS[a.level] ? undefined : 'There is no such budget.';
  if (what === 'build') return projectBlocker(s, r, a.project, a.region);
  if (what === 'stop') return r.projects.some((p) => p.id === a.project) ? undefined : 'Nobody is building that.';
  return undefined;
}
function projectBlocker(s: GameState, r: RealmState, id: ProjectId | undefined, region?: string): string | undefined {
  const def = PROJECTS.find((p) => p.id === id); const year = yearOfDay(s.day);
  if (!def || year < def.from || def.not?.includes(s.country) || (def.ruler && !s.politics?.regime)) return 'That cannot be built here.';
  if (r.projects.some((p) => p.id === id)) return 'It is being built now.';
  if (r.done.some((d) => d.id === id && (!def.region || d.regionId === region))) return 'You have built it already.';
  if (r.projects.length >= 2) return 'Two at once is as many as anybody can manage.';
  if (def.region && region !== undefined && (!r.regions[region] || r.regions[region]!.occupied)) return 'It cannot go there.';
  if (id === 'bomb' && byCountry(s.country, { UK: false, US: false, DE: true }) && !s.politics?.regime) return 'The treaties say no, and nobody in your government will sign it.';
  return undefined;
}
export const projectsFor = (s: GameState): readonly ProjectDef[] => { const year = yearOfDay(s.day); return PROJECTS.filter((p) => year >= p.from && !p.not?.includes(s.country) && (!p.ruler || s.politics?.regime)); };

interface Said { ok: boolean; text: string }
function doMove(sim: Sim, what: RealmMove, a: MoveArgs): Said {
  const no = moveBlocker(sim, what, a);
  if (no) return { ok: false, text: no };
  const s = sim.state; const r = realmOf(sim); const p = politicsOf(sim);
  if (PERSONAL.has(what)) r.moves = { month: monthOf(s), used: (r.moves.month === monthOf(s) ? r.moves.used : 0) + 1 };
  r.bank -= PRICE[what] ?? 0;
  const rng = rngOf(sim, `${what}:${a.region ?? a.nation ?? a.dept ?? ''}:${r.moves.used}`);
  const x = a.region ? r.regions[a.region] : undefined; const place = inText(regionName(s, a.region));
  const like = (n: number) => { p.standing.approval = clamp(p.standing.approval + n, 0, 100); };
  switch (what) {
    case 'budget': {
      const d = deptOf(a.dept!); const was = r.budget[d.id]; r.budget[d.id] = a.level as Level;
      return { ok: true, text: was === a.level ? `${d.name}: no change.` : `${d.name}: ${LEVELS[a.level!]!.label.toLowerCase()}. ${a.level! > was ? 'It takes months to show.' : 'They will feel it within the year.'}` };
    }
    case 'borrow': s.paced = { ...s.paced, realm_borrow: s.day }; r.bank += 100; r.owed += 108; return { ok: true, text: `${inMoney(sim, 100)} in the bank by Friday, and ${inMoney(sim, 108)} to pay back. The interest starts today.` };
    case 'print': r.bank += 160; r.prices = clamp(r.prices + 15, 0, 100); s.paced = { ...s.paced, realm_print: s.day }; tell(sim, r, 'The presses ran all weekend. Bread went up on Tuesday.', false); return { ok: true, text: `${inMoney(sim, 160)} that was not there on Friday. Prices will go up everywhere.` };
    case 'repay': { const pay = Math.min(r.owed, Math.max(0, r.bank - 30)); r.bank -= pay; r.owed -= pay; return { ok: true, text: `You pay back ${inMoney(sim, pay)}. ${r.owed <= 0 ? 'The country owes nobody anything.' : `${inMoney(sim, r.owed)} still to go.`}` }; }
    case 'visit': { const warm = 4 + (s.player.attributes.charisma + s.player.attributes.empathy) / 6; x!.boost += warm; like(1); return { ok: true, text: x!.mood < 30 ? `You go to ${place} and they shout at you for an hour. You stay for all of it. A few of them notice that you did.` : `A day in ${place}: a factory, a school, and a great deal of tea. People like that you came.` }; }
    case 'send_money': x!.boost += 13; x!.jobs = clamp(x!.jobs + 4, 0, 100); return { ok: true, text: `The money reaches ${place} by the end of the month. Roofs get mended.` };
    case 'send_police': {
      const hard = Boolean(p.regime); x!.crime = clamp(x!.crime - (hard ? 17 : 12), 0, 100); x!.boost -= hard ? 9 : 3;
      if (temper(x!.mood) === 'riot') x!.mood = 20;
      return { ok: true, text: hard ? `Lorries on the road to ${place} before light. It is quiet by noon.` : `Four hundred extra officers in ${place}. It is safer, and some people would rather it had been doctors.` };
    }
    case 'promise': { const cares = people(s).find((d) => d.id === a.region)!.cares; const dept: Dept = cares === 'jobs' ? 'works' : cares; x!.promise = { dept, by: s.day + 540 }; x!.boost += 8; return { ok: true, text: `You stand in the rain in ${place} and promise them better: ${deptOf(dept).name.toLowerCase()}. You have eighteen months, and they wrote it down.` }; }
    case 'appoint': return appoint(sim, r, a.dept!, a.who!);
    case 'sack': {
      const m = r.ministers[a.dept!]!; const n = s.npcs[m.npcId]; delete r.ministers[a.dept!];
      if (n && isAlive(n)) { n.relationship = clamp(n.relationship - 35, -100, 100); n.grudge = clamp(n.grudge + 6, 0, 100); }
      p.standing.rivals += m.loyal < 60 ? 1 : 0;
      return { ok: true, text: `${n ? n.firstName : 'The minister'} clears the desk in one afternoon and says nothing to the cameras, which is worse.` };
    }
    case 'build': {
      const def = projectDef(a.project!); r.projects.push({ id: def.id, ...(def.region ? { regionId: a.region ?? people(s)[0]!.id } : {}), started: s.day, paid: 0, needs: def.months, late: 0 });
      if (def.id === 'bomb') for (const n of Object.values(r.nations) as NationState[]) n.trust = clamp(n.trust - 6, -100, 100);
      return { ok: true, text: `You cut a ribbon with a pair of very large scissors. ${def.name}: ${Math.round(def.months / 12 * 10) / 10} years, if nothing goes wrong.` };
    }
    case 'stop': { const i = r.projects.findIndex((q) => q.id === a.project); const [gone] = r.projects.splice(i, 1); if (gone?.regionId) r.regions[gone.regionId]!.boost -= 10; like(-2); return { ok: true, text: 'The cranes go home. There is a hole with a fence round it, and your name is on the fence.' }; }
    default: return abroad(sim, r, what, a.nation!, rng);
  }
}

function appoint(sim: Sim, r: RealmState, dept: Dept, who: string): Said {
  const s = sim.state; const spec = specs(sim, dept).find((c) => c.key === who)!;
  const old = r.ministers[dept]; if (old) doMove(sim, 'sack', { dept });
  let npc = spec.known ? s.npcs[spec.known] : undefined;
  if (!npc) {
    npc = person(sim, createRng(`${s.seed}:realm:minister:${dept}:${s.day}`, 'npc'), { from: spec.age, to: spec.age, sex: spec.sex, job: `${deptOf(dept).minister} minister`, liking: Math.round(spec.loyal / 3), context: 'work' });
    const [first, ...rest] = spec.name.split(' '); npc.firstName = first!; npc.surname = rest.join(' ');
  }
  r.ministers[dept] = { npcId: npc.id, since: s.day, skill: spec.skill, loyal: spec.loyal };
  const kin = Boolean(npc.relation) || npc.bond === 'spouse';
  if (kin) { const p = politicsOf(sim); p.standing.approval = clamp(p.standing.approval - 3, 0, 100); p.standing.scandal = clamp(p.standing.scandal + 6, 0, 100); }
  return { ok: true, text: `${spec.name} takes ${deptOf(dept).name.toLowerCase()}. ${kin ? 'The papers print the family tree.' : spec.loyal >= 50 ? 'They have been waiting by the phone.' : 'They do not smile in the photograph.'}` };
}

function abroad(sim: Sim, r: RealmState, what: RealmMove, id: NationId, rng: RandomStream): Said {
  const s = sim.state; const def = nationsFor(s.country).find((n) => n.id === id)!; const n = r.nations[id]!;
  const place = inText(def.name(yearOfDay(s.day))); const Place = def.name(yearOfDay(s.day)); const boss = leaderOf(s, def);
  const shift = (d: number) => { n.trust = clamp(n.trust + d, -100, 100); };
  const heat = (d: number) => { (s.world ??= {}).tension = clamp((s.world.tension ?? 20) + d, 0, 100); };
  switch (what) {
    case 'trade':
      if (n.trade) { n.trade = false; shift(-14); remember(sim, n, 'You tore up a trade deal.'); return { ok: true, text: `You end the deal with ${place}. ${boss.name} reads about it in a newspaper.` }; }
      n.trade = true; if (n.ban === 'you') delete n.ban; shift(5); remember(sim, n, 'You signed a trade deal.');
      return { ok: true, text: `Signed with ${place}. Lorries both ways by the spring.` };
    case 'ally':
      if (n.ally) { n.ally = false; shift(-38); remember(sim, n, 'You walked away from an alliance.'); for (const o of Object.values(r.nations) as NationState[]) if (o !== n) o.trust = clamp(o.trust - 4, -100, 100); return { ok: true, text: `You leave the alliance with ${place}. Everybody else notices how easily you did it.` }; }
      n.ally = true; shift(8); remember(sim, n, 'You became allies.');
      return { ok: true, text: `${boss.name} signs with a fountain pen and keeps it. If one of you is attacked, the other comes.` };
    case 'help': shift(boss.temper === 'proud' ? 7 : 13); remember(sim, n, 'You helped when you did not have to.'); return { ok: true, text: boss.temper === 'proud' ? `The ships reach ${place}. ${boss.name} accepts, stiffly, and will not forget being seen to.` : `The ships reach ${place} in nine days. ${boss.name} rings you up at home.` };
    case 'threaten': {
      heat(5); const scared = rng.chance(clamp(0.5 + (r.quality.army - def.might) / 90 + (r.done.some((d) => d.id === 'bomb') ? 0.2 : 0) - (boss.temper === 'proud' ? 0.2 : 0), 0.05, 0.85));
      shift(scared ? -16 : -24); remember(sim, n, scared ? 'You threatened them, and they gave way.' : 'You threatened them, and it did not work.');
      if (scared) { r.bank += 30; return { ok: true, text: `${boss.name} gives way, in a very short letter. It is worth ${inMoney(sim, 30)}. They will wait for you to be weak.` }; }
      return { ok: true, text: `${boss.name} reads your letter out on the radio, slowly, in a funny voice.` };
    }
    case 'ban':
      if (n.ban === 'you') { delete n.ban; shift(8); remember(sim, n, 'You started trading again.'); return { ok: true, text: `The ports open again. ${Place} says nothing, and sends a ship.` }; }
      n.ban = 'you'; n.trade = false; shift(-28); heat(3); remember(sim, n, 'You cut them off.');
      return { ok: true, text: `Nothing goes to ${place} and nothing comes back. It hurts both of you.` };
    default: {
      const caught = rng.chance(clamp(0.34 - (r.quality.police - 50) / 200 + def.might / 500, 0.1, 0.7));
      if (caught) { shift(-22); heat(4); remember(sim, n, 'They caught your spy.'); return { ok: true, text: `They have your man, and his shoes, and what was in his shoes. ${boss.name} puts all of it on a table for the cameras.` }; }
      const plan = n.trust < -45 ? 'They mean to cut you off within the year' : n.ally && n.trust < 35 ? 'They are looking for a way out of the alliance' : boss.temper === 'warm' ? 'They would like to be asked for more' : boss.temper === 'proud' ? 'They will never forgive being pushed' : 'They only care about the price';
      r.bank += 6; remember(sim, n, 'You read their post. They do not know.');
      return { ok: true, text: `A photograph of a photograph. ${plan}. There were some drawings of an engine too, which your factories are pleased about.` };
    }
  }
}

registerActionHandler('politics', 'realm_move', (sim, request) => {
  const i = request.inputs;
  const said = doMove(sim, String(i.what) as RealmMove, {
    ...(i.region ? { region: String(i.region) } : {}), ...(i.dept ? { dept: String(i.dept) as Dept } : {}), ...(typeof i.level === 'number' ? { level: i.level } : {}),
    ...(i.who ? { who: String(i.who) } : {}), ...(i.project ? { project: String(i.project) as ProjectId } : {}), ...(i.nation ? { nation: String(i.nation) as NationId } : {}),
  });
  return { ok: said.ok, outcome: said.ok ? String(i.what) : 'refused', text: said.text, tags: ['politics', 'realm'] };
});
/** Everything the page can do comes through here. */
export function realmMove(sim: Sim, what: RealmMove, a: MoveArgs = {}): Said {
  const { outcome } = resolveAction(sim, { system: 'politics', kind: 'realm_move', actor: { type: 'player' }, origin: 'player_choice', inputs: { what, ...(a as Record<string, string | number>) }, stream: 'political' });
  return { ok: outcome?.ok ?? false, text: outcome?.text ?? '' };
}

// ---------------------------------------------------------------------------------------------------------------------
// The month

function unapply(s: GameState, r: RealmState): void {
  for (const [k, bp] of Object.entries(r.applied) as [keyof GameState['policyModifiers'], number][]) s.policyModifiers[k] = clamp(s.policyModifiers[k] - bp, -5000, 5000);
  r.applied = {};
}
/** How the country is doing reaches everybody else's life: work, doctors, police, the mood on the street. */
function apply(s: GameState, r: RealmState): void {
  unapply(s, r);
  const jobs = average(s, r, (x) => x.jobs);
  const want: RealmState['applied'] = {
    healthBp: (r.quality.health - 50) * 25, policeHeatBp: (r.quality.police - 50) * 18, employmentAccessBp: (jobs - 50) * 22, marketBp: (jobs - 50) * 10 - r.prices * 3,
    unrestBp: (48 - nationMood(s, r)) * 38, housingCostBp: r.prices * 9,
  };
  for (const [k, bp] of Object.entries(want) as [keyof GameState['policyModifiers'], number][]) {
    const before = s.policyModifiers[k]; s.policyModifiers[k] = clamp(before + Math.round(bp), -5000, 5000); r.applied[k] = s.policyModifiers[k] - before;
  }
}

function moveMoney(sim: Sim, r: RealmState): void {
  const s = sim.state;
  r.bank += books(s, r).net;
  r.prices = Math.max(4, r.prices - 1.6);
  if (r.bank < 0) {
    const lend = Math.min(MOST_OWED - r.owed, Math.max(60, -r.bank + 40));
    if (lend > 0) { r.owed += lend; r.bank += lend; tell(sim, r, `The country ran out of money and borrowed ${inMoney(sim, lend)}.`, false); }
    if (r.bank < 0) {
      r.bank = 0;
      for (const d of DEPTS) r.quality[d.id] = clamp(r.quality[d.id] - 4, 0, 100);
      tell(sim, r, 'Nobody will lend any more. Nurses, teachers and police have not been paid.', false);
    }
  }
  for (const d of DEPTS) {
    const m = r.ministers[d.id]; const n = m && s.npcs[m.npcId];
    if (m && (!n || !isAlive(n))) { delete r.ministers[d.id]; tell(sim, r, `There is nobody running ${d.name.toLowerCase()}.`, false); }
    const seat = r.ministers[d.id];
    const target = LEVELS[r.budget[d.id]]!.target + (seat ? (seat.skill - 45) * 0.32 : -7);
    r.quality[d.id] = clamp(near(r.quality[d.id], clamp(target, 0, 100), 0.065), 0, 100);
  }
}

function moveProjects(sim: Sim, r: RealmState): void {
  const s = sim.state;
  for (const p of [...r.projects]) {
    const def = projectDef(p.id);
    p.paused = r.bank < def.cost && r.owed >= MOST_OWED;
    if (p.paused) continue;
    p.paid += 1;
    const rng = rngOf(sim, `build:${p.id}`);
    if (p.paid > 6 && rng.chance(clamp(0.045 - (r.quality.works - 50) / 1500, 0.012, 0.08))) {
      const more = rng.int(2, 6); p.needs += more; p.late += more;
      tell(sim, r, `${def.name}: ${pickOf(['they have found a Roman bath', 'the ground is wetter than the drawing', 'the steel was the wrong length', 'everybody is waiting for one man called Keith'], rng.next())}. ${more} months late.`, false);
    }
    if (p.paid < p.needs) continue;
    r.projects.splice(r.projects.indexOf(p), 1);
    if (p.id === 'space' && rng.chance(clamp(0.3 - (r.quality.schools - 50) / 160 - (r.quality.works - 50) / 200, 0.06, 0.6))) {
      for (const x of Object.values(r.regions)) x.boost -= 5;
      tell(sim, r, 'It goes up for eleven seconds. The whole country was watching.', false);
      log(sim, { kind: 'milestone', title: 'Eleven seconds', text: 'The rocket goes up, and leans, and is not there any more. Nobody was in it. Children had been let off school to watch.', significance: 4, eventId: 'realm_project' });
      continue;
    }
    r.done.push({ id: p.id, day: s.day, ...(p.regionId ? { regionId: p.regionId } : {}) });
    const all = Object.entries(r.regions); const here = p.regionId ? r.regions[p.regionId] : undefined;
    if (p.id === 'motorway' && here) here.built += 9;
    if (p.id === 'dam') { for (const [, x] of all) x.built += 2; if (here) here.built += 5; }
    if (p.id === 'homes' && here) { here.built += 5; here.boost += 22; }
    if (p.id === 'rail') for (const [, x] of all) x.built += 4;
    if (p.id === 'network') for (const [, x] of all) x.built += x.jobs < 50 ? 7 : 2;
    if (p.id === 'capital' && here) { here.built += 10; here.boost += 10; for (const [, x] of all) if (x !== here) x.boost -= 4; }
    if (p.id === 'bomb') { const f = politicsOf(sim).forces; f.loyalty = clamp(f.loyalty + 8, 0, 100); f.readiness = clamp(f.readiness + 10, 0, 100); for (const n of Object.values(r.nations) as NationState[]) n.trust = clamp(n.trust - 14, -100, 100); }
    const where = p.regionId ? ` in ${inText(regionName(s, p.regionId))}` : '';
    const text = p.id === 'bomb' ? 'A flash a long way out to sea, and a cup rattling on a saucer in a room full of people not looking at each other.' : p.id === 'space' ? 'Somebody from here is up there. You are given a telephone, and it works.' : `It opens on a windy morning${where}${p.late > 8 ? `, ${p.late} months late` : ''}. You cut the ribbon, and there is a small queue of people who simply want to use it.`;
    tell(sim, r, `${def.name}${where} is finished.`, true);
    log(sim, { kind: 'milestone', title: def.name, text, significance: 4, eventId: 'realm_project' });
  }
}

function moveNations(sim: Sim, r: RealmState): void {
  const s = sim.state; const wars = live(s).length;
  for (const def of nationsFor(s.country)) {
    const n = (r.nations[def.id] ??= { trust: def.base[s.country], term: termOf(s, def), memory: [] });
    const Place = def.name(yearOfDay(s.day)); const t = termOf(s, def);
    if (t !== n.term) { n.term = t; n.trust = near(n.trust, def.base[s.country], 0.45); tell(sim, r, `${Place} has a new leader: ${leaderOf(s, def).name}. They have read the file on you.`); }
    const rest = def.base[s.country] + (n.trade ? 10 : 0) + (n.ally ? 16 : 0) - (s.politics?.regime ? 18 : 0) - (wars ? 6 : 0);
    n.trust = near(n.trust, clamp(rest, -100, 100), 0.02);
    const rng = rngOf(sim, `nation:${def.id}`);
    if (!n.ban && n.trust < -48 && rng.chance(0.05)) { n.ban = 'them'; n.trade = false; tell(sim, r, `${Place} has cut you off. Nothing in, nothing out.`, false); }
    else if (n.ban === 'them' && n.trust > -30 && rng.chance(0.08)) { delete n.ban; tell(sim, r, `${Place} is trading with you again.`, true); }
    if (n.trade && n.trust < -20) { n.trade = false; tell(sim, r, `${Place} has ended the trade deal.`, false); }
    if (n.ally && n.trust < 12) { n.ally = false; tell(sim, r, `${Place} has left the alliance.`, false); }
  }
}

/** Once a month, for whoever is running a country. Returns anything that needs an answer. */
export function realmMonthly(sim: Sim): Card[] {
  const s = sim.state;
  if (s.ended) return [];
  const kind = leaderKind(s);
  if (!kind || playerAge(sim) < 18) { if (s.realm) close(sim); return []; }
  if (s.realm && s.realm.country !== s.country) close(sim);
  const r = realmOf(sim);
  moveMoney(sim, r); moveProjects(sim, r); moveNations(sim, r); moveRegions(sim, r);
  // An army you landed on lets go when the war does.
  if (!live(s).length) for (const [id, x] of Object.entries(r.regions)) if (x.occupied) { delete x.occupied; x.mood = 30; x.boost = 6; tell(sim, r, `${regionName(s, id)} is yours again. There is a lot to mend.`, true); }
  const p = politicsOf(sim); const mood = nationMood(s, r);
  p.standing.approval = clamp(near(p.standing.approval, mood, 0.1), 0, 100);
  p.forces.readiness = clamp(near(p.forces.readiness, r.quality.army, 0.05), 0, 100);
  p.forces.loyalty = clamp(near(p.forces.loyalty, r.quality.army * 0.7 + mood * 0.3, 0.035), 0, 100);
  for (const m of Object.values(r.ministers)) if (m) m.loyal = clamp(m.loyal + (mood < 32 ? -1.1 : mood > 58 ? 0.4 : -0.15), 0, 100);
  apply(s, r);
  r.bad = mood < 29 ? r.bad + 1 : Math.max(0, r.bad - 1);
  const card = trouble(sim, r, kind);
  if (card) r.lastCard = s.day;
  return card ? [card] : [];
}

/** You are not in charge any more. The next lot get the keys, and whatever is left in the bank. */
function close(sim: Sim): void {
  const s = sim.state; const r = s.realm!;
  unapply(s, r);
  const years = Math.max(0, (s.day - r.since) / 365.25);
  if (years >= 0.5) {
    const mood = nationMood(s, r);
    const best = Object.entries(r.regions).sort((a, b) => b[1].mood - a[1].mood);
    log(sim, { kind: 'milestone', title: 'What you left behind', text: `${years < 2 ? `${Math.round(years * 12)} months` : `${Math.round(years)} years`} of it. ${mood >= 58 ? 'Most people were better off at the end than at the start.' : mood >= 40 ? 'Some people were better off, and some were not.' : 'It will take them a while to mend.'} They will miss you most in ${inText(regionName(s, best[0]?.[0]))}, and least in ${inText(regionName(s, best.at(-1)?.[0]))}. ${mood < 45 && best.length ? `What they said there: ${why(s, r, best.at(-1)![0]).replace(/^./, (c) => c.toLowerCase())}` : ''}${r.done.length ? ` You built: ${r.done.map((d) => projectDef(d.id).name.toLowerCase()).join(', ')}.` : ''}`, significance: 4, eventId: 'realm_left' });
  }
  delete s.realm;
}

// ---------------------------------------------------------------------------------------------------------------------
// Things that land on the desk

function trouble(sim: Sim, r: RealmState, kind: LeaderKind): Card | undefined {
  const s = sim.state;
  if (s.queue.some((c) => c.eventId.startsWith(REALM_CARD) && !c.outcome)) return undefined;
  const p = politicsOf(sim);
  // A president cannot be sacked by the party: the voters do it, or the calendar does.
  if (kind === 'elected' && r.bad >= 6 && byCountry(s.country, { UK: true, US: false, DE: true })) {
    r.bad = 0;
    const worst = Object.entries(r.regions).sort((a, b) => a[1].mood - b[1].mood)[0]![0];
    return systemCard(sim, `${REALM_CARD}party`, {
      title: 'They have come to see you', category: 'politics', interrupt: 'danger', significance: 4,
      body: `Five of your own ministers, in one car, which they never do. Nobody sits down. They say it is ${inText(regionName(s, worst))} mostly: ${why(s, r, worst).replace(/\.$/, '').toLowerCase()}. They say it cannot go on, and they mean you.`,
      choices: [
        { id: 'fight', label: 'Make them vote on it', hint: 'Win and they are quiet for a year. Lose and you are out tonight.', tags: [p.standing.party >= 50 ? 'You would probably win' : p.standing.party >= 30 ? 'It could go either way' : 'You would probably lose'] },
        { id: 'deal', label: 'Give them what they want', hint: 'More money for hospitals and building, whatever it does to the bank.', tags: ['Costs a lot every month'] },
        { id: 'go', label: 'Go', hint: 'A short speech outside the front door.', tags: ['You leave office'] },
      ],
    });
  }
  if (kind !== 'elected' && r.bad >= 9) {
    r.bad = 0;
    const [id] = Object.entries(r.regions).filter(([, x]) => !x.occupied).sort((a, b) => a[1].mood - b[1].mood)[0] ?? ['']; const mild = p.forces.loyalty;
    return systemCard(sim, `${REALM_CARD}gates`, { title: 'You can hear them from the bedroom', category: 'politics', interrupt: 'danger', significance: 5,
      body: `They have walked from ${inText(regionName(s, id))}, and people joined them on the way. ${why(s, r, id)} The square is full, and the streets into the square are full. The officer at your gate is very young, and is looking at you, not at them.`,
      choices: [
        { id: 'bread', label: 'Go out and promise them everything', hint: 'And then you have to do it.', tags: ['Costs a lot every month', 'It will probably work'] },
        { id: 'fire', label: 'Clear the square', hint: 'It depends what the officer does.', tags: [mild >= 60 ? 'They would probably do it' : mild >= 35 ? 'They might not do it' : 'They would probably not do it', 'Nobody will forget'] },
        { id: 'fly', label: 'Leave by the kitchen', hint: 'There is a helicopter.', tags: ['You lose power', 'You live'] },
      ] });
  }
  const rng = rngOf(sim, 'desk');
  if (invaded(sim, r, rng)) return undefined;
  if (s.day - r.lastCard < 120) return undefined;
  const seats = (Object.entries(r.ministers) as [Dept, MinisterState][]).filter(([, m]) => s.npcs[m.npcId] && isAlive(s.npcs[m.npcId]!));
  const plotter = seats.find(([, m]) => m.loyal < 24);
  if (plotter && rng.chance(0.3)) {
    const [dept, m] = plotter; const n = s.npcs[m.npcId]!;
    return systemCard(sim, `${REALM_CARD}plot:${dept}`, { title: `${n.firstName} has been having dinners`, category: 'politics', interrupt: 'danger', significance: 3, roles: { who: n.id },
      body: `Eleven of them in a month, never the same restaurant twice. ${fullName(n)} runs ${deptOf(dept).name.toLowerCase()} for you, and has been asking people what they would do if there were a vacancy.`,
      choices: [{ id: 'sack', label: `Sack ${n.firstName}`, hint: 'Tonight, by telephone.', tags: ['The job is empty', 'One more enemy'] }, { id: 'buy', label: 'Ask what it would take', hint: 'A bigger budget, usually.', tags: [`${deptOf(dept).name}: more money`, 'Loyal again, for now'] }, { id: 'wait', label: 'Say nothing', hint: 'They may not have the numbers.', tags: ['You could lose your party'] }] });
  }
  if (seats.length && rng.chance(0.035)) {
    const [dept, m] = seats[rng.int(0, seats.length - 1)]!; const n = s.npcs[m.npcId]!;
    return systemCard(sim, `${REALM_CARD}money:${dept}`, { title: `A house by the sea`, category: 'politics', interrupt: 'people', significance: 3, roles: { who: n.id },
      body: `A reporter has rung about ${fullName(n)}, who has a new house with nine bedrooms, on a minister’s pay. ${n.firstName} says it was an aunt. There is no aunt.`,
      choices: [{ id: 'sack', label: 'Sack them before breakfast', tags: ['The job is empty', 'People like it'] }, { id: 'back', label: 'Stand next to them', hint: 'They will owe you for the rest of their life.', tags: ['Loyal', 'The papers will not let go'] }, { id: 'bury', label: 'Have a word with the paper', hint: 'It might work.', tags: ['A gamble'] }] });
  }
  const friend = nationsFor(s.country).find((d) => r.nations[d.id]?.ally);
  if (friend && rng.chance(0.03)) {
    return systemCard(sim, `${REALM_CARD}ally:${friend.id}`, { title: 'Your ally is on the telephone', category: 'politics', interrupt: 'danger', significance: 3,
      body: `${leaderOf(s, friend).name} does not say hello. There is trouble on a border you have to look up, and ${inText(friend.name(yearOfDay(s.day)))} would like to know what the word “alliance” meant.`,
      choices: [{ id: 'send', label: 'Send soldiers', hint: 'Not many. Some will not come back.', tags: ['They will never forget it', 'People will mind'] }, { id: 'kit', label: 'Send money and lorries', tags: [`Costs ${inMoney(sim, 25)}`, 'They will take it'] }, { id: 'no', label: 'Say it is complicated', tags: ['They will never forget it either'] }] });
  }
  const sour = Object.entries(r.regions).filter(([, x]) => x.mood < 24 && !x.occupied)[0];
  if (sour && rng.chance(0.22)) {
    return systemCard(sim, `${REALM_CARD}strike:${sour[0]}`, { title: `${regionName(s, sour[0])} stops`, category: 'politics', interrupt: 'danger', significance: 3,
      body: `No trains, no bins, no buses. ${why(s, r, sour[0])} There are fires in oil drums outside the gates, and somebody has made a very good puppet of you.`,
      choices: [{ id: 'pay', label: 'Pay them more', tags: [`Costs ${inMoney(sim, 35)}`, 'It ends this week'] }, { id: 'wait', label: 'Wait them out', hint: 'They have families, and it is cold.', tags: ['Less work there', 'They will remember'] }, { id: 'break', label: 'Send the police in', tags: ['It ends today', 'Everybody will remember'] }] });
  }
  return undefined;
}

/** A weak army and a bad year abroad. They give a warning first, so it is never out of nowhere. */
function invaded(sim: Sim, r: RealmState, rng: RandomStream): boolean {
  const s = sim.state;
  if (live(s).length || r.quality.army >= 34 || r.done.some((d) => d.id === 'bomb') || (Object.values(r.nations) as NationState[]).some((n) => n.ally)) { if (r.quality.army >= 40) delete r.warned; return false; }
  if (r.warned === undefined) { if (rng.chance(0.04)) { r.warned = s.day; tell(sim, r, 'Ships off the coast, just outside the line, counting your ships. It did not take them long. Your army is in no state.', false); } return false; }
  if (s.day - r.warned < 240 || !rng.chance(0.06)) return false;
  delete r.warned;
  const foe = warCountry('continental_power')!; const war = startWarCampaign(sim, foe);
  const front = land(sim, war, war.campaign!);
  tell(sim, r, `They came before it was light. ${front ? `There is fighting in ${inText(front.name)}.` : ''}`, false);
  log(sim, { kind: 'milestone', title: 'You are attacked', text: `They looked at your army, and waited, and came. ${front ? `The fighting is in ${inText(front.name)}.` : ''}`, significance: 5, eventId: 'realm_attacked' });
  return true;
}

export function resolveRealm(sim: Sim, card: Card, choice: string): string {
  const s = sim.state; const [what, key] = card.eventId.slice(REALM_CARD.length).split(':') as [string, string | undefined];
  if (!leaderKind(s)) return 'It is somebody else’s desk now.';
  const r = realmOf(sim); const p = politicsOf(sim); const rng = rngOf(sim, `card:${what}:${choice}`);
  const like = (n: number) => { p.standing.approval = clamp(p.standing.approval + n, 0, 100); };
  const raise = (d: Dept) => { r.budget[d] = Math.min(4, r.budget[d] + 1) as Level; };
  if (what === 'party') {
    if (choice === 'deal') { raise('health'); raise('works'); p.standing.party = clamp(p.standing.party + 14, 0, 100); return 'They get into the car looking pleased. The Treasury rings eleven minutes later, and you let it ring.'; }
    if (choice === 'fight') {
      if (rng.chance(clamp(0.18 + p.standing.party / 100 + (s.player.attributes.publicSpeaking - 10) / 45, 0.08, 0.9))) { p.standing.party = clamp(p.standing.party + 10, 0, 100); r.bad = -12; return 'You win, by nineteen. Everybody says they voted for you, which cannot be right.'; }
      resignOffice(sim, 'lost the confidence of the party');
      return 'You lose, by four. By nine o’clock there is a van outside, and somebody you have never met is measuring the curtains.';
    }
    resignOffice(sim, 'stepped down');
    return 'You say it in under two minutes and go back in. Behind the door the staff are standing in a line, and they clap, and that is the bit that gets you.';
  }
  if (what === 'gates') {
    if (choice === 'bread') {
      raise('health'); raise('works');
      if (rng.chance(clamp(0.62 + (s.player.attributes.publicSpeaking - 10) / 30, 0.35, 0.92))) { for (const x of Object.values(r.regions)) x.boost += 12; r.bad = -8; return 'You go out with no microphone, so they have to be quiet to hear you. You promise them all of it. They go home, slowly, to see if it is true.'; }
      endRule(sim, 'fallen');
      return 'You get as far as “my friends”. After that it is only noise, and hands, and then a car, and then somebody else’s voice on the radio.';
    }
    if (choice === 'fire') {
      if (rng.chance(clamp(0.1 + p.forces.loyalty / 115, 0.05, 0.9))) { for (const x of Object.values(r.regions)) { x.boost -= 12; x.crime = clamp(x.crime - 6, 0, 100); } r.bad = -5; for (const n of Object.values(r.nations) as NationState[]) n.trust = clamp(n.trust - 15, -100, 100); return 'It takes eleven minutes. In the morning the square is wet, because somebody has washed it.'; }
      endRule(sim, 'fallen');
      return 'The officer takes off their cap and puts it on the wall. Then the gate opens, from the inside.';
    }
    endRule(sim, 'fallen');
    return 'It is a small helicopter. You see the square from above, and it is much bigger than you thought.';
  }
  if (what === 'plot' || what === 'money') {
    const dept = key as Dept; const m = r.ministers[dept]; const n = m && s.npcs[m.npcId];
    if (!m || !n) return 'They have gone already.';
    if (choice === 'sack') { doMove(sim, 'sack', { dept }); if (what === 'money') like(3); return what === 'money' ? `${n.firstName} is gone before the milk. The house by the sea goes up for sale in the spring.` : `${n.firstName} says “I see”, and then nothing, for a long time.`; }
    if (choice === 'buy') { raise(dept); m.loyal = 58; return `More money for ${deptOf(dept).name.toLowerCase()}, as it turns out. ${n.firstName} stops going out for dinner.`; }
    if (choice === 'wait') { if (rng.chance(0.45)) { p.standing.party = clamp(p.standing.party - 18, 0, 100); p.standing.rivals += 1; return `${n.firstName} had the numbers, nearly. You find out how nearly from the front page.`; } m.loyal += 8; return `Nothing comes of it. ${n.firstName} is a little too polite to you for the rest of the year.`; }
    if (choice === 'back') { m.loyal = 92; p.standing.scandal = clamp(p.standing.scandal + 18, 0, 100); like(-4); return `You stand next to ${n.firstName} on the steps. You are both smiling. It is the photograph they will use for everything.`; }
    if (rng.chance(0.55)) { m.loyal = clamp(m.loyal + 15, 0, 100); return 'The story does not appear. The reporter gets a very good job, a long way away.'; }
    p.standing.scandal = clamp(p.standing.scandal + 26, 0, 100); like(-6);
    return 'The story appears, and now it has you in it.';
  }
  if (what === 'ally') {
    const n = r.nations[key as NationId]; if (!n) return '';
    if (choice === 'send') { n.trust = clamp(n.trust + 26, -100, 100); like(-3); p.forces.troops = Math.max(0, p.forces.troops - 300); remember(sim, n, 'Your soldiers came when they asked.'); return 'They go in the spring. Two hundred and sixty of them come home in the autumn, and you meet the plane.'; }
    if (choice === 'kit') { r.bank -= 25; n.trust = clamp(n.trust + 6, -100, 100); remember(sim, n, 'You sent lorries.'); return 'Four hundred lorries, and a letter. The letter is not answered, but the lorries are used.'; }
    n.trust = clamp(n.trust - 34, -100, 100); remember(sim, n, 'They rang, and you said it was complicated.');
    return 'There is a silence, and then the line goes dead, politely.';
  }
  const x = key ? r.regions[key] : undefined; if (!x) return '';
  const place = inText(regionName(s, key));
  if (choice === 'pay') { r.bank -= 35; x.boost += 15; return `Work starts again in ${place} on the Monday. The puppet is on the Treasury’s desk, as a joke, you hope.`; }
  if (choice === 'wait') { x.jobs = clamp(x.jobs - 9, 0, 100); x.boost -= 6; return `Eleven weeks. They go back in the end, and nobody in ${place} buys the newspaper that called it a victory.`; }
  x.mood = 26; x.boost -= 14; like(-3);
  for (const id of COUNTRY_SHAPES[r.country].regions.find((g) => g.id === key)?.next ?? []) if (r.regions[id]) r.regions[id]!.boost -= 4;
  return `It is over by dark. There is one photograph, of a woman holding a flask, and it is in every paper in the world.`;
}
