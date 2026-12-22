/**
 * The street layer under the crime path (docs/CRIME_REDESIGN.md §3, §5, §6): who the player works for, on whose ground,
 * how they rise, and which real crews stand across the road. Three levels, each needing somebody above:
 *
 *   street (ranks 0–1)     anybody can start small; a crew needs belonging, an outsider sells to their own circle
 *   supply (ranks 2–3)     needs somebody above: the crew's own link, or a supplier who has come to trust you
 *   organised (ranks 4–5)  needs people: the top of a crew, or one of your own
 *
 * Pure. Rolls come from the street layer's own streams, so nothing here shifts the crime path's own odds.
 */
import { AGE_RULES } from '../engine/ageRules';
import { multiply } from '../engine/money';
import { birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import type { Card, Npc } from '../engine/state';
import type { Crew, CrewMember } from '../contracts/crime';
import { byRegion } from '../world/countries';
import { activeMembers, adjacent, beefWith, cellById, cellsOf, crewById, crewTitle, crewsNear, eraAt, faceOf, formCrew, groundOf, ladderOf, leaderOf, liveCrews, meetPerson, rankName, stirBeef } from '../world/crews';
import { currentTie, ensureStreets, pushArea } from '../world/streets';
import { beAround, BELONGS_AT, closestCrew, crewBlocker, joinCrew, leaveCrew, takeWayOut, voucherFor, waysOut, withArticle } from './belonging';
import { ensureScale, FACTIONS } from './crimeScale';
import { nudge } from './effects';
import { addToStash, awe, card, cash, paths, type ActionDef } from './paths';
import { alive, fullName, hisOf, homeArea, homeCell, myCrew, streetRoll, yearNow } from './streetCore';

const crimeOf = (sim: Sim) => paths(sim).crime;

// ---------------------------------------------------------------------------------------------------------------------
// Where

export interface Place { label: string; district: string; owner?: Crew }

/** Streets and docks everybody in the city knows, for the work that is not done at home. */
const SHOPS = { london: 'Oxford Street', new_york: '34th Street', berlin: 'the Kurfürstendamm' } as const;
const FREIGHT = { london: 'Tilbury', new_york: 'Port Newark', berlin: 'the Westhafen' } as const;

/** Where a job happens: the crew's ground, the player's own patch, or somewhere worth the journey. */
export function placeFor(sim: Sim, opId: string): Place {
  const s = sim.state;
  const home: Place = { label: s.player.neighbourhood, district: s.player.neighbourhood };
  if (opId === 'shoplift') return { ...home, label: SHOPS[s.city] };
  if (opId === 'smuggling') return { ...home, label: FREIGHT[s.city] };
  if (opId === 'fraud' || opId === 'syndicate') return home;
  if (s.streets?.route === 'outsider') return home;
  const rng = streetRoll(sim, `place:${opId}`);
  const world = s.crimeWorld;
  if (!world) return home;
  const at = (id: string): Place => {
    const c = cellById(sim.content, s.city, id);
    return c ? { label: c.label, district: c.district, owner: crewById(sim, world.cells.find((x) => x.cellId === id)?.ownerCrewId) } : home;
  };
  if (['burglary', 'car_theft', 'armed_robbery', 'heist'].includes(opId)) {
    // The money lives somewhere else.
    const rich = world.areas.filter((a) => a.city === s.city && a.deprivationBp < 3_000).map((a) => a.district);
    const cell = cellsOf(sim.content, s.city).filter((c) => rich.includes(c.district));
    if (cell.length) return at(rng.pick(cell).id);
  }
  const mine = myCrew(sim);
  if (mine?.homeCellIds.length) return at(rng.pick(mine.homeCellIds));
  const door = homeCell(sim);
  return door ? at(door.id) : home;
}

// ---------------------------------------------------------------------------------------------------------------------
// Who

/** Somebody the player answers to outside any crew: the fence, the friend's older brother, the man with a van. */
export function linkOf(sim: Sim): Npc | undefined {
  const npc = sim.state.streets?.linkId ? sim.state.npcs[sim.state.streets.linkId] : undefined;
  return alive(npc) ? npc : undefined;
}
function makeLink(sim: Sim, outsider: boolean): Npc {
  const rng = streetRoll(sim, 'link');
  const npc = createNpc(sim, rng, {
    birthDay: birthDayForAge(sim, rng, Math.max(19, Math.min(58, playerAge(sim) + rng.int(4, 18)))), context: outsider ? 'other' : 'neighbourhood', bond: 'acquaintance', relationship: 15,
    occupation: outsider ? 'supplier to people who say they do not have one' : byRegion(sim.state.region, { uk: 'market trader', us: 'used-goods dealer', de: 'second-hand dealer' }),
  });
  sim.state.streets!.linkId = npc.id;
  return npc;
}

/** Someone with no crew near them, or no claim on it, goes in by their own door. */
export function isOutsider(sim: Sim): boolean {
  const best = closestCrew(sim);
  if (!best) return (homeArea(sim)?.deprivationBp ?? 5_000) < 5_000;
  return best.score < 35 && sim.state.player.socialClass !== 'working';
}

export function firstJobLabel(sim: Sim): string {
  if (!sim.state.streets) return 'Do a small job for someone';
  return isOutsider(sim) ? 'Sell to people you already know' : 'Do a small job for someone';
}
export function firstJobHint(sim: Sim): string {
  if (!sim.state.streets || !isOutsider(sim)) return 'Carry a parcel, keep a lookout, ask no questions. A first step into the trade, with your name on it.';
  return `Friends of friends in ${sim.state.player.neighbourhood}, who would never call it dealing. No crew would have you, and none is needed: only somebody to get it from.`;
}

/** The first job: sets the route in, names who it was for, and returns the opening line. */
export function firstJobScene(sim: Sim): string {
  const layer = ensureStreets(sim);
  if (!layer) return 'A man in a {{car coat|sheepskin|leather jacket}} needed something moved and nobody asked what it was.';
  const { st } = layer;
  layer.world.divergedDay ??= sim.state.day;
  const outsider = isOutsider(sim);
  st.route = outsider ? 'outsider' : 'street';
  if (outsider) {
    const link = linkOf(sim) ?? makeLink(sim, true);
    return `Somebody’s birthday in ${sim.state.player.neighbourhood}, and you were the one who knew who to ask. ${fullName(link)} supplied it, in a car, with the engine running.`;
  }
  const best = closestCrew(sim);
  const voucher = best && voucherFor(sim, best.crew);
  const from = voucher ?? linkOf(sim) ?? makeLink(sim, false);
  if (voucher) st.linkId ??= voucher.id;
  return `${fullName(from)}${voucher ? `, who runs with ${best!.crew.name},` : ''} needed something moved across ${homeCell(sim)?.label ?? sim.state.player.neighbourhood}, and nobody asked what it was.`;
}

/** Somebody from the player's own crew to work with, before strangers. */
export function crewRecruit(sim: Sim): Npc | undefined {
  const crew = myCrew(sim);
  const have = new Set((crimeOf(sim).crew ?? []).map((m) => m.npcId));
  const m = crew && activeMembers(crew).sort((a, b) => a.rank - b.rank).find((x) => !have.has(x.npcId));
  if (!m) return undefined;
  const npc = meetPerson(sim, m.npcId);
  npc.relationship = Math.max(npc.relationship, 20);
  return npc;
}

// ---------------------------------------------------------------------------------------------------------------------
// Rising

/** Why the player cannot go up to this rank yet, in words, or undefined. */
export function climbBlocker(sim: Sim, rank: number): string | undefined {
  const st = sim.state.streets;
  const c = crimeOf(sim);
  if (!st || rank <= 1 || c.peakRank >= rank || sim.state.syndicate) return undefined;
  const tie = currentTie(st);
  if (rank <= 3) {
    if (tie && tie.rank >= rank - 1) return undefined;
    const link = linkOf(sim);
    const need = rank === 2 ? 6 : 14;
    if (link && c.successes >= need) return undefined;
    if (tie) return `The next step up is through ${myCrew(sim)?.name ?? 'the crew'}: be trusted there first.`;
    return link ? `The next step up is through ${fullName(link)}, who wants to see more work first.` : 'The next step up needs somebody above you.';
  }
  const crew = myCrew(sim);
  if (crew && tie && tie.rank >= ladderOf(sim.content, crew).length - 2) return undefined;
  return (c.crew?.length ?? 0) >= 3 ? undefined : 'Nobody runs this alone. It needs people of your own.';
}

const TESTS = [2, 7, 16, 30];
const DAYS = [90, 500, 1_300, 2_400];

/** Up the crew's own ladder: work done, time served, and at the top a chair that has to come free. */
export function crewProgress(sim: Sim): Card | undefined {
  const st = sim.state.streets;
  const tie = currentTie(st);
  const crew = myCrew(sim);
  if (!tie || !crew || crew.foldedDay !== undefined) return undefined;
  const ladder = ladderOf(sim.content, crew);
  const top = ladder.length - 1;
  if (tie.rank >= top || playerAge(sim) < 16 + tie.rank) return undefined;
  if (tie.tests < (TESTS[tie.rank] ?? 40) || sim.state.day - tie.joinedDay < (DAYS[tie.rank] ?? 3_000)) return undefined;
  if (crimeOf(sim).rank < Math.min(tie.rank, 3)) return undefined;
  const next = tie.rank + 1;
  let who = '';
  if (next === top) {
    const boss = leaderOf(crew);
    if (boss && boss.rank === top) {
      if (!streetRoll(sim, 'chair').chance(0.12)) return undefined;
      const face = faceOf(sim, boss.npcId);
      boss.status = 'left';
      who = face ? ` ${fullName(face)} has had enough, and says so in a parked car with the radio on.` : '';
    }
  }
  tie.rank = next;
  for (const m of crew.members) if (next === top && m.rank === top && m.status === 'active') m.rank = top - 1;
  return card(sim, 'path_promotion', `${cap(withArticle(ladder[next]!))} now`, `There is no ceremony.${who} In ${crew.name} you are ${withArticle(ladder[next]!)} now, which means other people’s mistakes are yours, and so are their mothers.`, { significance: 4 });
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** What a finished job does to the streets: the crew's trust, the area, and other people's ground. Returns a line for the card. */
export function afterOperation(sim: Sim, opId: string, place: Place, ok: boolean): string {
  const layer = ensureStreets(sim);
  if (!layer) return '';
  const { st, world } = layer;
  world.divergedDay ??= sim.state.day;
  const tie = currentTie(st);
  const crew = myCrew(sim);
  const hard = ['deal', 'supply_line', 'armed_robbery', 'protection', 'mugging'].includes(opId);
  if (hard) pushArea(sim, place.district, { violence: opId === 'mugging' ? 25 : 40 });
  if (tie && crew && ok && !crimeOf(sim).solo) {
    tie.tests++;
    crew.reputation = clamp(crew.reputation + 1, 0, 100);
  }
  const link = linkOf(sim);
  if (link && ok) link.relationship = clamp(link.relationship + 2, -100, 100);
  // Selling on ground somebody else holds.
  if (opId === 'deal' && place.owner && place.owner.id !== crew?.id && !crew?.alliances.includes(place.owner.id)) {
    const rng = streetRoll(sim, 'trespass');
    if (crew) stirBeef(sim, crew, place.owner, 15);
    if (rng.chance(0.35)) {
      sim.state.player.health = clamp(sim.state.player.health - rng.int(3, 10), 1, 100);
      st.wary = clamp(st.wary + 10, 0, 100);
      return ` ${place.label} belongs to ${place.owner.name}, who explain this to you afterwards, at some length.`;
    }
    return ` ${place.label} belongs to ${place.owner.name}. Somebody will have told them by now.`;
  }
  return '';
}

/** What an operation needs from the street before anything else, or undefined. */
export function streetNeeds(sim: Sim, opId: string): string | undefined {
  if (opId !== 'supply_line') return undefined;
  const tie = currentTie(sim.state.streets);
  return (tie && tie.rank >= 2) || crimeOf(sim).rank >= 3 || linkOf(sim) ? undefined : 'Needs somebody above you to supply it.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Rivals, and careers from before the street layer

/** Point the three rival slots at real crews: the ones across the road first. */
export function syncRivals(sim: Sim): void {
  const c = crimeOf(sim);
  if (!c.active || !sim.state.crimeWorld) return;
  const scale = ensureScale(c);
  const mine = myCrew(sim);
  const near = new Set(crewsNear(sim, sim.state.player.neighbourhood).map((x) => x.id));
  const order = liveCrews(sim).filter((x) => x.id !== mine?.id)
    .map((x) => ({ x, w: (mine ? (beefWith(mine, x.id)?.heat ?? 0) + (adjacent(sim, mine, x) ? 40 : 0) : 0) + (near.has(x.id) ? 50 : 0) + x.reputation / 4 }))
    .sort((a, b) => b.w - a.w || (a.x.name < b.x.name ? -1 : 1)).map((o) => o.x);
  const rivals = (scale.rivals ??= {});
  const used = new Set<string>();
  for (const slot of FACTIONS) {
    const now = crewById(sim, rivals[slot.id]?.crewId);
    if (now && now.foldedDay === undefined && now.city === sim.state.city && now.id !== mine?.id) used.add(now.id);
    else if (rivals[slot.id]) { delete rivals[slot.id]; delete scale.factions[slot.id]; delete scale.factionPacts?.[slot.id]; }
  }
  for (const slot of FACTIONS) {
    const crew = rivals[slot.id] ? crewById(sim, rivals[slot.id]!.crewId)! : order.find((x) => !used.has(x.id));
    if (!crew) continue;
    used.add(crew.id);
    const beef = mine && beefWith(mine, crew.id);
    if (!rivals[slot.id] && scale.factions[slot.id] === undefined && beef) scale.factions[slot.id] = -Math.round(beef.heat * 0.6);
    rivals[slot.id] = { crewId: crew.id, name: crew.name, ground: groundOf(sim, crew), people: activeMembers(crew).length };
    // A war the player is in is a war their crew is in.
    if (mine && (scale.factions[slot.id] ?? 0) <= -60 && (beef?.heat ?? 0) < 55) stirBeef(sim, mine, crew, 60 - (beef?.heat ?? 0));
  }
}

/** Put a name to the player's own people: they become a crew like any other, on their own ground if it is free. */
export function foundCrew(sim: Sim, how: 'founded' | 'legacy'): Crew | undefined {
  const layer = ensureStreets(sim);
  const c = crimeOf(sim);
  const door = homeCell(sim);
  const era = eraAt(sim.content, sim.state.city, yearNow(sim));
  if (!layer || !door || !era) return undefined;
  const free = [door.id, ...door.neighbours].find((id) => !layer.world.cells.find((x) => x.cellId === id)?.ownerCrewId);
  if (!free) return undefined;
  const members: CrewMember[] = (c.crew ?? []).filter((m) => alive(sim.state.npcs[m.npcId])).map((m) => ({ npcId: m.npcId, rank: m.lieutenant ? 2 : m.loyalty >= 60 ? 1 : 0, joinedDay: sim.state.day, status: 'active' as const }));
  if (members.length < 2) return undefined;
  const crew = formCrew(sim, streetRoll(sim, 'found'), sim.state.city, free, era, { members });
  crew.reputation = clamp(35 + c.rank * 8, 0, 90);
  const st = layer.st;
  const old = currentTie(st);
  if (old) { old.leftDay = sim.state.day; old.leftHow = 'left to run their own'; }
  st.ties.push({ crewId: crew.id, rank: ladderOf(sim.content, crew).length - 1, joinedDay: c.joinedDay ?? sim.state.day, how, tests: c.successes });
  return crew;
}

/** A criminal career that began without the street layer (an old save, a bought firm, an event) gets its people and place. */
export function adoptCareer(sim: Sim): void {
  const st = sim.state.streets;
  const c = crimeOf(sim);
  if (!st || !c.active || st.ties.length || st.linkId) return;
  if (c.rank >= 3) foundCrew(sim, 'legacy');
  if (!st.ties.length) makeLink(sim, isOutsider(sim));
}

/** Ways a tie ends without a decision: the crew folds, or the player has gone straight, moved city or been away. */
export function tidyTie(sim: Sim): void {
  const st = sim.state.streets;
  const tie = currentTie(st);
  if (!st || !tie) return;
  const crew = crewById(sim, tie.crewId);
  const c = crimeOf(sim);
  if (!crew || crew.foldedDay !== undefined) { tie.leftDay = sim.state.day; tie.leftHow = 'the crew ended'; }
  else if (!c.active && c.busy !== 'prison' && playerAge(sim) >= AGE_RULES.crime) leaveCrew(sim, 'left the life', 1);
  else if (crew.city !== sim.state.city) leaveCrew(sim, 'moved away', 0);
  else if (c.busy === 'prison' && !st.insideWith.includes(crew.id)) st.insideWith.push(crew.id);
}

// ---------------------------------------------------------------------------------------------------------------------
// What the player can do about it

const GROUP = 'The streets';
const inLife = (sim: Sim) => crimeOf(sim).active;

/** The crew an action is about: the closest one, but only once the player has some business there. */
function target(sim: Sim) {
  const st = sim.state.streets;
  if (!st || currentTie(st) || playerAge(sim) < AGE_RULES.crime) return undefined;
  const best = closestCrew(sim);
  if (!best) return undefined;
  return inLife(sim) || best.inputs.friendsInCrew > 0 || best.inputs.familyInCrew > 0 ? best : undefined;
}

export function streetActions(): ActionDef[] {
  return [
    {
      id: 'street_around', path: 'crime', group: GROUP,
      label: (sim) => `Be around where ${target(sim)?.crew.name ?? 'the crew'} are`,
      hint: 'Evenings on the same wall. It is how anybody gets known, and how some people get hurt.',
      show: (sim) => Boolean(target(sim)) && target(sim)!.score < BELONGS_AT,
      run: (sim) => {
        const { text, npc } = beAround(sim, target(sim)!.crew);
        return [{ ...card(sim, 'path_street', npc ? `An evening with ${npc.firstName}` : 'The wrong wall', text, { significance: 2 }) }];
      },
    },
    {
      id: 'street_vouch', path: 'crime', group: GROUP, free: true,
      label: (sim) => { const t = target(sim); const v = t && voucherFor(sim, t.crew); return `Ask ${v?.firstName ?? 'somebody'} to vouch for you`; },
      hint: 'If it goes wrong, it goes wrong for them too. That is what vouching means.',
      show: (sim) => { const t = target(sim); return Boolean(t && !t.inputs.vouchedBy && voucherFor(sim, t.crew)); },
      run: (sim) => {
        const t = target(sim)!;
        const v = voucherFor(sim, t.crew)!;
        sim.state.streets!.vouched[t.crew.id] = v.id;
        return [card(sim, 'path_street', `${v.firstName} speaks for you`, `${v.firstName} says three words about you to somebody whose name you are not given. In ${groundOf(sim, t.crew)} that is a reference.`, { significance: 2 })];
      },
    },
    {
      id: 'street_ask_in', path: 'crime', group: GROUP, free: true,
      label: (sim) => `Run with ${target(sim)?.crew.name ?? 'the crew'}`,
      hint: 'People at your back and work most weeks. Their quarrels become yours, and so does their file.',
      show: (sim) => Boolean(target(sim)),
      blocker: (sim) => { const t = target(sim)!; return crewBlocker(sim, t.crew, t.score); },
      run: (sim) => {
        const t = target(sim)!;
        const m = activeMembers(t.crew)[0];
        const boss = leaderOf(t.crew);
        joinCrew(sim, t.crew, t.inputs.grewUpInCell || t.inputs.grewUpNextDoor ? 'asked' : 'built_ties');
        const npc = boss ? meetPerson(sim, boss.npcId) : m ? meetPerson(sim, m.npcId) : undefined;
        return [card(sim, 'path_street', `Running with ${t.crew.name}`, `${npc ? `${fullName(npc)} looks you over, says ${hisOf(npc)} own name as if you did not know it, and nods.` : 'Somebody nods.'} You start as ${withArticle(rankName(sim.content, t.crew, currentTie(sim.state.streets)?.rank ?? 0, sim.state.player.sex))}, on ${groundOf(sim, t.crew)}.`, { significance: 4 })];
      },
    },
    {
      id: 'street_leave', path: 'crime', group: GROUP, free: true,
      label: (sim) => `Step away from ${myCrew(sim)?.name ?? 'the crew'}`,
      hint: 'You stop answering. The higher you stood, the more it costs, and some of them will mind for years.',
      show: (sim) => Boolean(currentTie(sim.state.streets)) && playerAge(sim) >= 18,
      run: (sim) => {
        const c = crimeOf(sim);
        const tie = currentTie(sim.state.streets)!;
        const high = tie.rank >= 2;
        const paid = high && c.stash && c.stash.units > 0n ? multiply(c.stash, 0.4) : undefined;
        if (paid) c.stash = multiply(c.stash!, 0.6);
        nudge(c, { standing: -20 });
        const crew = leaveCrew(sim, 'walked away', high && !paid ? 4 : 2);
        return [card(sim, 'path_street', 'You stop answering', `${paid ? `It costs you ${cash(sim, paid)}, called a leaving present by the people receiving it. ` : ''}${crew ? `${crewTitle(crew)} carry on without you, which is the insulting part.` : ''} For a year or two you cross the road when you see certain coats.`, { significance: 4 })];
      },
    },
    {
      id: 'street_way_out', path: 'crime', group: GROUP, free: true,
      label: (sim) => waysOut(sim)[0]?.label ?? 'Tell somebody',
      hint: 'You are a child and this is not your fault. Telling one adult ends it.',
      show: (sim) => playerAge(sim) < 18 && Boolean(currentTie(sim.state.streets) ?? sim.state.streets?.grooming),
      run: (sim) => [card(sim, 'path_street', 'Somebody is told', takeWayOut(sim, waysOut(sim)[0]!.id), { significance: 4 })],
    },
    {
      id: 'street_name_it', path: 'crime', group: GROUP, free: true,
      label: () => 'Put a name to your own people',
      hint: 'A name gets you ground, respect and a page of your own in somebody’s file.',
      show: (sim) => inLife(sim) && crimeOf(sim).rank >= 3 && (crimeOf(sim).crew?.length ?? 0) >= 3 && !currentTie(sim.state.streets),
      blocker: (sim) => { const d = homeCell(sim); const w = sim.state.crimeWorld; return d && w && ![d.id, ...d.neighbours].some((id) => !w.cells.find((x) => x.cellId === id)?.ownerCrewId) ? 'All the ground near you is held.' : undefined; },
      run: (sim) => {
        const crew = foundCrew(sim, 'founded');
        return [card(sim, 'path_street', crew ? crewTitle(crew) : 'No name yet', crew ? `Nobody votes on it. By the end of the month people in ${groundOf(sim, crew)} are saying ${crew.name}, and looking at you when they say it.` : 'The people you had have drifted. A name needs somebody to carry it.', { significance: 4 })];
      },
    },
    {
      id: 'street_sit_down', path: 'crime', group: GROUP,
      label: (sim) => `Sit down with ${worstBeef(sim)?.name ?? 'them'}`,
      hint: 'A neutral café, two people each, and somebody’s aunt keeping the peace.',
      show: (sim) => Boolean(worstBeef(sim)) && (currentTie(sim.state.streets)?.rank ?? 0) >= 2,
      run: (sim) => {
        const mine = myCrew(sim)!;
        const them = worstBeef(sim)!;
        const ok = streetRoll(sim, 'sit_down').chance(0.45 + mine.reputation / 400);
        for (const [a, b] of [[mine, them], [them, mine]] as const) { const beef = beefWith(a, b.id); if (beef) beef.heat = clamp(beef.heat + (ok ? -45 : 10), 0, 100); }
        return [card(sim, 'path_street', ok ? 'It holds, for now' : 'It does not hold', ok ? `Nobody apologises. ${crewTitle(them)} keep to their side, you keep to yours, and three mothers sleep better without knowing why.` : `Somebody mentions somebody’s brother. ${crewTitle(them)} leave first, and leave the bill.`, { significance: 3 })];
      },
    },
  ];
}

/** The quarrel that matters most to the player's crew, once it is hot enough to talk about. */
export function worstBeef(sim: Sim): Crew | undefined {
  const mine = myCrew(sim);
  const b = mine?.beefs.filter((x) => x.heat >= 30).sort((x, y) => y.heat - x.heat)[0];
  return crewById(sim, b?.crewId);
}

/** The month's word from the crew: a small steady share for being trusted. */
export function crewShare(sim: Sim): void {
  const tie = currentTie(sim.state.streets);
  const c = crimeOf(sim);
  if (tie && tie.rank >= 1 && c.active && !c.busy) addToStash(sim, c, multiply(awe(sim), 0.12 * tie.rank));
}
