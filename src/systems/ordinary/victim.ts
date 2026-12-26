/** Being on the wrong end of a crime. It is a real incident with a real person behind it, so it can reach a real court. */
import { money } from '../../engine/money';
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { addMoney, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import { recordCrimeCase } from '../../engine/justiceLedger';
import { remember } from '../../paths/streetCore';
import { evidenceStrength, fileIncident, investigateIncident } from '../investigation';
import { bond, cap, deal, feel, he, him, his, knack, living, note, ordOf, ordView, person, pick, rngOf, show, weeks, yearNow, yearly, type Chapter, lastOf, percent } from './kit';
import type { CrimeAgainstYou } from './types';

const WHAT: Record<CrimeAgainstYou['what'], string> = { burglary: 'the burglary', mugging: 'the mugging', con: 'the con', car: 'your car' };
const caseOf = (sim: Sim, x: CrimeAgainstYou) => sim.state.courtCases?.find((c) => c.incidentId === x.incidentId);
const incident = (sim: Sim, x: CrimeAgainstYou) => sim.state.incidents?.find((i) => i.id === x.incidentId);

function standing(sim: Sim, x: CrimeAgainstYou): string {
  const c = caseOf(sim, x);
  const who = sim.state.npcs[x.offenderId];
  if (c?.verdict) return c.verdict === 'guilty' ? `${who ? fullName(who) : 'They'} went down for ${WHAT[x.what]}.` : `${who ? fullName(who) : 'They'} walked out of court over ${WHAT[x.what]}.`;
  if (c) return `${who ? fullName(who) : 'Somebody'} has been charged over ${WHAT[x.what]}. The case is waiting to be heard.`;
  if (x.known && who) return `You know who it was: ${fullName(who)}. The police have your word for it.`;
  return incident(sim, x)?.status === 'unreported' ? `Nobody has been told about ${WHAT[x.what]}.` : `The police have a file on ${WHAT[x.what]}. It is a thin one.`;
}

export const victim: Chapter = {
  id: 'victim',
  topic(sim) {
    const live = ordView(sim.state).crimes.filter((x) => !x.settled);
    if (!live.length) return undefined;
    return {
      id: 'victim', title: 'What was done to you', lines: live.map((x) => standing(sim, x)),
      people: live.filter((x) => x.known).map((x) => x.offenderId),
      deeds: live.flatMap((x) => {
        const c = caseOf(sim, x);
        const closed = c?.verdict || c?.status === 'closed';
        const who = sim.state.npcs[x.offenderId];
        const about = live.length > 1 ? `${cap(WHAT[x.what])}: ` : '';
        return [
          ...(!closed && !c ? [{ id: `victim:ask:${x.incidentId}`, label: `${about}ask around`, hint: 'Somebody always knows. They may tell you, or tell them.', reason: x.known ? 'You know who it was.' : tooSoon(sim, 'victim_ask', MONTH) }, { id: `victim:police:${x.incidentId}`, label: `${about}go to the police`, hint: x.known ? 'With a name this time.' : 'They will write it down.', reason: tooSoon(sim, 'victim_police', MONTH) }] : []),
          ...(x.known && who && isAlive(who) ? [{ id: `victim:face:${x.incidentId}`, label: `${about}have it out with ${who.firstName}`, hint: 'You may get something back. You may get hurt.' }, { id: `victim:forgive:${x.incidentId}`, label: `${about}forgive ${who.firstName}`, hint: 'In person, which is the hard part.' }] : []),
          { id: `victim:leave:${x.incidentId}`, label: `${about}put it behind you`, hint: 'As far as it goes.' },
        ];
      }).map((d) => ({ ...d, label: cap(d.label) })),
    };
  },
  act(sim, what, arg) {
    const x = ordOf(sim).crimes.find((c) => c.incidentId === arg);
    const inc = x && incident(sim, x);
    const who = x && sim.state.npcs[x.offenderId];
    if (!x || !inc || !who) return 'That is over.';
    const rng = rngOf(sim, `victim:${what}:${arg}`);
    if (what === 'leave') { x.settled = true; return 'You change the lock and the subject.'; }
    if (what === 'ask') {
      const why = pace(sim, 'victim_ask', MONTH);
      if (why) return why;
      if (!rng.chance(0.35 + knack(sim, 'networking') * 0.2)) return rng.pick(['Everybody is very sorry. Nobody saw a thing.', 'A man in the pub says he may have heard something, and lets you buy him three drinks. He has not.']);
      x.known = true;
      inc.evidence.push({ id: `${inc.id}_name`, kind: 'witness', strength: 24, heldBy: sim.state.player.id, note: `Somebody who gave you the name of ${fullName(who)}.` });
      return `It is a name you half know. ${fullName(who)}, ${who.occupation ?? 'from round here'}. Somebody saw ${him(who)} ${x.what === 'car' ? 'driving it' : 'spending it'}.`;
    }
    if (what === 'police') {
      const why = pace(sim, 'victim_police', MONTH);
      if (why) return why;
      if (inc.status === 'unreported') inc.status = 'reported';
      if (evidenceStrength(inc) >= 40) investigateIncident(sim, inc.id);
      return caseOf(sim, x) ? `They pick up ${fullName(who)} on the Thursday. There will be a trial, and you may be asked to come.` : 'A constable writes it down slowly, and gives you a number to quote.';
    }
    if (what === 'forgive') {
      x.settled = true;
      bond(sim, who.id, { liking: 30, favour: 25, grudge: -40 });
      feel(sim, { happiness: 5, stress: -8 });
      remember(sim, who.id, 'You forgave them for what they did to you.', 40, 60);
      return `You say it on ${his(who)} doorstep. ${cap(he(who))} does not know where to look. ${cap(he(who))} will remember it longer than the money.`;
    }
    x.settled = true;
    remember(sim, who.id, 'You came to have it out.', -50, 55);
    if (rng.chance(0.5 + knack(sim, 'strength') * 0.2 + knack(sim, 'assertiveness') * 0.1)) {
      const back = percent(x.loss, 50n);
      addMoney(sim, back);
      bond(sim, who.id, { grudge: 25, liking: -20 });
      return `You get ${show(sim, back)} back, in a biscuit tin, with an apology that has been used before.`;
    }
    feel(sim, { health: -rng.int(6, 14), stress: 10 });
    bond(sim, who.id, { grudge: 10 });
    return `${who.firstName} has two brothers. They were both in.`;
  },
  month(sim) {
    // Whoever took it from you may come up in court, and you will hear.
    for (const x of ordOf(sim).crimes) {
      const c = caseOf(sim, x);
      const who = sim.state.npcs[x.offenderId];
      if (!x.settled && c?.verdict && who) {
        x.settled = true;
        const guilty = c.verdict === 'guilty';
        if (guilty) bond(sim, who.id, { grudge: 25, liking: -20 });
        feel(sim, guilty ? { happiness: 4, stress: -6 } : { stress: 6, happiness: -4 });
        note(sim, guilty ? 'They were convicted' : 'They walked free', guilty ? `${fullName(who)} was found guilty over ${WHAT[x.what]}. ${cap(he(who))} looked at you once, from the dock.` : `${fullName(who)} was acquitted over ${WHAT[x.what]}, and held the door for you on the way out.`, { people: [who.id], threads: [x.incidentId] });
        continue;
      }
      if (!x.settled && c && !c.verdict && !x.asked && who) {
        x.asked = true;
        return deal(sim, `victim:witness`, 'They want you in court', `${fullName(who)} is on trial over ${WHAT[x.what]}. The prosecution would like you to stand up and say so, in front of ${his(who)} mother.`, [
          pick('yes', 'Give evidence', `The case is much stronger with you in it. ${who.firstName} will not forget.`),
          pick('no', 'Say you cannot be sure', 'It may fall apart. You will be able to walk past the house.'),
        ], { them: who.id });
      }
    }
    return undefined;
  },
  chance(sim) {
    const s = sim.state;
    const rng = rngOf(sim, 'victim');
    const age = playerAge(sim);
    if (age < 14 || !yearly(rng, 0.075) || (ordOf(sim).protection && !ordOf(sim).protection!.over)) return undefined;
    const what = rng.pick<CrimeAgainstYou['what']>([...(age >= 18 ? (['burglary', 'burglary', 'con'] as const) : []), 'mugging', 'mugging', ...(s.player.assets?.vehicle ? (['car'] as const) : [])]);
    const suspects = living(sim).filter((n) => (n.context === 'neighbourhood' || n.context === 'school') && !n.relation && n.relationship < 5 && playerAge(sim) >= 16);
    const by = suspects.length && rng.chance(0.3) ? rng.pick(suspects) : person(sim, rng, { from: 17, to: 45, context: 'neighbourhood', job: 'doing a bit of this and that' });
    const cash = s.player.money.units > 0n ? percent(s.player.money, BigInt(what === 'con' ? 15 : what === 'burglary' ? 10 : 6)) : money(s.player.money.currency, 0n);
    const cap4 = weeks(sim, what === 'mugging' ? 0.6 : 5);
    const loss = cash.units > cap4.units ? cap4 : cash;
    addMoney(sim, { ...loss, units: -loss.units });
    const y = yearNow(sim);
    const tale = {
      burglary: { t: 'Burgled', b: `You come home to a door that is open and should not be. They have taken ${y < 1980 ? 'the wireless, the silver frame' : y < 2005 ? 'the video recorder, the silver frame' : 'the laptop, the silver frame'} and, for some reason, the kettle.`, e: 'A handprint on the window, larger than any of yours', sum: 'A house was entered in the afternoon through the kitchen window.' },
      mugging: { t: 'Mugged', b: 'Somebody asks you the time, and then for your wallet. It takes twenty seconds. You think of several good answers over the following month.', e: 'Your description, which fits about four thousand people', sum: 'A person was robbed on foot after dark.' },
      con: { t: 'Taken in', b: y < 1995 ? 'He had a clipboard and a van with a name on it. He took the deposit for the roof. The roof is still waiting, and there is no such firm.' : 'The voice said it was your bank, and knew your middle name. It was not your bank.', e: 'A receipt with a false address', sum: 'A deposit was taken by somebody who did not exist.' },
      car: { t: 'The car has gone', b: 'There is a space where your car was, and some glass. You walk up and down the street twice in case you are the one who is wrong.', e: 'A neighbour who saw it leave', sum: 'A car was taken from the street outside its owner’s home.' },
    }[what];
    const inc = fileIncident(sim, { kind: what === 'mugging' ? 'robbery' : what === 'con' ? 'fraud' : 'theft', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [by.id], victimIds: [s.player.id], severity: 2, summary: `${tale.sum} ${fullName(by)} is said to have done it.`, evidence: [{ kind: 'witness', strength: rng.int(10, 34), heldBy: 'police', note: tale.e }] }, { status: 'unreported' });
    const o = ordOf(sim);
    o.crimes = [...o.crimes.slice(-7), { incidentId: inc.id, offenderId: by.id, what, loss, day: s.day }];
    feel(sim, { stress: 12, happiness: -8, ...(what === 'mugging' ? { health: -3 } : {}) });
    if (what === 'car' && s.player.assets?.vehicle && !o.insured) s.player.assets.vehicle.value = { ...s.player.assets.vehicle.value, units: s.player.assets.vehicle.value.units / 2n };
    note(sim, tale.t, tale.b, { threads: [inc.id] });
    return deal(sim, `victim:${what}`, tale.t, `${tale.b}${loss.units > 0n ? ` You are down ${show(sim, loss)}.` : ''}`, [
      pick('police', 'Call the police', 'They will come, and write things down.'),
      ...(o.insured && what !== 'mugging' ? [pick('insurance', 'Claim on the insurance', 'And tell the police, because they will ask.')] : []),
      pick('own', 'Find out who it was', 'Without troubling anybody in uniform.'),
      pick('leave', 'Sweep up', 'And buy a better lock.'),
    ]);
  },
  answer(sim, what, choice) {
    const o = ordOf(sim);
    const s = sim.state;
    if (what === 'witness') {
      const x = lastOf(o.crimes, (c) => c.asked && !c.settled && caseOf(sim, c) && !caseOf(sim, c)!.verdict);
      if (!x) return { text: '' };
      const inc = incident(sim, x);
      if (choice === 'yes') {
        inc?.evidence.push({ id: `${inc.id}_you`, kind: 'witness', strength: 45, heldBy: 'police', note: 'The victim, who came, and pointed.' });
        inc?.witnessIds.push(s.player.id);
        bond(sim, x.offenderId, { grudge: 20 });
        feel(sim, { stress: 6 });
        return { text: 'You stand up, you say it, and you point. Your hand is perfectly steady until you sit down.' };
      }
      if (inc) inc.evidence = inc.evidence.map((e) => ({ ...e, strength: Math.round(e.strength * 0.6) }));
      return { text: 'You say it was dark. It was three in the afternoon.' };
    }
    const x = o.crimes.at(-1);
    const inc = x && incident(sim, x);
    if (!x || !inc) return { text: '' };
    const rng = rngOf(sim, `victim:first:${x.incidentId}`);
    if (choice === 'leave') { x.settled = true; return { text: 'You sweep up. You find glass in July.' }; }
    if (choice === 'own') return { text: 'You start with the neighbours, who start with the weather. You can ask around from Government & law.' };
    inc.status = 'reported';
    inc.evidence.push({ id: `${inc.id}_report`, kind: 'report', strength: rng.int(8, 36), heldBy: 'police', note: 'Your report, taken the same evening.' });
    recordCrimeCase(sim, { crimeType: x.what === 'con' ? 'fraud' : x.what === 'mugging' ? 'robbery' : 'burglary', perpetratorIds: [x.offenderId], stolenAmount: x.loss.units });
    if (choice === 'insurance') { addMoney(sim, percent(x.loss, 85n)); return { text: `The insurers send a form, then a man, then ${show(sim, percent(x.loss, 85n))}. The police send a leaflet.` }; }
    return { text: evidenceStrength(inc) >= 40 ? 'The constable is young and rather good. She asks the one neighbour nobody else has asked, and writes for a long time.' : 'Two constables stand in your hall and agree it is a shame. They give you a number.' };
  },
};
