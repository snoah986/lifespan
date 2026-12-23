/** Family and money, and what happens when there is none: loans, lenders with dogs, and starting again. */
import { add, neg, zero } from '../../engine/money';
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { addMoney, fullName, isAlive, type Sim } from '../../engine/sim';
import { fileIncident } from '../investigation';
import { remember } from '../../paths/streetCore';
import { byRegion } from '../../world/countries';
import { sellHomeNow } from '../housing';
import { adult, adultFamily, bond, cap, charge, deal, feel, give, he, him, his, knack, note, ordOf, ordView, paid, parents, percent, person, pick, price, rngOf, settle, show, weeks, yearNow, yearly, type Chapter, until } from './kit';
import { openClaim } from './claims';

export const relatives: Chapter = {
  id: 'relatives',
  topic(sim) {
    const o = ordView(sim.state);
    if (!adult(sim) || !o.lent.length) return undefined;
    return {
      id: 'relatives', title: 'Lent to family', people: o.lent.map((l) => l.npcId),
      lines: o.lent.map((l) => `${sim.state.npcs[l.npcId]?.firstName ?? 'Somebody'} owes you ${show(sim, l.left)}. ${sim.state.day - l.since > 700 ? 'It has not been mentioned at any of the last four birthdays.' : 'It has not come up.'}`),
      deeds: o.lent.flatMap((l) => { const n = sim.state.npcs[l.npcId]; return n ? [{ id: `relatives:ask:${l.npcId}`, label: `Ask ${n.firstName} for it back`, hint: 'There is no good time.', reason: tooSoon(sim, `lent:${l.npcId}`, MONTH * 3) }, { id: `relatives:forget:${l.npcId}`, label: `Tell ${n.firstName} to forget it`, hint: 'It was gone anyway.' }] : []; }),
    };
  },
  act(sim, what, id) {
    const o = ordOf(sim);
    const l = o.lent.find((x) => x.npcId === id);
    const n = sim.state.npcs[id];
    if (!l || !n) return 'That is settled.';
    if (what === 'forget') { settle(o.lent, l); bond(sim, id, { liking: 18, favour: 25 }); return `${n.firstName} cries a bit, and then does the washing-up very loudly.`; }
    if (pace(sim, `lent:${id}`, MONTH * 3)) return 'You asked not long ago.';
    const rng = rngOf(sim, `lent:${id}`);
    if (rng.chance(0.35 + n.relationship / 300)) { const got = rng.chance(0.4) ? l.left : percent(l.left, 40n); addMoney(sim, got); l.left = add(l.left, neg(got)); if (l.left.units <= 0n) settle(o.lent, l); bond(sim, id, { liking: -3 }); return `${n.firstName} gives you ${show(sim, got)}, in an envelope, without quite letting go of it.`; }
    bond(sim, id, { liking: -14, grudge: 8 });
    return `${n.firstName} says of course, of course, and then tells your sister you asked.`.replace('your sister', 'everybody else');
  },
  month(sim) {
    const s = sim.state;
    const o = ordOf(sim);
    // A will read out in a front room.
    for (const n of Object.values(s.npcs)) {
      if ((n.relation !== 'mother' && n.relation !== 'father') || isAlive(n) || o.buried.includes(n.id)) continue;
      o.buried.push(n.id);
      if (s.day - n.deathDay! > 200 || !adult(sim)) continue;
      const rng = rngOf(sim, `will:${n.id}`);
      if (parents(sim).length) continue;
      const sib = adultFamily(sim).find((x) => x.relation === 'sibling');
      const size = Math.max(0.5, (s.player.socialClass === 'upper' ? 60 : s.player.socialClass === 'middle' ? 22 : 5) * (0.5 + rng.next()));
      const cared = o.care.find((c) => c.npcId === n.id);
      if (!sib) { give(sim, size); note(sim, `What ${n.firstName} left`, `${price(sim, size)}, a clock, and forty-one plastic bags folded into triangles.`, { people: [n.id] }); return undefined; }
      const fair = rng.chance(0.5);
      const mostYou = !fair && (cared ? ['moved_in', 'carer', 'visits'].includes(cared.plan) : rng.chance(0.4));
      const yours = fair ? 0.5 : mostYou ? 0.85 : 0.1;
      give(sim, size * yours);
      if (fair) { note(sim, `What ${n.firstName} left`, `Half each, to you and ${sib.firstName}: ${price(sim, size * 0.5)}. You both wanted the teapot.`, { people: [n.id, sib.id] }); return undefined; }
      return deal(sim, mostYou ? 'relatives:more' : 'relatives:less', `${n.firstName}’s will`, mostYou ? `Nearly all of it is for you: ${price(sim, size * yours)}. ${sib.firstName} is left a barometer. ${sib.firstName} is looking at the barometer.` : `Nearly all of it goes to ${sib.firstName}. You are left ${price(sim, size * yours)} and a barometer. It was changed in the spring, says the solicitor, who does not look up.`, mostYou
        ? [pick(`split_${Math.round(size * 35)}`, 'Share it equally', `It costs you ${price(sim, size * 0.35)}. You keep a ${sib.sex === 'female' ? 'sister' : 'brother'}.`), pick('keep', 'It is what they wanted', 'It is. That will not help.')]
        : [pick(`contest_${Math.round(size * 40)}`, 'Contest the will', 'It would be you against your own family, in court.'), pick('leave', 'Let it lie', 'And hang up the barometer.'), pick('row', 'Say something at the wake')], { sibling: sib.id });
    }
    // News of money travels.
    if (o.windfall !== undefined && s.day - o.windfall > 25) {
      o.windfall = undefined;
      const kin = adultFamily(sim);
      if (kin.length) { const n = rngOf(sim, 'windfall').pick(kin); return ask(sim, n.id, 8, `${fullName(n)} has heard about the money. ${cap(he(n))} is so pleased for you. ${cap(he(n))} would only need a little.`); }
    }
    return undefined;
  },
  chance(sim) {
    const s = sim.state;
    if (!adult(sim)) return undefined;
    const rng = rngOf(sim, 'kin');
    const kin = adultFamily(sim);
    if (kin.length && s.player.money.units > weeks(sim, 3).units && yearly(rng, 0.09)) {
      const n = rng.pick(kin);
      return ask(sim, n.id, Math.min(6, Math.max(1, Math.floor(Number(s.player.money.units / (weeks(sim, 1).units * 6n))))), `${fullName(n)} takes a long time over ${his(n)} tea. ${rng.pick(['It is only until the end of the month.', 'The car has died, and the job is on the other side of town.', 'There is an idea, and it cannot fail.', 'The bank has been very unreasonable.'])}`);
    }
    if (yearly(rng, 0.012)) {
      const n = rng.int(4, 45);
      return deal(sim, 'relatives:aunt', 'A great-aunt you never met', `A solicitor writes. A relation of your father’s has died in ${rng.pick(['Toronto', 'Cork', 'Trieste', 'Perth', 'Lisbon'])}, and left you ${price(sim, n)}, on the condition that you look after her cat.`, [pick(`cat_${n}`, 'Take the cat', 'It is eleven, and bites.'), pick(`half_${n}`, 'Ask if the cat is really necessary', 'The solicitor has met the cat.'), pick('no', 'Turn it down')]);
    }
    return undefined;
  },
  answer(sim, what, choice, card) {
    const o = ordOf(sim);
    const id = Object.values(card.roles)[0];
    const n = id ? sim.state.npcs[id] : undefined;
    const amount = Number(choice.split('_')[1] ?? 0);
    if (what === 'aunt') { if (choice === 'no') return { text: 'The cat goes to a home for retired cats, and does very well.' }; const rng = rngOf(sim, 'cat'); if (choice.startsWith('half') && rng.chance(0.5)) return { text: 'The solicitor reads the clause aloud. It mentions people who ask. You get nothing, and a photograph of the cat.' }; give(sim, amount); feel(sim, { happiness: 4 }); note(sim, 'An inheritance, with a cat', `A great-aunt you never met left you ${price(sim, amount)} and a cat called ${rng.pick(['Winston', 'Mrs Danvers', 'Otto', 'The Bishop'])}.`); return { text: choice.startsWith('cat') ? 'The cat arrives in a crate, looks at everything you own, and sits on it.' : 'The solicitor thinks the money can manage without the cat. The cat thinks so too.' }; }
    if (!n || !id) return { text: '' };
    if (what === 'more') { if (choice.startsWith('split')) { charge(sim, amount / 100); bond(sim, id, { liking: 30, favour: 20 }); return { text: `You say half. ${n.firstName} puts the barometer down and holds on to you for a while.` }; } bond(sim, id, { liking: -40, grudge: 35 }); remember(sim, id, 'You kept the inheritance.', -70, 60, 'family'); return { text: `It is what they wanted. ${n.firstName} says that too, on the way out, in a different voice.` }; }
    if (what === 'less') { if (choice.startsWith('contest')) { openClaim(sim, { kind: 'will', against: n.firstName, npcId: id, story: 'It was changed in the spring, by somebody who could no longer say what day it was.', worth: amount / 100, merit: rngOf(sim, 'contest').int(25, 80), proof: 24 }); bond(sim, id, { liking: -45, grudge: 35 }); return { text: 'You do not shake hands at the door. It is in Claims.' }; } if (choice === 'row') { bond(sim, id, { liking: -25, grudge: 15 }); feel(sim, { stress: -4 }); return { text: 'You say something at the wake. An uncle turns the music up. It is accordion music.' }; } feel(sim, { happiness: -5 }); return { text: 'You hang up the barometer. It says “Change”, and always will.' }; }
    if (choice.startsWith('lend')) { charge(sim, amount / 100); const w = weeks(sim, amount / 100); const have = o.lent.find((l) => l.npcId === id); if (have) { have.left = add(have.left, w); have.amount = add(have.amount, w); } else o.lent.push({ npcId: id, amount: w, left: w, since: sim.state.day }); bond(sim, id, { liking: 12, favour: 10 }); return { text: `${n.firstName} writes it down on the back of ${his(n)} hand, and washes it later.` }; }
    if (choice.startsWith('give')) { charge(sim, amount / 100); bond(sim, id, { liking: 20, favour: 25 }); return { text: 'You say it is a present. It is easier for everybody, and more expensive for you.' }; }
    bond(sim, id, { liking: -16, grudge: 6 });
    return { text: `You say no. ${n.firstName} says no, no, quite right, and finishes ${his(n)} tea standing up.` };
  },
};
function ask(sim: Sim, id: string, n: number, line: string) {
  const c = Math.round(n * 100);
  return deal(sim, 'relatives:ask', 'Could you possibly', `${line} It is ${price(sim, n)}.`, [paid(sim, `lend_${c}`, 'Lend it', n), paid(sim, `give_${c}`, 'Give it, and say so', n), pick('no', 'Say no', 'It will be remembered, at Christmas.')], { asker: id });
}

// ---------------------------------------------------------------------------------------------------------------------
// Debt

const RELEASE_YEARS = (sim: Sim): number => byRegion(sim.state.region, { uk: yearNow(sim) < 1987 ? 5 : yearNow(sim) < 2004 ? 3 : 1, us: 0.4, de: yearNow(sim) < 2020 ? 6 : 3 });
const bankruptcyOpen = (sim: Sim): boolean => byRegion(sim.state.region, { uk: true, us: true, de: yearNow(sim) >= 1999 });
export const isBankrupt = (sim: Sim): boolean => (ordView(sim.state).bankruptcy?.until ?? 0) > sim.state.day;
/** Lenders look this up. */
export const creditStop = (sim: Sim): string | undefined => { const b = ordView(sim.state).bankruptcy; return b && b.clear > sim.state.day ? `No lender will touch you: the bankruptcy stays on your file for ${until(sim, b.clear)} more.` : undefined; };
const owedBy = (sim: Sim): bigint => { const p = sim.state.player; return (p.money.units < 0n ? -p.money.units : 0n) + (ordView(sim.state).shark?.owed.units ?? 0n) + (p.assets?.vehicle?.loanBalance.units ?? 0n) + (p.assets?.housing.tenancy?.arrearsOwed.units ?? 0n); };

export const debt: Chapter = {
  id: 'debt',
  topic(sim) {
    if (!adult(sim)) return undefined;
    const o = ordView(sim.state);
    const p = sim.state.player;
    const lines: string[] = [];
    const cur = p.money.currency;
    if (isBankrupt(sim)) lines.push(`You are bankrupt, for ${until(sim, o.bankruptcy!.until)} more. A man called the trustee opens your post, and takes what he can.`);
    else if (creditStop(sim)) lines.push(creditStop(sim)!);
    if (o.shark) lines.push(`You owe ${show(sim, o.shark.owed)} to ${sim.state.npcs[o.shark.npcId]?.firstName ?? 'a man'}, who does not send letters.`);
    if (p.money.units < 0n) lines.push(`You are ${show(sim, neg(p.money))} overdrawn.`);
    const deep = owedBy(sim) > weeks(sim, 12).units;
    if (!lines.length && p.money.units > weeks(sim, 2).units) return undefined;
    if (!lines.length) lines.push('You owe nobody anything. There is not much between you and that changing.');
    return {
      id: 'debt', title: 'Owing money', lines, ...(o.shark ? { people: [o.shark.npcId] } : {}),
      deeds: [
        ...(o.shark ? [{ id: 'debt:clear:', label: `Pay it all: ${show(sim, o.shark.owed)}`, reason: p.money.units < o.shark.owed.units ? 'You do not have it.' : undefined }, { id: 'debt:police:', label: 'Tell the police about the lender', hint: 'It is against the law, what he does. He knows where you live.' }] : [{ id: 'debt:shark:', label: 'Borrow from a man somebody knows', hint: `${price(sim, 5)} tonight, no forms. It grows by a sixth every month.` }]),
        ...(!isBankrupt(sim) && (deep || p.money.units < 0n) ? [{ id: 'debt:bankrupt:', label: 'Go bankrupt', hint: 'Everything you owe goes, and so does nearly everything you own.', reason: !bankruptcyOpen(sim) ? 'The law here does not let ordinary people do that yet.' : !deep ? 'You do not owe enough for a court to be interested.' : undefined }] : []),
        ...(p.money.units < 0n && !isBankrupt(sim) ? [{ id: 'debt:sell:', label: 'Sell what you can carry', hint: 'The good watch, the wireless, the wedding china.', reason: tooSoon(sim, 'debt_sell', MONTH * 8) }] : []),
      ],
    };
  },
  act(sim, what) {
    const o = ordOf(sim);
    const p = sim.state.player;
    const rng = rngOf(sim, `debt:${what}`);
    if (what === 'shark') { if (o.shark) return 'You already owe him.'; const n = person(sim, rng, { from: 35, to: 60, sex: 'male', context: 'neighbourhood' }); n.occupation = 'in lending'; give(sim, 5); o.shark = { npcId: n.id, owed: weeks(sim, 6), missed: 0, since: sim.state.day }; return `${n.firstName} counts it onto a pub table. He asks after your family, by name.`; }
    if (what === 'clear' && o.shark) { if (p.money.units < o.shark.owed.units) return 'You do not have it.'; addMoney(sim, neg(o.shark.owed)); bond(sim, o.shark.npcId, { liking: 10 }); o.shark = undefined; feel(sim, { stress: -12, happiness: 4 }); return 'He counts it twice and says it has been a pleasure. It is the worst thing he has ever said to you.'; }
    if (what === 'police' && o.shark) {
      const who = sim.state.npcs[o.shark.npcId]!;
      const s = sim.state;
      fileIncident(sim, { kind: 'violence', place: { where: s.city, neighbourhood: p.neighbourhood, country: s.country }, offenderIds: [who.id], victimIds: [p.id], witnessIds: [p.id], severity: 3, summary: `${fullName(who)} lent money at rates nobody could pay, and sent people round when they did not.`, evidence: [{ kind: 'document', strength: 35, heldBy: 'police', note: 'A small black notebook with your name in it' }, { kind: 'witness', strength: 30, heldBy: 'police', note: 'Somebody who owed him money and said so' }] });
      o.shark = undefined;
      bond(sim, who.id, { grudge: 55, liking: -60 });
      remember(sim, who.id, 'You went to the police about the money.', -80, 75, 'criminal');
      feel(sim, { stress: 6 });
      return `They have wanted ${who.firstName} for years, and nobody would sign anything. You sign something.`;
    }
    if (what === 'sell') { if (pace(sim, 'debt_sell', MONTH * 8)) return 'There is nothing left worth carrying.'; const n = 0.8 + rng.next() * 1.4; give(sim, n); feel(sim, { happiness: -5 }); return `${price(sim, n)}. The man is decent about it, and puts the china in tissue.`; }
    if (what === 'bankrupt') { sim.state.queue.push(deal(sim, 'debt:bankrupt', 'Bankrupt', `You would stand up in a small court and say how much, and to whom. The debts stop that day. So do the house${p.assets?.vehicle ? ', the car' : ''} and the savings. For ${RELEASE_YEARS(sim) < 1 ? 'some months' : RELEASE_YEARS(sim) === 1 ? 'a year' : `${RELEASE_YEARS(sim)} years`} somebody else opens your post, and for longer than that no bank will lend you a pen.`, [pick('yes', 'Sign it', 'Start again, from nothing.'), pick('no', 'Not yet', 'Something may turn up.')])); return 'The form has eleven pages. Page nine asks if you own any livestock.'; }
    return '';
  },
  month(sim) {
    const o = ordOf(sim);
    const p = sim.state.player;
    const rng = rngOf(sim, 'debt');
    const b = o.bankruptcy;
    if (b) {
      if (b.until > sim.state.day && p.money.units > weeks(sim, 4).units) addMoney(sim, neg(percent(p.money, 25n)));
      if (b.until <= sim.state.day && b.until > o.seen) { feel(sim, { happiness: 8, stress: -10 }); note(sim, 'Discharged', 'A letter says you are no longer bankrupt. It is a very short letter. You read it in the garden.', { weight: 4 }); }
      if (b.clear <= sim.state.day) o.bankruptcy = undefined;
    }
    const k = o.shark;
    if (k) {
      const who = sim.state.npcs[k.npcId];
      if (!who || !isAlive(who)) { o.shark = undefined; note(sim, 'Nobody came', 'The man you owed money to has died. Nobody comes about the notebook. You wait a year to be sure.'); return undefined; }
      const due = percent(k.owed, 22n);
      k.owed = add(k.owed, percent(k.owed, 16n));
      if (p.money.units >= due.units) { addMoney(sim, neg(due)); k.owed = add(k.owed, neg(due)); k.missed = Math.max(0, k.missed - 1); if (k.owed.units < weeks(sim, 0.5).units) { o.shark = undefined; note(sim, 'Paid off', `${who.firstName} tore the page out and gave it to you.`); } return undefined; }
      k.missed++;
      feel(sim, { stress: 8 });
      if (k.missed >= 2 && !pace(sim, 'shark_visit', MONTH * 3)) return deal(sim, 'debt:visit', 'There is somebody at the door', `${who.firstName} has brought a friend. The friend looks at your doors as if measuring them. You owe ${show(sim, k.owed)}.`, [pick('work', `Do ${who.firstName} a favour instead`, 'A bag, an address, no questions.'), pick('give', 'Give them the television', 'And the good chairs.'), pick('shut', 'Shut the door', 'It is not a strong door.')], { lender: who.id });
      return undefined;
    }
    if (p.money.units < -weeks(sim, 10).units && adult(sim) && !isBankrupt(sim) && rng.chance(0.2)) return deal(sim, 'debt:bailiffs', byRegion(sim.state.region, { uk: 'Bailiffs', us: 'The marshal', de: 'The bailiff' }), `Two men with a list, and very clean boots. You owe ${show(sim, neg(p.money))}, and the list has your sofa on it.`, [pick('let', 'Let them in', 'They take things, and it comes off what you owe.'), pick('hide', 'Hide behind the sofa', 'They may only come in if you let them. It adds to the bill.'), pick('plan', 'Offer so much a month', 'They have heard it. Sometimes they take it.')]);
    return undefined;
  },
  chance(sim) {
    if (!adult(sim) || sim.state.player.money.units < weeks(sim, 4).units) return undefined;
    const rng = rngOf(sim, 'con');
    if (!yearly(rng, 0.045)) return undefined;
    const p = person(sim, rng, { from: 28, to: 60, liking: 10 });
    p.occupation = 'in investments';
    const real = rng.chance(0.18);
    return deal(sim, real ? 'debt:good' : 'debt:con', 'A sure thing', `You meet ${fullName(p)} at ${rng.pick(['a wedding', 'the dentist', 'a delayed train', 'a christening'])}. ${cap(he(p))} is charming, and in no hurry, and lets slip that ${he(p)} has doubled the money of four people you have heard of. There is room for one more, until Friday.`, [
      paid(sim, 'in', 'Put some in', 4), pick('check', 'Ask to see the paperwork', 'People with nothing to hide do not mind.'), pick('no', 'Say it sounds wonderful, and leave')], { seller: p.id });
  },
  answer(sim, what, choice, card) {
    const o = ordOf(sim);
    const s = sim.state;
    const p = s.player;
    const rng = rngOf(sim, `debt:${what}:${choice}`);
    const who = Object.values(card.roles)[0] ? s.npcs[Object.values(card.roles)[0]!] : undefined;
    if (what === 'bankrupt') {
      if (choice === 'no') return { text: 'You put the form behind the clock. You can see the corner of it from everywhere.' };
      goBankrupt(sim);
      return { text: `The clerk stamps it. It takes four minutes. You walk out owing nothing, and owning ${p.assets?.housing.tenure === 'renting' ? 'a suitcase' : 'very little'}. It is raining, and you do not mind.` };
    }
    if (what === 'visit' && o.shark && who) {
      if (choice === 'work') { o.shark.missed = 0; o.shark.owed = percent(o.shark.owed, 70n); feel(sim, { stress: 10 }); if (rng.chance(0.2)) { fileIncident(sim, { kind: 'drugs', place: { where: s.city, neighbourhood: p.neighbourhood, country: s.country }, offenderIds: [p.id], severity: 2, summary: 'A bag was carried across town by somebody who said they did not know what was in it.', evidence: [{ kind: 'witness', strength: 45, heldBy: 'police', note: 'A constable who had been watching the address' }] }); return { text: 'It is a bag, and an address, and no questions. There is a car opposite the address. The man in it writes something down.' }; } return { text: 'It is a bag, and an address, and no questions. You ask yourself several on the bus home.' }; }
      if (choice === 'give') { o.shark.missed = 0; o.shark.owed = percent(o.shark.owed, 75n); feel(sim, { happiness: -6 }); return { text: 'They are careful on the stairs. The friend says it is a nice television.' }; }
      if (rng.chance(0.55)) { feel(sim, { health: -rng.int(8, 18), stress: 16 }); return { text: 'It is not a strong door. They do not say much. You tell the hospital it was a bicycle.' }; }
      return { text: 'They knock for a while, and then stop. They have left you a note, on the inside of the door.' };
    }
    if (what === 'bailiffs') {
      if (choice === 'let') { give(sim, 3); feel(sim, { happiness: -8, stress: 4 }); return { text: 'They take the sofa, the radiogram and, after a discussion, not the dog.'.replace('the radiogram', yearNow(sim) < 1965 ? 'the radiogram' : 'the television') }; }
      if (choice === 'hide') { charge(sim, 0.5); feel(sim, { stress: 10 }); return { text: 'You lie behind the sofa for twenty minutes. They talk through the letter box about the sofa.' }; }
      const ok = rng.chance(0.5 + knack(sim, 'charisma') * 0.2);
      if (ok) feel(sim, { stress: -6 });
      return { text: ok ? 'He looks at his boots, and writes a figure you can nearly afford. “First of the month,” he says. “I do not like coming either.”' : 'He has heard it. He heard it an hour ago, two doors down.' };
    }
    if (!who) return { text: '' };
    if (choice === 'no') return { text: `${who.firstName} says you are very wise, in a way that makes you feel you are not.` };
    if (choice === 'check') return { text: what === 'good' ? `${cap(he(who))} posts you a folder the next day, with audited accounts in it. By then it is Saturday, and the place has gone.` : `${cap(he(who))} would love to, and has to take this call. You see ${him(who)} at the buffet with somebody’s grandmother.` };
    charge(sim, 4);
    if (what === 'good') { give(sim, 10); o.windfall = s.day; return { text: `A cheque for ${price(sim, 10)} comes a year early. You look for the catch for the rest of your life.` }; }
    const loss = weeks(sim, 4);
    const inc = fileIncident(sim, { kind: 'fraud', place: { where: s.city, neighbourhood: p.neighbourhood, country: s.country }, offenderIds: [who.id], victimIds: [p.id], severity: 3, summary: `${fullName(who)} took money from nineteen people for an investment that was a room over a laundry.`, evidence: [{ kind: 'document', strength: rng.int(20, 40), heldBy: 'police', note: 'A certificate with a gold seal, from a stationer' }] }, { status: 'unreported' });
    o.crimes = [...o.crimes.slice(-7), { incidentId: inc.id, offenderId: who.id, what: 'con', loss, day: s.day, known: true }];
    feel(sim, { stress: 8, happiness: -6 });
    return { text: `You get a certificate with a gold seal. You get two very good letters. Then you go to the address, and it is a room over a laundry, and there are eighteen other people on the stairs. You can take it to the police, from Government & law.` };
  },
};

function goBankrupt(sim: Sim): void {
  const o = ordOf(sim);
  const p = sim.state.player;
  const cur = p.money.currency;
  const a = p.assets;
  if (a) {
    if (a.housing.tenure !== 'renting') sellHomeNow(sim);
    if (a.housing.tenancy) { a.housing.tenancy.arrearsWeeks = 0; a.housing.tenancy.arrearsOwed = zero(cur); }
    a.savings = zero(cur);
    a.indexFund = zero(cur);
    a.vehicle = undefined;
  }
  if (sim.state.property) sim.state.property.owned = [];
  o.bonds = undefined;
  p.money = weeks(sim, 1);
  const who = o.shark?.npcId;
  // A court cannot cancel a debt that was never written down.
  if (who) bond(sim, who, { grudge: 10 });
  const years = RELEASE_YEARS(sim);
  o.bankruptcy = { day: sim.state.day, until: sim.state.day + Math.round(years * 365), clear: sim.state.day + Math.round((years + 5) * 365) };
  o.secrets.push({ id: `secret_bankrupt_${sim.state.day}`, kind: 'bankrupt', holderId: p.id, holder: p.firstName, year: yearNow(sim), clues: 0, mine: true });
  feel(sim, { stress: -15, happiness: -10 });
  for (const n of adultFamily(sim)) bond(sim, n.id, { liking: -3 });
  note(sim, 'Bankrupt', 'You stood up in a small court and said how much. The house, the car and the savings went. So did the letters.', { weight: 5 });
}
