/**
 * What crews do to each other, and what it costs the people sent to do it (docs/HAPPINESS_REDESIGN.md, streets):
 * the score, the taunts, rideouts, revenge, and the ways it is made to stop. All crews and people are invented.
 *
 * What happens is told in a sentence and never shown. Whoever is under eighteen in one of these cards was put there
 * by somebody older, and can always get out of the car, and out altogether.
 */
import { addYears, yearsBetween } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { recordCrimeCase } from '../engine/justiceLedger';
import { clamp, createNpc, playerAge, write, type Sim } from '../engine/sim';
import type { Card, CardChoice, Npc } from '../engine/state';
import type { Crew } from '../contracts/crime';
import { fileIncident } from '../systems/investigation';
import { countBody } from '../systems/ordinary/dark';
import { byRegion } from '../world/countries';
import { activeMembers, crewById, crewTitle, faceOf, groundOf, isYoungStyle, killMember, meetPerson, stirBeef, beefWith } from '../world/crews';
import { currentTie, pushArea } from '../world/streets';
import type { Score, StreetState } from '../world/streetState';
import { takeWayOut, waysOut, type WayOut } from './belonging';
import { nudge } from './effects';
import { card, paths, skill, type ActionDef } from './paths';
import { worstBeef } from './street';
import { clearOf, fullName, heOf, himOf, homeArea, mark, myCrew, parentOf, remember, streetRoll, yearNow } from './streetCore';

const opt = (id: string, label: string, hint: string): CardChoice => ({ id, label, hint });
export const exits = (sim: Sim, n = 2): CardChoice[] => (playerAge(sim) < 18 ? waysOut(sim).slice(0, n).map((w) => opt(`exit:${w.id}`, w.label, w.hint)) : []);
export const scoreOf = (st: StreetState, crewId: string): Score => ((st.scores ??= {})[crewId] ??= { us: 0, them: 0, said: [] });

/** What they call it, and what they go in. */
export function rideWords(sim: Sim): { name: string; car: string; a: string } {
  const y = yearNow(sim);
  return byRegion(sim.state.region, {
    uk: y >= 2005 ? { name: 'rideout', a: 'a rideout', car: y >= 2014 ? 'a hire car on somebody else’s licence' : 'a borrowed Golf' } : { name: 'visit', a: 'a visit', car: 'a van with the plates changed' },
    us: y >= 1985 ? { name: 'slide', a: 'a slide', car: 'somebody’s cousin’s Honda' } : { name: 'run', a: 'a run through', car: 'a long car with the lights off' },
    de: { name: 'visit', a: 'a visit', car: y >= 2000 ? 'a rented Mercedes' : 'a delivery van' },
  });
}
const online = (sim: Sim): boolean => yearNow(sim) >= 2006;

function say(sim: Sim, st: StreetState, them: Crew, by: 'ours' | 'theirs', text: string): void {
  const s = scoreOf(st, them.id);
  s.said.push({ day: sim.state.day, text, by });
  if (s.said.length > 6) s.said.shift();
}

// ---------------------------------------------------------------------------------------------------------------------
// What happens on one

type Seat = 'in' | 'sent';

/** Somebody across the road. They had a name and a mother before this, and the mother goes on. */
function hurtThem(sim: Sim, st: StreetState, them: Crew, seat: Seat, dies: boolean): { victim: Npc; mother: Npc } | undefined {
  const s = sim.state;
  const rng = streetRoll(sim, 'ride_who');
  const list = activeMembers(them).filter((m) => { const f = faceOf(sim, m.npcId); return f && yearsBetween(f.birthDay, s.day) >= 16; });
  if (!list.length) return undefined;
  const m = rng.pick(list);
  const victim = meetPerson(sim, m.npcId);
  const mother = createNpc(sim, rng, { birthDay: addYears(victim.birthDay, -rng.int(19, 33)), sex: 'female', surname: victim.surname, context: 'neighbourhood', bond: 'acquaintance', relationship: -60 });
  mother.grudge = dies ? 20 : 11;
  mother.tier = 'background';
  if (dies) killMember(sim, m, 'after an attack in the street');
  else { victim.grudge = clamp(victim.grudge + 14, 0, 20); victim.health = clamp(victim.health - 35, 5, 100); remember(sim, victim.id, 'was left on a pavement by people from your crew', -5, 9); }
  remember(sim, mother.id, dies ? `lost ${victim.firstName} to your crew` : `nearly lost ${victim.firstName} to your crew`, -5, dies ? 10 : 7);
  const young = playerAge(sim) < 18;
  recordCrimeCase(sim, { crimeType: 'joint_enterprise', perpetratorIds: [s.player.id], forensicClues: [seat === 'in' ? 'A car on six cameras' : 'Messages on a phone that was not wiped'], ...(dies ? {} : { witnessIds: [victim.id] }) });
  fileIncident(sim, {
    kind: 'violence', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [s.player.id], victimIds: [victim.id],
    evidence: [{ kind: seat === 'in' ? 'recording' : 'intercept', strength: seat === 'in' ? 55 : 35, heldBy: 'police', note: seat === 'in' ? 'The car, on camera, twice.' : 'A phone that was in the room when it was planned.' }],
    severity: 5, summary: `${fullName(victim)} was ${dies ? 'killed' : 'badly hurt'} by people who came in a car.`,
  }, { actionId: 'street_ride' });
  nudge(s.player.paths.crime, { heat: (dies ? 48 : 28) * (young ? 0.6 : 1), standing: young ? 0 : 6 });
  scoreOf(st, them.id).us++;
  if (seat === 'in' && dies) { (st.bodies ??= {}).you = (st.bodies.you ?? 0) + 1; countBody(sim, victim.id, mother.id); }
  const mine = myCrew(sim);
  if (mine) stirBeef(sim, mine, them, dies ? 45 : 25);
  pushArea(sim, s.player.neighbourhood, { violence: dies ? 180 : 80 });
  s.player.stress = clamp(s.player.stress + (seat === 'in' ? 24 : 14), 0, 100);
  s.player.happiness = clamp(s.player.happiness - (seat === 'in' ? 18 : 9), 0, 100);
  log(sim, { kind: 'milestone', title: victim.firstName, text: `${fullName(victim)}, ${yearsBetween(victim.birthDay, s.day)}. ${dies ? 'He died at the scene.'.replace('He', victim.sex === 'female' ? 'She' : 'He') : 'He lived.'.replace('He', victim.sex === 'female' ? 'She' : 'He')}`, significance: 5, npcIds: [victim.id, mother.id], eventId: 'street_ride_hurt' });
  return { victim, mother };
}

/** Somebody on this side of the road. Returns who, if there was anybody but the player. */
function hurtUs(sim: Sim, st: StreetState, them: Crew, dies: boolean): Npc | undefined {
  const mine = myCrew(sim);
  if (!mine) return undefined;
  const rng = streetRoll(sim, 'ours');
  const m = activeMembers(mine).filter((x) => { const f = faceOf(sim, x.npcId); return f && yearsBetween(f.birthDay, sim.state.day) >= 16; });
  if (!m.length) return undefined;
  const who = rng.pick(m);
  const npc = meetPerson(sim, who.npcId, { relationship: 30 });
  if (dies) killMember(sim, who, 'after an attack in the street');
  else npc.health = clamp(npc.health - 30, 5, 100);
  scoreOf(st, them.id).them++;
  st.owed = { crewId: them.id, npcId: npc.id, day: sim.state.day, died: dies };
  stirBeef(sim, mine, them, dies ? 40 : 20);
  sim.state.player.stress = clamp(sim.state.player.stress + 16, 0, 100);
  sim.state.player.happiness = clamp(sim.state.player.happiness - (dies ? 16 : 7), 0, 100);
  log(sim, { kind: 'milestone', title: npc.firstName, text: `${fullName(npc)}, who ran with you, ${dies ? 'was killed' : 'was badly hurt'}. It was ${them.name}.`, significance: dies ? 5 : 4, npcIds: [npc.id], eventId: 'street_ours' });
  return npc;
}

function ride(sim: Sim, st: StreetState, them: Crew, seat: Seat): string {
  const s = sim.state;
  const p = s.player;
  const rng = streetRoll(sim, 'ride');
  const w = rideWords(sim);
  const ground = groundOf(sim, them);
  const young = playerAge(sim) < 18;
  const roll = rng.next();
  log(sim, { kind: 'system', title: `A ${w.name}`, text: `${ground}. ${seat === 'in' ? 'You were in the car.' : 'You sent it.'}`, significance: 3, eventId: 'street_ride' });
  const tie = currentTie(st);
  if (tie) tie.tests += 2;
  if (roll < 0.4) return seat === 'in' ? `Four of you in ${w.car}, and nobody speaks. You drive round ${ground} for an hour and a half. It is raining and everybody is indoors, like people with sense. Somebody says they saw them. Nobody saw them. You are home by one with your heart still going.` : `They come back at two with a kebab and a story. There was nobody out. You find you had been standing at the window with your coat on.`;
  if (roll < 0.6) return seat === 'in' ? `Somebody shouts a name, and boys run in every direction. One of them loses a shoe. Everybody in the car is screaming with laughter, and you are too. He looked about twelve. You keep thinking about the shoe.` : `They chased somebody across a car park, and it is online before they are home. You watch it with the sound off.`.replace('it is online', online(sim) ? 'it is online' : 'everybody knows');
  if (roll < 0.73) {
    nudge(p.paths.crime, { heat: young ? 10 : 22 });
    p.stress = clamp(p.stress + 14, 0, 100);
    recordCrimeCase(sim, { crimeType: 'gang_conflict', perpetratorIds: [p.id], forensicClues: ['The car, and what was under the seat'] });
    return seat === 'in' ? `Blue lights at the second junction. Everybody goes out of the doors at once. ${young ? 'An officer with grey hair sits you on the kerb, looks at your school shoes, and says something under his breath that is not about you.' : 'You get as far as a garden wall. They find what was under the seat, and everybody says it was not theirs.'}` : 'Blue lights at the second junction. By morning there are three phones in three plastic bags, and your name is in all of them.';
  }
  if (roll < 0.92) {
    const dies = rng.chance(0.27);
    const hit = hurtThem(sim, st, them, seat, dies);
    if (!hit) return 'There was nobody there. There is nobody left there at all.';
    const { victim, mother } = hit;
    const he = heOf(victim);
    const tail = dies
      ? `By the morning there is a name. ${fullName(victim)}, ${yearsBetween(victim.birthDay, s.day)}. There are flowers on some railings, and a woman called ${mother.firstName} asking people to leave the candles where they are.`
      : `By the morning there is a name. ${fullName(victim)}, ${yearsBetween(victim.birthDay, s.day)}. ${he === 'he' ? 'He' : 'She'} lives. ${mother.firstName} sits by the bed for eleven days.`;
    return seat === 'in' ? `It is very quick. You see a door open, and people running the wrong way, and then you are moving again and nobody is laughing. ${tail} ${young ? 'You were in the back. You are told that you were never there, and also that you were brave.' : 'You were in the car. In court that is the same as being at the front of it.'}` : `They come back quiet, which is how you know. ${tail} You were at home, with witnesses. You had said the address out loud.`;
  }
  if (seat === 'in' && rng.chance(0.5)) {
    if (rng.chance(young ? 0.05 : 0.1)) { st.fatal = 'after an attack in the street'; return 'They had been waiting. That is all anybody ever finds out. Your phone is still ringing when they put it in the bag.'; }
    p.health = clamp(p.health - 26, 4, 100);
    p.stress = clamp(p.stress + 20, 0, 100);
    scoreOf(st, them.id).them++;
    log(sim, { kind: 'milestone', title: 'Hurt', text: `It was supposed to be the other way round. ${groundOf(sim, them)}, and then a hospital.`, significance: 5, eventId: 'street_stabbed' });
    const parent = parentOf(sim);
    return `They had been waiting. You wake up under a light. ${parent ? `${parent.firstName} is there, still in work clothes, and does not say anything. ${parent.firstName} just keeps hold of your foot through the blanket.` : 'A nurse is there. She asks if you want her to ring anybody, and waits quite a long time for the answer.'}`;
  }
  const ours = hurtUs(sim, st, them, rng.chance(0.25));
  return ours ? `They had been waiting. ${ours.firstName} was in the front. ${ours.deathDay !== undefined ? `${fullName(ours)} was ${yearsBetween(ours.birthDay, s.day)}. You had known ${himOf(ours)} to talk to since ${yearNow(sim) - 2}.` : `${ours.firstName} lives. It is not the same ${ours.firstName}.`}` : 'They had been waiting, and everybody ran, and that was all. You find glass in your hood at breakfast.';
}

// ---------------------------------------------------------------------------------------------------------------------
// The month

export function tickBeef(sim: Sim, st: StreetState): Card | undefined {
  const s = sim.state;
  const crew = myCrew(sim);
  const tie = currentTie(st);
  const age = playerAge(sim);
  if (!crew || !tie || s.queue.length || s.player.paths.crime.busy || age > 45) return undefined;
  const them = worstBeef(sim);
  if (!them || !clearOf(sim, st, 'beef', 110)) return undefined;
  const heat = beefWith(crew, them.id)?.heat ?? 0;
  const rng = streetRoll(sim, 'beef');
  if (st.owed && s.day - st.owed.day >= 5 && s.day - st.owed.day < 500 && crewById(sim, st.owed.crewId)?.foldedDay === undefined) { mark(sim, st, 'beef'); return owedCard(sim, st); }
  if (!rng.chance(0.05 + heat / 700)) return undefined;
  mark(sim, st, 'beef');
  const young = isYoungStyle(crew);
  const kind = rng.next();
  if (kind < 0.2) {
    const ours = hurtUs(sim, st, them, rng.chance(0.22));
    if (ours) return card(sim, 'path_beef_loss', ours.deathDay !== undefined ? `${ours.firstName} is dead` : `They got ${ours.firstName}`, `${ours.deathDay !== undefined ? `${fullName(ours)} was ${yearsBetween(ours.birthDay, s.day)}, and had gone out for bread.` : `${ours.firstName} was at a bus stop. ${heOf(ours) === 'he' ? 'He' : 'She'} will walk again, they think.`} ${crewTitle(them)}. Everybody is very calm, and nobody goes home. People keep looking at each other to see who will say it first.`, { significance: 5, interrupt: 'danger' });
  }
  if (kind < 0.55 && age >= 14 && (tie.rank <= 1 || age < 18)) return rideCard(sim, them, young);
  return tauntCard(sim, st, them);
}

function rideCard(sim: Sim, them: Crew, youngCrew: boolean): Card {
  const w = rideWords(sim);
  const age = playerAge(sim);
  const boss = activeMembers(myCrew(sim)!).map((m) => ({ m, f: faceOf(sim, m.npcId) })).filter((x) => x.f && yearsBetween(x.f.birthDay, sim.state.day) >= 18).sort((a, b) => b.m.rank - a.m.rank)[0];
  const who = boss?.f?.firstName ?? 'Somebody older';
  return systemCard(sim, 'path_ride', {
    title: 'There is a car outside',
    body: write(sim, `${who} says get in. It is ${w.a}, to ${groundOf(sim, them)}, about something ${them.name} ${online(sim) && youngCrew ? 'posted' : 'said'}. ${who} is not coming. ${age < 18 ? `You are ${age}. There is ${age < 16 ? 'a test' : 'an exam'} in the morning. The seat they have kept for you is the one in the back, in the middle, where you cannot get out first.` : 'There is one seat left, and everybody is looking at you, and then very carefully not looking at you.'}`),
    choices: [
      opt('in', 'Get in', age < 18 ? 'Nobody has ever got in one of these and been glad about it afterwards.' : 'If anybody is hurt, the law does not ask which seat you had.'),
      opt('no', 'Say your mother is on the way', 'They will laugh. You will be alive to mind about it.'),
      opt('ring', 'Ring it in, without a name', `Somebody across the road gets to go to bed. If your own people find out, you will not.`),
      ...exits(sim),
    ],
    category: 'path', interrupt: 'danger',
  });
}

const TAUNTS_ONLINE = ['a video from your own staircase, with music on it', 'a photograph of somebody’s grandmother’s front door', 'a boy dancing next to a set of flowers that were not for his side', 'a list, with a line through one name'];
const TAUNTS_OLD = ['a name painted over another name on the railway bridge', 'a wreath, sent to somebody who is not dead', 'a joke told in a pub, loudly, by somebody who knew who was listening'];
function tauntCard(sim: Sim, st: StreetState, them: Crew): Card {
  const text = streetRoll(sim, 'taunt').pick(online(sim) ? TAUNTS_ONLINE : TAUNTS_OLD);
  say(sim, st, them, 'theirs', text);
  const m = st.music;
  return systemCard(sim, 'path_beef_taunt', {
    title: online(sim) ? 'Everybody has seen it' : 'Everybody has heard',
    body: write(sim, `${crewTitle(them)} have put up ${text}. ${online(sim) ? 'It has nine thousand views by lunch. Your phone keeps lighting up with people asking if you have seen it.' : 'By Saturday people who have never met either of you have an opinion.'} It would be the easiest thing in the world to answer.`),
    choices: [
      opt('leave', 'Leave it', 'It will be somebody else by Friday. Everybody will notice you left it.'),
      opt('answer', online(sim) ? 'Post something back' : 'Send something back', 'Funny, and then not. It always goes up from here.'),
      ...(m && m.outDay === undefined && yearNow(sim) >= 2010 ? [opt('track', 'Put it in a track', 'It will do numbers. A court can read lyrics too, slowly, in a flat voice.')] : []),
      opt('calm', 'Tell the young ones to put their phones away', 'It takes standing to say that out loud.'),
      ...exits(sim, 1),
    ],
    category: 'path', interrupt: 'danger',
  });
}

function owedCard(sim: Sim, st: StreetState): Card {
  const o = st.owed!;
  const npc = sim.state.npcs[o.npcId]!;
  const them = crewById(sim, o.crewId)!;
  const w = rideWords(sim);
  const age = playerAge(sim);
  return systemCard(sim, 'path_beef_owed', {
    title: o.died ? 'After the funeral' : 'After visiting hours',
    body: write(sim, o.died ? `There were four hundred people, and a horse. ${npc.firstName}’s mother held your face in both hands and said, no more. Then, by the cars, somebody else said the other thing.` : `${npc.firstName} is asleep with the television on. In the corridor they are already talking about ${w.a}. They stop, and wait for what you will say.`),
    choices: [
      opt('ride', age < 18 ? 'Say you will go' : `Say yes to ${w.a}`, `${crewTitle(them)}, tonight, whoever happens to be out.`),
      opt('hold', 'Say no', `${o.died ? 'She asked you. You heard her.' : 'Somebody has to be the last one who does something.'}`),
      ...(age >= 18 ? [opt('police', 'Tell the detective what you know', 'Everything you have ever been told says not to. Somebody would go to prison for it, which is more than usually happens.')] : []),
      ...exits(sim),
    ],
    category: 'path', interrupt: 'danger', roles: { them: npc.id },
  });
}

export function resolveBeef(sim: Sim, c: Card, choice: string): string | undefined {
  const st = sim.state.streets!;
  const crew = myCrew(sim);
  if (choice.startsWith('exit:')) return takeWayOut(sim, choice.slice(5) as WayOut['id']);
  const them = worstBeef(sim) ?? crewById(sim, st.owed?.crewId);
  if (!crew || !them) return 'By the time anybody decides, it is about something else.';
  const p = sim.state.player;
  const tie = currentTie(st)!;
  const rng = streetRoll(sim, 'beef_answer');
  switch (c.eventId) {
    case 'path_ride':
      if (choice === 'in') return ride(sim, st, them, 'in');
      if (choice === 'ring') {
        const known = rng.chance(0.07);
        pushArea(sim, p.neighbourhood, { violence: -60 });
        if (known) { for (const m of activeMembers(crew)) { const n = sim.state.npcs[m.npcId]; if (n) { n.grudge = clamp(n.grudge + 6, 0, 20); n.relationship = clamp(n.relationship - 25, -100, 100); } } p.stress = clamp(p.stress + 25, 0, 100); return 'There is a police van on the corner when the car gets there. Nobody is hurt. Two days later somebody says, in front of everybody, that it is funny how they knew. You laugh a bit late.'; }
        return `There is a police van on the corner when the car gets there, and it goes round again and comes home. Nobody is hurt. Nobody will ever know that somebody was going to be. You know.`;
      }
      tie.tests = Math.max(0, tie.tests - 1);
      p.stress = clamp(p.stress + 5, 0, 100);
      return 'They laugh. Somebody younger gets in, and slides over to the middle. You watch the lights go to the end of the road and turn, and you stand there a good deal longer than you need to.';
    case 'path_ride_plan':
      if (choice === 'go') return ride(sim, st, them, 'in');
      if (choice === 'send') return ride(sim, st, them, 'sent');
      if (choice === 'kids') {
        nudge(p.paths.crime, { heat: 6 });
        const text = ride(sim, st, them, 'sent');
        return `The one in the back is fifteen. Somebody has told him it is an honour, and that was you. ${text}`;
      }
      tie.tests = Math.max(0, tie.tests - 1);
      return 'You take the keys, and put them in your pocket, and say not tonight. There is a silence with a shape to it. Everybody goes home. Nobody thanks you, then or ever.';
    case 'path_beef_taunt':
      if (choice === 'answer') { stirBeef(sim, crew, them, 14); say(sim, st, them, 'ours', online(sim) ? 'a reply, posted at midnight, with their dead in it' : 'a reply, painted larger'); nudge(p.paths.crime, { standing: 3, heat: 3 }); return `It goes round faster than theirs did. For about a day you are extremely funny. Then somebody’s little brother gets followed home from school, and it is because of you, and he does not know that.`; }
      if (choice === 'track') {
        const m = st.music!;
        stirBeef(sim, crew, them, 22);
        m.following = Math.round((m.following + 400) * 1.5);
        say(sim, st, them, 'ours', 'a track, with names in it');
        const open = (sim.state.justiceLedger ?? []).filter((x) => x.perpetratorIds.includes(p.id) && ['unsolved', 'investigating', 'charged'].includes(x.status));
        for (const x of open) if (!x.forensicClues.includes('A lyric, printed out and highlighted')) x.forensicClues.push('A lyric, printed out and highlighted');
        return `It does more in a week than everything else you have made. ${open.length ? 'A detective prints the second verse out, and highlights a line, and puts it in a folder that was already there.' : 'Some of it is not even true. That is the part people repeat.'}`;
      }
      if (choice === 'calm') { if (tie.rank >= 2 || skill(sim, ['charisma', 'assertiveness']) > 0.15) { for (const [a, b] of [[crew, them], [them, crew]] as const) { const x = beefWith(a, b.id); if (x) x.heat = clamp(x.heat - 15, 0, 100); } return 'You say it once, quite quietly. The phones go away. A boy of fifteen looks at you as if you had just let him off something, which you have.'; } return 'You say it. Somebody films you saying it.'; }
      p.stress = clamp(p.stress + 4, 0, 100);
      return 'You leave it. It is seen that you left it. On Friday it is about somebody else, and has somebody else’s staircase in it.';
    case 'path_beef_owed': {
      const o = st.owed;
      st.owed = undefined;
      const npc = o && sim.state.npcs[o.npcId];
      if (choice === 'ride') return ride(sim, st, them, 'in');
      if (choice === 'police') {
        for (const m of activeMembers(crew)) { const n = sim.state.npcs[m.npcId]; if (n) n.grudge = clamp(n.grudge + 3, 0, 20); }
        const m = activeMembers(them)[0];
        if (m) m.status = 'jailed';
        for (const [a, b] of [[crew, them], [them, crew]] as const) { const x = beefWith(a, b.id); if (x) x.heat = clamp(x.heat - 25, 0, 100); }
        nudge(p.paths.crime, { standing: -20 });
        return `You say four sentences in a car park, to a woman who writes none of them down until you have finished. In the spring somebody across the road gets twenty-two years. ${npc?.deathDay !== undefined ? `${npc.firstName}’s mother is in court for every day of it. She looks along the row once, at you, and nods.` : 'Nobody else goes to a funeral.'}`;
      }
      tie.tests = Math.max(0, tie.tests - 2);
      for (const [a, b] of [[crew, them], [them, crew]] as const) { const x = beefWith(a, b.id); if (x) x.heat = clamp(x.heat - 12, 0, 100); }
      p.stress = clamp(p.stress + 8, 0, 100);
      return 'You say no. It is the hardest word you have ever got out. Somebody calls you what you knew they would call you. Nobody goes, though. They had all been waiting for one person to say it.';
    }
    default: return undefined;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// What the player can do about it

export const BEEF_GROUP = 'Beef';
export function beefActions(): ActionDef[] {
  const on = (sim: Sim) => Boolean(sim.state.streets && myCrew(sim) && worstBeef(sim));
  return [
    {
      id: 'beef_ride', path: 'crime', group: BEEF_GROUP,
      label: (sim) => `Send ${rideWords(sim).a} to ${worstBeef(sim)?.name ?? 'them'}`,
      hint: 'Four people in a car, looking for somebody who may not be there. You decide who sits in it.',
      show: (sim) => on(sim) && playerAge(sim) >= 18 && (currentTie(sim.state.streets)?.rank ?? 0) >= 1,
      blocker: (sim) => (clearOf(sim, sim.state.streets!, 'ride_plan', 80) ? undefined : 'Every car on the road is being looked at. Not this month.'),
      run: (sim) => {
        mark(sim, sim.state.streets!, 'ride_plan');
        const them = worstBeef(sim)!;
        return [systemCard(sim, 'path_ride_plan', {
          title: 'Who goes?',
          body: write(sim, `${rideWords(sim).car.replace(/^./, (x) => x.toUpperCase())}, and ${groundOf(sim, them)} after dark. Everybody is waiting for you to say who is in it. Two of the ones waiting are still at school, and are standing up very straight.`),
          choices: [
            opt('go', 'Go yourself', 'You would not ask anybody to do what you will not. In court that is called the front seat.'),
            opt('send', 'Send people your own age', 'You will be at home, with witnesses. It will still be yours.'),
            opt('kids', 'Send the young ones', 'They will say yes. That is what is wrong with it.'),
            opt('off', 'Call it off', 'Take the keys. Say not tonight.'),
          ],
          category: 'path', interrupt: 'danger',
        })];
      },
    },
    {
      id: 'beef_truce', path: 'crime', group: BEEF_GROUP, free: true,
      label: (sim) => `Try to end it with ${worstBeef(sim)?.name ?? 'them'}`,
      hint: (sim) => ((homeArea(sim)?.youthServicesBp ?? 0) >= 2_500 ? 'A youth worker who knows both sides will carry the message. So will two of the mothers.' : 'Two of the mothers were at school together. It starts there, if it starts.'),
      show: (sim) => on(sim),
      blocker: (sim) => (clearOf(sim, sim.state.streets!, 'truce', 200) ? undefined : 'It was tried not long ago. People need to forget how that went.'),
      run: (sim) => {
        const st = sim.state.streets!;
        mark(sim, st, 'truce');
        const crew = myCrew(sim)!;
        const them = worstBeef(sim)!;
        const s = scoreOf(st, them.id);
        const ok = streetRoll(sim, 'truce').chance(clamp(0.34 + (homeArea(sim)?.youthServicesBp ?? 0) / 25_000 + skill(sim, ['empathy', 'charisma']) * 0.15 - (s.us + s.them) * 0.04, 0.08, 0.8));
        if (ok) {
          for (const [a, b] of [[crew, them], [them, crew]] as const) { const x = beefWith(a, b.id); if (x) x.heat = clamp(x.heat - 50, 0, 100); }
          st.owed = undefined;
          pushArea(sim, sim.state.player.neighbourhood, { violence: -120, youth: 60 });
          return [card(sim, 'path_beef_truce', 'A church hall, with biscuits', `Nobody shakes hands. Somebody’s mother puts a photograph on the table, and somebody else’s mother puts one next to it, and then nobody can think of anything to say. It holds. Nobody can tell you afterwards exactly what was agreed.`, { significance: 4 })];
        }
        return [card(sim, 'path_beef_truce', 'Nobody comes', `You sit in a hall with eleven chairs and a tray of biscuits. ${crewTitle(them)} do not come. Somebody across the road films the outside of the building.`, { significance: 2 })];
      },
    },
  ];
}

const count = (n: number) => ['none', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? String(n);
/** The score, in words, for the page. */
export function beefLines(sim: Sim): { name: string; score: string; said: string[] }[] {
  const st = sim.state.streets;
  const crew = myCrew(sim);
  if (!st || !crew) return [];
  return crew.beefs.filter((b) => b.heat >= 20 || st.scores?.[b.crewId]).map((b) => {
    const them = crewById(sim, b.crewId);
    const s = st.scores?.[b.crewId];
    if (!them || them.foldedDay !== undefined) return undefined;
    const n = (s?.us ?? 0) + (s?.them ?? 0);
    return {
      name: crewTitle(them), heat: b.heat,
      score: !s || !n ? (b.heat >= 60 ? 'Nobody has been hurt yet. Everybody is acting as though somebody has.' : 'Words, so far.') : `They have hurt ${count(s.them)} of yours, and yours have hurt ${count(s.us)} of theirs. Everybody is counting, and nobody has counted the mothers.`,
      said: (s?.said ?? []).slice(-2).reverse().map((x) => `${x.by === 'ours' ? 'Your side' : 'Their side'}: ${x.text}.`),
    };
  }).filter((x): x is NonNullable<typeof x> => Boolean(x)).sort((a, b) => b.heat - a.heat).slice(0, 3);
}
