/**
 * The press (contracts/fame.ts PressState): a story breaks, peaks, costs something and fades, and sometimes comes back
 * years later. Every scandal starts from a story the fame layer already holds, so there is always a real thing under
 * it — which is also why denying it is a gamble. The price of fame arrives here as cards.
 */
import { pressMercy } from './statutes';
import { log, systemCard } from '../engine/events';
import { yearOfDay } from '../engine/calendar';
import { addMoney, ageOf, clamp, createNpc, birthDayForAge, fullName, isAlive, newId, playerAge, type Sim } from '../engine/sim';
import { neg } from '../engine/money';
import { inPrison } from '../paths/paths';
import type { ActionOutcome } from '../contracts/actions';
import type { PressState, Scandal } from '../contracts/fame';
import type { Card, LogEntry, Npc } from '../engine/state';
import { fameLayer, feedFame, isKnown, outletsNow, publicLife, sideRng, type FameTag, type PressOutlet } from './fameLayer';
import { cashText, dropCleanDeals, weeksPay } from './publicMoney';
import type { PublicStory, RumourAngle, RumourPlot } from './fameTypes';
import { resolvePhoneCaseCard } from './phoneCases';

export function press(sim: Sim): PressState {
  return (sim.state.press ??= { scandals: [], interviews: [] });
}

export const STAGE_WORDS: Record<Scandal['stage'], string> = {
  rumour: 'People are whispering', story: 'In the papers', pile_on: 'Everybody has an opinion', fallout: 'Costing you things', fading: 'Dying down', gone: 'Over',
};

const START: Partial<Record<FameTag, number>> = { scandal: 55, charged: 50, convicted: 72, notorious: 70, resurfaced: 45, deleted_post: 42, online_row: 34, caught_lying: 52 };
export const storyOf = (sim: Pick<Sim, 'state'>, scandal: Scandal): PublicStory | undefined => sim.state.publicLife?.stories.find((x) => x.about === scandal.aboutId);
export const liveScandals = (sim: Pick<Sim, 'state'>): Scandal[] => (sim.state.press?.scandals ?? []).filter((x) => x.stage !== 'gone');
/** A verdict or a charge is a public record: it cannot be denied and no lawyer can bury it. */
const onRecord = (sim: Pick<Sim, 'state'>, scandal: Scandal): boolean =>
  ['charged', 'convicted'].includes(storyOf(sim, scandal)?.tag ?? '') || /^(case:|log:.*:(case_charged|prison_escape|crime_evidence|syndicate_seized|fraud_settled))/.test(scandal.aboutId);
const publicist = (sim: Sim): boolean => (sim.state.player.paths.fame.publicistUntil ?? 0) > sim.state.day;

/** New bad news about a known adult becomes a scandal with a life of its own. */
function openScandals(sim: Sim): void {
  if (playerAge(sim) < 18) return;
  const p = press(sim);
  const since = publicLife(sim).last.press ?? sim.state.day - 31;
  for (const story of publicLife(sim).stories) {
    const strength = START[story.tag as FameTag];
    if (!strength || story.day < since || !story.coverage.length || story.scandalId || p.scandals.some((x) => x.aboutId === story.about)) continue;
    // One row at a time: a second bad headline feeds the first.
    const live = liveScandals(sim).find((x) => x.stage !== 'fading');
    if (live) { live.strength = clamp(live.strength + 12, 0, 100); story.scandalId = live.id; continue; }
    const id = `scandal_${p.scandals.length + 1}_${story.day}`;
    p.scandals.push({ id, startedDay: story.day, stage: strength < 45 ? 'rumour' : 'story', aboutId: story.about, outletIds: story.coverage.map((c) => c.outletId), strength });
    story.scandalId = id;
  }
  publicLife(sim).last.press = sim.state.day;
}

function stageFor(scandal: Scandal, peaked: boolean): Scandal['stage'] {
  if (scandal.strength <= 8) return 'gone';
  if (scandal.stage === 'pile_on') return 'fallout';
  if (scandal.stage === 'fallout' || scandal.stage === 'fading') return scandal.strength >= 78 && !peaked ? 'pile_on' : 'fading';
  if (scandal.strength >= 68) return 'pile_on';
  if (scandal.strength < 24) return 'fading';
  return scandal.strength >= 40 ? 'story' : scandal.stage;
}

function fallout(sim: Sim, scandal: Scandal): void {
  const s = sim.state;
  const lost = dropCleanDeals(sim, 'They did not want to be next to the story.');
  s.player.stress = clamp(s.player.stress + 6, 0, 100);
  const bits: string[] = [];
  if (lost.length) bits.push(`${lost.join(' and ')} ${lost.length === 1 ? 'ends its deal' : 'end their deals'} with you by email.`);
  const f = s.player.football;
  if (f && f.tier >= 2 && !f.stopped) { f.trust = clamp((f.trust ?? 50) - 8, 0, 100); bits.push(`The manager at ${f.club} says the story is a distraction, and means you are.`); }
  const boss = s.player.job ? Object.values(s.npcs).find((n) => n.isBoss && isAlive(n)) : undefined;
  if (boss) { boss.relationship = clamp(boss.relationship - 8, -100, 100); bits.push(`${boss.firstName} asks for a word, closes the door, and calls it “the coverage”.`); }
  bits.push('People you half know look at you for a second longer than they used to.');
  log(sim, { kind: 'event', title: 'The story costs you', text: bits.join(' '), significance: 3, eventId: 'fame_fallout', ...(boss ? { npcIds: [boss.id] } : {}) });
  scandal.outletIds = scandal.outletIds.slice(0, 6);
}

export function pressMonthly(sim: Sim): Card[] {
  if (!sim.state.publicLife) return [];
  const mercy = pressMercy(sim.state);
  if (mercy >= 100) {
    // The presses are in your building. Nothing about you runs, and what was running stops.
    for (const x of liveScandals(sim)) { x.strength = 0; x.stage = 'gone'; }
    publicLife(sim).last.press = sim.state.day;
    return [];
  }
  settleRumours(sim);
  openScandals(sim);
  const layer = fameLayer(sim);
  const life = publicLife(sim);
  for (const x of liveScandals(sim)) {
    const rng = sideRng(sim, `scandal:${x.id}:${sim.state.day}`);
    const answer = life.answers[x.id];
    const drift = rng.int(-16, 7) + Math.round(layer.heat / 14) - (publicist(sim) ? 8 : 0) - (answer === 'ride' ? 5 : 0) - (isKnown(sim) ? 0 : 15) - mercy;
    x.strength = clamp(x.strength + drift, 0, 100);
    const before = x.stage;
    const peaked = Boolean(life.last[`peak:${x.id}`]);
    x.stage = stageFor(x, peaked);
    if (x.stage === before) continue;
    if (x.stage === 'pile_on') {
      life.last[`peak:${x.id}`] = sim.state.day;
      const about = storyOf(sim, x);
      const more = feedFame(sim, { tag: 'scandal', title: about?.what ?? 'The story', about: `${x.id}:peak`, scale: 0.6, scandalId: x.id });
      for (const c of more?.coverage ?? []) if (!x.outletIds.includes(c.outletId)) x.outletIds.push(c.outletId);
    }
    if (x.stage === 'fallout') fallout(sim, x);
  }
  resurface(sim);
  const card = priceOfFame(sim);
  return card ? [card] : [];
}

const RUMOUR_ANGLE: Record<RumourAngle, string> = { money: 'money', work: 'work', private_life: 'private life' };

/** Pay for an unsupported story about a known adult. The rumour is recorded as an action, never as a verified fact. */
/** Why no story can be planted at the moment, before anybody is chosen (undefined = go ahead). */
export function rumourBlocker(sim: Sim): string | undefined {
  if (playerAge(sim) < 18) return 'The papers do not take this sort of tip from a child.';
  if (!isKnown(sim)) return 'Nobody is watching closely enough for a planted story to travel.';
  if (sim.state.day - (sim.state.publicLife?.last.rumour_plant ?? -9999) < 180) return 'Give the last story time to settle.';
  const cost = weeksPay(sim, 2);
  return sim.state.player.money.units < cost.units ? `The contact wants ${cashText(sim, cost)}. You have not got it.` : undefined;
}
/** People a story could be about: living adults you know, the ones you like least first. */
export const rumourTargets = (sim: Sim): Npc[] => Object.values(sim.state.npcs).filter((n) => isAlive(n) && ageOf(n, sim.state.day) >= 18 && n.tier === 'active').sort((a, b) => b.grudge - a.grudge || a.relationship - b.relationship).slice(0, 12);

export function plantRumour(sim: Sim, targetNpcId: string, angle: RumourAngle): ActionOutcome {
  if (playerAge(sim) < 18) return { ok: false, outcome: 'too_young', text: 'The papers do not take this sort of tip from a child.' };
  if (!isKnown(sim)) return { ok: false, outcome: 'unknown', text: 'Nobody is watching closely enough for a planted story to travel.' };
  const target = sim.state.npcs[targetNpcId];
  if (!target || !isAlive(target) || ageOf(target, sim.state.day) < 18 || target.id === sim.state.player.id) {
    return { ok: false, outcome: 'no_target', text: 'Choose a living adult you know.' };
  }
  const life = publicLife(sim);
  if (sim.state.day - (life.last.rumour_plant ?? -9999) < 180) return { ok: false, outcome: 'cooldown', text: 'Give the last story time to settle.' };
  const cost = weeksPay(sim, 2);
  if (sim.state.player.money.units < cost.units) return { ok: false, outcome: 'short', text: `The contact wants ${cashText(sim, cost)}. You have not got it.` };
  addMoney(sim, neg(cost));
  const plot: RumourPlot = { id: newId(sim, 'rumour'), targetNpcId, startedDay: sim.state.day, resolvesDay: sim.state.day + 30, angle, status: 'pending' };
  (life.rumourPlots ??= []).push(plot);
  life.last.rumour_plant = sim.state.day;
  return {
    ok: true, outcome: 'planted', text: `You pay for an unsupported story about ${target.firstName}’s ${RUMOUR_ANGLE[angle]}. It may run, fizzle or come back to you.`,
    inbox: { title: 'A story set in motion', text: `A contact has been paid to spread a rumour about ${target.firstName}. Nothing in the record proves it.`, tone: 'warning', importance: 2 },
    refs: { npcIds: [target.id] }, tags: ['fame', 'rumour'],
  };
}

function settleRumours(sim: Sim): void {
  const life = sim.state.publicLife;
  if (!life?.rumourPlots?.length) return;
  const reach = fameLayer(sim).reach;
  for (const plot of life.rumourPlots) {
    if (plot.status !== 'pending' || sim.state.day < plot.resolvesDay) continue;
    const target = sim.state.npcs[plot.targetNpcId];
    if (!target || !isAlive(target)) { plot.status = 'fizzled'; continue; }
    const rng = sideRng(sim, `planted-rumour:${plot.id}`);
    const printed = rng.chance(clamp(0.18 + reach.city * 0.003 + reach.national * 0.002, 0.18, 0.7));
    if (!printed) {
      plot.status = 'fizzled';
      log(sim, { kind: 'system', title: 'The story goes nowhere', text: `The tip about ${target.firstName} was not picked up. The money is gone all the same.`, significance: 1, eventId: 'press_rumour_fizzled', npcIds: [target.id] });
      continue;
    }
    const traced = rng.chance(clamp(0.14 + Math.max(0, target.grudge) / 100, 0.14, 0.42));
    plot.status = traced ? 'traced' : 'published';
    target.relationship = clamp(target.relationship - (traced ? 16 : 7), -100, 100);
    target.grudge = clamp(target.grudge + (traced ? 4 : 2), 0, 20);
    target.stress = clamp(target.stress + (traced ? 4 : 2), 0, 100);
    const title = traced ? `A rumour about ${target.firstName} is traced back to you` : `A rumour about ${target.firstName} reaches the papers`;
    const detail = traced
      ? `An unsupported story about ${RUMOUR_ANGLE[plot.angle]} was paid for and traced to you. ${fullName(target)} knows.`
      : `An unsupported story about ${RUMOUR_ANGLE[plot.angle]} was printed. Nothing in the record confirms it.`;
    const about = `rumour:${plot.id}`;
    feedFame(sim, { tag: traced ? 'caught_lying' : 'beef', title, detail, about, npcIds: [target.id] });
    log(sim, { kind: 'event', title, text: detail, significance: 2, eventId: traced ? 'press_rumour_traced' : 'press_rumour_published', npcIds: [target.id] });
  }
}

/** Something settled years ago is found again by somebody with a deadline. */
function resurface(sim: Sim): void {
  const s = sim.state;
  const life = publicLife(sim);
  if (playerAge(sim) < 18 || !isKnown(sim) || liveScandals(sim).length || s.day - (life.last.resurfaced ?? 0) < 1460) return;
  const old = life.stories.filter((x) => x.tone === 'bad' && x.scandalId && s.day - x.day >= 1095 && x.tag !== 'resurfaced');
  const posts = (s.social?.accounts ?? []).flatMap((a) => a.posts).filter((p) => !p.deleted && s.day - p.day >= 1095 && p.comments.some((c) => c.tone === 'heat') && !life.stories.some((x) => x.about === `old:${p.id}`));
  if (!old.length && !posts.length) return;
  const rng = sideRng(sim, `resurface:${s.day}`);
  if (!rng.chance(0.004 + fameLayer(sim).reach.national / 6000)) return;
  life.last.resurfaced = s.day;
  if (posts.length && (!old.length || rng.chance(0.5))) {
    const p = rng.pick(posts);
    feedFame(sim, { tag: 'resurfaced', title: `A post from ${yearOfDay(p.day)}: “${p.caption}”`, about: `old:${p.id}`, slots: { post: p.caption } });
  } else {
    const x = rng.pick(old);
    feedFame(sim, { tag: 'resurfaced', title: `${x.what} (${yearOfDay(x.day)})`, about: `old:${x.id}:${s.day}` });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Answering a story

export type ScandalAnswer = 'apologise' | 'deny' | 'lawyer' | 'ride';

export function answerBlocker(sim: Sim, scandal: Scandal, how: ScandalAnswer): string | undefined {
  const given = sim.state.publicLife?.answers[scandal.id];
  if (given) return `You already ${{ apologise: 'apologised', deny: 'denied it', lawyer: 'sent the lawyers', ride: 'decided to say nothing' }[given]}.`;
  if (how === 'deny' && onRecord(sim, scandal)) return 'It is on the public record. Nobody would believe you.';
  if (how === 'lawyer') {
    if (onRecord(sim, scandal)) return 'No lawyer can bury a court record.';
    if (sim.state.player.money.units < weeksPay(sim, 3).units) return `A media lawyer wants ${cashText(sim, weeksPay(sim, 3))}, and you haven’t got it.`;
  }
  return undefined;
}

export function answerScandal(sim: Sim, id: string, how: ScandalAnswer): ActionOutcome {
  const x = liveScandals(sim).find((y) => y.id === id);
  if (!x) return { ok: false, outcome: 'gone', text: 'That story is already over.' };
  const blocked = answerBlocker(sim, x, how);
  if (blocked) return { ok: false, outcome: 'blocked', text: blocked };
  const life = publicLife(sim);
  const sorries = Object.values(life.answers).filter((a) => a === 'apologise').length;
  life.answers[id] = how;
  const what = storyOf(sim, x)?.what ?? 'the story';
  switch (how) {
    case 'apologise': {
      const worth = sorries >= 2 ? 0.4 : 1;
      x.strength = clamp(x.strength - Math.round(26 * worth), 9, 100);
      feedFame(sim, { tag: 'apology', title: `An apology: ${what}`, about: `${x.id}:sorry`, scale: worth, scandalId: x.id });
      return { ok: true, outcome: 'apologised', text: worth < 1 ? 'You say sorry. It is the third time, and people have started to compare the wording.' : 'You say sorry, in your own words, without the word “if”. It takes some of the air out.' };
    }
    case 'deny': {
      if (sideRng(sim, `deny:${id}`).chance(0.35)) {
        x.strength = clamp(x.strength - 30, 9, 100);
        return { ok: true, outcome: 'denied', text: 'You deny it, flatly and once. Nobody can stand the other side of it up in time, and the story goes looking for somebody else.' };
      }
      x.strength = clamp(x.strength + 18, 0, 100);
      feedFame(sim, { tag: 'caught_lying', title: `A denial that did not hold: ${what}`, about: `${x.id}:lied`, scandalId: x.id });
      return { ok: true, outcome: 'caught', text: 'You deny it. It is true, and by Thursday somebody has proved it. Now there are two stories.' };
    }
    case 'lawyer': {
      addMoney(sim, neg(weeksPay(sim, 3)));
      x.strength = clamp(x.strength - 20, 9, 100);
      return { ok: true, outcome: 'lawyered', text: 'Letters go out on heavy paper. Two outlets take a paragraph down and one prints the letter.' };
    }
    default:
      return { ok: true, outcome: 'riding', text: 'You say nothing, to anyone, about any of it. It will go when it goes.' };
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Interviews

export type InterviewLine = 'open' | 'careful' | 'charm';
const INTERVIEW_GAP = 60;

export function interviewBlocker(sim: Sim): string | undefined {
  if (playerAge(sim) < 16) return 'No outlet will interview you alone before you are 16.';
  if (!isKnown(sim)) return 'Nobody has asked. Outlets interview people their readers have heard of.';
  const last = press(sim).interviews.at(-1);
  if (last && sim.state.day - last.day < INTERVIEW_GAP) return 'You have just done one. Give people a couple of months to miss you.';
  return undefined;
}

/** Who would want you, given how far your name goes: the local paper first, the big ones when the country knows you. */
export function interestedOutlets(sim: Sim): PressOutlet[] {
  const r = fameLayer(sim).reach;
  return outletsNow(sim).filter((o) => (o.kind === 'local_paper' ? r.city >= 12 : r.national * 200 >= o.reachBp * 0.35)).slice(0, 6);
}

export function giveInterview(sim: Sim, outletId: string, line: InterviewLine): ActionOutcome {
  const blocked = interviewBlocker(sim);
  if (blocked) return { ok: false, outcome: 'blocked', text: blocked };
  const outlet = interestedOutlets(sim).find((o) => o.id === outletId);
  if (!outlet) return { ok: false, outcome: 'not_interested', text: 'They are not interested this month.' };
  const s = sim.state;
  const a = s.player.attributes;
  const rng = sideRng(sim, `interview:${s.day}:${outletId}`);
  const live = liveScandals(sim)[0];
  const skill = ((a.charisma ?? 10) + (a.publicSpeaking ?? 10) - 20) / 40 + outlet.stance / 20_000 - fameLayer(sim).heat / 300 - s.player.stress / 400;
  const spread = line === 'open' ? 0.9 : line === 'charm' ? 0.6 : 0.3;
  const roll = skill + (rng.next() - 0.42) * spread * 2;
  const outcome = roll > 0.22 ? 'good' : roll < -0.22 ? 'bad' : 'neutral';
  press(sim).interviews.push({ day: s.day, outletId, outcome });
  const topic = live ? storyOf(sim, live)?.what : undefined;
  if (outcome !== 'neutral') feedFame(sim, { tag: outcome === 'good' ? 'interview_good' : 'interview_bad', title: `Interview with ${outlet.name}`, about: `interview:${s.day}`, scale: line === 'open' ? 1.3 : 1 });
  if (live) live.strength = clamp(live.strength + (outcome === 'good' ? -12 : outcome === 'bad' ? 12 : 0), 5, 100);
  const asked = topic ? ` They ask about it, of course: ${topic.replace(/\.$/, '')}.` : '';
  const text = outcome === 'good' ? `${outlet.name} came expecting a performance and got a person.${asked} It reads well. Your mother’s neighbours have cut it out.`
    : outcome === 'bad' ? `${outlet.name} asked one question more than you had prepared for.${asked} You can hear the pause even in print.`
      : `${outlet.name} runs it on a Tuesday.${asked} It says nothing false, and nothing anyone will repeat.`;
  log(sim, { kind: 'event', title: `Interview with ${outlet.name}`, text, significance: 2, eventId: 'fame_interview_given' });
  return { ok: true, outcome, text, inbox: { title: `${outlet.name} interview`, text, tone: outcome === 'good' ? 'good' : outcome === 'bad' ? 'bad' : 'neutral', importance: 2 } };
}

/** A year with somebody answering the phone. Uses the same publicist the lanes do, so there is only ever one. */
export function prBlocker(sim: Sim): string | undefined {
  if (publicist(sim)) return `You have one until ${yearOfDay(sim.state.player.paths.fame.publicistUntil!)}.`;
  if (!isKnown(sim)) return 'There is nothing to manage yet.';
  if (sim.state.player.money.units < weeksPay(sim, 4).units) return `A year costs ${cashText(sim, weeksPay(sim, 4))}. You haven’t got it.`;
  return undefined;
}
export function hirePr(sim: Sim): ActionOutcome {
  const blocked = prBlocker(sim);
  if (blocked) return { ok: false, outcome: 'blocked', text: blocked };
  const s = sim.state;
  addMoney(sim, neg(weeksPay(sim, 4)));
  s.player.paths.fame.publicistUntil = s.day + 365;
  const p = press(sim);
  const known = p.prNpcId ? s.npcs[p.prNpcId] : undefined;
  const rng = sideRng(sim, `pr:${s.day}`);
  const npc = known && isAlive(known) ? known : createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(29, 55)), context: 'work', occupation: 'publicist', relationship: 10 });
  p.prNpcId = npc.id;
  return { ok: true, outcome: 'hired', text: `${fullName(npc)} now answers the phone when the papers call, and says “no comment” beautifully.` };
}

// ---------------------------------------------------------------------------------------------------------------------
// The price of fame: cards, each built on somebody or something in the save

export const FAME_CARD_PREFIX = 'fame_card_';
const PAST: Record<string, string> = { divorced: 'your divorce', partner_divorce: 'your divorce', burnout: 'the year you fell apart', school_expelled: 'why you were expelled', police_caution: 'the police caution', home_repossessed: 'the house you lost', home_evicted: 'the eviction' };

function privatePast(sim: Sim): LogEntry | undefined {
  const used = new Set(publicLife(sim).stories.map((x) => x.about));
  return [...sim.state.log].reverse().find((e) => e.eventId && PAST[e.eventId] && e.age >= 16 && !used.has(`past:${e.day}:${e.eventId}`));
}

function priceOfFame(sim: Sim): Card | undefined {
  const s = sim.state;
  const life = publicLife(sim);
  const layer = fameLayer(sim);
  if (playerAge(sim) < 18 || !isKnown(sim) || inPrison(sim) || s.day - (life.last.card ?? 0) < 240) return undefined;
  const rng = sideRng(sim, `price:${s.day}`);
  if (!rng.chance(0.06 + layer.reach.national / 900)) return undefined;
  const people = Object.values(s.npcs).filter(isAlive);
  const options: (() => Card | undefined)[] = [];
  const card = (kind: string, title: string, body: string, choices: Card['choices'], roles: Record<string, string> = {}): Card =>
    systemCard(sim, `${FAME_CARD_PREFIX}${kind}`, { title, body, choices, roles, category: 'path', interrupt: 'people', significance: 2 });

  options.push(() => card('recognised', 'Aren’t you…?', `In the queue at the chemist in ${s.player.neighbourhood}, holding something you would rather nobody saw. The person in front has turned round, and so has the person in front of them.`, [
    { id: 'stop', label: 'Stop and talk', hint: 'Ten minutes, two photographs.' },
    { id: 'smile', label: 'Smile and pay', hint: 'Polite, quick, gone.' },
    { id: 'snap', label: 'Ask to be left alone', hint: 'Fair. It will be retold as rude.' },
  ]));
  const past = privatePast(sim);
  const seller = people.filter((n) => (n.grudge >= 4 || n.relationship <= -20 || n.bond === 'ex_partner') && (s.day - n.birthDay) / 365.25 >= 18).sort((a, b) => a.relationship - b.relationship)[0];
  if (past && seller) options.push(() => card('sold_story', `${seller.firstName} has been talking`, `A reporter rings to read you a paragraph. ${fullName(seller)} has sold them ${PAST[past.eventId!]}, in ${yearOfDay(past.day)}. The details are right. It runs on Sunday unless something better turns up.`, [
    { id: 'pay', label: 'Offer them more to drop it', ...(s.player.money.units < weeksPay(sim, 2).units ? { disabled: true, hint: `${cashText(sim, weeksPay(sim, 2))}, and you haven’t got it.` } : { hint: `Costs ${cashText(sim, weeksPay(sim, 2))}. Buys silence, for now.` }) },
    { id: 'ring', label: `Ring ${seller.firstName}`, hint: 'They picked up the phone once. They might again.' },
    { id: 'run', label: 'Let it run', hint: 'It happened. Everyone will know.' },
  ], { seller: seller.id, past: `${past.day}:${past.eventId}` }));
  const parent = people.find((n) => n.relation === 'mother') ?? people.find((n) => n.relation === 'father') ?? people.find((n) => n.bond === 'spouse' || n.bond === 'partner');
  if (parent) options.push(() => card('doorstep', `Reporters at ${parent.firstName}’s door`, `${parent.firstName} rings from the kitchen with the light off. There are two of them on the step, very polite, asking what you were like as a child. One has brought flowers.`, [
    { id: 'go', label: 'Go round', hint: 'Be there. Stand in the doorway.' },
    { id: 'advise', label: 'Tell them what to say', hint: 'Two sentences and a closed door.' },
    { id: 'leave', label: 'Say they’ll get bored', hint: 'They will. By Friday.' },
  ], { them: parent.id }));
  if (layer.reach.national >= 25) options.push(() => card('letters', 'The same handwriting', 'Eleven letters since spring, no return address. Nothing in them is a threat. They know what time you put the bins out.', [
    { id: 'police', label: 'Take them to the police', hint: 'A statement, a file number, some advice about locks.' },
    { id: 'locks', label: 'Change the locks and the routine', hint: `Costs ${cashText(sim, weeksPay(sim, 0.5))}.` },
    { id: 'ignore', label: 'Put them in a drawer', hint: 'You will still listen for the letterbox.' },
  ]));
  const made = rng.pick(options)();
  if (made) life.last.card = s.day;
  return made;
}

export function resolveFameCard(sim: Sim, card: Card, choiceId: string): string {
  if (card.eventId.startsWith(`${FAME_CARD_PREFIX}phone_case_`)) return resolvePhoneCaseCard(sim, card, choiceId);
  const s = sim.state;
  const p = s.player;
  const layer = fameLayer(sim);
  const stress = (n: number) => { p.stress = clamp(p.stress + n, 0, 100); };
  const love = (n: number) => { layer.love = clamp(layer.love + n, -100, 100); layer.opinion.street = clamp(layer.opinion.street + n, -100, 100); };
  const near = (npc: Npc | undefined, n: number) => { if (npc) npc.relationship = clamp(npc.relationship + n, -100, 100); };
  const rng = sideRng(sim, `card:${card.id}`);
  switch (card.eventId.slice(FAME_CARD_PREFIX.length)) {
    case 'recognised':
      if (choiceId === 'stop') { love(3); stress(1); return 'You sign a prescription bag and a plaster cast. The woman behind the counter says your mother must be proud, and rings the thing through without a word.'; }
      if (choiceId === 'snap') { love(-3); stress(-1); layer.heat = clamp(layer.heat + 3, 0, 100); return 'They leave you alone. By evening the street has two versions of it, and you are taller and worse in both.'; }
      love(1);
      return 'A smile, the right change, the door. It costs nothing and you are home by six.';
    case 'doorstep': {
      const them = s.npcs[card.roles.them ?? ''];
      const name = them?.firstName ?? 'They';
      if (choiceId === 'go') { near(them, 6); stress(2); return `You stand on the step in your slippers until they go. ${name} makes you eggs and does not mention it.`; }
      if (choiceId === 'advise') { near(them, 1); return `${name} says both sentences perfectly, and then a third one of ${them?.pronouns === 'she' ? 'her' : them?.pronouns === 'he' ? 'his' : 'their'} own, which is the one they print.`; }
      near(them, -5);
      return `They do get bored. ${name} remembers which day you said that.`;
    }
    case 'letters':
      if (choiceId === 'police') { stress(-2); return 'A tired sergeant writes it all down and does not laugh. The letters stop in autumn. Nobody ever tells you why.'; }
      if (choiceId === 'locks') { addMoney(sim, neg(weeksPay(sim, 0.5))); stress(1); return 'New locks, a different way home. You notice you have started sitting facing doors.'; }
      stress(4);
      return 'The drawer gets full. You move them to a box, which is worse.';
    case 'sold_story': {
      const seller = s.npcs[card.roles.seller ?? ''];
      const [day, id] = (card.roles.past ?? '').split(':');
      const past = s.log.find((e) => String(e.day) === day && e.eventId === id);
      const name = seller?.firstName ?? 'They';
      const run = () => {
        if (past) feedFame(sim, { tag: 'scandal', title: `${past.title} (${yearOfDay(past.day)})`, detail: past.text, about: `past:${past.day}:${past.eventId}`, scale: 0.7, ...(seller ? { npcIds: [seller.id] } : {}) });
      };
      if (choiceId === 'pay') { addMoney(sim, neg(weeksPay(sim, 2))); stress(2); if (seller) seller.grudge = clamp(seller.grudge + 1, 0, 20); return `The paragraph is not printed. ${name} says thank you, which is the part you keep thinking about.`; }
      if (choiceId === 'ring') {
        if (rng.chance(0.35 + ((p.attributes.charisma ?? 10) - 10) / 40)) { near(seller, 12); if (seller) seller.grudge = clamp(seller.grudge - 3, 0, 20); return `It is a long call. At the end ${name} rings the paper and says they misremembered. Neither of you says what it is worth.`; }
        run();
        return `${name} lets it ring out. The story runs on Sunday with a photograph you had forgotten existed.`;
      }
      run();
      love(1);
      return 'It runs. The details are right. You go to the shop on Monday as if you had not read it.';
    }
    default:
      return '';
  }
}
