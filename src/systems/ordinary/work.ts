/** The fights that happen at work: the union, the strike, the thing in the filing cabinet, and the boss. */
import { log } from '../../engine/events';
import { multiply, neg } from '../../engine/money';
import { YEAR, pace, tooSoon } from '../../engine/pace';
import { addMoney, clamp, fullName, playerAge, weeklyWage, type Sim } from '../../engine/sim';
import { remember } from '../../paths/streetCore';
import { byRegion } from '../../world/countries';
import { peopleAtWork, workBoss } from '../career';
import { fileIncident } from '../investigation';
import { openClaim } from './claims';
import { closeEmployment } from '../workLife';
import { bond, cap, deal, feel, give, he, him, his, knack, note, ordOf, ordView, pick, rngOf, yearNow, yearly, type Chapter } from './kit';

const mates = (sim: Sim) => peopleAtWork(sim).filter((n) => !n.isBoss);
/** Out of the door, with the job as it stood kept for the lawyers. */
function shown(sim: Sim, text: string): void {
  closeEmployment(sim, 'dismissed');
  sim.state.player.job = undefined;
  feel(sim, { stress: 14, happiness: -10 });
  log(sim, { kind: 'milestone', title: 'Let go', text, significance: 4, eventId: 'ordinary' });
  ordOf(sim).lastJob = undefined;
  ordOf(sim).work = { ...(ordOf(sim).work.union ? { union: true } : {}) };
}
const FOUND = [
  ['the safety checks', 'The safety checks for the last two years are all signed on the same day, in the same pen, by a man who retired.'],
  ['the pension money', 'The pension money goes out of the firm every month. It does not arrive anywhere.'],
  ['the drums behind the fence', 'There are drums behind the back fence, and the stream has gone a colour streams do not go.'],
  ['the second set of books', 'There are two sets of books. The one with the coffee ring on it is the true one.'],
] as const;

export const work: Chapter = {
  id: 'work',
  topic(sim) {
    const job = sim.state.player.job;
    if (!job) return undefined;
    const w = ordView(sim.state).work;
    const boss = workBoss(sim);
    const lines = [w.strike ? `You have been out for ${w.strike.months === 0 ? 'less than a month' : w.strike.months === 1 ? 'a month' : `${w.strike.months} months`}. ${w.strike.support >= 60 ? 'The line is holding.' : w.strike.support >= 30 ? 'Some people have started crossing with their collars up.' : 'There are more people inside than out.'}` : w.union ? 'You are in the union. Somebody has your back, for a small subscription.' : 'You are not in the union.'];
    if (w.found) lines.push(`You know about ${w.found.what}. Nobody knows that you know.`);
    const strikeWhy = !w.union ? 'You have to be in the union to vote for that.' : tooSoon(sim, 'strike', YEAR * 2);
    return {
      id: 'work', title: 'You and them', lines, ...(boss ? { people: [boss.id] } : {}),
      deeds: [
        ...(w.strike ? [{ id: 'work:in:', label: 'Go back in', hint: 'Past people you know.' }] : [
          w.union ? { id: 'work:leave:', label: 'Leave the union' } : { id: 'work:join:', label: 'Join the union', hint: 'They fight for your pay, and pay your lawyer if you are sacked. The boss will hear.' },
          { id: 'work:strike:', label: 'Call for a strike', hint: 'No wages while you are out. More for everybody if you win.', reason: strikeWhy },
        ]),
        ...(w.found ? [{ id: 'work:found:', label: `Do something about ${w.found.what}`, hint: 'Tell the inspectors, tell the boss, or keep it in your pocket.' }] : []),
        ...(boss && boss.relationship < 20 ? [{ id: 'work:revenge:', label: `Get your own back on ${boss.firstName}`, hint: 'There are ways. None of them are in the handbook.', reason: tooSoon(sim, 'revenge', 180) }] : []),
      ],
    };
  },
  act(sim, what) {
    const o = ordOf(sim);
    const boss = workBoss(sim);
    if (what === 'join') { o.work.union = true; bond(sim, boss?.id, { liking: -6 }); for (const m of mates(sim)) bond(sim, m.id, { liking: 5 }); return 'You sign in a canteen, on the back of a tea tray. You get a card and a newsletter.'; }
    if (what === 'leave') { o.work.union = false; for (const m of mates(sim)) bond(sim, m.id, { liking: -4 }); return 'You hand the card in. The newsletter keeps coming for eleven years.'; }
    if (what === 'in') { endStrike(sim, false, true); return 'You go in on the Tuesday. Nobody shouts. That is the worst of it.'; }
    if (what === 'strike') {
      if (pace(sim, 'strike', YEAR * 2)) return 'They only voted on this recently.';
      const rng = rngOf(sim, 'ballot');
      const yes = Math.round(clamp(46 + rng.int(-10, 24) + knack(sim, 'publicSpeaking') * 12 + (yearNow(sim) < 1980 ? 10 : 0), 20, 92));
      if (yes < 50) { bond(sim, boss?.id, { liking: -12 }); return `You stand on a chair and say it. ${yes} in every hundred agree with you. The other ${100 - yes} have mortgages.`; }
      o.work.strike = { since: sim.state.day, months: 0, support: yes };
      bond(sim, boss?.id, { liking: -15 });
      return `${yes} in every hundred vote to walk out, and on Monday you all do. There is a brazier, and a great deal of soup.`;
    }
    if (what === 'found') { sim.state.queue.push(foundCard(sim)); return 'You get the papers out and look at them again.'; }
    if (what === 'revenge' && boss) {
      if (pace(sim, 'revenge', 180)) return 'Let it cool.';
      sim.state.queue.push(deal(sim, 'work:revenge', `About ${boss.firstName}`, `${fullName(boss)} has had this coming since your first week. The question is how, and whether it can be traced.`, [
        pick('prank', 'Something small and annoying', 'Decaffeinated coffee, for a year.'),
        pick('letter', 'A letter upstairs, unsigned', `With dates. ${cap(he(boss))} may be out by Christmas. So may you.`),
        pick('best', `Do ${his(boss)} job better than ${he(boss)} does`, 'Slow. It is the one that hurts.'),
      ], { boss: boss.id }));
      return 'You take the long way home, and think about it.';
    }
    return '';
  },
  month(sim) {
    const w = ordOf(sim).work;
    if (!sim.state.player.job) { w.strike = undefined; w.found = undefined; return undefined; }
    if (w.union) addMoney(sim, neg(multiply(weeklyWage(sim), 0.04)));
    const k = w.strike;
    if (!k) return undefined;
    k.months++;
    // Out means unpaid, apart from what the strike fund can find.
    addMoney(sim, neg(multiply(weeklyWage(sim), 4.33 * 0.8)));
    feel(sim, { stress: 6 });
    const rng = rngOf(sim, 'strike');
    k.support = clamp(k.support - rng.int(2, 14) + knack(sim, 'charisma') * 4, 0, 100);
    if (k.support < 18) { endStrike(sim, false); return undefined; }
    const raise = Math.round(2 + (k.support / 100) * 6 + k.months * 1.2);
    return deal(sim, 'work:offer', 'They have made an offer', `Month ${k.months}. The firm will find ${raise} per cent. ${k.support >= 60 ? 'The line cheers, and then looks at you.' : 'People are cold, and there is a birthday coming up.'}`, [
      pick(`take_${raise}`, `Take ${raise} per cent`, 'Everybody goes back on Monday.'),
      pick('hold', 'Hold out for more', k.support >= 45 ? 'They may crack first.' : 'You may be the only one left holding.'),
      pick('lose', 'Go back with nothing', 'It is over, and everybody knows who called it.'),
    ]);
  },
  chance(sim) {
    const s = sim.state;
    const w = ordOf(sim).work;
    if (!s.player.job || playerAge(sim) < 17 || w.found || w.strike) return undefined;
    const rng = rngOf(sim, 'found');
    if (!yearly(rng, 0.045)) return undefined;
    const f = rng.pick(FOUND);
    const boss = workBoss(sim);
    w.found = { what: f[0], day: s.day, ...(boss ? { bossId: boss.id } : {}) };
    return foundCard(sim, f[1]);
  },
  answer(sim, what, choice) {
    const o = ordOf(sim);
    const s = sim.state;
    const boss = workBoss(sim);
    const rng = rngOf(sim, `work:${what}:${choice}`);
    if (what === 'offer') {
      const k = o.work.strike;
      if (!k) return { text: '' };
      if (choice === 'hold') { k.support = clamp(k.support - 4 + rng.int(-6, 8), 0, 100); return { text: 'You throw another pallet on the fire. The offer goes back up the stairs.' }; }
      if (choice === 'lose') { endStrike(sim, false); return { text: 'You walk back in. The boss has put the heating on, which is somehow worse.' }; }
      endStrike(sim, true, false, Number(choice.slice(5)));
      return { text: 'You walk back in together. For about a week everybody holds doors for each other.' };
    }
    if (what === 'found') {
      const f = o.work.found;
      if (!f) return { text: '' };
      if (choice === 'later') return { text: 'You put the papers back exactly as they were. You are the only one who would know.' };
      if (choice === 'pocket') {
        o.work.found = undefined;
        if (!s.player.job) return { text: '' };
        if (rng.chance(0.6 + knack(sim, 'assertiveness') * 0.15)) { s.player.job.raise = Math.min(0.4, (s.player.job.raise ?? 0) + 0.12); bond(sim, boss?.id, { liking: -25, grudge: 30 }); return { text: `You mention it to ${boss?.firstName ?? 'the boss'}, in passing. Twelve per cent more a month, starting now. It is not blackmail, you tell each other.` }; }
        bond(sim, boss?.id, { grudge: 40 });
        shown(sim, 'You mentioned something you had found. By four o’clock your desk was empty.');
        return { text: 'You mention it, in passing. By four o’clock your desk is empty, and so is the filing cabinet.' };
      }
      if (choice === 'inside') {
        const good = rng.chance(0.35 + (boss ? boss.relationship / 300 : 0));
        o.work.found = undefined;
        if (good && s.player.job) { s.player.job.performance = clamp(s.player.job.performance + 0.12, 0, 1); bond(sim, boss?.id, { liking: 10, favour: 15 }); return { text: `${boss?.firstName ?? 'The boss'} goes white, and then puts it right. Nobody outside ever hears of it. You are thanked, quietly.` }; }
        bond(sim, boss?.id, { liking: -15 });
        return { text: 'You are thanked for raising it, and asked not to raise it. The papers are gone by Friday.' };
      }
      // Outside: a real file, with a real name on it, and a real price.
      o.work.found = undefined;
      const bossId = boss?.id ?? f.bossId;
      const inc = fileIncident(sim, { kind: 'business_misconduct', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: bossId ? [bossId] : [], witnessIds: [s.player.id], severity: 3, summary: `An employee reported ${f.what} at the firm.${boss ? ` ${fullName(boss)} ran the place.` : ''}`, evidence: [{ kind: 'document', strength: rng.int(35, 65), heldBy: 'the inspectors', note: 'Copies, made after hours' }, { kind: 'witness', strength: 30, heldBy: 'the inspectors', note: 'The person who made the copies' }] }, { status: bossId ? 'reported' : 'investigating' });
      if (bossId) { bond(sim, bossId, { liking: -60, grudge: 60 }); remember(sim, bossId, 'You took it to the inspectors.', -90, 85, 'professional'); }
      const sack = rng.chance(byRegion(s.region, { uk: 0.55, us: 0.7, de: 0.4 }));
      if (sack) {
        const witness = mates(sim)[0];
        shown(sim, `You reported ${f.what}. Three weeks later your job was found not to exist.`);
        openClaim(sim, { kind: 'retaliation', against: 'your old employer', ...(bossId ? { npcId: bossId } : {}), story: `You reported ${f.what}, and three weeks later your job did not exist.`, worth: rng.int(18, 48), merit: 88, proof: 38, gross: true, ...(witness ? { witnessId: witness.id } : {}) });
      }
      // American whistleblowers may keep a share of what is recovered.
      const bounty = byRegion(s.region, { uk: false, us: yearNow(sim) >= 1986, de: false }) && rng.chance(0.3);
      if (bounty) { give(sim, 60); o.windfall = s.day; }
      note(sim, 'You blew the whistle', `You took ${f.what} to the inspectors, with copies.`, { weight: 4, people: bossId ? [bossId] : [] });
      return { text: `Two inspectors arrive on a Wednesday, with boxes. ${sack ? 'Three weeks later your job is found not to exist. That part is in Claims.' : 'Everybody knows it was you, and nobody says so. The canteen goes quiet, and then a fitter you hardly know buys you a tea.'}${bounty ? ` The government keeps some of what it recovers, and the law says a share is yours.` : ''}${inc.offenderIds.length ? '' : ' Nobody is named yet.'}` };
    }
    if (what === 'revenge' && boss) {
      if (choice === 'prank') { feel(sim, { happiness: 5 }); if (rng.chance(0.2)) { bond(sim, boss.id, { liking: -10 }); return { text: `It is very funny for nine days. Then ${he(boss)} finds the jar.` }; } return { text: `${boss.firstName} falls asleep in two meetings and sees a doctor. You have never enjoyed a spring so much.` }; }
      if (choice === 'best') { if (s.player.job) s.player.job.performance = clamp(s.player.job.performance + 0.08, 0, 1); bond(sim, boss.id, { liking: -4 }); feel(sim, { stress: 6 }); return { text: `You are in before ${him(boss)} and out after ${him(boss)}. People have begun asking you things, in front of ${him(boss)}.` }; }
      if (rng.chance(0.42 + knack(sim, 'analytical') * 0.15)) {
        boss.isBoss = false;
        boss.context = 'other';
        bond(sim, boss.id, { liking: -40, grudge: 15 });
        feel(sim, { happiness: 6 });
        note(sim, 'The boss has gone', `${fullName(boss)} was asked to leave after a letter nobody signed.`, { people: [boss.id] });
        return { text: `${boss.firstName} carries a box to the car park. It has a cactus in it. You had not expected the cactus.` };
      }
      bond(sim, boss.id, { liking: -40, grudge: 45 });
      if (s.player.job) s.player.job.performance = clamp(s.player.job.performance - 0.15, 0, 1);
      return { text: `The letter comes back down the stairs, to ${boss.firstName}. ${cap(he(boss))} has kept your holiday forms, and holds them side by side.` };
    }
    return { text: '' };
  },
};

function foundCard(sim: Sim, line?: string) {
  const f = ordOf(sim).work.found!;
  const boss = workBoss(sim);
  return deal(sim, 'work:found', 'You were not meant to see this', `${line ?? FOUND.find((x) => x[0] === f.what)?.[1] ?? ''} ${boss ? `${fullName(boss)} has the only key to that room, apart from the cleaner’s, which you borrowed.` : ''}`.trim(), [
    pick('outside', 'Take it to the inspectors', 'It is the right thing. It may cost you the job.'),
    pick('inside', `Tell ${boss?.firstName ?? 'the boss'}`, 'Give them the chance to put it right.'),
    pick('pocket', 'Mention it at your next pay review', 'It is worth something to somebody.'),
    pick('later', 'Put it back, for now'),
  ], boss ? { boss: boss.id } : {});
}

function endStrike(sim: Sim, won: boolean, crossed = false, percent = 0): void {
  const o = ordOf(sim);
  const k = o.work.strike;
  o.work.strike = undefined;
  if (!k) return;
  const job = sim.state.player.job;
  for (const m of mates(sim)) bond(sim, m.id, { liking: crossed ? -30 : won ? 15 : -3 });
  if (won && job) { job.raise = Math.min(0.4, (job.raise ?? 0) + percent / 100); feel(sim, { happiness: 8 }); }
  else feel(sim, { happiness: -6 });
  if (crossed) o.work.union = false;
  note(sim, won ? 'The strike was won' : crossed ? 'You crossed the line' : 'The strike was lost', won ? `${k.months} months out, and ${percent} per cent more for everybody.` : crossed ? 'You went back in while the others stood outside. They have long memories, and they park next to you.' : 'Everybody went back for what they had been paid before, and the soup pot went home with somebody’s mother.', { weight: 4 });
}
