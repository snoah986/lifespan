/** Some very friendly people. It is easy to join, which is the whole trick. */
import { add, zero } from '../../engine/money';
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { addMoney, clamp, fullName, isAlive, newId, playerAge, type Sim } from '../../engine/sim';
import { fileIncident } from '../investigation';
import { remember } from '../../paths/streetCore';
import { adultFamily, bond, charge, deal, feel, give, he, his, knack, living, note, ordOf, ordView, partner, percent, person, pick, price, rngOf, show, weeks, yearNow, yearly, type Chapter, type Deed } from './kit';
import type { Cult } from './types';

const NAMES = ['The Open Circle', 'The Morning People', 'The House of Quiet', 'The Ninth Friends', 'The Clear Water Fellowship', 'The Upward Path'];
const inside = (c: Cult): boolean => c.left === undefined;

export const cult: Chapter = {
  id: 'cult',
  topic(sim) {
    const c = ordView(sim.state).cult;
    if (!c) return undefined;
    const lead = sim.state.npcs[c.leaderId];
    if (!inside(c)) return c.exposed || !lead ? undefined : { id: 'cult', title: c.name, meta: 'You got out', lines: ['They still have your good coat. Sometimes, washing up, you find you are humming the song.'], people: [c.leaderId], deeds: [{ id: 'cult:expose:', label: 'Tell somebody what goes on there', hint: 'The police, with everything you remember. The others are still inside.' }] };
    const deeds: Deed[] = [
      { id: 'cult:give:', label: 'Give more', hint: `${lead?.firstName ?? 'They'} never asks. It is suggested. ${price(sim, 2)}.`, reason: tooSoon(sim, 'cult_give', MONTH) ?? (sim.state.player.money.units < weeks(sim, 2).units ? 'You have not got it. They understand. They write it down.' : undefined) },
      { id: 'cult:bring:', label: 'Bring somebody along', hint: 'They would love to meet your friends.', reason: tooSoon(sim, 'cult_bring', MONTH * 3) },
      { id: 'cult:doubt:', label: 'Ask where the money goes', hint: 'Out loud, in the circle.', reason: tooSoon(sim, 'cult_doubt', MONTH) },
      { id: 'cult:leave:', label: 'Leave', hint: c.stage === 'guest' ? 'You could simply not go next week.' : c.stage === 'member' ? 'They will want to talk about it. At length.' : 'You live in their house, and they have your savings.' },
    ];
    return { id: 'cult', title: c.name, meta: { guest: 'New here', member: 'One of them', inner: 'You live there now' }[c.stage], lines: [c.stage === 'guest' ? 'Supper on Thursdays. Nobody has asked you for anything.' : c.stage === 'member' ? `${lead?.firstName ?? 'The leader'} remembers everything you say. People smile a great deal, and nobody ever seems to finish a disagreement.` : 'You get up at five. You are not sad. You have not been sad for so long that you have begun to wonder about it.', ...(c.given.units > 0n ? [`They have had ${show(sim, c.given)} from you.`] : [])], people: [c.leaderId], deeds };
  },
  act(sim, what) {
    const o = ordOf(sim);
    const c = o.cult;
    if (!c) return '';
    const lead = sim.state.npcs[c.leaderId]!;
    const rng = rngOf(sim, `cult:${what}`);
    if (what === 'expose') return expose(sim, c);
    if (what === 'give') { if (pace(sim, 'cult_give', MONTH)) return 'They thank you for last time.'; charge(sim, 2); c.given = add(c.given, weeks(sim, 2)); c.hold = clamp(c.hold + 7, 0, 100); bond(sim, lead.id, { liking: 10 }); feel(sim, { happiness: 5 }); return `${lead.firstName} takes both your hands. Everybody sings. It is a very good feeling, and costs ${price(sim, 2)}.`; }
    if (what === 'bring') {
      if (pace(sim, 'cult_bring', MONTH * 3)) return 'Let them settle in.';
      const n = living(sim).filter((x) => x.relationship > 20 && x.bond !== 'spouse' && x.id !== lead.id && sim.state.day - x.birthDay > 18 * 365).sort((a, b) => b.relationship - a.relationship)[0];
      if (!n) return 'You go through your address book. You have not rung any of them for a while.';
      if (rng.chance(0.35)) { c.hold = clamp(c.hold + 8, 0, 100); bond(sim, n.id, { liking: 5 }); remember(sim, n.id, `You brought them to ${c.name}.`, -40, 70); return `${n.firstName} comes, and loves it, and goes again without you. You will think about that, later.`; }
      bond(sim, n.id, { liking: -12 });
      return `${n.firstName} comes once. On the way home ${he(n)} asks if you have noticed the thing with the clocks. You had not noticed the thing with the clocks.`;
    }
    if (what === 'doubt') { if (pace(sim, 'cult_doubt', MONTH)) return 'You asked. They are still disappointed.'; c.hold = clamp(c.hold - 14 - knack(sim, 'analytical') * 5, 0, 100); bond(sim, lead.id, { liking: -15 }); feel(sim, { stress: 8 }); return `The singing stops. ${lead.firstName} is not angry. ${lead.firstName} asks the circle what they think is really hurting you. It takes four hours.`; }
    if (c.stage === 'guest') { getOut(sim, c); return 'You do not go on Thursday. Somebody rings, and is lovely about it, and rings again.'; }
    sim.state.queue.push(deal(sim, 'cult:leave', 'You say you are leaving', `They sit round you. Nobody raises their voice. ${lead.firstName} says you are free to go, and always were, and asks only that you stay until you are sure.`, [
      pick('walk', 'Stand up and walk out', c.hold > 60 ? 'Your legs do not seem to be yours.' : 'It is eleven steps to the door.'),
      pick('night', 'Go in the night', 'Over the wall, with what you can carry.'),
      pick('ring', 'Ring your family', adultFamily(sim).some((n) => n.relationship > 0) ? 'If they will still pick up.' : 'You are not sure anybody would pick up.'),
      pick('stay', 'Stay until you are sure', 'They are so pleased.'),
    ], { leader: lead.id }));
    return 'You say it at breakfast. Every spoon stops at once.';
  },
  month(sim) {
    const o = ordOf(sim);
    const c = o.cult;
    if (!c || !inside(c)) return undefined;
    const lead = sim.state.npcs[c.leaderId];
    const rng = rngOf(sim, 'cult');
    if (!lead || !isAlive(lead) || sim.state.player.paths.crime.busy === 'prison') { getOut(sim, c); note(sim, `The end of ${c.name}`, `${lead ? fullName(lead) : 'The leader'} was not supposed to be able to die. People stood about on the lawn for a while, and then went to find their shoes.`); return undefined; }
    c.hold = clamp(c.hold + rng.int(1, 4) - knack(sim, 'analytical') - (partner(sim) ? 1 : 0), 0, 100);
    feel(sim, { stress: -3, happiness: c.stage === 'inner' ? -1 : 2 });
    if (c.stage !== 'guest') { const tithe = percent(sim.state.player.money, c.stage === 'inner' ? 20n : 6n); if (tithe.units > 0n) { addMoney(sim, { ...tithe, units: -tithe.units }); c.given = add(c.given, tithe); } }
    if (c.stage !== 'guest') for (const n of living(sim)) if (n.relationship > 15 && n.id !== lead.id && rng.chance(0.12)) { bond(sim, n.id, { liking: c.stage === 'inner' ? -6 : -3 }); if (!c.cutOff.includes(n.id)) c.cutOff.push(n.id); }
    if (c.stage === 'guest' && c.hold > 30) return deal(sim, 'cult:member', 'Would you like to stay', `${fullName(lead)} asks you to walk round the garden. ${lead.firstName} says you have a light in you, and that some people will not like it. There is a small ceremony. There is a slightly larger form.`, [pick('yes', 'Join properly', 'A tenth of what you earn. It is only money.'), pick('no', 'Say Thursdays are enough'), pick('out', 'Stop going')], { leader: lead.id });
    if (c.stage === 'member' && c.hold > 62) return deal(sim, 'cult:inner', 'There is a room for you', `It is at the top of the house, and looks over the orchard. You would not need your flat, or your savings, or your job, which has never understood you. ${lead.firstName} has already put flowers in it.`, [pick('yes', 'Move in', 'Hand over the savings. You will not need them there.'), pick('no', 'Not yet', 'They will ask again, kindly.'), pick('out', 'Get out, now', 'While you can still hear how it sounds.')], { leader: lead.id });
    // Somebody who loves you comes to the gate.
    const kin = adultFamily(sim).filter((n) => n.relationship > 10).sort((a, b) => b.relationship - a.relationship)[0];
    if (c.stage === 'inner' && kin && rng.chance(0.07)) return deal(sim, 'cult:gate', `${kin.firstName} is at the gate`, `${fullName(kin)} has driven a long way, and has brought your old coat. ${lead.firstName} says it is entirely up to you, and stands where you can see ${lead.sex === 'female' ? 'her' : 'him'}.`, [pick('go', 'Get in the car', 'Do not look back until the main road.'), pick('no', `Tell ${kin.firstName} you are happy`, 'You say it beautifully. You have had practice.')], { kin: kin.id });
    return undefined;
  },
  chance(sim) {
    const o = ordOf(sim);
    const p = sim.state.player;
    if (playerAge(sim) < 18 || o.cult || yearNow(sim) < 1955 || p.paths.crime.active) return undefined;
    const rng = rngOf(sim, 'cult_meet');
    const low = (p.happiness < 45 ? 2.2 : 1) * (p.stress > 60 ? 1.6 : 1) * (partner(sim) ? 0.6 : 1.3);
    if (!yearly(rng, 0.012 * low)) return undefined;
    const lead = person(sim, rng, { from: 38, to: 62, liking: 15 });
    lead.occupation = 'teacher, of a sort';
    const name = rng.pick(NAMES);
    return deal(sim, `cult:meet`, 'Such nice people', `Somebody on the bench asks if you are all right, and actually waits for the answer. There is a supper on Thursdays, at a house with a very big kitchen. They call themselves ${name}. ${fullName(lead)} cooks, and remembers your name.`, [pick(`go_${NAMES.indexOf(name)}`, 'Go on Thursday', 'It is only supper.'), pick('no', 'Say you are busy', 'You are not, which is why you noticed.')], { leader: lead.id });
  },
  answer(sim, what, choice, card) {
    const o = ordOf(sim);
    const c = o.cult;
    const lead = card.roles.leader ? sim.state.npcs[card.roles.leader] : undefined;
    const rng = rngOf(sim, `cult:${what}:${choice}`);
    if (what === 'meet') {
      if (choice === 'no' || !lead) return { text: 'You have beans on toast. You think about the kitchen, once or twice.' };
      o.cult = { name: NAMES[Number(choice.split('_')[1] ?? 0)] ?? NAMES[0]!, leaderId: lead.id, since: sim.state.day, stage: 'guest', hold: 18, given: zero(sim.state.player.money.currency), cutOff: [] };
      feel(sim, { happiness: 6, stress: -6 });
      return { text: 'There is soup, and bread somebody made, and everybody is so interested. You walk home the long way, feeling better than you have in months.' };
    }
    if (!c) return { text: '' };
    if (choice === 'out') { getOut(sim, c); return { text: 'You go. You leave a good umbrella there, and never go back for it.' }; }
    if (what === 'member') { if (choice === 'no') { c.hold = clamp(c.hold - 12, 0, 100); return { text: `“Of course,” says ${lead?.firstName}, and squeezes your arm for slightly too long.` }; } c.stage = 'member'; feel(sim, { happiness: 8 }); note(sim, 'You joined', `${c.name} gave you a white shirt and a new middle name.`, { weight: 4, people: [c.leaderId] }); return { text: 'There are candles. You are given a white shirt and a new middle name. You sign where the pencil crosses are.' }; }
    if (what === 'inner') {
      if (choice === 'no') { c.hold = clamp(c.hold - 8, 0, 100); return { text: 'They are not disappointed. They tell you so, one after another.' }; }
      c.stage = 'inner';
      const a = sim.state.player.assets;
      if (a) { c.given = add(c.given, add(a.savings, a.indexFund)); a.savings = zero(a.savings.currency); a.indexFund = zero(a.indexFund.currency); }
      sim.state.player.job = undefined;
      note(sim, 'You moved in', `You gave ${c.name} your savings, and they gave you a room over the orchard. The window does not open.`, { weight: 5, people: [c.leaderId] });
      return { text: 'You hand over the bank book. Everybody cries, in a good way. The room is lovely. The window does not open.' };
    }
    if (what === 'gate') { const kin = sim.state.npcs[card.roles.kin ?? '']; if (choice === 'go') { getOut(sim, c); bond(sim, kin?.id, { liking: 25, favour: 20 }); return { text: `You get in. ${kin?.firstName ?? 'They'} does not say anything until the main road, and then only asks if you want the heater on.` }; } bond(sim, kin?.id, { liking: -15 }); c.hold = clamp(c.hold + 6, 0, 100); return { text: `${kin?.firstName ?? 'They'} leaves the coat on the gatepost. It is there for a week, and then it is not.` }; }
    if (what === 'leave') {
      if (choice === 'stay') { c.hold = clamp(c.hold + 12, 0, 100); return { text: 'You stay. There is a cake. It has clearly been ready for some time.' }; }
      const help = adultFamily(sim).filter((n) => n.relationship > 0).sort((a, b) => b.relationship - a.relationship)[0];
      const odds = choice === 'walk' ? 1 - c.hold / 110 : choice === 'night' ? 0.68 : help ? 0.85 : 0.3;
      if (rng.chance(clamp(odds, 0.08, 0.95))) { getOut(sim, c); if (choice === 'ring' && help) bond(sim, help.id, { liking: 15, favour: 15 }); return { text: choice === 'walk' ? 'It is eleven steps. Nobody stops you. The gravel is very loud, and then there is a road, with a bus on it, full of cross, ordinary people. It is wonderful.' : choice === 'night' ? 'Over the wall, in your socks. A dog knows you, and does not bark. You will always be grateful to that dog.' : `${help?.firstName ?? 'They'} picks up on the second ring, and says “Where are you?”, and nothing else, and comes.` }; }
      c.hold = clamp(c.hold + 5, 0, 100);
      feel(sim, { stress: 14 });
      return { text: choice === 'night' ? 'There are people in the garden. They had a feeling, they say. They walk you back in with a blanket round you.' : `Somebody is crying, and it is your fault. ${lead?.firstName ?? 'The leader'} asks everybody to forgive you. By supper you have apologised.` };
    }
    return { text: '' };
  },
};

function getOut(sim: Sim, c: Cult): void {
  const long = c.stage !== 'guest';
  c.left = sim.state.day;
  if (!long) { ordOf(sim).cult = undefined; return; }
  feel(sim, { stress: 12, happiness: -6 });
  ordOf(sim).secrets.push({ id: newId(sim, 'secret'), kind: 'cult', holderId: sim.state.player.id, holder: sim.state.player.firstName, year: yearNow(sim), clues: 0, mine: true });
  bond(sim, c.leaderId, { liking: -60, grudge: 30 });
  if (c.stage === 'inner') give(sim, 1);
  note(sim, `You left ${c.name}`, `They had ${show(sim, c.given)} of yours, and some years. You had a white shirt.`, { weight: 5, people: [c.leaderId] });
}
function expose(sim: Sim, c: Cult): string {
  const s = sim.state;
  const lead = s.npcs[c.leaderId]!;
  c.exposed = true;
  fileIncident(sim, { kind: 'fraud', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [lead.id], victimIds: [s.player.id], witnessIds: [s.player.id], severity: 4, summary: `Members of ${c.name} gave ${fullName(lead)} their savings, and were not free to leave.`, evidence: [{ kind: 'witness', strength: 45, heldBy: 'police', note: 'Somebody who got out, and remembers the clocks' }, { kind: 'document', strength: rngOf(sim, 'expose').int(15, 50), heldBy: 'police', note: 'The accounts, which were in with the hymn sheets' }] });
  bond(sim, lead.id, { grudge: 40 });
  remember(sim, lead.id, 'You told the police about the house.', -80, 80, 'criminal');
  feel(sim, { stress: 8, happiness: 6 });
  note(sim, 'You told', `You told the police about ${c.name}. It took two days, and somebody kept bringing you tea. Nobody told ${his(lead)} followers where you live. You asked twice.`, { weight: 4, people: [lead.id] });
  return 'It takes two days, and somebody keeps bringing you tea. On the way out a detective asks you, quietly, about the clocks.';
}
