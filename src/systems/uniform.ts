/**
 * Life in the forces or the intelligence service, around the career in src/paths/paths.ts (which owns pay, rank, tours,
 * call-up and pensions). This adds where you are and who you are with: a branch, a unit, a base, a commanding officer
 * and named mates who are real people and stay in your life afterwards.
 *
 * Everything here rolls on its own private stream, so it never shifts another roll.
 */
import { byRegion } from '../world/countries';
import { formatDate, yearOfDay, yearsBetween } from '../engine/calendar';
import { log } from '../engine/events';
import { pace, tooSoon, YEAR } from '../engine/pace';
import { createRngSet, type RandomStream } from '../engine/rng';
import { clamp, createNpc, isAlive, playerAge, withArticle, type Sim } from '../engine/sim';
import type { GameState, Npc, UniformState } from '../engine/state';
import { inPrison } from '../paths/paths';
import { branchLabel, womensCorps, type UniformBranch } from '../paths/serviceRules';
import { CLEARANCE_LABELS, MAX_RANK, rankTitle } from '../paths/types';

export const BRANCHES: readonly UniformBranch[] = ['army', 'navy', 'air_force'];

interface Base { name: string; near?: boolean; from?: number; to?: number }

const BASES: Record<'uk' | 'us' | 'de', Record<UniformBranch | 'intel', Base[]>> = {
  uk: {
    army: [{ name: 'Woolwich, London', near: true, to: 2030 }, { name: 'Wellington Barracks, London', near: true }, { name: 'Aldershot' }, { name: 'Catterick' }, { name: 'Colchester' }, { name: 'Tidworth' }],
    navy: [{ name: 'Chatham', near: true, to: 1983 }, { name: 'Northwood, London', near: true, from: 1953 }, { name: 'Portsmouth' }, { name: 'Plymouth' }, { name: 'Faslane', from: 1968 }],
    air_force: [{ name: 'RAF Northolt, London', near: true }, { name: 'RAF Lossiemouth', from: 1972 }, { name: 'RAF Waddington' }, { name: 'RAF Brize Norton' }, { name: 'RAF St Mawgan', from: 1951, to: 2008 }],
    intel: [{ name: 'an office near Whitehall', near: true }, { name: 'an office in Mayfair', near: true }, { name: 'a listening post in Cheltenham', from: 1952 }],
  },
  us: {
    army: [{ name: 'Fort Hamilton, Brooklyn', near: true }, { name: 'Fort Dix, New Jersey', near: true }, { name: 'Fort Bragg' }, { name: 'Fort Campbell' }, { name: 'Fort Riley' }, { name: 'Fort Hood', from: 1950 }],
    navy: [{ name: 'the Brooklyn Navy Yard', near: true, to: 1965 }, { name: 'Earle, New Jersey', near: true }, { name: 'Norfolk, Virginia' }, { name: 'San Diego' }, { name: 'Jacksonville' }],
    air_force: [{ name: 'McGuire, New Jersey', near: true }, { name: 'Offutt, Nebraska', from: 1948 }, { name: 'Travis, California', from: 1951 }, { name: 'Langley, Virginia' }],
    intel: [{ name: 'an office above a bank in Manhattan', near: true }, { name: 'headquarters in Virginia', from: 1961 }, { name: 'a wooden building by the Mall in Washington', to: 1961 }],
  },
  de: {
    army: [{ name: 'Munster' }, { name: 'Hammelburg' }, { name: 'Koblenz' }, { name: 'a barracks in Berlin', near: true, from: 1995 }, { name: 'Potsdam', near: true, from: 1991 }],
    navy: [{ name: 'Wilhelmshaven' }, { name: 'Kiel' }, { name: 'Rostock', from: 1991 }],
    air_force: [{ name: 'Fürstenfeldbruck' }, { name: 'Nörvenich', from: 1958 }, { name: 'Gatow, Berlin', near: true, from: 1994 }, { name: 'Laage', from: 1993 }],
    intel: [{ name: 'headquarters in Cologne' }, { name: 'an office in Berlin', near: true }, { name: 'a villa near Bonn', to: 1999 }],
  },
};

const DESKS: { name: string; from?: number; to?: number }[] = [
  { name: 'the Eastern desk', to: 1991 }, { name: 'the Russia desk', from: 1992 }, { name: 'the economic desk' }, { name: 'the watchers' },
  { name: 'the counter-terrorism desk', from: 1970 }, { name: 'the cyber desk', from: 2005 }, { name: 'the Middle East desk', from: 1956 },
];

const inYears = <T extends { from?: number; to?: number }>(list: readonly T[], year: number): T[] => list.filter((x) => (x.from ?? 0) <= year && year <= (x.to ?? 9999));

function unitName(sim: Sim, rng: RandomStream, branch: UniformBranch | 'intel'): string {
  const s = sim.state;
  if (branch === 'intel') return rng.pick(inYears(DESKS, yearOfDay(s.day))).name;
  const corps = womensCorps(s.player.sex, s.region, branch, s.day);
  if (corps) return corps;
  const n = rng.int(1, 4);
  const nth = ['1st', '2nd', '3rd', '4th'][n - 1]!;
  if (branch === 'army') return byRegion(s.region, { uk: `${nth} Battalion, the ${rng.pick(['South Thames', 'Wealden', 'Northmarch', 'Severn Vale'])} Regiment`, us: `${nth} Battalion, ${rng.int(601, 689)}th Infantry`, de: `Panzergrenadierbataillon ${rng.int(601, 689)}` });
  if (branch === 'navy') return byRegion(s.region, { uk: `HMS ${rng.pick(['Marlowe', 'Fenwick', 'Kestrel Bay', 'Harcourt'])}`, us: `USS ${rng.pick(['Halloran', 'Pruitt', 'Delancey', 'Marsh Creek'])}`, de: `Fregatte ${rng.pick(['Oldenmark', 'Elbtal', 'Rügenfels'])}` });
  return byRegion(s.region, { uk: `No. ${rng.int(701, 749)} Squadron`, us: `${rng.int(801, 849)}th Squadron`, de: `Jagdgeschwader ${rng.int(81, 89)}` });
}

/** Which career is running: uniform, intelligence or neither. */
export function servingAs(s: GameState): 'military' | 'intelligence' | undefined {
  const p = s.player.paths;
  return p.military.active ? 'military' : p.intelligence.active ? 'intelligence' : undefined;
}

/** The branch you would join; changing it means nothing once you are in. */
export function chooseBranch(sim: Sim, branch: UniformBranch): void {
  const m = sim.state.player.paths.military;
  if (!m.active) m.branch = branch;
}

function colleague(sim: Sim, rng: RandomStream, boss: boolean): Npc {
  const s = sim.state;
  const age = playerAge(sim);
  const mixed = servingAs(s) === 'intelligence' || yearOfDay(s.day) >= 1995;
  const years = boss ? rng.int(8, 18) : rng.int(-3, 5);
  return createNpc(sim, rng, {
    birthDay: s.day - Math.round(Math.max(18, age + years) * 365.25) - rng.int(0, 300),
    ...(mixed ? {} : { sex: s.player.sex }),
    context: 'work',
    bond: 'acquaintance',
    occupation: servingAs(s) === 'intelligence' ? 'civil servant' : 'in the forces',
    relationship: boss ? rng.int(5, 20) : rng.int(20, 40),
  });
}

function postTo(sim: Sim, rng: RandomStream, opts: { near?: boolean } = {}): UniformState {
  const s = sim.state;
  const as = servingAs(s)!;
  const branch = as === 'intelligence' ? ('intel' as const) : (s.player.paths.military.branch ?? 'army');
  const all = inYears(BASES[s.region][branch], yearOfDay(s.day)).filter((b) => b.name !== s.uniform?.base);
  const wanted = opts.near ? all.filter((b) => b.near) : all;
  const base = rng.pick(wanted.length ? wanted : all);
  const before = s.uniform?.as === as ? s.uniform : undefined;
  // Two of the people you came with move too; the rest you hear from.
  const mates = (before?.mateIds ?? []).filter((id) => isAlive(s.npcs[id]!)).slice(0, 2);
  while (mates.length < 3) mates.push(colleague(sim, rng, false).id);
  s.uniform = {
    as, branch, base: base.name, near: Boolean(base.near), since: s.day,
    unit: before && branch !== 'intel' && rng.chance(0.5) ? before.unit : unitName(sim, rng, branch),
    commanderId: colleague(sim, rng, true).id,
    mateIds: mates,
    contactIds: before?.contactIds ?? [],
    lostIds: before?.lostIds ?? s.uniform?.lostIds ?? [],
    tours: s.uniform?.tours ?? [],
    ...(before?.unitState || s.uniform?.unitState ? { unitState: before?.unitState ?? s.uniform?.unitState } : {}),
  };
  return s.uniform;
}

const POSTING_YEARS = 2.5;

/** Monthly: settle a newcomer in, move them on every few years, and let a tour happen to the people beside you too. */
export function uniformMonthly(sim: Sim, month: number): void {
  const s = sim.state;
  const as = servingAs(s);
  if (!as || inPrison(sim)) return;
  const rng = createRngSet(`${s.seed}:uniform:${month}`).npc;
  const path = s.player.paths[as];
  if (!s.uniform || s.uniform.as !== as || s.uniform.left) {
    postTo(sim, rng);
    delete s.uniform!.left;
  }
  const u = s.uniform!;
  if (as === 'military') {
    u.unitState ??= { readiness: 50, morale: 55, supplies: 55, discipline: 50, decisions: [] };
    const unit = u.unitState;
    if (unit.lastTickMonth !== month) {
      unit.lastTickMonth = month;
      if (path.busy === 'training') {
        unit.readiness = Math.min(100, unit.readiness + 2);
        unit.discipline = Math.min(100, unit.discipline + 2);
        unit.morale = Math.max(0, unit.morale - 1);
      } else if (path.busy === 'deployment') {
        unit.supplies = Math.max(0, unit.supplies - 2);
        unit.morale = Math.max(0, unit.morale - 1);
      } else {
        unit.readiness = Math.min(100, unit.readiness + 1);
        unit.morale = Math.min(100, unit.morale + 1);
      }
    }
  }
  const away = path.busy === 'deployment' || path.busy === 'assignment';
  const last = u.tours.at(-1);
  if (away && (!last || last.to !== undefined)) u.tours.push({ place: path.theatre ?? 'overseas', from: s.day, war: as === 'military' && path.heat >= 60 });
  else if (!away && last && last.to === undefined) {
    last.to = s.day;
    // Somebody you met out there keeps talking to you.
    if (as === 'intelligence' && path.successes > (u.wins ?? 0)) {
      const c = createNpc(sim, rng, { birthDay: s.day - rng.int(26, 55) * 365, context: 'work', bond: 'acquaintance', relationship: 30, occupation: rng.pick(['translator', 'shipping clerk', 'journalist', 'engineer', 'hotel manager']) });
      u.contactIds.push(c.id);
      log(sim, { kind: 'system', title: 'Somebody who talks', text: `${c.firstName} ${c.surname}, ${withArticle(c.occupation ?? 'stranger')} you met in ${last.place}, agrees to write to you. The letters are not about the weather.`, significance: 2, npcIds: [c.id], eventId: 'uniform_contact' });
    }
  }
  u.wins = path.successes;

  if (away && last?.war && last.to === undefined) {
    const mate = u.mateIds.map((id) => s.npcs[id]!).find(isAlive);
    if (mate && rng.chance(0.015)) {
      mate.deathDay = s.day;
      mate.deathCause = `on active service in ${last.place}`;
      mate.tier = 'frozen';
      u.mateIds = u.mateIds.filter((id) => id !== mate.id);
      u.lostIds.push(mate.id);
      s.player.stress = clamp(s.player.stress + 12, 0, 100);
      s.player.happiness = clamp(s.player.happiness - 10, 0, 100);
      log(sim, { kind: 'milestone', title: `${mate.firstName} does not come back`, text: `${mate.firstName} ${mate.surname} is killed in ${last.place}. You are asked to pack the locker, because you are the one who would know what to leave out.`, significance: 4, npcIds: [mate.id], eventId: 'uniform_loss' });
    }
  }
  if (!away) {
    for (const id of u.mateIds) {
      const mate = s.npcs[id]!;
      if (!isAlive(mate)) continue;
      if (mate.relationship < 65) mate.relationship += 1;
      if (mate.relationship >= 50 && mate.bond === 'acquaintance') mate.bond = 'friend';
    }
    // A posting a long way off wears on whoever is at home.
    if (!u.near && month % 3 === 0) {
      const home = Object.values(s.npcs).find((n) => (n.bond === 'spouse' || n.bond === 'partner') && isAlive(n));
      if (home) home.relationship = clamp(home.relationship - 1, -100, 100);
    }
    if (yearsBetween(u.since, s.day) >= 2 && rng.chance(1 / ((POSTING_YEARS - 1) * 12))) {
      const next = postTo(sim, rng);
      const boss = s.npcs[next.commanderId]!;
      log(sim, { kind: 'system', title: `Posted to ${next.base}`, text: `Your things go into the same two bags. ${next.unit}, at ${next.base}, under ${boss.firstName} ${boss.surname}.`, significance: 2, npcIds: [boss.id], eventId: 'uniform_posting' });
    }
  }
}

/** Settle in at once, so the page is never empty on the first day. */
export function ensureUniform(sim: Sim): UniformState | undefined {
  const s = sim.state;
  const as = servingAs(s);
  if (!as) return undefined;
  if (!s.uniform || s.uniform.as !== as || s.uniform.left) {
    postTo(sim, createRngSet(`${s.seed}:uniform:start:${s.player.paths[as].joinedDay ?? s.day}`).npc);
    delete s.uniform!.left;
  }
  if (as === 'military') s.uniform!.unitState ??= { readiness: 50, morale: 55, supplies: 55, discipline: 50, decisions: [] };
  return s.uniform;
}

export function nearerHomeBlocker(sim: Sim): string | undefined {
  const s = sim.state;
  const as = servingAs(s);
  const u = s.uniform;
  if (!as || !u) return 'You are not serving.';
  if (s.player.paths[as].busy) return 'Not while you are away. Ask when you are back.';
  if (u.near) return 'You are already as near home as they send people.';
  if (!inYears(BASES[s.region][u.branch], yearOfDay(s.day)).some((b) => b.near)) return 'There is nothing to be posted to near home.';
  return tooSoon(sim, 'uniform_home', YEAR);
}

/** Ask to be posted nearer home. A commander who likes you helps; asking costs a little either way. */
export function askNearerHome(sim: Sim): string {
  const why = nearerHomeBlocker(sim);
  if (why) return why;
  pace(sim, 'uniform_home', YEAR);
  const s = sim.state;
  const as = servingAs(s)!;
  const path = s.player.paths[as];
  const boss = s.npcs[s.uniform!.commanderId]!;
  const rng = createRngSet(`${s.seed}:uniform:home:${s.day}`).npc;
  path.standing = clamp(path.standing - 8, 0, 100);
  if (!rng.chance(clamp(0.45 + boss.relationship / 150, 0.1, 0.9))) return `${boss.firstName} ${boss.surname} reads the form, says there is a queue, and puts it at the back of the queue.`;
  const next = postTo(sim, rng, { near: true });
  s.player.happiness = clamp(s.player.happiness + 4, 0, 100);
  const text = `${boss.firstName} ${boss.surname} signs it. You move to ${next.base}, close enough to go home at weekends.`;
  log(sim, { kind: 'system', title: `Posted to ${next.base}`, text, significance: 2, npcIds: [boss.id], eventId: 'uniform_posting' });
  return text;
}

/** What stands between you and the next rank, in one sentence. */
export function nextRankLine(sim: Sim): string {
  const s = sim.state;
  const as = servingAs(s);
  if (!as) return '';
  const path = s.player.paths[as];
  if (path.rank >= MAX_RANK) return 'There is no rank above this one that they would give you.';
  if (path.busy === 'training' && path.track !== 'officer') return `Basic training ends on ${formatDate(path.busyUntil ?? s.day, s.region)}. After that you go to a unit, and they start counting.`;
  if (path.busy === 'training') return `${rankTitle(as, { ...path, busy: undefined }, s.region)} is next, on ${formatDate(path.busyUntil ?? s.day, s.region)}, when the course ends.`;
  const title = rankTitle(as, { ...path, rank: path.rank + 1 }, s.region);
  const need = [0, 0, 1, 2, 2, 3][path.rank + 1] ?? 0;
  if (as === 'intelligence' && (path.clearance ?? 0) < need) return `${title} is next. It needs ${CLEARANCE_LABELS[need]} clearance, and you hold ${CLEARANCE_LABELS[path.clearance ?? 0]}.`;
  const due = (path.rankSince ?? s.day) + Math.round(1.5 * (path.rank + 1) * 365.25);
  if (due > s.day) return `${title} is next. Nobody is considered before ${formatDate(due, s.region)}${path.standing < 60 ? ', and your reports need to be better by then' : ''}.`;
  if (path.standing < 100) return `${title} is next. You have served long enough; your reports are not strong enough yet.`;
  return `${title} is next. Your name is before the board, and it could be any month now.`;
}

export function uniformBranchName(sim: Sim): string {
  const s = sim.state;
  return servingAs(s) === 'intelligence' ? byRegion(s.region, { uk: 'The Security Service', us: 'The Agency', de: 'The Verfassungsschutz' }) : branchLabel(s.player.paths.military.branch ?? 'army', s.region, s.day);
}

/** A senior officer has a say in how a war is fought. */
export function commandsForces(s: GameState): boolean {
  const m = s.player.paths.military;
  return m.active && m.track === 'officer' && m.rank >= MAX_RANK;
}

/**
 * Lives saved while there were two forces careers: the newer one had ranks but no pay, tours or pension. Carry the
 * rank over to the real career once, and drop the rest.
 */
export function convertOldService(s: GameState): void {
  const old = s.service;
  delete s.service;
  delete s.spy;
  const paths = s.player.paths;
  if (!old?.active || paths.military.active || paths.intelligence.active) return;
  const path = old.branch === 'intel' ? paths.intelligence : paths.military;
  path.active = true;
  path.joinedDay ??= old.startDay ?? s.day;
  path.rankSince = old.lastBoardDay ?? s.day;
  delete path.leftDay;
  if (old.branch === 'intel') {
    path.rank = [0, 1, 3, 4, 5][old.rank] ?? 0;
    path.clearance = Math.max(path.clearance ?? 0, Math.min(3, old.rank));
  } else {
    path.branch = old.branch;
    path.track = old.rank >= 2 ? 'officer' : 'enlisted';
    path.rank = [0, 2, 2, 4, 5][old.rank] ?? 0;
  }
  path.peakRank = Math.max(path.peakRank, path.rank);
  path.deployments = Math.max(path.deployments ?? 0, old.deployments);
  s.player.job = undefined;
}
