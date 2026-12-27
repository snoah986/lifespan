/**
 * Your child wants to marry somebody whose family is in business. It is a real crew from these streets, and it goes on
 * being one: presents, then favours, then a car outside with two people in it.
 */
import { ageOf, addMoney, createNpc, fullName, isAlive, type Sim } from '../../engine/sim';
import type { Crew } from '../../contracts/crime';
import type { Card, Npc } from '../../engine/state';
import { crewById, crewTitle, leaderOf, liveCrews, meetPerson } from '../../world/crews';
import { bond, cap, deal, family, feel, give, he, him, his, note, ordOf, ordView, pick, price, rngOf, show, weeks, yearly, type Chapter, type Told } from './kit';
import type { InLaws } from './types';

const cast = (sim: Sim, x: InLaws | undefined): { kid?: Npc; mate?: Npc; boss?: Npc; crew?: Crew } => ({ kid: x && sim.state.npcs[x.childId], mate: x && sim.state.npcs[x.mateId], boss: x?.bossId ? sim.state.npcs[x.bossId] : undefined, crew: crewById(sim, x?.crewId) });

/** Your child brings somebody home. */
export function bringHome(sim: Sim, childId?: string): Card | undefined {
  const o = ordOf(sim);
  const s = sim.state;
  const kids = family(sim, 'child').filter((n) => { const a = ageOf(n, s.day); return a >= 21 && a <= 40 && n.bond === 'family'; });
  const kid = childId ? s.npcs[childId] : kids[0];
  const crew = liveCrews(sim).filter((c) => leaderOf(c)).sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id))[0];
  const top = crew && leaderOf(crew);
  if (!kid || !crew || !top || (!s.npcs[top.npcId] && !s.streets?.people[top.npcId])) return undefined;
  const rng = rngOf(sim, `inlaws:${kid.id}`);
  const boss = meetPerson(sim, top.npcId, { context: 'family' });
  const mate = createNpc(sim, rng, { birthDay: kid.birthDay + rng.int(-900, 900), sex: kid.sex === 'female' ? 'male' : 'female', surname: boss.surname, context: 'family', bond: 'acquaintance', relationship: 15, occupation: rng.pick(['estate agent', 'car dealer', 'florist', 'driving instructor']) });
  o.inlaws = { childId: kid.id, mateId: mate.id, bossId: boss.id, crewId: crew.id, stage: 'met', next: s.day + 120, owed: 0 };
  return deal(sim, 'inlaws:met', `${kid.firstName} has brought somebody home`, `${mate.firstName} has brought flowers, and calls you by the right name. ${cap(he(mate))} is very nice to the dog. Afterwards, on the step, ${kid.firstName} tells you ${his(mate)} surname, quite fast. It is ${mate.surname}. Everybody round here knows that name. ${fullName(boss)} runs ${crewTitle(crew)}.`, [
    pick('glad', `Tell ${kid.firstName} that you like ${him(mate)}`, 'You do. That is the difficulty.'),
    pick('warn', `Tell ${kid.firstName} what the family does`, `${cap(he(kid))} knows. ${cap(he(kid))} is hoping that you did not.`),
    pick('forbid', 'Say that it is not going to happen', 'It has never once worked.'),
  ], { child: kid.id, their_choice: mate.id });
}

function favour(sim: Sim, x: InLaws, kid: Npc, boss: Npc): Card {
  const what = x.owed === 0
    ? { t: 'A small thing', b: `${boss.firstName} has rung you. It is nothing, ${he(boss)} says. Could you put a box in your loft, for a week? It is only a box. It is what family is for.` }
    : { t: 'One more small thing', b: `Somebody will be asking where ${boss.firstName} was on Thursday night. ${cap(he(boss))} was at your house. ${cap(he(boss))} had the fish.` };
  return deal(sim, 'inlaws:favour', what.t, what.b, [
    pick('yes', x.owed === 0 ? 'Take the box' : 'Say that it was very good fish', x.owed === 0 ? 'You will not look in it.' : 'You would be saying it to the police.'),
    pick('no', 'Say no, politely', 'Look at the wallpaper while you are saying it.'),
    pick('police', 'Go to the police', `${kid.firstName} would never forgive you. Never is a long time, and might be about right.`),
  ], { child: kid.id, in_law: boss.id });
}

export const inlaws: Chapter = {
  id: 'inlaws',
  topic(sim) {
    const x = ordView(sim.state).inlaws;
    const { kid, mate, boss, crew } = cast(sim, x);
    if (!x || !kid || !mate || !crew || x.stage === 'over') return undefined;
    return { id: 'inlaws', title: `${kid.firstName}’s other family`, people: [mate.id, ...(boss ? [boss.id] : [])], deeds: [], lines: [
      x.stage === 'met' ? `${kid.firstName} is going to marry ${mate.firstName}, whatever you say.` : `${kid.firstName} is married to ${mate.firstName}.`,
      `${cap(crewTitle(crew))} ${boss && isAlive(boss) ? `still belongs to ${fullName(boss)}` : 'has somebody new at the head of the table'}.`,
      ...(x.owed ? [x.owed === 1 ? 'You have done them one favour.' : 'You have done them more than one favour.'] : []),
    ] };
  },
  month(sim) {
    const x = ordOf(sim).inlaws;
    const { kid, mate, boss, crew } = cast(sim, x);
    if (!x || x.stage === 'over' || sim.state.day < x.next) return undefined;
    if (!kid || !mate || !isAlive(kid) || !isAlive(mate)) { x.stage = 'over'; return undefined; }
    const rng = rngOf(sim, `inlaws:${x.stage}:${x.owed}`);
    if (x.stage === 'met') {
      x.stage = 'married';
      x.next = sim.state.day + rng.int(240, 500);
      mate.bond = 'family';
      note(sim, `${kid.firstName} is married`, `Three hundred people came, and nobody’s side of the church was looking at anybody’s.`, { weight: 4, people: [kid.id, mate.id] });
      return deal(sim, 'inlaws:wedding', 'The wedding', `There are three hundred people, and a swan made of ice. ${boss ? fullName(boss) : 'An uncle'} takes you to one side, and puts an envelope into your pocket, and pats the pocket. “For the family,” ${boss ? he(boss) : 'he'} says. It is very thick.`, [
        pick('take', 'Leave it where it is', `It feels like about ${price(sim, 14)}.`), pick('back', 'Give it back, smiling', 'It will be noticed.'), pick('kid', `Give it to ${kid.firstName}`, 'It is their day.'),
      ], { child: kid.id, their_choice: mate.id, ...(boss ? { in_law: boss.id } : {}) });
    }
    if (!crew || crew.foldedDay !== undefined || !boss || !isAlive(boss)) {
      x.stage = 'over';
      note(sim, `${kid.firstName}’s other family`, `There is no family business any more. ${mate.firstName} sells ${rng.pick(['kitchens', 'insurance', 'conservatories'])}, and is very good at it. People do not like to say no.`, { weight: 2, people: [kid.id, mate.id] });
      return undefined;
    }
    if (x.owed >= 2) {
      x.stage = 'over';
      return deal(sim, 'inlaws:end', 'Two people in a car', `There is a car across the road, and it has been there for two days. The woman in it has your photograph. She would like to talk about ${boss.firstName}, and about a box, and about some fish.`, [
        pick('talk', 'Tell her all of it', 'They would look after you, she says. They would not look after everybody.'), pick('nothing', 'Say that you want a solicitor', 'And say nothing else at all.'),
      ], { child: kid.id, in_law: boss.id });
    }
    x.next = sim.state.day + rng.int(200, 420);
    return favour(sim, x, kid, boss);
  },
  chance(sim) {
    const o = ordOf(sim);
    if (o.inlaws || sim.state.player.paths.crime.active || !yearly(rngOf(sim, 'inlaws'), 0.06)) return undefined;
    return bringHome(sim);
  },
  answer(sim, what, choice): Told {
    const x = ordOf(sim).inlaws;
    const { kid, mate, boss } = cast(sim, x);
    if (!x || !kid || !mate) return { text: '' };
    const rng = rngOf(sim, `inlaws:${what}:${choice}`);
    if (what === 'met') {
      if (choice === 'glad') { bond(sim, kid.id, { liking: 14 }); bond(sim, mate.id, { liking: 20 }); return { text: `${kid.firstName} holds on to you for longer than ${he(kid)} has since ${he(kid)} was nine.` }; }
      if (choice === 'warn') {
        bond(sim, kid.id, { liking: -4 });
        if (rng.chance(0.25)) { x.stage = 'over'; feel(sim, { happiness: 2 }); return { text: `${kid.firstName} says that you do not know what you are talking about. In the spring ${he(kid)} comes home with a suitcase, and says that you did.` }; }
        return { text: `“I am marrying ${mate.firstName},” says ${kid.firstName}. “I am not marrying ${his(mate)} father.” You both think about that.` };
      }
      bond(sim, kid.id, { liking: -25 });
      feel(sim, { stress: 6 });
      return { text: `${kid.firstName} picks up ${his(kid)} coat. The invitation comes by post, second class.` };
    }
    if (what === 'wedding') {
      if (choice === 'take') { give(sim, 14); if (boss) bond(sim, boss.id, { liking: 10, favour: 0 }); return { text: 'It is there all through the speeches, against your ribs.' }; }
      if (choice === 'kid') { bond(sim, kid.id, { liking: 8 }); return { text: `${kid.firstName} looks inside, and then across the room, and puts it in the swan.` }; }
      if (boss) bond(sim, boss.id, { liking: -8 });
      return { text: 'The smile stays exactly where it was. “Of course,” you are told. “Another time.”' };
    }
    if (what === 'favour' && boss) {
      if (choice === 'yes') {
        x.owed++;
        if (x.owed === 1) give(sim, 3);
        else sim.state.player.paths.crime.heat = Math.min(100, (sim.state.player.paths.crime.heat ?? 0) + 25);
        bond(sim, boss.id, { liking: 15 });
        feel(sim, { stress: 8 });
        return { text: x.owed === 1 ? `Somebody comes for the box on the Friday, and leaves ${show(sim, weeks(sim, 3))} on the hall table, under your keys.` : 'You say it. You describe the fish. You are rather good at it, and that is what keeps you awake.' };
      }
      if (choice === 'police') {
        x.stage = 'over';
        bond(sim, kid.id, { liking: -60, grudge: 30 });
        bond(sim, mate.id, { liking: -70, grudge: 40 });
        bond(sim, boss.id, { liking: -90, grudge: 60 });
        feel(sim, { stress: 14 });
        note(sim, 'You told them', `You told the police about ${fullName(boss)}, and ${kid.firstName} has not spoken to you since.`, { weight: 5, people: [kid.id, boss.id] });
        return { text: `They take it all down, and thank you, and ask if you have anywhere else that you could stay. ${kid.firstName} does not shout. ${cap(he(kid))} just takes the photographs off your wall, the ones with ${him(kid)} in, one after another.` };
      }
      bond(sim, boss.id, { liking: -15, grudge: 8 });
      if (rng.chance(0.4)) x.stage = 'over';
      feel(sim, { stress: 7 });
      return { text: x.stage === 'over' ? `There is a long silence on the line. “${kid.firstName} said that you would say that,” says ${boss.firstName}, and laughs, and never asks you again.` : `“No, no. I understand,” says ${boss.firstName}. In the morning there is a very large bunch of flowers on your step. There is no card.` };
    }
    if (what === 'end' && boss) {
      if (choice === 'talk') { bond(sim, kid.id, { liking: -40, grudge: 20 }); bond(sim, boss.id, { liking: -90, grudge: 60 }); feel(sim, { stress: 12 }); sim.state.player.paths.crime.heat = 0; return { text: `It takes four hours, and there is a break for sandwiches. ${boss.firstName} is taken away on the Tuesday, in slippers. At the trial ${he(boss)} looks at you the whole time, quite fondly.` }; }
      addMoney(sim, { ...weeks(sim, 5), units: -weeks(sim, 5).units });
      bond(sim, kid.id, { liking: 10 });
      bond(sim, boss.id, { liking: 25, favour: 15 });
      feel(sim, { stress: 10 });
      return { text: `The solicitor costs you ${price(sim, 5)}, and says eleven words. The car goes away. There is a goose at Christmas, every Christmas, and nobody ever says from whom.` };
    }
    return { text: '' };
  },
};
