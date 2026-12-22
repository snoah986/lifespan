/**
 * Who counts as "from here" (docs/CRIME_REDESIGN.md §6): years lived there, a local school, a cousin, friends, somebody
 * to vouch. Never race; there is no such input and nothing here may add one (AGENTS.md invariant 7).
 *
 * Also how children are drawn in, and how they get out. It is written as what it is: somebody older being kind for a
 * reason. A way out is on offer at every step, and it works.
 *
 * Pure. Rolls come from the street layer's own streams.
 */
import { AGE_RULES } from '../engine/ageRules';
import { yearsBetween } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { multiply } from '../engine/money';
import { addMoney, clamp, playerAge, write, type Sim } from '../engine/sim';
import type { Card, Npc } from '../engine/state';
import type { BelongingInputs, Crew } from '../contracts/crime';
import { areaNow } from '../world/areas';
import { byRegion, neighbourhoodsOf } from '../world/countries';
import { ladderOf, activeMembers, cellById, crewById, crewPressure, crewTitle, crewsNear, faceOf, groundOf, isYoungStyle, meetPerson, rankName } from '../world/crews';
import { currentTie, ensureStreets, pushArea } from '../world/streets';
import type { CrewTie, StreetState } from '../world/streetState';
import { joinPath, nudge } from './effects';
import { cash } from './paths';
import { alive, clearOf, fullName, heOf, hisOf, homeArea, homeCell, mark, myCrew, parentOf, remember, streetRoll, yearNow } from './streetCore';

/** Old enough to be asked, not old enough to be told no by a nineteen-year-old. */
const TOO_OLD_FOR_THE_YOUNG = 28;
/** What it takes before a crew treats somebody as one of theirs. */
export const BELONGS_AT = 50;

export function belongingInputs(sim: Sim, crew: Crew): BelongingInputs {
  const st = sim.state.streets;
  const cells = crew.homeCellIds.map((id) => cellById(sim.content, crew.city, id)).filter((c) => c !== undefined);
  const ids = new Set(cells.map((c) => c.id));
  const nextDoor = new Set(cells.flatMap((c) => c.neighbours));
  const near = new Set<string>(cells.map((c) => c.district));
  let grewUpInCell = false;
  let grewUpNextDoor = false;
  for (const key of st?.grewUp ?? []) {
    const [city, district] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    if (city !== crew.city) continue;
    const door = homeCell(sim, district);
    if (door && ids.has(door.id)) grewUpInCell = true;
    else if (near.has(district) || (door && nextDoor.has(door.id))) grewUpNextDoor = true;
  }
  let days = 0;
  for (const [key, lived] of Object.entries(st?.lived ?? {})) {
    if (!key.startsWith(`${crew.city}:`)) continue;
    const district = key.slice(crew.city.length + 1);
    if (near.has(district)) days += lived;
    else { const door = homeCell(sim, district); if (door && nextDoor.has(door.id)) days += lived * 0.5; }
  }
  const age = playerAge(sim);
  let familyInCrew = 0;
  let friendsInCrew = 0;
  let sameAge = false;
  for (const m of activeMembers(crew)) {
    const face = faceOf(sim, m.npcId);
    if (!face) continue;
    if (face.npc?.bond === 'family' || sim.state.streets?.people[m.npcId]?.cousin) familyInCrew++;
    else if ((face.npc?.relationship ?? 0) >= 20) friendsInCrew++;
    if (Math.abs(yearsBetween(face.birthDay, sim.state.day) - age) <= 3) sameAge = true;
  }
  const tie = st?.ties.filter((t) => t.crewId === crew.id).at(-1);
  return {
    grewUpInCell, grewUpNextDoor, yearsLivedNearby: Math.round((days / 365.25) * 10) / 10,
    sameSchool: sim.state.player.education.school !== 'private' && (grewUpInCell || grewUpNextDoor) && sameAge && isYoungStyle(crew),
    familyInCrew, friendsInCrew, vouchedBy: st?.vouched[crew.id], testsPassed: tie?.tests ?? 0, prisonTimeTogether: st?.insideWith.includes(crew.id) ?? false,
  };
}

/** 0–100, from ties only. */
export function belongingScore(i: BelongingInputs): number {
  const roots = i.grewUpInCell ? 28 : i.grewUpNextDoor ? 16 : 0;
  const people = Math.min(2, i.familyInCrew) * 18 + Math.min(3, i.friendsInCrew) * 10 + (i.vouchedBy ? 12 : 0) + (i.prisonTimeTogether ? 10 : 0);
  return Math.min(100, Math.round(roots + Math.min(20, i.yearsLivedNearby * 1.5) + (i.sameSchool ? 10 : 0) + people + Math.min(15, i.testsPassed * 2)));
}

/** The reasons, in the order anybody local would give them. */
export function belongingWords(sim: Sim, crew: Crew, i: BelongingInputs): string[] {
  const out: string[] = [];
  if (i.grewUpInCell) out.push('you grew up on these streets');
  else if (i.grewUpNextDoor) out.push('you grew up the next patch over');
  if (i.yearsLivedNearby >= 1 && !i.grewUpInCell) out.push(`you have lived nearby for ${Math.round(i.yearsLivedNearby)} year${Math.round(i.yearsLivedNearby) === 1 ? '' : 's'}`);
  if (i.sameSchool) out.push('some of them were at your school');
  if (i.familyInCrew) out.push('you have family in it');
  if (i.friendsInCrew) out.push(i.friendsInCrew === 1 ? 'one of them is a friend' : `${i.friendsInCrew} of them are friends`);
  if (i.vouchedBy) { const f = faceOf(sim, i.vouchedBy); if (f) out.push(`${f.firstName} has vouched for you`); }
  if (i.prisonTimeTogether) out.push('you did time alongside them');
  return out;
}

/** The nearby crew the player has the best claim on. */
export function closestCrew(sim: Sim): { crew: Crew; inputs: BelongingInputs; score: number } | undefined {
  const known = new Map(crewsNear(sim, sim.state.player.neighbourhood).map((c) => [c.id, c]));
  for (const t of sim.state.streets?.ties ?? []) { const c = crewById(sim, t.crewId); if (c && c.foldedDay === undefined && c.city === sim.state.city) known.set(c.id, c); }
  let best: { crew: Crew; inputs: BelongingInputs; score: number } | undefined;
  for (const crew of known.values()) {
    const inputs = belongingInputs(sim, crew);
    const score = belongingScore(inputs);
    if (!best || score > best.score) best = { crew, inputs, score };
  }
  return best;
}

/** Why a crew will not have the player, or undefined if it would. */
export function crewBlocker(sim: Sim, crew: Crew, score = belongingScore(belongingInputs(sim, crew))): string | undefined {
  const st = sim.state.streets;
  const age = playerAge(sim);
  if (age < AGE_RULES.crime) return 'You are a child. Nobody decent would ask.';
  if (isYoungStyle(crew) && age > TOO_OLD_FOR_THE_YOUNG) return 'They are nineteen. You would be the oldest person there by a mortgage.';
  if (sim.state.player.paths.intelligence.active) return 'Not while holding a security clearance.';
  const refused = st?.refused[crew.id];
  if (refused !== undefined && sim.state.day - refused < 3 * 365) return 'You walked away from them. That is remembered for a while.';
  if (score >= BELONGS_AT) return undefined;
  return score < 15 ? 'Nobody there knows you. To them you are a customer, or a target.' : score < 35 ? 'They know your face and not much else. Years here, friends in it, or somebody to vouch would change that.' : 'Nearly one of theirs. Somebody would have to vouch for you.';
}

// ---------------------------------------------------------------------------------------------------------------------
// In and out of a crew

export function joinCrew(sim: Sim, crew: Crew, how: CrewTie['how']): void {
  const st = ensureStreets(sim)!.st;
  const old = currentTie(st);
  if (old) { old.leftDay = sim.state.day; old.leftHow = 'moved to another crew'; }
  // Somebody with a name in the trade, or a past in this crew, does not start again with the children.
  const known = sim.state.player.paths.crime.rank;
  const past = Math.max(0, ...st.ties.filter((t) => t.crewId === crew.id).map((t) => t.rank));
  const rank = playerAge(sim) < 18 ? 0 : Math.min(ladderOf(sim.content, crew).length - 2, Math.max(past, known >= 4 ? 2 : known >= 2 ? 1 : 0));
  st.ties.push({ crewId: crew.id, rank, joinedDay: sim.state.day, how, tests: 0 });
  st.grooming = undefined;
  st.route = 'street';
  sim.state.crimeWorld!.divergedDay ??= sim.state.day;
  joinPath(sim, 'crime');
  log(sim, { kind: 'milestone', title: `Running with ${crew.name}`, text: how === 'groomed' ? `You were ${playerAge(sim)}. It was not a decision anybody that age can make.` : `${groundOf(sim, crew)}. You start as ${withArticle(rankName(sim.content, crew, rank, sim.state.player.sex))}.`, significance: 4, eventId: 'street_joined' });
}
export const withArticle = (w: string): string => (/^(the|a|an) /.test(w) ? w : `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`);

/** Stop running with the crew. The people stay in the world; some of them mind. */
export function leaveCrew(sim: Sim, why: string, grudge = 1): Crew | undefined {
  const st = sim.state.streets;
  const tie = currentTie(st);
  const crew = crewById(sim, tie?.crewId);
  if (!st || !tie) return undefined;
  tie.leftDay = sim.state.day;
  tie.leftHow = why;
  st.refused[tie.crewId] = sim.state.day;
  st.debt = undefined;
  st.refusals = 0;
  for (const m of crew ? activeMembers(crew) : []) {
    const npc = sim.state.npcs[m.npcId];
    if (npc && npc.bond !== 'family') npc.grudge = clamp(npc.grudge + grudge, 0, 20);
  }
  log(sim, { kind: 'milestone', title: `Out of ${crew?.name ?? 'the crew'}`, text: `${why.charAt(0).toUpperCase()}${why.slice(1)}.`, significance: 4, eventId: 'street_left' });
  return crew;
}

export interface WayOut {
  id: 'parent' | 'teacher' | 'youth_worker' | 'coach' | 'faith' | 'family_move' | 'music';
  label: string;
  hint: string;
}

/** Ways out for a child, in this place and time. There is always at least one. */
export function waysOut(sim: Sim): WayOut[] {
  const s = sim.state;
  const area = homeArea(sim);
  const parent = parentOf(sim);
  const out: WayOut[] = [];
  if (parent) out.push({ id: 'parent', label: `Tell ${parent.firstName}`, hint: 'The hardest sentence to start. It gets easier from the second word.' });
  if (['primary', 'secondary', 'sixth_form'].includes(s.player.education.stage)) out.push({ id: 'teacher', label: 'Tell a teacher', hint: 'One of them has been waiting for somebody to ask what is wrong, and for you to answer.' });
  if ((area?.youthServicesBp ?? 0) >= 2_500) out.push({ id: 'youth_worker', label: yearNow(sim) < 1960 ? 'Tell the man who runs the boys’ and girls’ club' : 'Tell a youth worker', hint: 'They have had this conversation before and will not look shocked.' });
  if (Object.keys(s.player.schooling?.clubs ?? {}).length) out.push({ id: 'coach', label: 'Tell the coach', hint: 'Training is every night now, and somebody drives you home.' });
  if (!out.length || !area || area.youthServicesBp < 4_000) out.push({ id: 'faith', label: 'Go to the hall at the end of the road', hint: 'Tea, folding chairs, and an old person with a key who knew your family.' });
  if (parent && neighbourhoodsOf(s.city, yearNow(sim))[s.player.socialClass].length > 1) out.push({ id: 'family_move', label: 'Ask the family to move', hint: 'New streets, new school, everyone you know left behind.' });
  return out;
}

const WAY_OUT_TEXT: Record<WayOut['id'], string> = {
  parent: 'You say it to the kettle rather than to a face. There is shouting, though not at you, and then a phone call, and then somebody walks you to school every morning for a term.',
  teacher: 'A door is closed, a form comes out and is put away again. By Friday three people with lanyards or cardigans know your name for the right reason.',
  youth_worker: 'They do not look shocked. They ask who, how much, and whether you have eaten, and then they go and have a word with somebody who listens to them.',
  coach: 'You are told you are training tonight, and tomorrow, and that you will be picked up. It is hard to be found on a corner when you are always on a pitch.',
  faith: 'There is tea. Nobody asks for the whole story. The old person with the key goes to see somebody’s grandmother, and that turns out to be how it is settled.',
  family_move: 'Boxes, a borrowed van, a goodbye you do not get to say. It is quieter where you are going. You will resent that for about a year.',
  music: 'It starts with a microphone and somewhere to be on a Thursday night.',
};

/** Take a way out. For a child it works, whatever they had been told would happen. */
export function takeWayOut(sim: Sim, id: WayOut['id']): string {
  const layer = ensureStreets(sim)!;
  const { st } = layer;
  const p = sim.state.player;
  const crew = crewById(sim, currentTie(st)?.crewId ?? st.grooming?.crewId);
  if (st.grooming) st.refused[st.grooming.crewId] = sim.state.day;
  st.grooming = undefined;
  if (currentTie(st)) leaveCrew(sim, `out by way of ${id === 'family_move' ? 'a family move' : id === 'faith' ? 'the hall at the end of the road' : `a ${id.replace('_', ' ')}`}`, 0);
  const c = p.paths.crime;
  if (c.active && playerAge(sim) < 18) { c.active = false; c.leftDay = sim.state.day; }
  p.stress = clamp(p.stress - 8, 0, 100);
  if (id === 'family_move') {
    const options = neighbourhoodsOf(sim.state.city, yearNow(sim))[p.socialClass].filter((d) => d !== p.neighbourhood);
    const calm = [...options].sort((a, b) => (areaNow(sim, a)?.violenceBp ?? 0) - (areaNow(sim, b)?.violenceBp ?? 0))[0];
    if (calm) p.neighbourhood = calm;
    p.happiness = clamp(p.happiness - 6, 0, 100);
  } else if (id === 'parent') { const parent = parentOf(sim); if (parent) { parent.relationship = clamp(parent.relationship + 8, -100, 100); remember(sim, parent.id, 'was told, and did something about it', 3, 5, 'family'); } }
  pushArea(sim, p.neighbourhood, { youth: 60 });
  const text = `${WAY_OUT_TEXT[id]}${id === 'family_move' ? ` The new address is in ${p.neighbourhood}.` : ''}`;
  log(sim, { kind: 'milestone', title: 'Out', text: `${crew ? `${crewTitle(crew)} find somebody else to be kind to. ` : ''}It ended because somebody was told.`, significance: 4, eventId: 'street_way_out' });
  return text;
}

// ---------------------------------------------------------------------------------------------------------------------
// Month by month: family and friends in it, and who is being kind to whom

const treat = (sim: Sim): string => {
  const y = yearNow(sim);
  return byRegion(sim.state.region, { uk: y >= 1985 ? 'chicken and chips' : 'a bag of chips', us: 'a slice', de: y >= 1975 ? 'a kebab' : 'a sausage in a roll' });
};

function hardship(sim: Sim): number {
  const a = homeArea(sim);
  if (!a) return 0;
  return clamp((crewPressure(a) - 3_200) / 1_600, 0, 1.2) * (1 - a.youthServicesBp / 13_000);
}

/** A relative, or somebody from school, turns out to be in it. Most lives never see either. */
function tiesForm(sim: Sim, st: StreetState): void {
  const age = playerAge(sim);
  if (age < AGE_RULES.crimeApproach || age > 19) return;
  const near = crewsNear(sim, sim.state.player.neighbourhood);
  if (!near.length) return;
  if (!st.cousinChecked) {
    st.cousinChecked = true;
    const rng = streetRoll(sim, 'cousin');
    const crew = rng.pick(near);
    const m = activeMembers(crew).find((x) => st.people[x.npcId] && !st.people[x.npcId]!.npcId);
    if (m && sim.state.player.socialClass !== 'upper' && rng.chance(0.08 + hardship(sim) * 0.15)) {
      st.people[m.npcId]!.cousin = true;
      const npc = meetPerson(sim, m.npcId);
      log(sim, { kind: 'system', title: 'The cousin nobody mentions', text: `${fullName(npc)}, your aunt’s eldest, runs with ${crew.name}. The family says ${heOf(npc)} works in ${byRegion(sim.state.region, { uk: 'deliveries', us: 'deliveries', de: 'logistics' })}.`, significance: 3, npcIds: [npc.id], eventId: 'street_cousin' });
    }
    return;
  }
  if (age < 13) return;
  const rng = streetRoll(sim, 'friend');
  if (!rng.chance(0.006 * hardship(sim))) return;
  const crew = rng.pick(near.filter(isYoungStyle).length ? near.filter(isYoungStyle) : near);
  if (!isYoungStyle(crew)) return;
  const taken = new Set((sim.state.crimeWorld?.crews ?? []).flatMap((c) => c.members.map((m) => m.npcId)));
  const friend = Object.values(sim.state.npcs).find((n) => alive(n) && !taken.has(n.id) && (n.context === 'school' || n.context === 'neighbourhood') && n.relationship >= 15 && n.bond !== 'family' && Math.abs(yearsBetween(n.birthDay, sim.state.day) - age) <= 2);
  if (!friend) return;
  crew.members.push({ npcId: friend.id, rank: 0, joinedDay: sim.state.day, status: 'active' });
  log(sim, { kind: 'system', title: `${friend.firstName} has less time these days`, text: `New trainers, a second phone, and an answer for everything. ${friend.firstName} is running with ${crew.name}, and has not told ${hisOf(friend)} mother.`.replace('New trainers, a second phone,', yearNow(sim) >= 1998 ? 'New trainers, a second phone,' : 'New shoes, money for the pictures,'), significance: 3, npcIds: [friend.id], eventId: 'street_friend_joined' });
}

const choice = (id: string, label: string, hint: string): Card['choices'][number] => ({ id, label, hint });

function groomer(sim: Sim, crew: Crew): Npc | undefined {
  const m = activeMembers(crew).filter((x) => { const f = faceOf(sim, x.npcId); return f && yearsBetween(f.birthDay, sim.state.day) >= 17 && f.npc?.bond !== 'family'; }).sort((a, b) => a.rank - b.rank)[0];
  return m ? meetPerson(sim, m.npcId, { relationship: 8 }) : undefined;
}

export function tickBelonging(sim: Sim, st: StreetState): Card | undefined {
  const age = playerAge(sim);
  tiesForm(sim, st);
  const tie = currentTie(st);
  if (tie) {
    // Somebody who joined at thirteen is on the crime path from the age the rules open it.
    if (!sim.state.player.paths.crime.active && age >= AGE_RULES.crime && age < 18 && !sim.state.player.paths.crime.busy) joinPath(sim, 'crime');
    return age < 18 && !sim.state.player.paths.crime.busy ? errand(sim, st) : undefined;
  }
  if (st.grooming) return groomingStep(sim, st);
  if (age < AGE_RULES.crimeApproach || age > 15 || sim.state.player.education.school === 'private') return undefined;
  const rng = streetRoll(sim, 'groom');
  const near = crewsNear(sim, sim.state.player.neighbourhood).filter((c) => st.refused[c.id] === undefined);
  if (!near.length || !clearOf(sim, st, 'groom', 2 * 365) || !rng.chance(0.014 * hardship(sim) * (near.some(isYoungStyle) ? 1 : 0.4))) return undefined;
  const crew = rng.pick(near.some(isYoungStyle) ? near.filter(isYoungStyle) : near);
  const by = groomer(sim, crew);
  if (!by) return undefined;
  mark(sim, st, 'groom');
  st.grooming = { crewId: crew.id, byId: by.id, startedDay: sim.state.day, stage: 1, nextDay: sim.state.day };
  return groomCard(sim, st);
}

function groomingStep(sim: Sim, st: StreetState): Card | undefined {
  const g = st.grooming!;
  const by = sim.state.npcs[g.byId];
  const crew = crewById(sim, g.crewId);
  if (!alive(by) || !crew || crew.foldedDay !== undefined || playerAge(sim) >= 18 || !crewsNear(sim, sim.state.player.neighbourhood).includes(crew)) {
    st.grooming = undefined;
    return undefined;
  }
  if (sim.state.day < g.nextDay || sim.state.queue.some((c) => c.eventId.startsWith('path_groom'))) return undefined;
  return groomCard(sim, st);
}

function groomCard(sim: Sim, st: StreetState): Card {
  const g = st.grooming!;
  const by = sim.state.npcs[g.byId]!;
  const crew = crewById(sim, g.crewId)!;
  const he = heOf(by);
  const years = yearsBetween(by.birthDay, sim.state.day);
  const outs = waysOut(sim).slice(0, 2).map((w) => choice(`exit:${w.id}`, w.label, w.hint));
  const make = (n: number, title: string, body: string, choices: Card['choices']) => ({ ...systemCard(sim, `path_groom_${n}`, { title, body: write(sim, body), choices, category: 'path', interrupt: 'danger', roles: { older: by.id } }) });
  if (g.stage === 1) {
    return make(1, `${by.firstName} knows your name`, `${fullName(by)} is ${years}, runs with ${crew.name}, and has no reason to speak to somebody who is ${playerAge(sim)}. This week ${he} has bought you ${treat(sim)} twice and asked how things are at home, which nobody else has.`, [
      choice('accept', 'It is nice to be asked', 'It is. That is how it works.'),
      choice('no', 'Say thanks and keep walking', `${by.firstName} laughs. There are other children.`),
      ...outs,
    ]);
  }
  if (g.stage === 2) {
    return make(2, 'Just until Sunday', `${by.firstName} asks one small thing. Keep a bag under your bed until Sunday and do not look in it. “You’re the only one I trust,” ${he} says, to a child ${he} met this year.`, [
      choice('hold', 'Keep the bag', 'You do not look in it. You know exactly what is in it.'),
      choice('no', 'Say no', `It costs you ${hisOf(by)} company, which was never free.`),
      ...outs,
    ]);
  }
  const amount = debtAmount(sim);
  return make(3, 'The bag is gone', `Two boys you have never seen took it off you by the bins, and seemed to know where to stand. ${by.firstName} is very disappointed. ${he === 'he' ? 'He' : 'She'} says it was worth ${amount.text}, and that it is yours to pay back. Children are told this every week in this city, and it is hardly ever true that anything was stolen.`, [
    choice('work', 'Work it off', 'A debt that somebody arranged is never paid off. It only gets smaller when they need you to believe it does.'),
    ...waysOut(sim).slice(0, 3).map((w) => choice(`exit:${w.id}`, w.label, w.hint)),
  ]);
}

function debtAmount(sim: Sim) {
  const m = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 3);
  return { m, text: cash(sim, m) };
}

export function resolveGroom(sim: Sim, card: Card, choiceId: string): string {
  const st = sim.state.streets!;
  const g = st.grooming;
  if (!g) return 'Nothing more comes of it.';
  const by = sim.state.npcs[g.byId]!;
  const crew = crewById(sim, g.crewId)!;
  if (choiceId.startsWith('exit:')) return takeWayOut(sim, choiceId.slice(5) as WayOut['id']);
  if (choiceId === 'no') {
    st.grooming = undefined;
    st.refused[crew.id] = sim.state.day;
    by.relationship = clamp(by.relationship - 6, -100, 100);
    return `You say no and nothing happens, which surprises you. ${by.firstName} is talking to somebody else’s little brother by the end of the week.`;
  }
  const rng = streetRoll(sim, 'groom_next');
  if (g.stage < 3) {
    g.stage = (g.stage + 1) as 2 | 3;
    g.nextDay = sim.state.day + rng.int(40, 120);
    by.relationship = clamp(by.relationship + 6, -100, 100);
    return card.eventId === 'path_groom_1' ? `You start walking home the long way, past where ${by.firstName} stands. ${heOf(by) === 'he' ? 'He' : 'She'} always has time for you. You have not wondered yet what the time is for.` : 'It sits under the bed like something breathing. You sleep badly, and are thanked for it.';
  }
  st.debt = { crewId: crew.id, amount: debtAmount(sim).m, sinceDay: sim.state.day, arranged: true };
  joinCrew(sim, crew, 'groomed');
  sim.state.player.stress = clamp(sim.state.player.stress + 12, 0, 100);
  if (sim.state.player.schooling) sim.state.player.schooling.conduct = clamp(sim.state.player.schooling.conduct - 8, 0, 100);
  remember(sim, by.id, `drew you in when you were ${playerAge(sim)}`, -3, 7);
  return `You start on ${yearNow(sim) >= 1998 ? 'a phone that is not yours' : 'a corner that is not yours'}. ${by.firstName} calls you family in front of people. You are a child who works for adults now, and nobody involved uses any of those words.`;
}

/** While under age and in it: what they are sent to do, with the door shown every time. */
function errand(sim: Sim, st: StreetState): Card | undefined {
  const crew = myCrew(sim);
  if (!crew || !clearOf(sim, st, 'errand', 100) || sim.state.queue.length) return undefined;
  const rng = streetRoll(sim, 'errand');
  if (!rng.chance(0.3)) return undefined;
  mark(sim, st, 'errand');
  const y = yearNow(sim);
  const away = byRegion(sim.state.region, { uk: y >= 2010 && y < 2045 ? 'a train to a seaside town, with a phone that is not yours and a flat full of strangers at the other end' : '', us: '', de: '' });
  const what = away || (y >= 1998 ? rng.pick(['a bicycle, an address and a small parcel, on a school night', 'four hours on a landing, watching the stairs']) : rng.pick(['four hours on a corner, whistling if a uniform turns into the street', 'a walk across the district with something in a newspaper']));
  return systemCard(sim, 'path_errand', {
    title: 'You are sent',
    body: write(sim, `The job is ${what}. You are ${playerAge(sim)}. ${st.debt?.arranged ? 'It comes off what you owe, you are told, by an amount nobody will write down.' : 'Somebody older would get longer for it, which is why it is you.'}`),
    choices: [
      choice('go', 'Go', 'You are home by the next evening with a story that does not hold together.'),
      choice('refuse', 'Say you can’t', 'There will be a conversation. Say it often enough and they stop asking.'),
      ...waysOut(sim).slice(0, 3).map((w) => choice(`exit:${w.id}`, w.label, w.hint)),
    ],
    category: 'path', interrupt: 'danger',
  });
}

/** What happens when a child working for a crew is found. Set by the justice layer (systems/localJustice.ts). */
export type FoundAs = 'victim' | 'offender';

export function resolveErrand(sim: Sim, choiceId: string, foundAs: FoundAs): string {
  if (choiceId.startsWith('exit:')) return takeWayOut(sim, choiceId.slice(5) as WayOut['id']);
  const st = sim.state.streets!;
  const tie = currentTie(st);
  const p = sim.state.player;
  const c = p.paths.crime;
  const rng = streetRoll(sim, 'errand_result');
  if (!tie) return 'By the time you decide, it has been given to somebody else.';
  if (choiceId === 'refuse') {
    st.refusals = (st.refusals ?? 0) + 1;
    if (rng.chance(0.2 + st.refusals * 0.2)) {
      leaveCrew(sim, 'they stopped asking', 0);
      if (c.active) { c.active = false; c.leftDay = sim.state.day; }
      return 'You say no again, to somebody who has already found a younger one. That is all it takes in the end: being more trouble than you are worth. The debt is not mentioned again, because there never was one.';
    }
    p.stress = clamp(p.stress + 8, 0, 100);
    if (rng.chance(0.2)) { p.health = clamp(p.health - 4, 1, 100); return 'There is a conversation, and it is short, and you tell your mother you fell off a bike. You did say no. It counts, even when it does not feel like it.'; }
    return 'You say you have a test, and there is a silence. Nothing happens. You learn that sometimes nothing happens.';
  }
  tie.tests++;
  if (p.schooling) { p.schooling.conduct = clamp(p.schooling.conduct - 4, 0, 100); p.schooling.record.truancies++; }
  p.stress = clamp(p.stress + 6, 0, 100);
  if (rng.chance(0.14)) {
    if (foundAs === 'victim') {
      nudge(c, { heat: 2 });
      const text = takeWayOut(sim, waysOut(sim)[0]!.id);
      return `Two officers find you there, and one of them asks when you last ate. In the report the word against your name is “victim”. Nobody had used it before. ${text}`;
    }
    nudge(c, { heat: 14 });
    return 'Two officers find you there, and write down your name, your school and what was in your pockets. Nobody asks who sent you.';
  }
  addMoney(sim, multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 0.15));
  nudge(c, { heat: 3, standing: 3 });
  return 'You do it. You are given less than you were promised, and told you did well by somebody who has forgotten your name by the time they reach the car.';
}

/** Ask a friend or relative in the crew to speak for you. */
export function voucherFor(sim: Sim, crew: Crew): Npc | undefined {
  return activeMembers(crew).map((m) => sim.state.npcs[m.npcId]).filter(alive).filter((n) => n.bond === 'family' || n.relationship >= 20).sort((a, b) => b.relationship - a.relationship)[0];
}

/** Be seen about, and get to know one of them. For a newcomer this is years of evenings. */
export function beAround(sim: Sim, crew: Crew): { npc?: Npc; text: string } {
  const st = sim.state.streets!;
  const rng = streetRoll(sim, 'around');
  const inputs = belongingInputs(sim, crew);
  const m = activeMembers(crew).sort((a, b) => a.rank - b.rank)[0];
  if (!m) return { text: 'Nobody is about.' };
  // Outside your own streets, being about gets you noticed by the wrong people first.
  if (!inputs.grewUpInCell && !inputs.grewUpNextDoor && rng.chance(0.18)) {
    st.wary = clamp(st.wary + 8, 0, 100);
    sim.state.player.health = clamp(sim.state.player.health - rng.int(2, 7), 1, 100);
    return { text: `Somebody asks where you are from and does not like the answer. You go home without your ${yearNow(sim) >= 1995 ? 'phone' : 'wallet'} and with a lip.` };
  }
  const known = sim.state.npcs[m.npcId];
  const npc = known ?? meetPerson(sim, m.npcId);
  npc.relationship = clamp(npc.relationship + rng.int(4, 9), -100, 100);
  return { npc, text: known ? `Another evening on the wall with ${npc.firstName}. ${npc.relationship >= 20 ? 'You are friends now, more or less.' : 'You are nearly friends.'}` : `You get talking to ${fullName(npc)}, who runs with ${crew.name} and is careful about it for the first hour.` };
}

