/**
 * What an ordinary person can do to a place without a gun or a seat on the council. Four causes, each with work to put in,
 * people who help, a way to lose, and a mark on the district that outlives whoever made it.
 */
import type { PlaceKind } from '../../contracts/city';
import { log } from '../../engine/events';
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { clamp, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { GameState } from '../../engine/state';
import { areaNow } from '../../world/areas';
import { districtPlan, placeIn } from '../../world/places';
import { pushArea } from '../../world/streets';
import { ymdFromDay } from '../../engine/calendar';
import { bond, charge, feel, knack, note, price, short } from '../ordinary/kit';
import { neighboursOf } from '../homeLife';
import { cityOf, cityView, dice, type Cause, type CauseKind } from './state';

/** Good done here, by anybody, ever. It makes streets calmer and cleaner, and fades by half in about fifteen years. */
export function trackCommunityImpact(sim: Sim, amount: number, district = sim.state.player.neighbourhood): void {
  const c = cityOf(sim);
  const key = `${sim.state.city}:${district}`;
  c.good[key] = clamp((c.good[key] ?? 0) + amount, 0, 100);
}
export const goodIn = (s: GameState, district = s.player.neighbourhood): number => cityView(s).good[`${s.city}:${district}`] ?? 0;

export const mine = (s: GameState): Cause[] => cityView(s).causes.filter((c) => !c.ended && c.playerId === s.player.id && c.district === s.player.neighbourhood);

const SAVEABLE: PlaceKind[] = ['library', 'youth_club', 'pub', 'cafe', 'allotment'];
const NOW: Record<string, readonly string[]> = {
  library: ['flats', 'a car park', 'a gym with a very loud window'], youth_club: ['flats', 'a storage place', 'a hoarding with a picture of flats on it'],
  pub: ['flats', 'a carpet shop', 'a small supermarket'], cafe: ['a betting shop', 'a phone shop', 'empty, with post behind the door'], allotment: ['fourteen houses', 'a turning circle', 'a depot'],
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const formatDay = (day: number): string => { const { year, month } = ymdFromDay(day); return `${MONTHS[month - 1]} ${year}`; };

export interface CauseCard { kind: CauseKind; title: string; line: string; reason?: string }

/** What could be started here today. */
export function causesOpen(sim: Sim): CauseCard[] {
  const s = sim.state;
  const age = playerAge(sim);
  const have = new Set(mine(s).map((c) => c.kind));
  const out: CauseCard[] = [];
  const area = areaNow(sim, s.player.neighbourhood);
  const busy = have.size >= 2 ? 'Two causes is already most of your evenings.' : undefined;
  const threat = threatHere(s);
  if (threat && !have.has('save_place')) out.push({ kind: 'save_place', title: `Save ${threat.name}`, line: `It is due to shut in ${formatDay(threat.deadline)}, unless enough people mind.`, ...(age < 16 ? { reason: 'They will not listen to you until you are sixteen.' } : busy ? { reason: busy } : {}) });
  if (!have.has('watch') && age >= 18 && (area?.violenceBp ?? 0) >= 2_400) out.push({ kind: 'watch', title: 'Start a neighbourhood watch', line: 'People here cross the road at night. If enough of them did it together it would be a patrol.', ...(busy ? { reason: busy } : {}) });
  if (!have.has('youth_team') && age >= 18 && age < 75) out.push({ kind: 'youth_team', title: 'Coach the under-twelves', line: 'There is a pitch, a bag of balls and no one in charge. Fewer children end up on the corner when there is a match on Saturday.', ...(busy ? { reason: busy } : {}) });
  if (!have.has('paper') && age >= 16) out.push({ kind: 'paper', title: 'Start a local paper', line: 'Four pages, once a month: who won, who died, and what the council hoped you would not read.', reason: busy ?? short(sim, 0.5) });
  return out.map((o) => { if (o.reason === undefined) delete o.reason; return o; });
}

export function startCause(sim: Sim, kind: CauseKind): string {
  const open = causesOpen(sim).find((o) => o.kind === kind);
  if (!open) return 'There is nothing to start.';
  if (open.reason) return open.reason;
  const s = sim.state;
  const c = cityOf(sim);
  const threat = threatHere(s);
  c.causes.push({ id: `cause_${c.nextId++}`, kind, district: s.player.neighbourhood, since: s.day, strength: kind === 'save_place' ? (threat?.support ?? 15) : 12, playerId: s.player.id, ...(kind === 'save_place' && threat ? { placeId: threat.placeId, deadline: threat.deadline } : {}) });
  if (kind === 'paper') charge(sim, 0.5);
  note(sim, open.title, kind === 'youth_team' ? 'Eleven children look at you as though you might know something.' : kind === 'paper' ? 'The first issue has a mistake in the name of the paper. You fix it in the second.' : kind === 'watch' ? 'Five people come to the first meeting. One of them is there for the biscuits, and stays.' : 'You put your name at the top of the sheet, since somebody has to.', { weight: 2 });
  return 'It has started. Now it needs an evening or two a month.';
}

export interface CauseDeed { id: string; label: string; hint: string; reason?: string }
const DEEDS: Record<CauseKind, { id: string; label: string; hint: string; skill: Parameters<typeof knack>[1]; cost?: number; gain: [number, number]; said: readonly string[] }[]> = {
  save_place: [
    { id: 'doors', label: 'Knock on every door in the road', hint: 'Slow, and it works.', skill: 'charisma', gain: [7, 14], said: ['Thirty-one signatures, and a long talk about a cat.', 'People sign on each other’s backs, in the rain.', 'A man who has never been inside it signs twice.'] },
    { id: 'speak', label: 'Speak at the council meeting', hint: 'Three minutes, on your feet. It can go badly.', skill: 'publicSpeaking', gain: [-4, 24], said: ['The room goes quiet at the right place.', 'You lose your thread, then find it, and the finding is what they remember.', 'A councillor writes something down. Then she underlines it.'] },
    { id: 'show', label: 'Hold an open day there', hint: 'Cake, bunting, and the people who would miss it.', skill: 'networking', cost: 0.12, gain: [9, 17], said: ['Two hundred people come to a place they had meant to visit for years.', 'The bunting stays up for a month because nobody can bear to take it down.', 'Somebody’s grandmother shows everybody where she met her husband.'] },
  ],
  watch: [
    { id: 'walk', label: 'Take a turn on the evening walk', hint: 'Two of you and a torch.', skill: 'courage', gain: [5, 11], said: ['Nothing happens, which is the entire idea.', 'You walk a girl home from the bus. Her mother waves from the window.', 'A group on the corner goes quiet, then says good evening.'] },
    { id: 'talk', label: 'Go and talk to the ones on the corner', hint: 'It takes some nerve, and does more good than the torch.', skill: 'empathy', gain: [-6, 20], said: ['One of them asks if there is any work going. You say you will ask, and do.', 'You are told where to go. The next week you are told a name.', 'One of them went to school with your neighbour. That changes the whole conversation.'] },
    { id: 'lights', label: 'Pay for a light over the alley', hint: 'Somebody should have, years ago.', skill: 'networking', cost: 0.25, gain: [8, 13], said: ['It comes on at dusk, and the alley is only an alley.', 'People start using the short cut again.', 'The first thing it lights up is a very surprised fox.'] },
  ],
  youth_team: [
    { id: 'train', label: 'Run a proper training session', hint: 'Cones. Shouting. Passing, in theory.', skill: 'empathy', gain: [5, 12], said: ['They pass to each other on purpose. You say nothing, in case it stops.', 'You spend twenty minutes on corners and forty on whose turn it is.', 'The quiet one scores, then looks round to see if it was allowed.'] },
    { id: 'kit', label: 'Buy them a kit that matches', hint: 'They have been playing in three different blues.', skill: 'networking', cost: 0.35, gain: [8, 14], said: ['They stand taller in it. One of them sleeps in it.', 'It is two sizes too big, to last. It makes them look like a choir.', 'Number nine cries a bit, and says it is the wind.'] },
    { id: 'lad', label: 'Have a word with the one who stopped coming', hint: 'You know which one.', skill: 'charisma', gain: [3, 17], said: ['He is outside the chip shop with older boys. On Saturday he is in goal.', 'It turns out to be boots. It is often boots.', 'His gran does the talking. He comes back the week after, early.'] },
  ],
  paper: [
    { id: 'print', label: 'Get this month’s issue out', hint: 'Births, results and a lost tortoise.', skill: 'creativity', cost: 0.06, gain: [5, 11], said: ['The tortoise is found, two doors down. It is your best front page yet.', 'You spell every name right except one, and hear about the one.', 'People read it on the bus. You sit behind them and try not to look.'] },
    { id: 'dig', label: 'Look into something the council would rather you did not', hint: 'It might come to nothing. It might not.', skill: 'analytical', gain: [-7, 25], said: ['You find the same name on three contracts, and print all three.', 'It comes to nothing, but they know now that you look.', 'Somebody rings and does not say who they are. They say which drawer.'] },
    { id: 'ask', label: 'Write about somebody nobody writes about', hint: 'Everybody has a story, given a chair and an hour.', skill: 'languageAptitude', gain: [6, 13], said: ['The woman from the launderette flew aeroplanes. Nobody had asked.', 'He keeps the page folded in his wallet. His daughter tells you.', 'Four people write in to say they were at school with her.'] },
  ],
};

export function deedsFor(sim: Sim, cause: Cause): CauseDeed[] {
  return DEEDS[cause.kind].map((d) => {
    const reason = tooSoon(sim, `cause_${cause.id}`) ?? (d.cost ? short(sim, d.cost) : undefined);
    return { id: d.id, label: d.label, hint: d.cost ? `${d.hint} ${price(sim, d.cost)}.` : d.hint, ...(reason ? { reason } : {}) };
  });
}

export function workFor(sim: Sim, causeId: string, deedId: string): string {
  const cause = mine(sim.state).find((c) => c.id === causeId);
  const deed = cause && DEEDS[cause.kind].find((d) => d.id === deedId);
  if (!cause || !deed) return 'That is over.';
  const why = tooSoon(sim, `cause_${cause.id}`) ?? (deed.cost ? short(sim, deed.cost) : undefined);
  if (why) return why;
  pace(sim, `cause_${cause.id}`, MONTH);
  if (deed.cost) charge(sim, deed.cost);
  const rng = dice(sim, `work:${cause.id}:${deed.id}`);
  const got = Math.round(rng.int(deed.gain[0], deed.gain[1]) + knack(sim, deed.skill) * 5);
  cause.strength = clamp(cause.strength + got, 0, 100);
  trackCommunityImpact(sim, Math.max(0, got) / 12);
  for (const n of neighboursOf(sim.state)) bond(sim, n.npc.id, { liking: 1 });
  feel(sim, got > 0 ? { happiness: 2 } : { happiness: -2, stress: 3 });
  return got > 0 ? rng.pick(deed.said) : rng.pick(['It goes badly. You walk home the long way, winning the argument.', 'Nobody comes round to your side. One of them goes further off it.', 'You are listened to politely, which is the worst way to be listened to.']);
}

export function dropCause(sim: Sim, causeId: string): string {
  const cause = mine(sim.state).find((c) => c.id === causeId);
  if (!cause) return 'That is over.';
  cause.ended = { day: sim.state.day, how: 'You gave it up.' };
  return 'You hand over the folder. Somebody else will do it, or nobody will.';
}

export interface Threat { placeId: string; kind: PlaceKind; name: string; deadline: number; support: number }
/** The place here that is due to shut, if one is. Decided by the district and the year, so it is the same for everybody. */
export function threatHere(s: GameState): Threat | undefined {
  const c = cityView(s);
  const t = c.causes.find((x) => x.kind === 'save_place' && !x.ended && x.playerId === '' && x.district === s.player.neighbourhood && x.placeId?.startsWith(`${s.city}:`));
  if (!t?.placeId || !t.deadline) return undefined;
  const kind = t.placeId.split(':').at(-1) as PlaceKind;
  return { placeId: t.placeId, kind, name: placeIn(districtPlan(s.city, t.district), kind).name, deadline: t.deadline, support: t.strength };
}

function newThreat(sim: Sim): void {
  const s = sim.state;
  const c = cityOf(sim);
  if (threatHere(s) || playerAge(sim) < 12) return;
  const hard = (areaNow(sim, s.player.neighbourhood)?.deprivationBp ?? 3_500) / 10_000;
  const rng = dice(sim, 'threat');
  if (!rng.chance((0.05 + hard * 0.1) / 12)) return;
  const left = SAVEABLE.filter((k) => !c.shut[`${s.city}:${s.player.neighbourhood}:${k}`]);
  if (!left.length) return;
  const kind = rng.pick(left);
  const place = placeIn(districtPlan(s.city, s.player.neighbourhood), kind);
  // Held by nobody: a cause with no player is the threat itself.
  c.causes.push({ id: `cause_${c.nextId++}`, kind: 'save_place', district: s.player.neighbourhood, since: s.day, strength: rng.int(8, 34), playerId: '', placeId: place.id, deadline: s.day + rng.int(240, 420) });
  log(sim, { kind: 'milestone', title: `${place.name} is to shut`, text: rng.pick([`There is a notice on the door of ${place.name}, at a height only a tall person would see. It gives a date.`, `Somebody at ${place.name} tells you they are measuring up. Nobody measures up for nothing.`, `The council has “reviewed” ${place.name}. The review is one page long and does not say anybody uses it.`]), significance: 3 });
}

function settlePlace(sim: Sim, threat: Cause): void {
  const s = sim.state;
  const c = cityOf(sim);
  const kind = threat.placeId!.split(':').at(-1) as PlaceKind;
  const place = placeIn(districtPlan(s.city, threat.district), kind);
  const led = c.causes.find((x) => x.kind === 'save_place' && !x.ended && x.playerId !== '' && x.placeId === threat.placeId);
  const support = led?.strength ?? threat.strength;
  const saved = dice(sim, `settle:${threat.id}`).chance(clamp(support / 105, 0.05, 0.93));
  const how = saved ? 'It stayed open.' : 'It shut.';
  threat.ended = { day: s.day, how };
  if (led) led.ended = { day: s.day, how };
  if (saved) {
    trackCommunityImpact(sim, led ? 14 : 4, threat.district);
    if (kind === 'youth_club' || kind === 'library') pushArea(sim, threat.district, { youth: 220, violence: -90 });
    if (led) { feel(sim, { happiness: 12 }); for (const n of neighboursOf(s)) bond(sim, n.npc.id, { liking: 14 }); }
    note(sim, `${place.name} stays`, led ? `They read the numbers out, and then read them out again. ${place.name} stays open. People you have never met know your name in the street.` : `${place.name} is staying open after all. Somebody did that.`, { weight: led ? 5 : 3 });
    return;
  }
  const now = dice(sim, `now:${threat.id}`).pick(NOW[kind] ?? ['empty']);
  c.shut[place.id] = { day: s.day, now };
  if (kind === 'youth_club' || kind === 'library') pushArea(sim, threat.district, { youth: -260, violence: 130 });
  if (led) feel(sim, { happiness: -9 });
  note(sim, `${place.name} has gone`, `${led ? 'You did what could be done, and it was not enough. ' : ''}The lights are off at ${place.name}. It will be ${now}.`, { weight: led ? 4 : 3 });
}

export function causesMonthly(sim: Sim): void {
  const s = sim.state;
  const c = cityOf(sim);
  for (const key of Object.keys(c.good)) c.good[key] = c.good[key]! * 0.996;
  newThreat(sim);
  for (const cause of c.causes) {
    if (cause.ended) continue;
    if (cause.playerId === '') { if (cause.deadline! <= s.day) settlePlace(sim, cause); continue; }
    const here = cause.playerId === s.player.id && cause.district === s.player.neighbourhood;
    if (!here) { cause.ended = { day: s.day, how: 'You moved on.' }; continue; }
    if (cause.kind === 'save_place') continue;
    // Anything run by volunteers sinks a little every month it is left alone.
    cause.strength = clamp(cause.strength - 1.6, 0, 100);
    if (cause.strength <= 0) { cause.ended = { day: s.day, how: 'It petered out.' }; note(sim, 'It petered out', cause.kind === 'paper' ? 'There has not been an issue since spring. Nobody says so.' : cause.kind === 'watch' ? 'The torch is back in a drawer.' : 'There were four of them on Saturday, and then there was rain.', { weight: 2 }); continue; }
    const power = cause.strength / 100;
    if (cause.kind === 'watch') { pushArea(sim, cause.district, { violence: -Math.round(26 * power) }); trackCommunityImpact(sim, 0.25 * power); }
    if (cause.kind === 'youth_team') { pushArea(sim, cause.district, { youth: Math.round(24 * power), violence: -Math.round(9 * power) }); trackCommunityImpact(sim, 0.3 * power); season(sim, cause); }
    if (cause.kind === 'paper') { trackCommunityImpact(sim, 0.25 * power); const t = c.causes.find((x) => x.kind === 'save_place' && !x.ended && x.district === cause.district); if (t && t.strength < 90) t.strength += 1.5 * power; }
  }
}

/** One league table a year, settled in spring. */
function season(sim: Sim, cause: Cause): void {
  if (pace(sim, `season_${cause.id}`, 365)) return;
  if (sim.state.day - cause.since < 200) { sim.state.paced![`season_${cause.id}`] = cause.since - 165; return; }
  const rng = dice(sim, `season:${cause.id}`);
  const won = rng.chance(clamp(cause.strength / 160, 0.03, 0.55));
  if (won) {
    cause.wins = (cause.wins ?? 0) + 1;
    trackCommunityImpact(sim, 8);
    feel(sim, { happiness: 10 });
    note(sim, 'Champions, under twelve', 'They win the league on goal difference and carry you round the pitch, about a foot off the ground. The cup is plastic. Nobody has ever held anything so carefully.', { weight: 4 });
    return;
  }
  note(sim, 'The end of the season', rng.pick(['You finish fifth. They sing on the minibus as if it had been first.', 'You finish bottom, and every one of them asks when training starts.', 'You finish second, by a goal. You think about the goal until June.']), { weight: 2 });
}

export const peopleHere = (s: GameState): string[] => neighboursOf(s).filter((n) => isAlive(n.npc)).map((n) => n.npc.id);
