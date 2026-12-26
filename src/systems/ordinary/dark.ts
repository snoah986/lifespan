/**
 * The rarest road in the game (owner, Dec 2026): somebody who wants to hurt people, and does. Reached only by a very
 * few adults, after every warning and every way out has been let go by. Nothing is ever described; the dead have
 * names, somebody who loved them, and a detective. It ends with a knock on the door far more often than not.
 *
 * The same thing can be true of somebody else: now and then the one the city is looking for lives on your road.
 */
import { feed, holds, lose, lovesOf, darkness } from '../../npc/loves';
import { log, systemCard } from '../../engine/events';
import { fileIncident } from '../investigation';
import { recordCrimeCase, setCaseStatus } from '../../engine/justiceLedger';
import { addYears } from '../../engine/calendar';
import { birthDayForAge, clamp, createNpc, fullName, isAlive, newId, playerAge, write, type Sim } from '../../engine/sim';
import type { Card, Npc } from '../../engine/state';
import { imprison, inPrison } from '../../paths/paths';
import { byRegion } from '../../world/countries';
import { ageNow, cap, deal, family, feel, he, him, his, living, ordOf, ORDINARY_CARD, partner, pick, rngOf, yearNow, type Chapter, type Told } from './kit';
import type { AtLarge, Dark } from './types';

export const darkOf = (sim: Sim): Dark => (ordOf(sim).dark ??= { victims: [], near: 0 });

/** Somebody who was alive this morning. They had a name, and there is somebody who will say it for thirty years. */
function aLife(sim: Sim, key: string, ages: readonly [number, number] = [19, 68]): { dead: Npc; kin: Npc } {
  const s = sim.state;
  const rng = rngOf(sim, key);
  const age = rng.int(ages[0], ages[1]);
  const dead = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, age), context: 'other', relationship: 0, occupation: rng.pick(['cleaner', 'night porter', 'student nurse', 'minicab driver', 'waitress', 'bookkeeper', 'labourer', 'shop assistant']) });
  dead.deathDay = s.day; dead.deathCause = 'at the hands of a stranger'; dead.tier = 'frozen';
  const elder = age < 40;
  const kin = createNpc(sim, rng, { birthDay: addYears(dead.birthDay, elder ? -rng.int(21, 33) : rng.int(-4, 4)), surname: dead.surname, context: 'other', relationship: 0 });
  kin.tier = 'background';
  return { dead, kin };
}
const remember = (sim: Sim, npcId: string, what: string): void => { sim.state.memory.push({ id: newId(sim, 'm'), npcId, day: sim.state.day, playerAge: playerAge(sim), interaction: what, domain: 'social', valence: -5, severity: 10, eventId: 'dark', resurfaced: 0 }); };

/** What a laboratory could do with a room, by year. */
const science = (y: number): number => (y < 1965 ? 5 : y < 1988 ? 9 : y < 2000 ? 17 : y < 2012 ? 24 : 30);

/** It happens. No part of how is ever told. */
function kill(sim: Sim): Card {
  const s = sim.state;
  const d = darkOf(sim);
  const { dead, kin } = aLife(sim, `dark:${d.victims.length}`);
  kin.relationship = -80; kin.grudge = 20;
  remember(sim, kin.id, `lost ${dead.firstName}, and spent years not knowing who to hate`);
  d.victims.push({ npcId: dead.id, day: s.day, familyId: kin.id });
  const y = yearNow(sim);
  const rng = rngOf(sim, 'dark:trace');
  d.near = clamp(d.near + science(y) * (0.4 + rng.next()) + d.victims.length * 3, 0, 100);
  recordCrimeCase(sim, { crimeType: 'murder', perpetratorIds: [], forensicClues: [y >= 1988 ? 'A trace nobody has matched yet' : 'A single fibre in an envelope'] });
  feed(lovesOf(s, s.player), 'cruelty', 70);
  const h = holds(s, s.player, 'cruelty');
  if (h) delete h.dry;
  feel(sim, { stress: d.victims.length === 1 ? 18 : 8, happiness: d.victims.length === 1 ? -6 : 0 });
  const first = d.victims.length === 1;
  const mate = partner(sim);
  log(sim, { kind: 'milestone', title: 'Out late', text: `${fullName(dead)}, ${Math.floor((s.day - dead.birthDay) / 365.25)}, was found in the morning.`, significance: 5, npcIds: [dead.id, kin.id], eventId: 'dark_death' });
  return systemCard(sim, `${ORDINARY_CARD}dark:done`, {
    title: first ? 'Afterwards' : 'Again',
    body: write(sim, `${first ? 'You had been saying no to it for so long that you had started to think of that as who you were.' : 'You had told yourself it was once.'} It is light when you get home. ${mate ? `${mate.firstName} is asleep. ` : ''}You wash a cup. By the evening the name is on the news: ${fullName(dead)}, ${Math.floor((s.day - dead.birthDay) / 365.25)}, who worked as a ${dead.occupation}. ${kin.firstName} ${kin.surname} asks, into nine microphones, for anybody who knows anything. You turn it up.`),
    category: 'life', interrupt: 'danger', significance: 5, roles: { victim: dead.id, family: kin.id },
  });
}
/** Every warning has been let go by (slips.ts). */
export const loseControlOfUrge = (sim: Sim): Card | undefined => (playerAge(sim) < 18 || inPrison(sim) ? undefined : kill(sim));

/** Somebody from a crew who has stopped doing it for the crew (paths/beef.ts). Joins the two files. */
export function countBody(sim: Sim, victimId: string, familyId?: string): void {
  if (playerAge(sim) < 18 || darkness(sim.state.player) < 9) return;
  const d = darkOf(sim);
  if (!d.victims.some((v) => v.npcId === victimId)) d.victims.push({ npcId: victimId, day: sim.state.day, ...(familyId ? { familyId } : {}) });
  d.near = clamp(d.near + 8, 0, 100);
}

function detective(sim: Sim): Npc {
  const d = darkOf(sim);
  const known = d.detectiveId ? sim.state.npcs[d.detectiveId] : undefined;
  if (known && isAlive(known)) return known;
  const rng = rngOf(sim, 'dark:detective');
  const n = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(38, 52)), context: 'other', occupation: 'detective', relationship: -30 });
  d.detectiveId = n.id;
  return n;
}

function caught(sim: Sim, how: 'knock' | 'gave_up'): string {
  const s = sim.state;
  const d = darkOf(sim);
  const y = yearNow(sim);
  const n = d.victims.length;
  d.caught = s.day;
  const names = d.victims.map((v) => s.npcs[v.npcId]).filter((x): x is Npc => Boolean(x)).map(fullName);
  const file = recordCrimeCase(sim, { crimeType: 'murder', perpetratorIds: [s.player.id], forensicClues: ['A matched trace', 'Things kept in a tin'], witnessIds: d.victims.map((v) => v.familyId).filter((x): x is string => Boolean(x)) });
  setCaseStatus(sim, file.caseId, 'charged');
  setCaseStatus(sim, file.caseId, 'convicted', { sentenceYears: 25 + n * 5 });
  fileIncident(sim, { kind: 'violence', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [s.player.id], victimIds: d.victims.map((v) => v.npcId), severity: 5, summary: `${n === 1 ? 'A death' : `${n} deaths`}, and one person responsible.`, evidence: [] }, { actionId: 'dark', status: 'closed' });
  for (const x of [...family(sim, 'mother', 'father', 'sibling', 'child'), ...living(sim).filter((z) => z.bond === 'friend' || z.bond === 'spouse' || z.bond === 'partner')]) { x.relationship = clamp(x.relationship - 70, -100, 100); x.happiness = clamp(x.happiness - 25, 0, 100); }
  if (!s.player.flags.includes('criminal_record')) s.player.flags.push('criminal_record');
  s.player.paths.crime.convictions = (s.player.paths.crime.convictions ?? 0) + 1;
  (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: n === 1 ? 'Guilty' : `Guilty of ${n} murders`, text: `${fullName(s.player)} is convicted. The court hears ${names.join(', ')} read out slowly, by somebody who had asked to.` });
  log(sim, { kind: 'milestone', title: 'Guilty', text: `${names.join(', ')}. The names were read out in court, slowly.`, significance: 5, npcIds: d.victims.map((v) => v.npcId), eventId: 'dark_caught' });
  const hangs = byRegion(s.region, { uk: y < 1957 || (y < 1965 && n >= 2), us: y < 1963, de: false });
  imprison(sim, (25 + n * 5) * 12);
  const opening = how === 'gave_up' ? 'You walk in and say it at the desk, and the boy behind it laughs, and then stops.' : `${fullName(detective(sim))} has a coat on that you recognise from the end of your road.`;
  if (hangs && s.streets) { s.streets.fatal = 'by order of the court'; return `${opening} It takes a jury ninety minutes. In ${y} there is only one sentence for it, and the judge puts something on his head to say it. Nobody you know comes.`; }
  return `${opening} ${names.join('. ')}. They read the names out one at a time, and there is somebody in the gallery for each. You will be very old when anybody next asks you what you would like for breakfast.`;
}

function month(sim: Sim): Card | undefined {
  const s = sim.state;
  const busy = s.queue.some((q) => q.choices.length && !q.outcome);
  const d = s.ordinary?.dark;
  if (d && d.caught === undefined && d.victims.length) {
    const rng = rngOf(sim, 'dark:month');
    const since = s.day - d.victims.at(-1)!.day;
    d.near = clamp(d.near + (since < 700 ? 0.5 : 0.12) * Math.sqrt(d.victims.length) * (science(yearNow(sim)) / 12) + (rng.chance(0.05) ? 6 : 0), 0, 100);
    if (busy || inPrison(sim)) return undefined;
    if (d.victims.length >= 2 && d.linked === undefined && since > 25) {
      d.linked = s.day;
      const n = detective(sim);
      (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: 'Police link the deaths', text: `${fullName(n)} asks people in ${s.player.neighbourhood} not to walk home alone.` });
      return deal(sim, 'dark:linked', 'They have put them on one wall', `${fullName(n)} stands in the rain and says the deaths are connected. ${cap(he(n))} looks tired and not at all stupid. ${cap(he(n))} says that somebody knows this person, and eats breakfast with them.`, [
        pick('stop', 'Stop', 'Today. For good. And find somebody whose job it is to make sure.'),
        pick('give', 'Give yourself up', 'Those families would know.'),
        pick('away', 'Move somewhere else', 'New streets. They will be looking on the old ones.'),
        pick('watch', 'Follow the case', 'You buy three newspapers.'),
      ], { detective: n.id });
    }
    if (rng.chance(Math.max(0, d.near - 28) / 1500 * (d.near >= 80 ? 3 : 1))) {
      const n = detective(sim);
      return deal(sim, 'dark:knock', 'Two people at the door', `${fullName(n)} says it will only take ten minutes, and wipes ${his(n)} feet. There is another one in the hall, looking at your shoes.`, [
        pick('tell', 'Tell them', 'It has been a long time to be the only one who knows.'),
        pick('deny', 'Offer them tea', 'You have a very steady hand. People have remarked on it.'),
      ], { detective: n.id });
    }
    return undefined;
  }
  return busy || inPrison(sim) ? undefined : hunt(sim);
}

// ---------------------------------------------------------------------------------------------------------------------
// Somebody else

const NAMES = ['the Lamplighter', 'the Thursday man', 'the Canal man', 'the Quiet Man', 'the Milk Round man', 'the Tuesday caller'];

/** About one life in ten is lived in a city that has one of these. Now and then the player has met them. */
function hunt(sim: Sim): Card | undefined {
  const s = sim.state;
  const o = ordOf(sim);
  const rng = rngOf(sim, 'dark:hunt');
  if (!o.atLarge) {
    if (playerAge(sim) < 12 || !rng.chance(0.00015)) return undefined;
    const known = living(sim).filter((n) => ageNow(sim, n) >= 20 && ageNow(sim, n) <= 62 && n.relation !== 'child' && darkness(n) >= 13).sort((a, b) => darkness(b) - darkness(a))[0];
    const killer = known ?? createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(28, 52)), sex: 'male', context: 'neighbourhood', relationship: 8, occupation: rng.pick(['caretaker', 'delivery driver', 'piano tuner', 'hospital porter', 'shopkeeper']) });
    const { dead } = aLife(sim, 'hunt:first');
    o.atLarge = { npcId: killer.id, since: s.day, count: 2, next: s.day + rng.int(150, 320), name: rng.pick(NAMES), known: Boolean(known) };
    return systemCard(sim, `${ORDINARY_CARD}dark:news`, { title: o.atLarge.name.replace(/^the/, 'The'), body: write(sim, `They have given him a name now, which means there will be more. ${fullName(dead)} was the second. People in ${s.player.neighbourhood} walk home in pairs, and everybody has a theory, and it is always somebody they already did not like.`), category: 'life', interrupt: 'danger', significance: 4 });
  }
  const a = o.atLarge;
  const killer = s.npcs[a.npcId];
  if (!killer || !isAlive(killer)) { o.atLarge = undefined; return undefined; }
  if (s.day < a.next) return undefined;
  a.next = s.day + rng.int(150, 360);
  if (a.suspected && rng.chance(0.55)) return arrested(sim, a, killer);
  if (rng.chance(0.22 + a.count * 0.05)) return arrested(sim, a, killer);
  a.suspected = true;
  const sees = killer.bond === 'spouse' || killer.bond === 'partner' ? `${killer.firstName} was out on Thursday. You only notice because it was Thursday the last time. There is a wet towel in the machine, on its own.`
    : killer.relation ? `${killer.firstName} says something at dinner about ${a.name} that was not in the papers. Everybody goes on eating.`
      : `The ${killer.occupation ?? 'man'} along the road, ${killer.firstName}, always asks if you got home all right. You have been thinking about that. ${cap(he(killer))} always knows when you got home.`;
  return deal(sim, 'dark:suspect', 'Something small', sees, [
    pick('police', 'Ring the number', 'You will feel stupid. They get four hundred of these a day.'),
    pick('ask', `Ask ${him(killer)}`, 'Lightly. As if it were a joke.'),
    pick('no', 'Tell yourself not to be silly', 'It is always somebody’s neighbour. It is never yours.'),
  ], { them: killer.id });
}

function arrested(sim: Sim, a: AtLarge, killer: Npc): Card {
  const s = sim.state;
  ordOf(sim).atLarge = undefined;
  const file = recordCrimeCase(sim, { crimeType: 'murder', perpetratorIds: [killer.id], forensicClues: ['A matched trace'] });
  setCaseStatus(sim, file.caseId, 'convicted', { sentenceYears: 30 });
  const close = killer.bond === 'spouse' || killer.bond === 'partner' || killer.relation !== undefined;
  if (close) feel(sim, { happiness: -22, stress: 25 }); else feel(sim, { stress: 6 });
  killer.occupation = 'in prison for life';
  if (killer.bond === 'spouse' || killer.bond === 'partner') killer.bond = 'ex_partner';
  killer.relationship = Math.min(killer.relationship, -40);
  log(sim, { kind: 'milestone', title: `It was ${killer.firstName}`, text: `${fullName(killer)}, for ${a.count} deaths.`, significance: close ? 5 : 3, npcIds: [killer.id], eventId: 'dark_neighbour' });
  return systemCard(sim, `${ORDINARY_CARD}dark:over`, { title: `It was ${killer.firstName}`, body: write(sim, close ? `They come for ${him(killer)} at breakfast. ${a.count} people. ${killer.firstName} asks if ${he(killer)} can finish ${his(killer)} toast. For the rest of your life people will ask you how you did not know, and you will not have an answer, and they will not believe you.` : `${fullName(killer)}, ${ageNow(sim, killer)}, along the road from you. ${a.count} people. ${cap(he(killer))} once carried your shopping. A man from a newspaper asks what ${he(killer)} was like, and you hear yourself say it: quiet.`), category: 'life', interrupt: 'danger', significance: 5, roles: { them: killer.id } });
}

function answer(sim: Sim, what: string, choice: string, card: Card): Told {
  const s = sim.state;
  const d = ordOf(sim).dark;
  if (what === 'linked' && d) {
    if (choice === 'stop') { d.stopped = s.day; lose(lovesOf(s, s.player), 'cruelty'); feel(sim, { stress: 12, happiness: -10 }); return { text: 'You stop. There is a doctor who believes a different story about why you are there, and a chair, and every Thursday for the rest of your life. It does not bring anybody back, and it does not stop the people on the wall from looking.' }; }
    if (choice === 'give') return { text: caught(sim, 'gave_up') };
    if (choice === 'away') { d.near = clamp(d.near - 14, 0, 100); feel(sim, { stress: 8, happiness: -4 }); return { text: 'You take a room under a slightly different spelling for a few months. It is quieter. A map on somebody’s wall gets a pin with a question mark.' }; }
    d.near = clamp(d.near + 6, 0, 100);
    return { text: 'You know more about it than the man in the paper shop thinks anybody ought to. He mentions that to his wife.' };
  }
  if (what === 'knock' && d) {
    if (choice === 'tell') return { text: caught(sim, 'gave_up') };
    const lucky = rngOf(sim, 'dark:door').chance(clamp(0.75 - d.near / 125, 0.04, 0.6));
    if (!lucky) return { text: caught(sim, 'knock') };
    d.near = clamp(d.near - 10, 0, 100);
    feel(sim, { stress: 15 });
    return { text: 'They drink the tea. They say thank you for the tea. At the door the older one stops, and looks back past you into the hall, as if there were a word there that would not come.' };
  }
  const a = ordOf(sim).atLarge;
  const killer = s.npcs[card.roles.them ?? ''];
  if (what === 'suspect' && a && killer) {
    if (choice === 'police') { a.next = s.day + 40; a.suspected = true; feel(sim, { stress: 4 }); return { text: 'A tired voice takes it down, spells it back wrong, and thanks you. You are four hundred and twelfth that day. Somebody will read it in about five weeks.' }; }
    if (choice === 'ask') { const bad = rngOf(sim, 'dark:asked').chance(0.12); feel(sim, bad ? { health: -30, stress: 30, happiness: -10 } : { stress: 9 }); if (bad) { a.next = s.day + 1; return { text: `${killer.firstName} laughs, and then does not. You wake up in hospital, and there is a policewoman holding your hand, and she keeps saying that you are the only one who can tell them.` }; } return { text: `${killer.firstName} laughs. It is a good laugh. It starts about a second late.` }; }
    a.count++;
    const { dead } = aLife(sim, 'hunt:more');
    return { text: `You tell yourself not to be silly. In the autumn it is ${fullName(dead)}, who was on the way back from a late shift. You think about that second of not ringing. You will always think about it.` };
  }
  return { text: '' };
}

export const dark: Chapter = {
  id: 'dark',
  topic(sim) {
    const s = sim.state;
    const d = s.ordinary?.dark;
    const want = holds(s, s.player, 'cruelty');
    if (playerAge(sim) < 18 || d?.caught !== undefined || (!want?.known && !d?.victims.length)) return undefined;
    const n = d?.detectiveId ? s.npcs[d.detectiveId] : undefined;
    const near = d?.near ?? 0;
    const done = Boolean(d?.victims.length);
    const last = d?.victims.at(-1)?.day;
    const lines = [done ? 'Nobody knows. You have breakfast with people, and nobody knows.' : 'You have never told anybody. There is nothing to tell. It is only a thought.'];
    if (done && n) lines.push(near >= 70 ? `${fullName(n)} was on your road on Tuesday, in a parked car, not reading a newspaper.` : near >= 40 ? `${fullName(n)} has started asking about people who live round here.` : `${fullName(n)} says on the news that they are following several lines of enquiry. It means they have none.`);
    return {
      id: 'dark', title: 'Something you do not talk about', lines, ...(n && done ? { people: [n.id] } : {}), deeds: [
        { id: 'dark:doctor', label: done ? 'Stop, and see somebody every week' : 'Tell a doctor', hint: done ? 'It would not undo anything. It would be the last one.' : 'Nobody has been hurt. They have a chair for this.', primary: true },
        ...(done ? [{ id: 'dark:confess', label: 'Give yourself up', hint: 'Somebody has been asking into microphones for years.' }] : []),
        ...(want && d?.stopped === undefined ? [{ id: 'dark:walk', label: 'Go for a walk', hint: 'You know what this is. There is no coming back from it.', ...(last !== undefined && s.day - last < 180 ? { reason: 'There are police on every corner this month.' } : want.fed > 45 ? { reason: 'It is quiet in there tonight. Leave it.' } : {}) }] : []),
      ],
    };
  },
  act(sim, what) {
    const s = sim.state;
    if (what === 'doctor') { const d = darkOf(sim); d.stopped = s.day; lose(lovesOf(s, s.player), 'cruelty'); feel(sim, { stress: -6 }); return 'You say it, all of it, to a woman with a cold. She does not move. She asks if you would come back on Thursday, and gives you a number that somebody always answers. You go on Thursday. You go on Thursdays until you are old.'; }
    if (what === 'confess') return caught(sim, 'gave_up');
    const c = kill(sim);
    s.queue.push(c);
    return 'You take your coat.';
  },
  month, answer,
};
