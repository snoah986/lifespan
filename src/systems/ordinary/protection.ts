/** Seeing something done by people who do not like being seen, and what it costs to say so. */
import { money } from '../../engine/money';
import { clamp, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import { recordCrimeCase } from '../../engine/justiceLedger';
import { givenName, surname } from '../../data/names';
import { neighbourhoodsOf } from '../../world/countries';
import { remember } from '../../paths/streetCore';
import { movePlayerHome } from '../homeRelocate';
import { fileIncident, investigateIncident } from '../investigation';
import { bond, deal, feel, give, his, living, note, ordOf, ordView, person, pick, rngOf, yearNow, yearly, type Chapter, lastOf } from './kit';

export const inProtection = (sim: Sim): boolean => Boolean(ordView(sim.state).protection && !ordView(sim.state).protection!.over);
const E_WHO = (sim: Sim) => sim.state.npcs[ordView(sim.state).protection?.fromId ?? ''];

export const protection: Chapter = {
  id: 'protection',
  topic(sim) {
    const w = ordView(sim.state).protection;
    if (!w || w.over) return undefined;
    const who = E_WHO(sim);
    return {
      id: 'protection', title: 'Somebody else’s name', meta: w.risk >= 60 ? 'Somebody has been asking' : 'Quiet',
      lines: [`You were ${w.before.firstName} ${w.before.surname}, of ${w.before.neighbourhood}. ${who ? `${fullName(who)} has friends who would like to know where that person went.` : ''}`, w.risk >= 60 ? 'A man you do not know said good morning, twice, by two different names.' : 'You have learnt to turn round slowly when somebody calls the new one.'],
      deeds: [
        { id: 'protection:call:', label: 'Ring somebody from before', hint: 'Just to hear them. It is against every rule you were given.' },
        { id: 'protection:move:', label: 'Ask to be moved again', hint: 'Another town’s worth of strangers.', reason: w.risk < 40 ? 'There is no reason to, yet.' : undefined },
        { id: 'protection:leave:', label: 'Go back to being yourself', hint: who && isAlive(who) ? 'They are still alive, and so are their friends.' : 'There is nobody left to hide from.' },
      ],
    };
  },
  act(sim, what) {
    const o = ordOf(sim);
    const w = o.protection!;
    const p = sim.state.player;
    const rng = rngOf(sim, `protection:${what}`);
    if (what === 'call') {
      const old = living(sim).filter((n) => w.before.bonds[n.id] !== undefined).sort((a, b) => w.before.bonds[b.id]! - w.before.bonds[a.id]!)[0];
      if (!old) return 'You dial, and the number belongs to somebody else now.';
      w.risk = clamp(w.risk + rng.int(12, 26), 0, 100);
      bond(sim, old.id, { liking: 10 });
      feel(sim, { happiness: 8, stress: 6 });
      return `${old.firstName} says hello three times. On the third you say ${his(old)} name. Neither of you hangs up for an hour.`;
    }
    if (what === 'move') { w.risk = 5; hideAway(sim); feel(sim, { stress: 8, happiness: -6 }); return `They come at night with a van. By morning you live in ${p.neighbourhood}.`; }
    w.over = true;
    p.firstName = w.before.firstName;
    p.surname = w.before.surname;
    for (const [id, was] of Object.entries(w.before.bonds)) { const n = sim.state.npcs[id]; if (n && isAlive(n)) n.relationship = clamp(Math.round((n.relationship + was) / 2), -100, 100); }
    const who = E_WHO(sim);
    note(sim, 'Your own name', 'You signed for a parcel with the name you were born with, and stood in the doorway holding it.', { weight: 4 });
    feel(sim, { happiness: 12 });
    if (who && isAlive(who)) bond(sim, who.id, { grudge: 25 });
    return 'You hand back the papers. Your old signature has got worse.';
  },
  month(sim) {
    const w = ordOf(sim).protection;
    if (!w || w.over) return undefined;
    const rng = rngOf(sim, 'protected');
    w.risk = clamp(w.risk - 1 + (rng.chance(0.04) ? 22 : 0), 0, 100);
    // Years in, a stranger is a stranger again.
    const years = (sim.state.day - w.since) / 365;
    if (w.risk >= 60 && rng.chance((w.risk - 50) / 400 / Math.max(1, years / 4))) return deal(sim, 'protection:found', 'They have found you', 'There is a car across the road with nobody getting out of it. It was there yesterday.', [
      pick('ring', 'Ring the number you were given', 'They will move you tonight. You will lose this life as well.'),
      pick('out', 'Go out and talk to them', 'It has been a long time. Perhaps everybody is tired.'),
      pick('back', 'Leave by the back', 'With what you can carry.'),
    ]);
    return undefined;
  },
  chance(sim) {
    const s = sim.state;
    const o = ordOf(sim);
    const rng = rngOf(sim, 'saw');
    if (playerAge(sim) < 18 || o.protection || s.player.paths.crime.active || s.partner?.expecting || !yearly(rng, 0.012)) return undefined;
    const boss = person(sim, rng, { from: 32, to: 60, job: rng.pick(['a man in the haulage business', 'who owns three nightclubs', 'in scrap metal, officially']), context: 'neighbourhood' });
    boss.occupation = rng.pick(['haulage contractor', 'nightclub owner', 'scrap metal dealer']);
    const inc = fileIncident(sim, { kind: 'violence', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [boss.id], witnessIds: [s.player.id], severity: 5, summary: `A man was beaten to death behind a lock-up. ${fullName(boss)} was seen leaving.`, evidence: [{ kind: 'forensic', strength: 22, heldBy: 'police', note: 'A button, from an expensive coat' }] }, { status: 'unreported' });
    o.crimes = [...o.crimes.slice(-7), { incidentId: inc.id, offenderId: boss.id, what: 'mugging', loss: money(s.player.money.currency, 0n), day: s.day, known: true, settled: true }];
    return deal(sim, 'protection:saw', 'You saw it', `You took the short way home. ${fullName(boss)} was behind the lock-ups with two others and a man on the ground, and then the man on the ground was not going to get up. You think ${boss.firstName} saw your coat.`, [
      pick('speak', 'Go to the police', 'You are the only witness. Everything changes from here.'),
      pick('quiet', 'You saw nothing', 'So did everybody else.'),
      pick('note', 'Send a letter with no name on it', 'It is something. It is not evidence.'),
    ], { them: boss.id });
  },
  answer(sim, what, choice) {
    const o = ordOf(sim);
    const s = sim.state;
    const x = lastOf(o.crimes, (c) => s.incidents?.find((i) => i.id === c.incidentId)?.severity === 5);
    const inc = x && s.incidents?.find((i) => i.id === x.incidentId);
    const boss = x && s.npcs[x.offenderId];
    const rng = rngOf(sim, `protection:${what}:${choice}`);
    if (what === 'saw' && inc && boss) {
      if (choice === 'quiet') { feel(sim, { stress: 14, happiness: -6 }); bond(sim, boss.id, { favour: 20 }); remember(sim, boss.id, 'You saw something, and did not say so.', 10, 60); return { text: `You burn the coat. A week later there is a hamper on the step, with no card. ${boss.firstName} nods at you in the street now.` }; }
      if (choice === 'note') { inc.evidence.push({ id: `${inc.id}_note`, kind: 'report', strength: 12, heldBy: 'police', note: 'An anonymous letter with good spelling' }); inc.status = 'reported'; feel(sim, { stress: 6 }); return { text: 'You use your left hand and a post box in another borough. Nothing happens, at some length.' }; }
      return { text: 'The detective closes the door before you have finished the first sentence.', cards: [deal(sim, 'protection:offer', 'What it would mean', `If you say it in court, ${fullName(boss)} goes away for life. ${boss.firstName}’s friends do not. They can move you: ${yearNow(sim) < 1980 ? 'quietly, off the books, with a new name' : 'a new name, a new flat, a new history'}. Nobody from now on may know who you were, and nobody from before may know where you are.`, [
        pick('all', 'Testify, and disappear', 'You lose your name, your job and your friends. Immediate family come with you.'),
        pick('stay', 'Testify, and stay', 'It is your street. They know where that is.'),
        pick('no', 'Take it back', 'You were tired. It was dark.'),
      ], { them: boss.id })] };
    }
    if (what === 'offer' && inc && boss) {
      if (choice === 'no') { feel(sim, { stress: 10 }); return { text: 'The detective tears the page out of the notebook very neatly, and does not see you to the door.' }; }
      inc.status = 'reported';
      inc.evidence.push({ id: `${inc.id}_witness`, kind: 'witness', strength: 74, heldBy: 'police', note: 'A witness who came forward, and stayed forward' });
      recordCrimeCase(sim, { crimeType: 'murder', perpetratorIds: [boss.id], witnessIds: [s.player.id] });
      investigateIncident(sim, inc.id);
      bond(sim, boss.id, { grudge: 90, liking: -90 });
      boss.nemesis = true;
      remember(sim, boss.id, 'You stood up in court and pointed.', -100, 95, 'criminal');
      if (choice === 'stay') { feel(sim, { stress: 22 }); note(sim, 'You gave evidence', `You stood up in court and pointed at ${fullName(boss)}. Then you went home, by the usual way.`, { weight: 5, people: [boss.id] }); return { text: 'You go home by the usual way. The whole street has its curtains shut, and every one of them moves.' }; }
      const rng2 = rngOf(sim, 'new_name');
      const p = s.player;
      const bonds: Record<string, number> = {};
      const near = new Set(['mother', 'father', 'child']);
      for (const n of living(sim)) {
        if (n.relationship < 15 || n.id === boss.id) continue;
        if ((n.relation && near.has(n.relation)) || n.bond === 'spouse' || n.bond === 'partner') continue;
        bonds[n.id] = n.relationship;
        n.relationship = Math.round(n.relationship * 0.25);
      }
      o.protection = { since: s.day, fromId: boss.id, before: { firstName: p.firstName, surname: p.surname, neighbourhood: p.neighbourhood, bonds }, risk: 15 };
      const was = p.surname;
      p.firstName = givenName(s.region, p.sex, yearNow(sim) - playerAge(sim), rng2, '');
      while (p.surname === was) p.surname = surname(s.region, rng2);
      p.job = undefined;
      o.secrets.push({ id: `secret_name_${s.day}`, kind: 'new_name', holderId: p.id, holder: p.firstName, year: yearNow(sim), clues: 0, mine: true });
      hideAway(sim);
      give(sim, 12);
      feel(sim, { stress: 25, happiness: -20 });
      note(sim, 'A new name', `You gave evidence against ${fullName(boss)}. Then ${o.protection.before.firstName} ${was} stopped existing, and ${fullName(p)} moved to ${p.neighbourhood} with two suitcases.`, { weight: 5, people: [boss.id] });
      return { text: `You are ${fullName(p)} now, and always have been. You practise it in the car. There is a flat in ${p.neighbourhood}, a little money, and nobody to ring.` };
    }
    if (what === 'found' && o.protection) {
      if (choice === 'ring') { o.protection.risk = 5; hideAway(sim); feel(sim, { stress: 14, happiness: -10 }); return { text: `They arrive in eleven minutes. By morning you live in ${s.player.neighbourhood}, and have left the kettle on in another life.` }; }
      const boss2 = E_WHO(sim);
      const talk = choice === 'out';
      if (rng.chance(talk ? 0.45 : 0.6)) { o.protection.risk = talk ? 10 : 45; if (talk && boss2) bond(sim, boss2.id, { grudge: -40 }); return { text: talk ? 'The man in the car is sixty, and has a bad chest. He says the old man is dying and wants it finished with. You talk about football. He drives away.' : 'Over the fence, through the allotments, onto a bus. You sit at the back until the last stop, and then sit there a bit longer.' }; }
      feel(sim, { health: -rng.int(18, 32), stress: 20 });
      o.protection.risk = 40;
      note(sim, 'They found you', 'They found you. A man walking a dog found you afterwards, and that is the only reason there is an afterwards.', { weight: 5 });
      return { text: 'They were not there to talk. A man walking a dog finds you, and rings for an ambulance, and will never know what he interrupted.' };
    }
    return { text: '' };
  },
};

/** Somewhere nobody would look: another part of town, a rented place, and nothing with the old name on it. */
function hideAway(sim: Sim): void {
  const p = sim.state.player;
  const areas = Object.values(neighbourhoodsOf(sim.state.city, yearNow(sim))).flat().filter((n) => n !== p.neighbourhood);
  if (areas.length) movePlayerHome(sim, { area: rngOf(sim, 'hide').pick(areas), why: 'They move you in the night.' });
}
