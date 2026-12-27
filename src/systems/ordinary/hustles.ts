/** Work you give yourself, in the evenings and on Sundays. */
import { isTwoWheeled } from '../../data/cars';
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { add, zero, multiply, neg } from '../../engine/money';
import { addMoney, clamp, playerAge, type Sim } from '../../engine/sim';
import { byRegion } from '../../world/countries';
import { ageRuleReason } from '../../engine/ageRules';
import { roomFor } from '../week';
import { openClaim } from './claims';
import { hasLicence, licenceWord } from './driving';
import { cap, charge, deal, feel, give, knack, note, ordOf, ordView, paid, pick, rngOf, short, show, weeks, yearNow, yearly, type Chapter, type Deed, percent } from './kit';
import type { Hustle, HustleKind } from './types';

interface Kind { label: (sim: Sim) => string; hint: string; start: number; pay: number; needs: 'networking' | 'charisma' | 'creativity' | 'coordination' | 'stamina' | 'analytical'; age: number; from?: number }
export const HUSTLES: Record<HustleKind, Kind> = {
  stall: { label: (s) => byRegion(s.state.region, { uk: 'A market stall', us: 'A street stand', de: 'A stall at the flea market' }), hint: 'Up at four on Saturdays. Rain is your enemy.', start: 1.2, pay: 0.75, needs: 'charisma', age: 16 },
  boot: { label: (s) => byRegion(s.state.region, { uk: yearNow(s) < 1978 ? 'Jumble sales' : 'Car boot sales', us: 'Yard sales', de: 'House clearances' }), hint: 'Buy other people’s rubbish. Now and then it is not rubbish.', start: 0.4, pay: 0.45, needs: 'networking', age: 16 },
  minicab: { label: () => 'Driving a taxi at night', hint: 'You need to have passed your test, and a car. You will hear everything.', start: 0.6, pay: 1, needs: 'stamina', age: 21 },
  baking: { label: () => 'Cakes, from your own kitchen', hint: 'Weddings, mostly. Brides, mostly.', start: 0.3, pay: 0.5, needs: 'creativity', age: 14 },
  repairs: { label: () => 'Mending things', hint: 'Radios, bicycles, other people’s bad ideas.', start: 0.5, pay: 0.6, needs: 'coordination', age: 14 },
  garden: { label: () => 'Doing gardens', hint: 'Cash, and tea in the good cup.', start: 0.4, pay: 0.55, needs: 'stamina', age: 14 },
  invention: { label: () => 'An invention', hint: 'It earns nothing at all, until the day it might.', start: 0.8, pay: 0, needs: 'analytical', age: 16 },
};
const IDEAS = ['a kettle that knows when to stop', 'a ladder that cannot fall sideways', 'an umbrella that shakes itself dry', 'a hinge for a door that sticks', 'a bicycle light that runs off the wheel', 'a lid that fits every pan', 'a chair that folds into a bag'];
const taxman = (sim: Sim) => byRegion(sim.state.region, { uk: yearNow(sim) < 2005 ? 'the Inland Revenue' : 'HMRC', us: 'the IRS', de: 'the Finanzamt' });

function why(sim: Sim, k: HustleKind): string | undefined {
  const d = HUSTLES[k];
  if (playerAge(sim) < d.age) return `Opens at ${d.age}.`;
  if (k === 'minicab' && (ageRuleReason(sim, 'car') || !hasLicence(sim))) return byRegion(sim.state.region, { uk: 'You need a driving licence.', us: 'You need a driver’s license.', de: 'You need a driving licence.' });
  if (k === 'minicab' && (!sim.state.player.assets?.vehicle || isTwoWheeled(sim.state.player.assets.vehicle.kind))) return 'You need a car.';
  return roomFor(sim, 'hustle') ?? short(sim, d.start);
}

export const hustles: Chapter = {
  id: 'hustle',
  topic(sim) {
    if (playerAge(sim) < 14) return undefined;
    const h = ordView(sim.state).hustle;
    if (!h) {
      return { id: 'hustle', title: 'Something on the side', lines: ['Eight hours a week, and the money is yours.'], deeds: (Object.keys(HUSTLES) as HustleKind[]).filter((k) => playerAge(sim) >= HUSTLES[k].age).map((k) => ({ id: `hustle:start:${k}`, label: HUSTLES[k].label(sim), hint: `${HUSTLES[k].hint} ${show(sim, weeks(sim, HUSTLES[k].start))} to start.`, reason: why(sim, k) })) };
    }
    const deeds: Deed[] = [];
    if (h.kind === 'invention') {
      const n = h.invention!;
      deeds.push({ id: 'hustle:build:', label: n.stage < 3 ? 'Work on it' : 'Improve it again', hint: `Parts cost ${show(sim, weeks(sim, 0.3))}.`, reason: tooSoon(sim, 'invent', MONTH) ?? short(sim, 0.3) });
      if (!n.patent) deeds.push({ id: 'hustle:patent:', label: 'Patent it', hint: `${show(sim, weeks(sim, 4))}. Without one, anybody you show it to may simply have had the same idea.`, reason: n.stage < 1 ? 'There is nothing to patent yet.' : short(sim, 4) });
      deeds.push({ id: 'hustle:pitch:', label: 'Show it to a manufacturer', hint: n.patent ? 'It is yours, on paper.' : 'It is not yours on paper.', reason: n.stage < 2 ? 'It has to work first.' : tooSoon(sim, 'pitch', MONTH * 4) });
    } else {
      deeds.push({ id: 'hustle:push:', label: 'Put in an extra weekend', hint: 'More money this month, and no lie-in.', reason: tooSoon(sim, 'hustle_push', MONTH) });
      deeds.push(h.declared ? { id: 'hustle:hide:', label: 'Stop declaring it', hint: 'You keep about a quarter more, until somebody asks.' } : { id: 'hustle:declare:', label: 'Start declaring it', hint: `You pay tax on it from now on. ${cap(taxman(sim))} may not ask about before.` });
    }
    deeds.push({ id: 'hustle:stop:', label: 'Pack it in' });
    return {
      id: 'hustle', title: HUSTLES[h.kind].label(sim), meta: h.kind === 'invention' ? undefined : h.earned.units ? `${show(sim, h.earned)} so far` : 'Nothing yet',
      lines: [h.kind === 'invention' ? `You are making ${h.invention!.idea}. ${['It is a drawing and some screws.', 'It works if you hold it.', 'It works. It is ugly.', 'It works, and it is rather beautiful.'][Math.min(3, h.invention!.stage)]}${h.invention!.patent ? ' The patent is in a frame in the hall.' : ''}` : `${h.name < 25 ? 'Nobody knows about you yet.' : h.name < 60 ? 'People have started coming back.' : 'People come across town for it.'} ${h.declared ? 'You pay tax on it.' : 'As far as the tax office knows, it is a hobby.'}`], deeds,
    };
  },
  act(sim, what, arg) {
    const o = ordOf(sim);
    if (what === 'start') {
      const kind = arg as HustleKind;
      if (o.hustle || !HUSTLES[kind]) return 'One thing at a time.';
      const no = why(sim, kind);
      if (no) return no;
      charge(sim, HUSTLES[kind].start);
      const cur = sim.state.player.money.currency;
      o.hustle = { kind, since: sim.state.day, skill: 10 + Math.round(knack(sim, HUSTLES[kind].needs) * 10), name: 5, earned: zero(cur), declared: false, hidden: zero(cur), ...(kind === 'invention' ? { invention: { idea: rngOf(sim, 'idea').pick(IDEAS), stage: 0 } } : {}) };
      return kind === 'invention' ? `You wake up at three in the morning with ${o.hustle.invention!.idea}. You draw it on an envelope before it goes.` : 'You buy a cash tin. It rattles, for now.';
    }
    const h = o.hustle;
    if (!h) return 'You have nothing on the side.';
    const rng = rngOf(sim, `hustle:${what}`);
    if (what === 'stop') { o.hustle = undefined; return h.kind === 'invention' ? 'It goes in the shed, under a sheet.' : `You pack it in. It made ${show(sim, h.earned)}, and one friend.`; }
    if (what === 'declare') { h.declared = true; return 'You buy a ledger. You feel like somebody’s uncle.'; }
    if (what === 'hide') { h.declared = false; return 'You put the ledger in the oven, where nobody has ever looked.'; }
    if (what === 'push') { if (pace(sim, 'hustle_push', MONTH)) return 'You did that this month.'; h.name = clamp(h.name + 4, 0, 100); take(sim, h, HUSTLES[h.kind].pay * 0.4 * (0.6 + h.skill / 100)); feel(sim, { stress: 5 }); return 'You work through the weekend. On Monday you put salt in your tea.'; }
    const n = h.invention!;
    if (what === 'build') {
      if (pace(sim, 'invent', MONTH)) return 'The glue is still drying.';
      charge(sim, 0.3);
      if (rng.chance(0.35 + knack(sim, 'analytical') * 0.15 + knack(sim, 'creativity') * 0.12 - n.stage * 0.08)) { n.stage++; feel(sim, { happiness: 4 }); return n.stage === 1 ? 'It works, if you hold it a certain way and do not breathe.' : n.stage === 2 ? 'It works. You use it nine times in a row and call people in to look.' : 'It is lighter, quieter, and you would buy one.'; }
      return rng.pick(['It works once, very quickly, and then sets fire to the tea towel.', 'You find out why nobody has done this before.', 'It nearly works, which is worse.']);
    }
    if (what === 'patent') { charge(sim, 4); n.patent = true; return `A certificate arrives, with a ribbon on it. ${cap(n.idea)} belongs to you.`; }
    if (pace(sim, 'pitch', MONTH * 4)) return 'Give them time to forget the last one.';
    if (rng.chance(0.18 + n.stage * 0.09 + knack(sim, 'publicSpeaking') * 0.1)) {
      const worth = rng.int(30, 160) * (n.stage >= 3 ? 1.6 : 1);
      sim.state.queue.push(deal(sim, 'hustle:deal', 'They like it', `Four men and a woman round a table, passing ${n.idea} from hand to hand. The one at the end writes a number on a pad and turns it round. ${show(sim, weeks(sim, worth))}, for everything, for ever.`, [
        pick(`sell_${Math.round(worth)}`, 'Sell it', 'One cheque. It is theirs.'), pick(`share_${Math.round(worth)}`, 'Ask for a share of each one sold', 'Little now. More than you can think of, or nothing.'), pick('no', 'Take it home')]));
      return 'They ask you to wait outside. Then they ask you to come back in.';
    }
    if (!n.patent && rng.chance(0.45)) {
      const firm = rng.pick(['Halloway & Pike', 'Brandt Household', 'Kessler Brothers']);
      openClaim(sim, { kind: 'idea', against: firm, story: `You showed them ${n.idea}. Eight months later it was in the shops, in green.`, worth: rng.int(40, 120), merit: 82, proof: 16, gross: true });
      o.hustle = undefined;
      return `They thank you for coming in. Eight months later ${n.idea} is in the shops, in green, with ${firm} written on it. You have a drawing on an envelope, and a claim.`;
    }
    return 'They are very polite, and hand it back by one corner.';
  },
  month(sim) {
    const o = ordOf(sim);
    const h = o.hustle;
    if (!h || h.kind === 'invention') return undefined;
    const rng = rngOf(sim, 'hustle_month');
    if (h.kind === 'minicab' && (!hasLicence(sim) || !sim.state.player.assets?.vehicle || isTwoWheeled(sim.state.player.assets.vehicle.kind))) { o.hustle = undefined; note(sim, 'No more taxi', `You cannot drive a taxi without a ${licenceWord(sim)} and a car. People are strict about this.`, { weight: 2 }); return undefined; }
    h.skill = clamp(h.skill + 1.2, 0, 100);
    h.name = clamp(h.name + rng.int(0, 3) + knack(sim, HUSTLES[h.kind].needs), 0, 100);
    take(sim, h, HUSTLES[h.kind].pay * (0.35 + h.skill / 180 + h.name / 140) * (0.6 + rng.next() * 0.7));
    if (!h.declared && h.hidden.units > weeks(sim, 5).units && rng.chance(0.035)) {
      const bill = percent(h.hidden, 45n);
      return deal(sim, 'hustle:tax', `A letter from ${taxman(sim)}`, `They have been looking at the numbers, and then at your car. They think you owe ${show(sim, bill)}, with a little on top for their trouble.`, [
        pick('pay', `Pay the ${show(sim, bill)}`, 'And start keeping books.'), pick('argue', 'Say it was a hobby', 'It was a very regular hobby.')]);
    }
    if (h.name > 70 && rng.chance(0.05)) return deal(sim, 'hustle:big', 'The big order', 'Somebody wants four hundred of them, by the end of the month. You usually make nine.', [pick('yes', 'Say yes', 'Sleep is for people without orders.'), pick('no', 'Say no', 'You like it as it is.')]);
    return undefined;
  },
  chance(sim) {
    const h = ordOf(sim).hustle;
    if (h?.kind !== 'boot' && h?.kind !== 'stall') return undefined;
    const rng = rngOf(sim, 'hustle_find');
    if (!yearly(rng, 0.08)) return undefined;
    return deal(sim, 'hustle:find', 'At the bottom of the box', 'You paid almost nothing for the box. Under the plates there is a small dull painting of a cow, and the cow is extremely good.', [paid(sim, 'value', 'Have it looked at', 0.4), pick('sell', 'Sell it today', 'A man is already holding it.'), pick('keep', 'Hang it in the kitchen')]);
  },
  answer(sim, what, choice) {
    const o = ordOf(sim);
    const h = o.hustle;
    const rng = rngOf(sim, `hustle:${what}:${choice}`);
    if (what === 'deal') {
      const n = Number(choice.split('_')[1] ?? 0);
      if (choice === 'no') return { text: 'You wrap it in a towel and take it home on the bus.' };
      const idea = h?.invention?.idea ?? 'it';
      o.hustle = undefined;
      o.windfall = sim.state.day;
      if (choice.startsWith('sell')) { give(sim, n); note(sim, 'You sold an invention', `${cap(idea)}, sold for ${show(sim, weeks(sim, n))}. You see one in a shop window and say nothing to anybody, for once.`, { weight: 5 }); return { text: 'You sign. It is one page. You had expected more pages.' }; }
      const hit = rng.chance(0.3);
      const got = hit ? n * rng.int(3, 8) : n * 0.15;
      give(sim, got);
      note(sim, hit ? 'It is in every house' : 'It did not take off', hit ? `${cap(idea)} is in every kitchen in the country, and you get a little from each of them. It comes to ${show(sim, weeks(sim, got))}.` : `They made nine thousand of ${idea} and sold two. Your share was ${show(sim, weeks(sim, got))}.`, { weight: hit ? 5 : 3 });
      return { text: hit ? 'It goes everywhere. Your mother-in-law has two.' : 'It does not catch on. People say it was ahead of its time, which is what they say.' };
    }
    if (what === 'tax' && h) {
      const bill = percent(h.hidden, 45n);
      const pay = choice === 'pay' || rng.chance(0.75);
      const sum = choice === 'pay' ? bill : multiply(bill, 1.6);
      if (pay) addMoney(sim, neg(sum));
      h.hidden = zero(bill.currency);
      h.declared = true;
      return { text: !pay ? 'The inspector collects model trains, and understands about hobbies. The file is closed.' : choice === 'pay' ? 'You pay. They send a receipt and, a week later, a different letter thanking you for the first.' : `They have photographs of the hobby. It is ${show(sim, sum)} now.` };
    }
    if (what === 'big' && h) { if (choice === 'no') return { text: 'You say no. It is the first time you have felt like a craftsman.' }; const ok = rng.chance(0.35 + h.skill / 180); feel(sim, { stress: 12 }); if (ok) { take(sim, h, 6); h.name = 100; return { text: 'You deliver the last one at six in the morning on the last day, in your slippers.' }; } charge(sim, 1); h.name = clamp(h.name - 25, 0, 100); return { text: 'You deliver two hundred and eleven. They had been very clear about the number.' }; }
    if (choice === 'keep') { feel(sim, { happiness: 4 }); return { text: 'The cow watches you make toast. You would not be without her.' }; }
    if (choice === 'sell') { give(sim, 0.6); return { text: `He gives you ${show(sim, weeks(sim, 0.6))} and leaves quite quickly.` }; }
    charge(sim, 0.4);
    const real = rng.chance(0.3);
    if (real) { const n = rng.int(12, 90); give(sim, n); o.windfall = sim.state.day; note(sim, 'The cow', `A small painting from the bottom of a box went for ${show(sim, weeks(sim, n))}.`, { weight: 4 }); return { text: `The expert puts on a second pair of glasses over the first. It makes ${show(sim, weeks(sim, n))} at auction.` }; }
    return { text: 'The expert says it is a very nice frame.' };
  },
};

function take(sim: Sim, h: Hustle, n: number): void {
  const m = multiply(weeks(sim, 1), n);
  const kept = h.declared ? percent(m, 78n) : m;
  addMoney(sim, kept);
  h.earned = add(h.earned, kept);
  if (!h.declared) h.hidden = add(h.hidden, m);
}
