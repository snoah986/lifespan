/**
 * When a want has gone without for too long it stops asking (owner: "you can lose control", "anything, after
 * warnings"). Three warnings months apart, each with a way to deal with it; then one day it simply happens.
 */
import { LOVES, type LoveId } from '../../npc/lovesPool';
import { feed, lovesOf } from '../../npc/loves';
import { systemCard } from '../../engine/events';
import { clamp, playerAge, write, type Sim } from '../../engine/sim';
import type { Card } from '../../engine/state';
import { recordCrimeCase } from '../../engine/justiceLedger';
import { nudge } from '../../paths/effects';
import { startAffair } from '../partner';
import { addInjury, feedHabit } from '../vices';
import { careerById } from '../../data/careers';
import { byRegion } from '../../world/countries';
import { loseControlOfUrge } from './dark';
import { bond, charge, deal, feel, he, ORDINARY_CARD, partner, percent, pick, rngOf, show, weeks, yearNow } from './kit';


const FROM: Partial<Record<LoveId, number>> = { gambling: 18, risk: 14, rules: 11, fighting: 12, dancing: 16, shopping: 14, attention: 12, romance: 18, travel: 18, power: 18, control: 18, cruelty: 18 };
export function canSlip(sim: Sim, id: LoveId): boolean {
  const from = FROM[id];
  if (from === undefined || playerAge(sim) < from || playerAge(sim) > 72) return false;
  if (id === 'romance') return Boolean(partner(sim)) && !sim.state.partner?.affair;
  if (id === 'power') return Boolean(sim.state.player.job);
  if (id === 'control') return Boolean(partner(sim)) && !sim.state.ordinary?.hold;
  if (id === 'cruelty') return sim.state.ordinary?.dark?.caught === undefined && sim.state.ordinary?.dark?.stopped === undefined;
  return true;
}

/** Somewhere safer to put it, where there is one. */
const OUTLET: Partial<Record<LoveId, LoveId>> = { gambling: 'winning', risk: 'risk', rules: 'risk', fighting: 'fighting', dancing: 'dancing', shopping: 'shopping', attention: 'music', romance: 'friends', travel: 'travel', power: 'winning', control: 'winning', cruelty: 'fighting' };

const WARN: Partial<Record<LoveId, readonly [string, string, string]>> = {
  gambling: ['You find yourself betting against yourself about the traffic lights.', 'You know today’s runners. You have not decided to know them.', 'There is money in your coat you do not remember putting there, and a shop on the corner you have walked past four times.'],
  risk: ['Everything is very safe. You take the stairs two at a time in the dark.', 'You stand a little closer to the platform edge than you need to, for the wind.', 'You have started driving home the long way, with the lights off, for one bend.'],
  rules: ['You hold a tin of something in a shop for a moment longer than you need to.', 'You notice which doors do not close properly. You have not asked yourself why.', 'Your hand is in somebody else’s coat pocket at a party. You take it out again. It is empty.'],
  fighting: ['A man bumps you on the stairs, and you wait to see if he will turn round.', 'Your hands have been in fists since lunch.', 'You have picked the street. You have picked the pub. You are only waiting for the face.'],
  dancing: ['You can hear the bass from a car three streets away, and you stop walking.', 'You are home and in bed and dressed.', 'You tell them it is only one, and you can hear how that sounds.'],
  shopping: ['You go in to get out of the rain. It has not rained since Tuesday.', 'There is a coat. There has been a coat for a month.', 'You have the sums worked out for something you are not going to buy.'],
  attention: ['You tell the story about yourself again, and somebody finishes it for you.', 'You have been louder than you meant to, twice this week.', 'You think about what they would say if you did something. Anything.'],
  romance: ['Somebody at work laughs at the thing you said, and you think about it on the bus.', 'You change your shirt before going to buy milk.', 'You have a conversation in your head with somebody you are not married to, and it is a very good conversation.'],
  travel: ['You know the times of the trains to places you have never been.', 'Your passport is in your jacket. You could not say when you moved it.', 'You get to the station on the way to work, and stand under the board for eleven minutes.'],
  power: ['You correct somebody in a meeting, and then correct them again.', 'You have started keeping a list of what the others get wrong.', 'You hear your own voice through a wall, and it takes you a moment to know whose it is.'],
  control: ['You ask where they were, in a light voice.', 'You count the minutes from the station to the front door, and there are four too many.', 'You have their diary in your hand. You put it back exactly where it was.'],
  cruelty: ['There is a man asleep on the train, with his head back. You look at him for six stops.', 'You have been walking at night. You tell people it helps you sleep, and it does not.', 'You followed somebody home on Thursday. Only to the gate. You know which window is theirs.'],
};

export function slipWarning(sim: Sim, id: LoveId, n: number): Card {
  const line = WARN[id]?.[Math.min(2, n - 1)] ?? '';
  const out = OUTLET[id] ?? id;
  const d = LOVES[out].time;
  const dark = LOVES[id].dark;
  const has = !d || playerAge(sim) < d.from || sim.state.ordinary?.inner?.time.some((t) => t.id === out);
  return deal(sim, `loves:warn:${id}:${out}` as 'loves:warn', n === 1 ? 'A restless month' : n === 2 ? 'It has not gone away' : 'Any day now', `${line}${n === 3 ? ' You know how this ends if you leave it alone. You have known for a while.' : ''}`, [
    ...(has ? [] : [pick('time', dark ? 'Put it somewhere it is allowed' : 'Give it some proper hours', `${d!.label}, three hours a week.`)]),
    ...(dark ? [] : [pick('little', 'Let yourself have a little', 'It will take the edge off. It always takes the edge off.')]),
    pick('tell', dark ? 'Tell a doctor what you have been thinking' : 'Tell somebody', dark ? 'Nobody has been hurt. They have heard it before, and there is a door that closes.' : 'It is smaller once it has been said.'),
    pick('sit', 'Sit on it', n >= 3 ? 'You have been sitting on it. It is getting stronger and you are getting tired.' : 'You are in charge here. Mostly.'),
  ]);
}

const told = (sim: Sim, id: LoveId, title: string, body: string): Card =>
  systemCard(sim, `${ORDINARY_CARD}loves:slip:${id}`, { title, body: write(sim, body), category: 'life', interrupt: 'danger', significance: 4 });

/** It happens. The player is not asked; that is what losing control means. */
export function slip(sim: Sim, id: LoveId): Card | undefined {
  const s = sim.state;
  const p = s.player;
  const age = playerAge(sim);
  const rng = rngOf(sim, `slip:${id}`);
  const seen = () => rng.chance(0.4);
  if (id === 'cruelty') return loseControlOfUrge(sim);
  feed(lovesOf(s, p), id, 45);
  const h = lovesOf(s, p).held.find((x) => x.id === id);
  if (h) delete h.dry;
  switch (id) {
    case 'gambling': {
      const have = p.money.units > 0n ? percent(p.money, 25n) : p.money;
      const lost = have.units > 0n ? (have.units < weeks(sim, 12).units ? have : weeks(sim, 12)) : weeks(sim, 1);
      p.money = { ...p.money, units: p.money.units - lost.units };
      feedHabit(sim, 'gamble', 22);
      feel(sim, { stress: 16, happiness: -8 });
      return told(sim, id, 'Eleven hours', `You went in at noon. You remember being ahead. You remember a man in a waistcoat asking if you were all right. It is dark, and you have lost ${show(sim, lost)}, and the terrible thing is that you feel better than you have in months.`);
    }
    case 'risk': {
      const bad = rng.chance(0.35);
      feel(sim, { stress: 6, health: bad ? -14 : -2, happiness: bad ? -4 : 6 });
      if (bad) addInjury(sim, 'A broken collarbone', 2);
      return told(sim, id, 'The bend', bad ? 'You did not decide to go faster. There is a hedge, and a sky the wrong way up, and then a great many people being very kind. You broke a collarbone. It could so easily have been somebody else.' : `You did not decide to go ${age < 17 ? 'over the fence and up the crane' : 'faster'}. You only noticed that you had, and that you were laughing, and that it was a long way down.`);
    }
    case 'rules': {
      const caught = seen();
      if (caught) {
        feel(sim, { stress: 14, happiness: -5 });
        if (age >= 14) { recordCrimeCase(sim, { crimeType: 'shoplift', forensicClues: ['the shop’s own detective'] }); nudge(p.paths.crime, { heat: 12 }); }
      } else feel(sim, { happiness: 7, stress: -4 });
      return told(sim, id, 'In your pocket', caught ? 'You did not want it. You could have paid for it twenty times over. There is a hand on your shoulder in the doorway, and a small room with a kettle, and somebody writing your name down in full.' : 'You are three streets away before you look. It is a tin of shoe polish. You do not own any shoes that colour. You have not felt this well since the summer.');
    }
    case 'fighting': {
      feel(sim, { health: -5, stress: -6, happiness: 2 });
      const police = age >= 18 && seen();
      if (police) { recordCrimeCase(sim, { crimeType: 'assault', forensicClues: ['A pub full of people'] }); nudge(p.paths.crime, { heat: 18 }); }
      return told(sim, id, 'Outside', `He said something about your coat. That was all it was, and you had been waiting for it since March. ${police ? 'He is sitting on the kerb with a tea towel on his face, and there is a blue light on the wall behind him.' : 'You walk home with one shoe wet and your ears ringing, perfectly calm, and in the morning you cannot close your hand.'}`);
    }
    case 'dancing':
      feedHabit(sim, 'drink', age >= 18 ? 18 : 0);
      feel(sim, { health: -5, stress: 4, happiness: 4 });
      if (p.job) p.job.performance = clamp(p.job.performance - 12, 0, 100);
      charge(sim, 0.5);
      return told(sim, id, 'It is Tuesday', `You went out on Friday. It is Tuesday. There is a stamp on your wrist from somewhere you do not know, somebody’s scarf, and ${p.job ? 'nine messages from work, which get shorter' : 'a neighbour who has started nodding instead of speaking'}.`);
    case 'shopping':
      charge(sim, 3);
      feel(sim, { happiness: 6, stress: 7 });
      return told(sim, id, 'Bags in the hall', 'You sit on the stairs and look at them. Two coats. A lamp. Something for a friend whose birthday is in November. You cannot remember all of the shops. You were so happy in all of them.');
    case 'attention': {
      const online = yearNow(sim) >= 2008;
      feel(sim, { stress: 12, happiness: -6 });
      for (const n of Object.values(s.npcs)) if (n.bond === 'friend') bond(sim, n.id, { liking: -4 });
      return told(sim, id, 'Everybody looked', online ? 'You wrote it at one in the morning, and it was not true, or not all of it. By breakfast people you were at school with are discussing you. Everybody is looking. It was better in your head.' : 'You stood on the table. Nobody had asked for a speech. You said a thing about somebody’s marriage, for the laugh, and got half of one. People are very careful with you the next day.');
    }
    case 'romance': {
      startAffair(sim);
      const other = s.partner?.affair && s.npcs[s.partner.affair.npcId];
      return told(sim, id, 'A lift home', `You did not plan it, and you notice you have already started telling yourself so. ${other ? `${other.firstName} turned the engine off.` : 'Somebody turned the engine off.'} It rained on the roof. You had forgotten that anybody could look at you like that.`);
    }
    case 'travel': {
      const job = p.job && careerById(p.job.careerId);
      const title = job && p.job ? job.titles[p.job.level].toLowerCase() : undefined;
      p.job = undefined;
      charge(sim, 1.5);
      feel(sim, { happiness: 10, stress: -12 });
      const mate = partner(sim);
      if (mate) bond(sim, mate.id, { liking: -15, grudge: 3 });
      return told(sim, id, 'The other platform', `You were on your way to ${title ? 'work' : 'the shops'}. You got on the other train. Nine days later you ring from a call box by the sea, and ${mate ? `${mate.firstName} does not speak for so long that you think the line has gone` : 'nobody much has noticed'}.${title ? ` You are not a ${title} any more. You find you had stopped being one some time ago.` : ''}`);
    }
    case 'power': {
      const j = p.job;
      const boss = Object.values(s.npcs).find((n) => n.isBoss && n.deathDay === undefined);
      if (j) j.performance = clamp(j.performance - 25, 0, 100);
      if (boss) bond(sim, boss.id, { liking: -20, grudge: 5 });
      feel(sim, { stress: 14, happiness: -3 });
      return told(sim, id, 'You said it', `You told ${boss ? boss.firstName : 'the whole room'} exactly how it should be run, standing up, in front of everybody, with examples. Some of it was right. That is not what anybody will remember about it.`);
    }
    default: {
      const mate = partner(sim);
      if (!mate) return undefined;
      bond(sim, mate.id, { liking: -14, grudge: 3 });
      feel(sim, { stress: 6 });
      s.ordinary!.hold = { npcId: mate.id, by: 'you', since: s.day, stage: 1, next: s.day + 90, told: [] };
      return told(sim, 'control', 'Twenty past six', `${mate.firstName} was late. You asked why, and then you asked again, and then you went on asking, in a level voice, for two hours, until ${he(mate)} was crying and saying sorry for something neither of you could have named. You slept very well. You are ${byRegion(s.region, { uk: 'not that sort of person', us: 'not that kind of person', de: 'not that sort of person' })}. You check that, in the mirror.`);
    }
  }
}
