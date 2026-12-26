/** Learning to drive, passing on the third go, and keeping it. */
import { isMoped } from '../../data/cars';
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { ageRuleReason } from '../../engine/ageRules';
import { log } from '../../engine/events';
import { clamp, playerAge, type Sim } from '../../engine/sim';
import type { Card } from '../../engine/state';
import { byRegion } from '../../world/countries';
import { bond, charge, deal, feel, knack, note, ordOf, ordView, parents, pick, price, rngOf, short, yearNow, yearly, type Chapter, type Deed } from './kit';
import type { Driving } from './types';

const POINTS_LAST = 365 * 3;
const points = (sim: Sim, d: Driving): number => d.points.filter((p) => sim.state.day - p.day < POINTS_LAST).reduce((n, p) => n + p.n, 0);
export const limit = (sim: Sim): number => byRegion(sim.state.region, { uk: 12, us: 11, de: yearNow(sim) < 2014 ? 18 : 8 });
export const isBanned = (sim: Sim): boolean => (ordView(sim.state).driving?.bannedUntil ?? 0) > sim.state.day;
/** A car owned before anybody asked about licences counts as a pass. */
export const hasLicence = (sim: Sim): boolean => !isBanned(sim) && (ordView(sim.state).driving?.passed !== undefined || (!ordView(sim.state).driving && Boolean(sim.state.player.assets?.vehicle) && !isMoped(sim.state.player.assets?.vehicle?.kind)));
/** What the piece of plastic is called where you live. */
export const licenceWord = (sim: Sim): string => byRegion(sim.state.region, { uk: 'licence', us: 'license', de: 'licence' });
export const licenceReason = (sim: Sim): string | undefined => (hasLicence(sim) ? undefined : isBanned(sim) ? 'You are banned from driving.' : 'You have not passed your driving test yet.');

const theoryNeeded = (sim: Sim): boolean => byRegion(sim.state.region, { uk: yearNow(sim) >= 1996, us: true, de: true });
const lessonPrice = (sim: Sim): number => byRegion(sim.state.region, { uk: 0.07, us: 0.08, de: 0.12 });

type Moment = { t: string; q: string; options: [string, string][]; right: number; bad: string };
const MOMENTS: readonly Moment[] = [
  { t: 'A ball rolls out', q: 'A football rolls into the road between two parked vans. There is nobody behind it yet.', options: [['Brake now', 'The child is about a second behind the ball.'], ['Sound the horn', 'Warn whoever it is.'], ['Steer round it', 'It is only a ball.']], right: 0, bad: 'The child was a second behind it. The examiner had his foot on the other brake.' },
  { t: 'The junction', q: 'You want to turn across the traffic. There is a gap. It is the sort of gap your cousin would take.', options: [['Take it, quickly', 'You would be through.'], ['Wait for a proper one', 'Somebody behind you has opinions.'], ['Edge out and see', 'They may let you in.']], right: 1, bad: 'A lorry thinks the gap was his. He says so for some time.' },
  { t: 'Parking', q: 'You are asked to park between a hearse and a brand new car. The hearse is occupied.', options: [['Start again when it goes wrong', 'You are allowed to.'], ['Press on', 'It is nearly in.'], ['Do it fast', 'Confidence is everything.']], right: 0, bad: 'There is a small sound. The mourners look round.' },
  { t: 'An ambulance', q: 'There is a siren behind you and a red light in front of you.', options: [['Go through the light', 'It is an emergency.'], ['Pull over where you safely can', 'And stay behind the line.'], ['Stop dead', 'Do nothing, clearly.']], right: 1, bad: 'It was somebody else’s emergency. The red light was yours.' },
  { t: 'Fog', q: 'It comes down all at once, like a lid. The car in front has very comforting lights.', options: [['Stay close to them', 'You can see where the road goes.'], ['Main beams on', 'More light.'], ['Slow down and drop back', 'Until you can stop in what you can see.']], right: 2, bad: 'The comforting lights stop. You very nearly do not.' },
];

function moment(sim: Sim, i: number, good: number): Card {
  const list = MOMENTS;
  const start = rngOf(sim, 'test').int(0, list.length - 1);
  const at = (start + i) % list.length;
  const m = list[at]!;
  return deal(sim, 'driving:test', i === 0 ? 'Your driving test' : m.t, `${i === 0 ? 'The examiner gets in, writes the date, and does not say good morning. ' : ''}${m.q}`, m.options.map((o, k) => pick(`q${i}_${at}_${k}_${good}`, o[0], o[1])));
}

function pass(sim: Sim, d: Driving): void {
  d.passed = sim.state.day;
  feel(sim, { happiness: 9 });
  note(sim, 'Passed your driving test', d.fails === 0 ? 'First time. You are unbearable for a fortnight.' : `At attempt number ${d.fails + 1}. The examiner shook your hand, and then his own.`, { weight: 4 });
}
export function addPoints(sim: Sim, n: number): string {
  const d = (ordOf(sim).driving ??= { lessons: 20, fails: 0, points: [], passed: sim.state.day });
  d.points = [...d.points.filter((p) => sim.state.day - p.day < POINTS_LAST), { day: sim.state.day, n }];
  if (points(sim, d) < limit(sim)) return '';
  d.bannedUntil = sim.state.day + byRegion(sim.state.region, { uk: 182, us: 182, de: 182 });
  d.points = [];
  feel(sim, { happiness: -8, stress: 6 });
  let out = ' That is too many points. You are off the road for six months.';
  if (sim.state.player.job?.careerId === 'bus_driver') {
    sim.state.player.job = undefined;
    log(sim, { kind: 'milestone', title: 'Off the buses', text: `A bus driver without a ${licenceWord(sim)} is a passenger. They let you go.`, significance: 4, eventId: 'ordinary' });
    out += ' They cannot use a bus driver who may not drive, and they say so kindly.';
  } else note(sim, 'Banned from driving', 'Too many points. You are learning a great deal about buses.');
  return out;
}

export const driving: Chapter = {
  id: 'driving',
  topic(sim) {
    if (ageRuleReason(sim, 'car')) return undefined;
    const d = ordView(sim.state).driving;
    if (hasLicence(sim)) {
      const n = d ? points(sim, d) : 0;
      return { id: 'driving', title: `Your ${licenceWord(sim)}`, meta: n ? `${n} of ${limit(sim)} points` : 'Clean', lines: [n >= limit(sim) - 3 ? 'One more letter from the police and you are on the bus.' : n ? 'Points last three years. So does your insurer’s tone of voice.' : 'Not a mark on it.'], deeds: [] };
    }
    if (isBanned(sim)) return { id: 'driving', title: `Your ${licenceWord(sim)}`, meta: 'Banned', lines: [`You can drive again in about ${Math.max(1, Math.ceil((d!.bannedUntil! - sim.state.day) / 30))} months.`], deeds: [] };
    if (d?.passed) return undefined;
    const need = theoryNeeded(sim) && !d?.theory;
    const teacher = parents(sim).sort((a, b) => b.relationship - a.relationship)[0];
    const deeds: Deed[] = [
      { id: 'driving:lesson:', label: 'Take a month of lessons', hint: `With an instructor who has seen things. ${price(sim, lessonPrice(sim) * 6)}.`, reason: tooSoon(sim, 'driving_lesson', MONTH) ?? short(sim, lessonPrice(sim) * 6) },
      ...(teacher && byRegion(sim.state.region, { uk: true, us: true, de: false }) ? [{ id: 'driving:parent:', label: `Ask ${teacher.firstName} to teach you`, hint: 'Free. You will both say things.', reason: tooSoon(sim, 'driving_lesson', MONTH) }] : []),
      ...(need ? [{ id: 'driving:theory:', label: 'Take the theory test', hint: 'Signs, distances, and a question about sheep.', reason: tooSoon(sim, 'driving_theory', MONTH) }] : []),
      { id: 'driving:test:', label: 'Take the test', hint: price(sim, 0.12), reason: need ? 'You have to pass the theory first.' : (d?.lessons ?? 0) < 6 ? 'You have not had enough lessons.' : tooSoon(sim, 'driving_test', MONTH) ?? short(sim, 0.12) },
    ];
    const l = d?.lessons ?? 0;
    return { id: 'driving', title: 'Learning to drive', meta: d?.fails ? `${d.fails} failed` : undefined, lines: [l === 0 ? 'You have never sat on that side of a car.' : l < 6 ? 'You can go forwards, and stop, though not always in that order.' : l < 18 ? 'You can drive if nothing happens.' : 'You are ready. You have been ready for a while.'], deeds };
  },
  act(sim, what) {
    const o = ordOf(sim);
    const d = (o.driving ??= { lessons: 0, fails: 0, points: [] });
    const rng = rngOf(sim, `driving:${what}`);
    if (what === 'lesson' || what === 'parent') {
      if (pace(sim, 'driving_lesson', MONTH)) return 'Once a month is enough for everybody.';
      if (what === 'lesson') { charge(sim, lessonPrice(sim) * 6); d.lessons += 6 + Math.round(knack(sim, 'coordination') * 2); return rng.pick(['The instructor says “good” twice, and “brake” eleven times.', 'You do a roundabout. You do it several times, because you cannot get off.', 'You reverse round a corner. It is not the corner you were asked to reverse round.']); }
      const t = parents(sim).sort((a, b) => b.relationship - a.relationship)[0];
      if (!t) return 'There is nobody to ask.';
      d.lessons += 4;
      const good = t.relationship > 35 || rng.chance(0.5);
      bond(sim, t.id, { liking: good ? 5 : -5 });
      return good ? `${t.firstName} holds the door handle the whole way, and says you are doing fine.` : `${t.firstName} gets out at the traffic lights and walks home. You have to ring somebody to come for the car.`;
    }
    if (what === 'theory') {
      if (pace(sim, 'driving_theory', MONTH)) return 'They make you wait a month.';
      if (rng.chance(0.62 + knack(sim, 'memory') * 0.25)) { d.theory = true; return 'You pass. You now know the stopping distance of a car in the wet, and will never use it.'; }
      return 'You fail by one. It was the sheep.';
    }
    if (pace(sim, 'driving_test', MONTH)) return 'There is a waiting list.';
    charge(sim, 0.12);
    sim.state.queue.push(moment(sim, 0, 0));
    return 'You are told to wait by the car. You wait by the wrong car, and then by the right one.';
  },
  chance(sim) {
    const d = ordOf(sim).driving;
    if (!hasLicence(sim) || !sim.state.player.assets?.vehicle || playerAge(sim) > 85) return undefined;
    const rng = rngOf(sim, 'speeding');
    if (!yearly(rng, (d ? points(sim, d) : 0) > 6 ? 0.1 : 0.17) || yearNow(sim) < 1955) return undefined;
    return deal(sim, 'driving:stopped', 'Blue lights', rng.pick(['You were singing, which is why you did not see them. The officer waits for you to turn the music down.', 'It is a long straight road, and it is empty, and it is a trap.', 'You were late for something you cannot now remember.']), [
      pick('sorry', 'Say sorry', 'Points, and a fine.'),
      pick('charm', 'Try to talk your way out of it', 'It works for some people. They are very annoying.'),
      pick('deny', 'Say you were not speeding', 'To the person with the machine.'),
    ]);
  },
  answer(sim, what, choice) {
    const o = ordOf(sim);
    const rng = rngOf(sim, `driving:${what}:${choice}`);
    if (what === 'stopped') {
      if (choice === 'charm' && rng.chance(0.3 + knack(sim, 'charisma') * 0.2)) return { text: 'You are let off with a warning, and a story about the officer’s brother.' };
      const n = (choice === 'deny' ? 2 : 1);
      const each = byRegion(sim.state.region, { uk: 3, us: 4, de: yearNow(sim) < 2014 ? 3 : 1 });
      charge(sim, 0.18 * n);
      return { text: `${choice === 'deny' ? 'The machine is turned round so that you can read it.' : choice === 'charm' ? `“I have heard that one,” says the officer. “It was better last time.”` : 'You say sorry, and mean about half of it.'} ${each * (choice === 'deny' && byRegion(sim.state.region, { uk: true, us: true, de: false }) ? 2 : 1)} points and ${price(sim, 0.18 * n)}.${addPoints(sim, each * (choice === 'deny' && byRegion(sim.state.region, { uk: true, us: true, de: false }) ? 2 : 1))}` };
    }
    const [i, at, k, had] = choice.slice(1).split('_').map(Number) as [number, number, number, number];
    const m = MOMENTS[at]!;
    const right = k === m.right;
    const good = had + (right ? 1 : 0);
    const said = right ? rng.pick(['The examiner writes something. It is a short something.', 'The examiner breathes out through the nose. You think that is good.']) : m.bad;
    if (i < 2) return { text: said, cards: [moment(sim, i + 1, good)] };
    const d = o.driving;
    if (!d) return { text: said };
    const nerves = rng.chance(clamp(0.06 + (14 - d.lessons) * 0.03 - knack(sim, 'stressTolerance') * 0.06, 0.02, 0.5));
    if (good >= 2 && !nerves) { pass(sim, d); return { text: `${said} He turns the engine off for you. “I am pleased to tell you,” he says, not looking it.` }; }
    d.fails++;
    feel(sim, { happiness: -4 });
    return { text: `${said} ${good >= 2 ? 'Then you stall, in front of the test centre, twice. ' : ''}You have failed. ${d.fails > 2 ? 'The woman at the desk knows your name.' : 'You walk to the bus stop.'}` };
  },
};
