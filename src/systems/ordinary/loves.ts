/**
 * What makes the player happy, month by month (docs/HAPPINESS_REDESIGN.md). Ordinary life feeds it without being asked;
 * hours can be set aside for it; going without is a slow slide, and a strong enough want ends by acting on its own.
 *
 * The player learns what they love by doing it, in words. The dark ones are only ever hinted at.
 */
import { alive, fedness, feed, gain, lose, lovesOf, lovesView, moodBase, MOST, THIN, WELL, type Love } from '../../npc/loves';
import { LOVES, LOVE_IDS, type LoveId } from '../../npc/lovesPool';
import { settleKin } from '../../npc/heredity';
import { clamp, playerAge, type Sim } from '../../engine/sim';
import type { Card, GameState } from '../../engine/state';
import { inPrison } from '../../paths/paths';
import { feedHabit, habitsOf } from '../vices';
import { roomFor, weekView } from '../week';
import { giveTrouble } from './mind';
import { ageNow, bond, charge, deal, family, feel, he, his, him, living, note, ordOf, partner, pick, price, rngOf, short, type Chapter, type Deed, type Told } from './kit';
import { canSlip, slip, slipWarning } from './slips';
import type { Inner } from './types';

export const freshInner = (s: GameState): Inner => ({ time: [], tried: {}, not: [], low: 0, said: 0, mind: {}, warned: {}, read: s.log.length, carry: 0 });
export const innerOf = (sim: Sim): Inner => (ordOf(sim).inner ??= freshInner(sim.state));
const innerView = (sim: Sim): Inner => sim.state.ordinary?.inner ?? freshInner(sim.state);

const PASTIMES = LOVE_IDS.filter((id) => LOVES[id].time);
const AT_ONCE = 3;

// ---------------------------------------------------------------------------------------------------------------------
// What this month gave

const LOG_FEEDS: readonly [RegExp, readonly LoveId[]][] = [
  [/^(promotion|career_raise|career_take_credit)$/, ['winning', 'work', 'power']],
  [/^(fame_|social_viral|path_paparazzi)/, ['fame', 'attention']],
  [/^(party_|social_club)/, ['dancing', 'attention', 'friends']],
  [/^(shop_|status_|vehicle_bought|phone_[a-z]+$)/, ['shopping']],
  [/^(home_moved|home_warming|property_bought|home_mortgaged)/, ['home']],
  [/^(school_sport|football_signed|football_join|milestone_)/, ['sport', 'winning']],
  [/^(school_music|music_release|studio_release|memoir)/, ['music']],
  [/^(crime_|operation_|stash_|street_joined)/, ['rules', 'risk', 'money']],
  [/^(street_victim|prison_fight|street_ride)/, ['fighting', 'cruelty', 'risk']],
  [/^(portfolio_|market_)/, ['gambling', 'money']],
  [/^(married|dating_|teen_going_out|partner_move_in|affair_begins)/, ['romance']],
  [/^(parenting_session|child_confides|partner_expecting)/, ['children', 'family']],
  [/^(politics_|law_verdict|law_promotion|royal_accession)/, ['power', 'winning']],
  [/^(business_|venture_|wealth_)/, ['money', 'power']],
  [/^(relocate_|uniform_posting)/, ['travel']],
];

const HELPS = /^(nurse|teacher|doctor|coach)$/;
const MAKES = /^(engineer|electrician|mechanic|factory_worker|programmer)$/;
const FINDS = /^(teacher|lawyer|doctor|analyst|programmer|journalist|engineer)$/;

/** How much of each thing the player's ordinary life supplies at the moment, 0–100. */
export function doses(sim: Sim): Partial<Record<LoveId, number>> {
  const s = sim.state;
  const p = s.player;
  const out: Partial<Record<LoveId, number>> = {};
  const add = (id: LoveId, n: number) => { out[id] = clamp((out[id] ?? 0) + n, 0, 100); };
  const locked = inPrison(sim);
  const kin = family(sim, 'mother', 'father', 'sibling', 'child', 'grandchild').filter((n) => n.relationship >= 25);
  const mate = partner(sim);
  const friends = living(sim).filter((n) => n.bond === 'friend' && n.relationship >= 25);
  const share = locked ? 0.3 : 1;
  add('family', Math.min(70, kin.reduce((n, k) => n + 8 + k.relationship / 8, 0)) * share);
  if (mate) add('romance', clamp(15 + mate.relationship * 0.75, 0, 85) * share);
  if (s.partner?.affair) add('romance', 25);
  add('friends', Math.min(75, friends.length * 22) * share);
  const small = family(sim, 'child').filter((n) => ageNow(sim, n) < 18);
  if (small.length) add('children', clamp(35 + small.reduce((n, k) => n + k.relationship / 4, 0), 0, 90) * share);
  if (locked) { add('routine', 60); add('rules', 25); add('fighting', 30); add('solitude', 10); return out; }

  const inSchool = !['none', 'finished'].includes(p.education.stage);
  if (inSchool) { add('learning', 50); add('friends', 15); add('routine', 40); add('sport', 25); }
  const clubs = Object.keys(p.schooling?.clubs ?? {});
  if (clubs.some((c) => /music|art|drama/.test(c)) || p.schooling?.music) add('music', 55);
  if (clubs.some((c) => /reading|film/.test(c))) add('stories', 55);
  if (clubs.some((c) => /debate|chess/.test(c))) add('winning', 30);
  if (p.schooling?.adultCourse) add('learning', 55);

  const job = p.job;
  if (job) {
    add('work', { minimal: 28, standard: 48, intense: 66 }[job.intensity] + (job.performance - 50) / 3);
    if (s.day - job.startDay > 2 * 365) add('routine', 60); else add('routine', 30);
    if (HELPS.test(job.careerId)) add('helping', 70);
    if (job.careerId === 'teacher') add('children', 35);
    if (MAKES.test(job.careerId)) add('building', 60);
    if (FINDS.test(job.careerId)) add('learning', 45);
    if (job.careerId === 'shop_assistant') add('shopping', 35);
    if (job.careerId === 'producer') add('music', 60);
    if (/athlete|coach/.test(job.careerId)) add('sport', 80);
    if (job.careerId === 'bus_driver') add('solitude', 35);
    if (job.careerId === 'estate_agent' || job.careerId === 'analyst') add('money', 30);
    if (job.level >= 2) add('power', 45); else if (job.level === 1) add('power', 20);
    // A surgeon's hands, and a barrister taking somebody apart: some people are lucky in what they are paid for.
    if (/doctor|lawyer/.test(job.careerId) && job.level >= 1) { add('control', 45); add('cruelty', 30); add('winning', 25); }
  } else if (p.retired) { add('home', 25); add('nature', 20); add('stories', 25); add('solitude', 25); }

  if ((p.football && !p.football.stopped) || s.sport) { add('sport', 75); add('winning', 40); }
  if (s.sport && /box|mma|martial/i.test(s.sport.sportId)) { add('fighting', 85); add('cruelty', 45); }
  const c = p.paths.crime;
  if (c.active) { add('rules', 55 + c.rank * 6); add('risk', 50); add('money', 20 + c.rank * 8); add('power', c.rank * 14); add('control', c.rank * 12); add('fighting', 20); add('cruelty', c.rank * 4); }
  if (p.paths.military.active) { add('risk', 60); add('fighting', 35); add('routine', 40); add('friends', 30); add('travel', 40); add('power', p.paths.military.rank * 14); }
  if (p.paths.intelligence.active) { add('risk', 40); add('rules', 45); add('power', 25); }
  const f = p.paths.fame;
  if (f.active) { add('fame', 20 + f.rank * 16); add('attention', 35 + f.rank * 13); if (f.lane === 'music') add('music', 60); }
  if ((s.social?.accounts ?? []).some((a) => a.status === 'active')) { add('attention', 25); add('friends', 8); }
  if (s.studio?.active) { add('music', 50); add('power', 25); }
  const pol = s.politics;
  if (pol?.office) { add('power', 75); add('attention', 35); add('helping', 15); add('control', 40); } else if (pol?.party || pol?.campaign) add('power', 30);
  if (s.law?.active) { add('winning', 45); add('learning', 25); add('control', 25); }
  const firms = (s.business?.companies ?? []).filter((x) => x.playerManaged && x.status === 'operating').length + (s.venture?.active ? 1 : 0);
  if (firms) { add('money', 35); add('power', 40); add('work', 35); add('risk', 15); add('control', 25); }
  const h = s.ordinary?.hustle?.kind;
  if (h === 'baking') add('cooking', 70); else if (h === 'repairs' || h === 'invention') add('building', 60); else if (h === 'garden') { add('nature', 50); add('home', 40); }
  if (s.ordinary?.cult) add('faith', 60);
  if (s.ordinary?.hold?.by === 'you') add('control', 70);

  const pay = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), p.money.currency, s.day).units || 1n;
  const saved = Number(p.money.units / pay);
  add('money', saved > 400 ? 85 : saved > 120 ? 65 : saved > 40 ? 45 : saved > 10 ? 25 : 5);
  if (saved > 20) add('shopping', 18);
  if (p.assets && p.assets.housing.homeValue.units > 0n) add('home', 45); else if (s.home) add('home', 15);
  if (!mate && friends.length < 2 && !s.partner) add('solitude', 55);
  for (const { id, habit } of habitsOf(sim)) { if (id === 'gamble') add('gambling', habit.level); if (id === 'drink') add('dancing', 25); }

  for (const t of innerView(sim).time) add(t.id, 75);
  if (innerView(sim).time.some((t) => t.id === 'fighting')) { add('cruelty', 28); add('control', 12); }
  if (innerView(sim).time.some((t) => t.id === 'animals' || t.id === 'home')) add('nature', 15);
  return out;
}

/** People find a little time for what they love without deciding to, if the week has any left. Not for the sharper ones. */
function leftover(id: LoveId, free: number): number {
  const most = free >= 12 ? 30 : free >= 4 ? 20 : 8;
  if (LOVES[id].dark || ['gambling', 'rules', 'fighting', 'risk', 'fame', 'power'].includes(id)) return 6;
  if (['romance', 'children', 'work'].includes(id)) return 14;
  return most;
}

// ---------------------------------------------------------------------------------------------------------------------
// The month

function month(sim: Sim): Card | undefined {
  const s = sim.state;
  const p = s.player;
  const age = playerAge(sim);
  const l = lovesOf(s, p);
  const inner = innerOf(sim);
  if (age < 5) { inner.read = s.log.length; return undefined; }

  // What the month held.
  const dose = doses(sim);
  const free = weekView(sim).free;
  const locked = inPrison(sim);
  const lift: Partial<Record<LoveId, number>> = {};
  for (const e of s.log.slice(inner.read)) for (const [re, ids] of LOG_FEEDS) if (e.eventId && re.test(e.eventId)) for (const id of ids) lift[id] = Math.min(24, (lift[id] ?? 0) + 10);
  inner.read = s.log.length;
  for (const h of l.held) {
    const to = Math.max(dose[h.id] ?? 0, locked ? 4 : leftover(h.id, free));
    h.fed = clamp(Math.round((h.fed + (to - h.fed) * 0.1 + (lift[h.id] ?? 0)) * 10) / 10, 0, 100);
    if (h.fed < 14) h.dry ??= s.day; else delete h.dry;
  }
  for (const id of LOVE_IDS) { const got = Math.max(dose[id] ?? 0, (lift[id] ?? 0) * 3); if (got >= 45) inner.tried[id] = (inner.tried[id] ?? 0) + 1; }

  // What it costs.
  for (const t of [...inner.time]) {
    const d = LOVES[t.id].time!;
    if (locked) continue;
    if (age >= 16 && d.cost > 0) {
      if (short(sim, d.cost)) { inner.time = inner.time.filter((x) => x !== t); note(sim, 'Something had to go', `You stop: ${d.label.toLowerCase()}. It was that or the electricity.`, { weight: 2, kind: 'system' }); continue; }
      charge(sim, d.cost);
    }
    if (t.id === 'gambling') feedHabit(sim, 'gamble', 1.5);
    if (t.id === 'dancing' && rngOf(sim, 'loves:late').chance(0.25)) feedHabit(sim, 'drink', 2);
  }

  // The year already draws mood to its own middle (systems/health.ts). Between birthdays a fed life lifts and a starved
  // one sinks, without wearing away whatever else the month did.
  inner.carry += (moodBase(p, age) - 58) * 0.01;
  const whole = Math.trunc(inner.carry);
  if (whole) { inner.carry -= whole; p.happiness = clamp(p.happiness + whole, 0, 100); }

  notice(sim, l.held, inner);
  change(sim, inner, age);
  return locked ? undefined : slideOrSlip(sim, inner, age);
}

/** Finding out, which only happens by doing it. */
function notice(sim: Sim, held: Love[], inner: Inner): void {
  if (playerAge(sim) < 6) return;
  const h = held.find((x) => !x.known && playerAge(sim) >= LOVES[x.id].from && (inner.tried[x.id] ?? 0) >= (LOVES[x.id].dark ? 12 : 5));
  if (h) {
    h.known = true;
    const d = LOVES[h.id];
    // The dark ones pass without a title anybody could read later and understand.
    note(sim, d.dark ? 'A quiet evening' : 'Something you like', d.found, { weight: 2, kind: 'system' });
    if (!d.dark) feel(sim, { happiness: 3 });
    return;
  }
  const t = inner.time.find((x) => (inner.tried[x.id] ?? 0) >= 8 && !held.some((y) => y.id === x.id) && !inner.not.includes(x.id));
  if (t) inner.not.push(t.id);
}

/** Born with some, shaped by the rest: a thing done for years can become loved, and a thing gone without for years can go. */
function change(sim: Sim, inner: Inner, age: number): void {
  const s = sim.state;
  const l = lovesOf(s, s.player);
  const rng = rngOf(sim, 'loves:change');
  const grown = LOVE_IDS.filter((id) => !LOVES[id].dark && age >= LOVES[id].from && (inner.tried[id] ?? 0) >= 18 && !l.held.some((h) => h.id === id));
  // One roll a month, however full the life is, or everybody would end up loving everything.
  const set = grown.find((id) => inner.time.some((t) => t.id === id));
  const id = l.held.length < MOST ? set ?? (grown.length ? rng.pick(grown) : undefined) : undefined;
  const open = l.empty === 'cold' ? 0.1 : l.empty === 'easy' ? 0.4 : 1;
  if (id && rng.chance((set ? 0.018 : 0.0016) * open)) {
    gain(l, id, s.day, 60)!.known = true;
    inner.not = inner.not.filter((x) => x !== id);
    note(sim, 'It has grown on you', LOVES[id].found, { weight: 3, kind: 'system' });
    return;
  }
  const gone = l.held.find((h) => h.dry !== undefined && s.day - h.dry > 5 * 365 && !LOVES[h.id].dark);
  if (gone && rng.chance(0.015)) {
    lose(l, gone.id);
    if (gone.known) note(sim, 'You notice you have stopped minding', `${LOVES[gone.id].label}: it used to matter. You are not sure when it stopped, or whether that is good news.`, { weight: 2, kind: 'system' });
  }
  const loveless = l.held.find((h) => h.id === 'romance');
  if (loveless && Object.values(s.npcs).some((n) => n.bond === 'spouse' && n.deathDay !== undefined && s.day - n.deathDay < 40) && rng.chance(0.35)) lose(l, 'romance');
}

/** The slide: fine, then flat, then low, then ill. Months of it, and a way back at every step. */
function slideOrSlip(sim: Sim, inner: Inner, age: number): Card | undefined {
  const s = sim.state;
  const p = s.player;
  const l = lovesOf(s, p);
  const held = alive(l, age);
  const starving = (held.length ? fedness(held) < THIN : l.empty === 'searching') || p.happiness < 32;
  inner.low = starving ? inner.low + 1 : Math.max(0, inner.low - 2);
  if (inner.low === 0) inner.said = 0;
  if (age < 11 || s.queue.some((q) => q.choices.length && !q.outcome)) return undefined;

  if (inner.low >= 6 && inner.said < 1) { inner.said = 1; return slideCard(sim, 'flat'); }
  if (inner.low >= 13 && inner.said < 2) { inner.said = 2; return slideCard(sim, 'low'); }
  if (inner.low >= 16 && (inner.ill === undefined || s.day - inner.ill > 4 * 365)) {
    const rng = rngOf(sim, 'loves:ill');
    if (rng.chance(0.005 * (1 + p.attributes.mentalHealthFragility / 5) * (p.happiness < 35 ? 1.8 : 1))) { inner.ill = s.day; fallIll(sim, rng.next()); }
  }

  // A want that has been shut up long enough stops asking.
  const pull = held.filter((h) => h.dry !== undefined && s.day - h.dry > 170 && canSlip(sim, h.id)).sort((a, b) => a.dry! - b.dry!)[0];
  if (!pull || (inner.lastSlip !== undefined && s.day - inner.lastSlip < 540)) return undefined;
  if (inner.lastWarn !== undefined && s.day - inner.lastWarn < 120) return undefined;
  const n = inner.warned[pull.id] ?? 0;
  if (n < 3) { inner.lastWarn = s.day; inner.warned[pull.id] = n + 1; return slipWarning(sim, pull.id, n + 1); }
  if (!rngOf(sim, 'loves:slip').chance(clamp(0.3 - p.attributes.impulseControl * 0.012, 0.05, 0.3))) return undefined;
  inner.lastSlip = s.day;
  inner.warned[pull.id] = 0;
  return slip(sim, pull.id);
}

function fallIll(sim: Sim, roll: number): void {
  const s = sim.state;
  const p = s.player;
  const age = playerAge(sim);
  const worn = Boolean(p.job) && p.stress >= 60;
  if (worn && roll < 0.45) { giveTrouble(sim, 'burnout'); return; }
  if (age >= 18 && roll > 1 - p.attributes.addictionVulnerability / 14) {
    // Something has to go in the gap.
    feedHabit(sim, roll > 0.9 ? 'pills' : 'drink', 34);
    return;
  }
  if (roll < 0.6 && !innerOf(sim).mind.anxiety) { giveTrouble(sim, 'anxiety'); return; }
  const rec = settleKin(sim).people[p.id];
  if (rec && !rec.ill.depression) { rec.ill.depression = { since: s.day }; feel(sim, { happiness: -8 }); note(sim, 'Grey', 'You sleep ten hours and wake up tired. Food is a texture. People ask if you are all right and you say yes, because it is shorter.', { weight: 3, kind: 'system' }); }
}

const missing = (sim: Sim): LoveId | undefined => {
  const l = lovesOf(sim.state, sim.state.player);
  const age = playerAge(sim);
  const h = alive(l, age).filter((x) => LOVES[x.id].time && age >= LOVES[x.id].time!.from).sort((a, b) => a.fed - b.fed)[0];
  return h?.id;
};
/** Something worth trying for somebody who does not know what they want: what suits them, without saying so. */
function guess(sim: Sim): LoveId {
  const inner = innerOf(sim);
  const age = playerAge(sim);
  return missing(sim) ?? rngOf(sim, 'loves:guess').pick(PASTIMES.filter((id) => age >= LOVES[id].time!.from && !inner.not.includes(id) && id !== 'gambling'));
}

function slideCard(sim: Sim, stage: 'flat' | 'low'): Card {
  const l = lovesOf(sim.state, sim.state.player);
  const dry = alive(l, playerAge(sim)).filter((h) => h.known && !LOVES[h.id].dark).sort((a, b) => a.fed - b.fed)[0];
  const why = dry ? LOVES[dry.id].dry : 'You could not say what is missing, only that something is.';
  const body = stage === 'flat'
    ? `Nothing is wrong. That is what you tell people, and it is true, and it does not help. The weeks go past like a bus that is not yours. ${why}`
    : `It has been a year of this now. You say no to things and are relieved when they stop asking. ${why}`;
  const id = guess(sim);
  const room = roomFor(sim, 'pastime', { id: `pastime:${id}` });
  const tooMuch = innerOf(sim).time.length >= AT_ONCE ? 'You have three of these already.' : room;
  const friend = living(sim).filter((n) => n.bond === 'friend' || n.relation === 'sibling' || n.bond === 'spouse' || n.bond === 'partner').sort((a, b) => b.relationship - a.relationship)[0];
  return deal(sim, `loves:${stage}`, stage === 'flat' ? 'Nothing in particular' : 'A long grey time', body, [
    pick(`time:${id}`, LOVES[id].time!.label, tooMuch ?? `Three hours a week. ${LOVES[id].time!.hint}`, tooMuch ? { disabled: true } : {}),
    ...(friend ? [pick('tell', `Tell ${friend.firstName}`, 'You will say it as a joke first.')] : []),
    ...(playerAge(sim) >= 16 ? [pick('less', 'Clear some room', 'Do less for a while. Some of it can wait, and some of it can go.')] : []),
    pick('on', 'Carry on', 'It might pass. Things do.'),
  ], friend ? { friend: friend.id } : {});
}

// ---------------------------------------------------------------------------------------------------------------------
// Other people want things too

const WANTS: Partial<Record<LoveId, string>> = {
  family: 'wants everybody round one table on Sunday, and has already bought the meat',
  friends: 'has got the old lot together for Friday',
  nature: 'wants to walk up a hill and wants you to come',
  animals: 'has found a dog that nobody is claiming',
  music: 'has made something, and would like you to look at it before anybody else does',
  cooking: 'has been in the kitchen since noon and has made enough for nine',
  building: 'has the engine on the kitchen floor and needs somebody to hold the torch',
  learning: 'has a spare ticket to a talk about something you have never heard of',
  sport: 'is a player short on Sunday morning',
  dancing: 'is going out, and is not asking so much as telling',
  travel: 'has found two cheap tickets to somewhere neither of you can pronounce',
  stories: 'wants to see the film again, with you this time',
  faith: 'asks if you would come along, just once, and sit at the back',
  shopping: 'needs a second opinion on a coat',
  winning: 'wants a rematch',
  home: 'is painting the back room and has a spare brush',
};

function chance(sim: Sim): Card | undefined {
  const s = sim.state;
  const age = playerAge(sim);
  if (age < 10) return undefined;
  const rng = rngOf(sim, 'loves:others');
  const close = living(sim).filter((n) => ageNow(sim, n) >= 8 && (n.relation || n.bond === 'friend' || n.bond === 'spouse' || n.bond === 'partner') && n.relationship >= 5);
  if (!close.length) return undefined;
  const n = rng.pick(close);
  const l = lovesOf(s, n);
  const theirs = alive(l, ageNow(sim, n)).filter((h) => !LOVES[h.id].dark);
  if (!theirs.length) return undefined;
  const h = rng.pick(theirs);
  const without = h.fed < THIN && ageNow(sim, n) >= 18 && age >= 18;
  // Somebody going without does something about it, and it lands on whoever is nearest.
  if (without && h.id === 'romance' && n.bond === 'spouse' && n.relationship < 45 && rng.chance(0.25)) {
    return deal(sim, 'loves:late', `${n.firstName} is late again`, `Third time this week. ${n.firstName} says work, and hangs up ${his(n)} coat very carefully. ${n.firstName} has always needed to be somebody’s favourite, and it has been a while since that was you.`, [
      pick('ask', 'Ask', 'Then you will know, and so will the neighbours.'),
      pick('try', 'Put the evening right', `Give ${him(n)} what ${he(n)} has been missing, if it is not too late.`),
      pick('nothing', 'Say nothing', 'Not knowing is a kind of peace.'),
    ], { them: n.id });
  }
  if (without && h.id === 'gambling' && rng.chance(0.35)) {
    return deal(sim, 'loves:borrow', `${n.firstName} needs a loan`, `Only until Friday. ${n.firstName} has a certainty, and has had several, and does not quite meet your eye.`, [
      pick('lend', 'Lend it', `${price(sim, 1)}. You will not see it again, and you know that.`, short(sim, 1) ? { disabled: true, hint: short(sim, 1)! } : {}),
      pick('talk', 'Say what you both know', 'There is a group on Wednesdays.'),
      pick('no', 'No'),
    ], { them: n.id });
  }
  if (!WANTS[h.id] || !rng.chance(0.035)) return undefined;
  return deal(sim, `loves:join:${h.id}` as 'loves:join', n.firstName, `${n.firstName} ${WANTS[h.id]}.${h.fed < THIN ? ` ${n.firstName} has not been ${n.sex === 'female' ? 'herself' : 'himself'} lately, and this is the first thing ${he(n)} has asked for.` : ''}`, [
    pick('go', 'Go', 'An evening. You might even like it.'),
    pick('later', 'Another time', 'There will be another time. Usually.'),
  ], { them: n.id });
}

function answer(sim: Sim, what: string, choice: string, card: Card): Told {
  const s = sim.state;
  const n = s.npcs[card.roles.them ?? card.roles.friend ?? ''];
  if (what === 'warn') return { text: warnAnswer(sim, choice, card) };
  if (what === 'flat' || what === 'low') {
    const inner = innerOf(sim);
    if (choice.startsWith('time:')) return { text: setTime(sim, choice.slice(5) as LoveId) };
    if (choice === 'tell' && n) {
      bond(sim, n.id, { liking: 6 });
      feel(sim, { happiness: 5, stress: -6 });
      inner.low = Math.max(0, inner.low - 5);
      return { text: `You say it as a joke. ${n.firstName} does not laugh. ${n.sex === 'female' ? 'She' : 'He'} puts the kettle on, and stays, and rings again on Thursday to ask the same question.` };
    }
    if (choice === 'less') {
      if (s.player.job && s.player.job.intensity === 'intense') s.player.job.intensity = 'standard'; else if (s.player.job) s.player.job.intensity = 'minimal';
      feel(sim, { stress: -10, happiness: 2 });
      return { text: 'You hand two things back and nobody dies. There is an evening in the week now with nothing in it, and it takes you a month to stop feeling guilty about that.' };
    }
    return { text: 'You carry on. You are good at carrying on. It is possible you are too good at it.' };
  }
  if (!n) return { text: '' };
  if (what === 'late') {
    if (choice === 'ask') { bond(sim, n.id, { liking: -14, grudge: 2 }); feel(sim, { stress: 12, happiness: -9 }); if (s.partner) s.partner.strain = clamp(s.partner.strain + 25, 0, 100); return { text: `${n.firstName} looks almost relieved. There is somebody, and there has been since the spring. You ask who, and then wish you had asked anything else.` }; }
    if (choice === 'try') { feed(lovesOf(s, n), 'romance', 40); bond(sim, n.id, { liking: 12 }); return { text: `You cook, badly, and ask ${him(n)} about ${his(n)} day and listen to the answer. ${n.firstName} looks at you as though you had come back from somewhere. The coat gets hung up at six for the rest of the month.` }; }
    feel(sim, { stress: 8, happiness: -4 });
    if (s.partner) s.partner.strain = clamp(s.partner.strain + 12, 0, 100);
    return { text: 'You say nothing, and notice everything.' };
  }
  if (what === 'borrow') {
    if (choice === 'lend') { charge(sim, 1); feed(lovesOf(s, n), 'gambling', 35); bond(sim, n.id, { liking: 4, favour: 3 }); return { text: `It loses at the last bend. ${n.firstName} tells you it was unlucky, and by Tuesday is telling other people it was yours.` }; }
    if (choice === 'talk') { bond(sim, n.id, { liking: -6 }); if (rngOf(sim, 'loves:group').chance(0.4)) { lose(lovesOf(s, n), 'gambling'); bond(sim, n.id, { liking: 16, favour: 4 }); return { text: `${n.firstName} calls you something. In the spring ${he(n)} tells you ${he(n)} has been going on Wednesdays since the week after.` }; } return { text: `${n.firstName} says ${he(n)} has no idea what you mean, and borrows it from somebody else.` }; }
    bond(sim, n.id, { liking: -5 });
    return { text: `“Fair enough,” says ${n.firstName}, in the voice of somebody who will remember it.` };
  }
  const id = card.eventId.split(':')[2] as LoveId;
  if (choice === 'go') {
    feed(lovesOf(s, n), id, 30);
    bond(sim, n.id, { liking: 7 });
    const mine = lovesOf(s, s.player).held.find((h) => h.id === id);
    if (mine) mine.fed = clamp(mine.fed + 22, 0, 100);
    innerOf(sim).tried[id] = (innerOf(sim).tried[id] ?? 0) + 2;
    feel(sim, { happiness: mine ? 7 : 3, stress: -4 });
    return { text: mine ? `${LOVES[id].found} ${n.firstName} is watching you, and says you should come again.` : `It is not really your thing. ${n.firstName} is so happy, though, that you find you do not mind at all.` };
  }
  bond(sim, n.id, { liking: n.relationship > 50 ? -2 : -4 });
  return { text: `${n.firstName} says of course, no trouble, another time.` };
}

function warnAnswer(sim: Sim, choice: string, card: Card): string {
  const id = card.eventId.split(':')[2] as LoveId;
  const s = sim.state;
  const inner = innerOf(sim);
  const mine = lovesOf(s, s.player).held.find((h) => h.id === id);
  if (choice === 'time') return setTime(sim, (card.eventId.split(':')[3] as LoveId) || id);
  if (choice === 'little') { if (mine) { mine.fed = clamp(mine.fed + 22, 0, 100); delete mine.dry; } inner.warned[id] = Math.max(0, (inner.warned[id] ?? 1) - 1); feel(sim, { happiness: 3, stress: 2 }); if (id === 'gambling') { feedHabit(sim, 'gamble', 6); charge(sim, 0.2); } if (id === 'dancing') feedHabit(sim, 'drink', 5); if (id === 'shopping') charge(sim, 0.4); return 'You let yourself have a little. It is astonishing how much better the week is afterwards, and how soon you are thinking about the next one.'; }
  if (choice === 'tell') { inner.warned[id] = 0; feel(sim, { stress: -8 }); return LOVES[id].dark ? 'You sit across from somebody whose job it is and say half of it. They do not write anything down for a while. They ask you to come back on Thursday, and you do, and nothing happens to anybody.' : 'You say it out loud to somebody, and it turns out to be a smaller thing out there than it was in your head.'; }
  feel(sim, { stress: 6 });
  return s.player.attributes.impulseControl >= 13 ? 'You sit on it. You are used to sitting on things. It goes quiet, more or less.' : 'You tell yourself no, in a firm voice. Something in you listens politely.';
}

// ---------------------------------------------------------------------------------------------------------------------
// The page

function setTime(sim: Sim, id: LoveId): string {
  const inner = innerOf(sim);
  if (inner.time.some((t) => t.id === id)) return 'You do already.';
  if (inner.time.length >= AT_ONCE) return 'Three is as many as anybody keeps up.';
  const full = roomFor(sim, 'pastime', { id: `pastime:${id}` });
  if (full) return full;
  inner.time.push({ id, since: sim.state.day });
  inner.low = Math.max(0, inner.low - 3);
  return `${LOVES[id].time!.label}. Three hours a week, and you have told people you are busy.`;
}

const state = (h: Love): string => (h.fed >= WELL ? LOVES[h.id].fed : h.fed >= THIN ? `You get some of it. ${h.id === 'romance' ? 'It could be warmer.' : 'You could do with more.'}` : LOVES[h.id].dry);

export const loves: Chapter = {
  id: 'loves',
  topic(sim) {
    const age = playerAge(sim);
    if (age < 8) return undefined;
    const p = sim.state.player;
    const inner = innerView(sim);
    const l = lovesView(sim.state, p);
    const mine = alive(l, age);
    const known = mine.filter((h) => h.known);
    const open = known.filter((h) => !LOVES[h.id].dark);
    const hint = known.find((h) => LOVES[h.id].dark);
    const lines: string[] = [];
    if (!open.length) lines.push(inner.not.length >= 3 ? 'You have tried a few things. They were all right. Everybody else seems to have something.' : 'You do not know yet. The only way to find out is to do things and notice.');
    if (hint) lines.push(state(hint));
    if (inner.low >= 13) lines.push('You have been low for a long time.'); else if (inner.low >= 6) lines.push('Things have been flat for a while now.');
    if (inner.not.length) lines.push(`Tried, and only all right: ${inner.not.map((id) => LOVES[id].label.toLowerCase()).join(', ')}.`);
    const deeds: Deed[] = [];
    for (const t of inner.time) deeds.push({ id: `loves:stop:${t.id}`, label: `Stop: ${LOVES[t.id].time!.label.toLowerCase()}`, hint: 'You get three hours a week back.' });
    const add = (id: LoveId, primary = false) => {
      const d = LOVES[id].time;
      if (!d || age < d.from || inner.time.some((t) => t.id === id) || deeds.some((x) => x.id === `loves:time:${id}`)) return;
      const why = inner.time.length >= AT_ONCE ? 'Three is as many as anybody keeps up.' : roomFor(sim, 'pastime', { id: `pastime:${id}` }) ?? (age >= 16 && d.cost > 0 ? short(sim, d.cost) : undefined);
      deeds.push({ id: `loves:time:${id}`, label: d.label, hint: `${d.hint}${age >= 16 && d.cost > 0 ? ` About ${price(sim, d.cost)} a month.` : ''}`, ...(why ? { reason: why } : {}), primary });
    };
    for (const h of [...open].sort((a, b) => a.fed - b.fed)) add(h.id, h.fed < THIN);
    for (const id of PASTIMES) if (!inner.not.includes(id)) add(id);
    return {
      id: 'loves', title: 'What makes you happy', meta: inner.time.length ? `${inner.time.length * 3} hours a week set aside` : undefined, lines,
      rows: open.map((h) => ({ who: LOVES[h.id].label, name: '', text: state(h) })), deeds,
    };
  },
  act(sim, what, arg) {
    if (what === 'stop') { innerOf(sim).time = innerOf(sim).time.filter((t) => t.id !== arg); return 'You stop going. The first week you are surprised by the evening.'; }
    return setTime(sim, arg as LoveId);
  },
  month, chance, answer,
};

