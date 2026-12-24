/**
 * What people are saying: about you, and about each other. The talk itself travels in npc/gossip.ts; this is where it
 * starts, what it does when it arrives, and what can be done about it. The page shows only what you have been told.
 */
import { ILL_WORD, learnFromTalk } from './kinWords';
import { unsaidIll, unsaidOwn } from '../../npc/heredity';
import { yearsBetween } from '../../engine/calendar';
import { MONTH, pace, tooSoon } from '../../engine/pace';
import { ageOf, clamp, fullName, isAlive, newId, personSeed, playerAge, type Sim } from '../../engine/sim';
import { createRng } from '../../engine/rng';
import { YOU, circle, freshGossip, knows, spread, tell, tie, tongueOf, trail, type GossipState, type Heard, type Story, type StoryKind } from '../../npc/gossip';
import type { Card, Npc } from '../../engine/state';
import { inPrison, paths } from '../../paths/paths';
import { workBoss } from '../career';
import { affairOut, partnerView } from '../partner';
import { fraudCaught, openClaim, suedCard } from './claims';
import { bond, cap, deal, feel, he, him, his, knack, lastOf, note, ordOf, ordView, pick, price, rngOf, yearly, type Chapter, type Deed, type Topic } from './kit';
import { MINE, clue } from './secrets';

const gossipOf = (sim: Sim): GossipState => (ordOf(sim).gossip ??= freshGossip());
const gossipView = (sim: Sim): GossipState => ordView(sim.state).gossip ?? freshGossip();
const npc = (sim: Sim, id: string | undefined): Npc | undefined => (id && id !== YOU ? sim.state.npcs[id] : undefined);

interface Who { S: string; is: string; has: string; was: string; other: string; self: string }
interface KindDef {
  /** 1 a smile, 2 a raised eyebrow, 3 a life changed. */
  grade: 1 | 2 | 3;
  /** How a person who believes it thinks of you afterwards. */
  liking: number;
  from: number;
  to?: number;
  say: readonly [(w: Who) => string, (w: Who) => string, (w: Who) => string];
}
const KINDS: Record<Exclude<StoryKind, 'yours' | 'trap' | 'family'>, KindDef> = {
  affair: { grade: 3, liking: -9, from: 20, say: [(w) => `${w.S} ${w.is} seeing ${w.other} on the quiet.`, (w) => `${w.S} ${w.is} leaving home for ${w.other}.`, (w) => `${w.S} ${w.has} a second flat with ${w.other} in it, and two sets of curtains.`] },
  police: { grade: 3, liking: -11, from: 16, say: [(w) => `${w.S} ${w.has} been in trouble with the police.`, (w) => `${w.S} ${w.was} inside, and it was not called that.`, (w) => `${w.S} put somebody in hospital, and it was kept quiet.`] },
  theft: { grade: 3, liking: -10, from: 18, say: [(w) => `${w.S} ${w.has} been helping ${w.self} to money at work.`, (w) => `${w.S} ${w.has} bought a car with money from work.`, (w) => `${w.S} ${w.has} a bank account in Switzerland, in the name of a dog.`] },
  sacked: { grade: 2, liking: -3, from: 16, say: [(w) => `${w.S} ${w.has} lost a job, and ${w.is} not saying so.`, (w) => `${w.S} ${w.was} walked out by security.`, (w) => `${w.S} ${w.was} found with the petty cash in a lunchbox.`] },
  debts: { grade: 2, liking: -4, from: 18, say: [(w) => `${w.S} ${w.is} in money trouble.`, (w) => `${w.S} ${w.has} had the bailiffs in.`, (w) => `${w.S} ${w.is} selling the furniture, at night, to a man with a van.`] },
  money: { grade: 1, liking: -2, from: 18, say: [(w) => `${w.S} ${w.has} come into some money.`, (w) => `${w.S} ${w.has} come into a fortune, and ${w.is} being odd about it.`, (w) => `${w.S} could buy the street, and ${w.has} not bought anybody a drink.`] },
  cult: { grade: 2, liking: -6, from: 18, say: [(w) => `${w.S} ${w.has} joined some people in matching clothes.`, (w) => `${w.S} ${w.has} given them the house.`, (w) => `${w.S} ${w.has} been promised a seat on the spaceship.`] },
  drink: { grade: 2, liking: -5, from: 20, say: [(w) => `${w.S} ${w.is} drinking more than is good for anybody.`, (w) => `${w.S} ${w.was} found asleep at the bus stop.`, (w) => `${w.S} ${w.is} barred from three pubs, and one of them is a hotel.`] },
  ill: { grade: 2, liking: 3, from: 30, say: [(w) => `${w.S} ${w.is} not well.`, (w) => `${w.S} ${w.has} had bad news at the hospital.`, (w) => `${w.S} ${w.has} been given until Christmas.`] },
  fancies: { grade: 1, liking: 1, from: 11, to: 17, say: [(w) => `${w.S} ${w.has} a soft spot for ${w.other}.`, (w) => `${w.S} wrote ${w.other} a letter, and somebody found it.`, (w) => `${w.S} carved ${w.other}’s name into a desk, and the head has the desk.`] },
  copied: { grade: 1, liking: -2, from: 10, to: 17, say: [(w) => `${w.S} copied the homework.`, (w) => `${w.S} had the answers written up one arm.`, (w) => `${w.S} paid an older boy to sit the exam, in a wig.`] },
};
const PLACES = ['Portugal', 'Canada', 'a lighthouse', 'Norway', 'a farm in Wales', 'New Zealand', 'a narrowboat', 'Malta'];

const SELF = (n: Npc): string => (n.sex === 'female' ? 'herself' : 'himself');
function who(sim: Sim, st: Story, named = false): Who {
  const s = sim.state.player;
  const about = npc(sim, st.aboutId);
  const other = npc(sim, st.otherId);
  const same = about && other && about.firstName === other.firstName;
  const otherName = st.otherId === YOU ? 'you' : other ? (same ? fullName(other) : other.firstName) : 'somebody';
  return about ? { S: about.firstName, is: 'is', has: 'has', was: 'was', other: otherName, self: SELF(about) } : named ? { S: s.firstName, is: 'is', has: 'has', was: 'was', other: otherName, self: s.sex === 'female' ? 'herself' : 'himself' } : { S: 'You', is: 'are', has: 'have', was: 'were', other: otherName, self: 'yourself' };
}
/** A story as somebody tells it: to your face, or by name when it is said to others. */
export function wording(sim: Sim, st: Story, v: number, named = false): string {
  if (st.kind === 'trap') return `You are moving to ${st.places?.[v] ?? PLACES[0]}.`;
  if (st.kind === 'family') { const n = npc(sim, st.aboutId)?.firstName ?? 'the family'; return [`There is something about ${n} that nobody will say.`, `There is something about ${n}, and there was another family in it.`, `There is something about ${n}, involving the police, a boat and a priest.`][v]!; }
  if (st.kind === 'yours') { const mine = ordView(sim.state).secrets.find((x) => x.id === st.secretId); return v === 0 && mine ? MINE[mine.kind] ?? 'There is something you do not say.' : v === 1 ? 'You are not who you say you are.' : 'You are wanted in two countries.'; }
  return KINDS[st.kind].say[v]!(who(sim, st, named));
}
const gradeOf = (st: Story): number => (st.kind === 'trap' ? 1 : st.kind === 'family' ? 2 : st.kind === 'yours' ? 3 : KINDS[st.kind].grade);
const heading = (sim: Sim, st: Story): string => (st.aboutId === YOU ? 'About you' : `About ${npc(sim, st.aboutId) ? fullName(npc(sim, st.aboutId)!) : 'somebody'}`);
const alive = (sim: Sim, st: Story): boolean => st.aboutId === YOU || Boolean(npc(sim, st.aboutId) && isAlive(npc(sim, st.aboutId)!));
/** Stories you have been told, newest first. */
const mineToSee = (sim: Sim): Story[] => gossipView(sim).stories.filter((st) => st.kind !== 'trap' && knows(st, YOU) && alive(sim, st)).sort((a, b) => knows(b, YOU)!.day - knows(a, YOU)!.day || a.id.localeCompare(b.id));

export interface NewStory { kind: StoryKind; aboutId: string; otherId?: string; truth: boolean; first: (string | undefined)[]; secretId?: string; heat?: number; places?: string[]; key?: string }
/** Start a story with the people who have it first hand. */
export function startStory(sim: Sim, o: NewStory): Story | undefined {
  const g = gossipOf(sim);
  if (o.key) { if (g.seeded.includes(o.key)) return undefined; g.seeded.push(o.key); }
  const first = [...new Set(o.first.filter((x): x is string => Boolean(x)))].filter((id) => id === YOU || (npc(sim, id) && isAlive(npc(sim, id)!)));
  if (!first.length) return undefined;
  const st: Story = { id: newId(sim, 'story'), kind: o.kind, aboutId: o.aboutId, ...(o.otherId ? { otherId: o.otherId } : {}), day: sim.state.day, truth: o.truth, heat: o.heat ?? 1, heard: first.map((id) => ({ id, day: sim.state.day, v: 0, believes: true })), ...(o.secretId ? { secretId: o.secretId } : {}), ...(o.places ? { places: o.places } : {}) };
  g.stories.push(st);
  return st;
}

const peopleBy = (sim: Sim, ...rings: string[]): Npc[] => [...circle(sim)].filter(([, r]) => !rings.length || rings.some((x) => r.has(x as never))).map(([id]) => sim.state.npcs[id]!);
const adults = (sim: Sim, list: Npc[]): Npc[] => list.filter((n) => ageOf(n, sim.state.day) >= 18);

/** What is really going on in your life that somebody could have noticed. */
function notice(sim: Sim): void {
  const s = sim.state;
  const o = ordOf(sim);
  const g = gossipOf(sim);
  const rng = rngOf(sim, 'talk:notice');
  const seen = (rings: string[]): Npc | undefined => { const list = adults(sim, peopleBy(sim, ...rings)); return list.length ? rng.pick(list) : undefined; };
  const about = (kind: StoryKind, key: string, rings: string[], extra: Partial<NewStory> = {}): void => {
    if (g.seeded.includes(key)) return;
    const n = seen(rings);
    if (n) startStory(sim, { kind, aboutId: YOU, truth: true, first: [n.id], key, ...extra });
  };
  const affair = partnerView(sim)?.affair;
  if (affair && s.day - affair.since >= 45 && rng.chance(0.09)) {
    const home = peopleBy(sim, 'home')[0]?.id;
    const n = rng.pick([undefined, ...adults(sim, peopleBy(sim)).filter((x) => x.id !== home && x.id !== affair.npcId)]);
    if (n) about('affair', `affair:${affair.npcId}:${affair.since}`, [], { otherId: affair.npcId, first: [n.id] });
  }
  const convicted = paths(sim).crime.convictions ?? 0;
  if (convicted > 0) about('police', `convicted:${convicted}`, ['street', 'family', 'work']);
  if (o.bankruptcy && s.day < o.bankruptcy.clear) about('debts', `bankrupt:${o.bankruptcy.day}`, ['street', 'family']);
  if (o.shark && o.shark.missed > 0) about('debts', `shark:${o.shark.since}`, ['street', 'work', 'friends']);
  if (o.windfall !== undefined) about('money', `windfall:${o.windfall}`, ['family', 'work', 'street']);
  if (o.cult && !o.cult.left && s.day - o.cult.since > 120) about('cult', `cult:${o.cult.since}`, ['family', 'friends', 'work']);
  const quiet = unsaidOwn(s);
  if (quiet) about('ill', `ill:you:${quiet}`, ['home', 'family', 'work']);
  const lost = lastOf(o.claims, (c) => c.kind === 'sacking');
  if (lost) about('sacked', `sacked:${lost.id}`, ['street', 'friends', 'family']);
  // The old ones know what the family does not say, and one of them is getting careless.
  const silent = o.secrets.find((x) => !x.mine && !x.known && x.clues < 3 && x.holderId && npc(sim, x.holderId));
  if (silent && playerAge(sim) >= 15 && !g.seeded.includes(`secret:${silent.id}`) && rng.chance(0.02)) {
    const aunt = peopleBy(sim, 'family').filter((n) => n.id !== silent.holderId && ageOf(n, s.day) >= 45);
    if (aunt.length) startStory(sim, { kind: 'family', aboutId: silent.holderId!, truth: true, first: [rng.pick(aunt).id], secretId: silent.id, key: `secret:${silent.id}`, heat: 0.7 });
  }
}

/** Other people have lives too. Real troubles come first; the rest is made up by somebody, or is not. */
function othersTalk(sim: Sim): void {
  const s = sim.state;
  const g = gossipOf(sim);
  const rng = rngOf(sim, 'talk:others');
  if (g.stories.filter((st) => st.aboutId !== YOU && st.heat > 0.2).length >= 3 || !yearly(rng, 0.9)) return;
  const age = playerAge(sim);
  const rings = circle(sim);
  const all = [...rings.keys()].map((id) => s.npcs[id]!);
  const child = age < 17;
  // Nobody tells a child what the grown-ups say, and no grown-up story is about a child.
  const subjects = all.filter((n) => { const a = ageOf(n, s.day); return child ? Math.abs(a - age) <= 3 && a >= 10 && a <= 17 && !n.relation : a >= 18 && n.bond !== 'spouse' && n.bond !== 'partner'; });
  if (!subjects.length) return;
  const about = rng.pick(subjects);
  const near = all.filter((n) => n.id !== about.id && tie(sim, rings, n.id, about.id) >= 0.25);
  if (!near.length) return;
  const start = (kind: StoryKind, truth: boolean, key: string, otherId?: string): void => { startStory(sim, { kind, aboutId: about.id, truth, first: [rng.pick(near).id === otherId ? near.find((n) => n.id !== otherId)?.id : rng.pick(near.filter((n) => n.id !== otherId).length ? near.filter((n) => n.id !== otherId) : near).id], key, ...(otherId ? { otherId } : {}) }); };
  const a = ageOf(about, s.day);
  if (child) {
    const peers = subjects.filter((n) => n.id !== about.id && Math.abs(ageOf(n, s.day) - a) <= 2);
    if (a >= 11 && peers.length && rng.chance(0.5)) start('fancies', rng.chance(0.6), `fancies:${about.id}:${Math.floor(s.day / 365)}`, rng.pick(peers).id);
    else start('copied', rng.chance(0.5), `copied:${about.id}:${Math.floor(s.day / 365)}`);
    return;
  }
  const record = (s.justiceLedger ?? []).some((c) => c.perpetratorIds.includes(about.id) && ['convicted', 'paroled'].includes(c.status));
  if (record && !g.seeded.includes(`record:${about.id}`)) return start('police', true, `record:${about.id}`);
  // Somebody ill in the family who has not said so is the likeliest story of all, and it is true.
  if (a >= 30 && (about.health < 40 || unsaidIll(s, about.id))) return start('ill', true, `ill:${about.id}:${Math.floor(s.day / 1000)}`);
  const single = all.filter((n) => n.id !== about.id && !n.relation && !about.relation && n.sex !== about.sex && n.bond !== 'spouse' && n.bond !== 'partner' && ageOf(n, s.day) >= 21 && a >= 21 && Math.abs(ageOf(n, s.day) - a) <= 18);
  const kinds: StoryKind[] = ['debts', 'sacked', 'money', ...(a >= 20 ? ['drink' as const] : []), ...(about.isBoss || about.context === 'work' ? ['theft' as const] : []), ...(single.length ? ['affair' as const, 'affair' as const] : [])];
  const kind = rng.pick(kinds);
  start(kind, rng.chance(0.55), `${kind}:${about.id}`, kind === 'affair' ? rng.pick(single).id : undefined);
}

/** Somebody who does not like you has a story, and it does not have to be true. */
function enemiesTalk(sim: Sim): void {
  const g = gossipOf(sim);
  if (playerAge(sim) < 18 || g.stories.some((st) => st.aboutId === YOU && !st.truth && st.heat > 0.1)) return;
  const rng = rngOf(sim, 'talk:enemy');
  const rings = circle(sim);
  const foe = Object.values(sim.state.npcs).filter((n) => isAlive(n) && !n.relation && ageOf(n, sim.state.day) >= 18 && (n.nemesis || n.relationship <= -35 || n.grudge >= 12) && [...rings.keys()].some((id) => id !== n.id && tie(sim, rings, n.id, id) > 0));
  if (!foe.length || !yearly(rng, 0.25)) return;
  const by = rng.pick(foe);
  startStory(sim, { kind: rng.pick<StoryKind>(sim.state.player.job ? ['theft', 'theft', 'drink', 'police'] : ['drink', 'police', 'debts']), aboutId: YOU, truth: false, first: [by.id], key: `lie:${by.id}` });
}

/** What hearing it does. */
function arrives(sim: Sim, st: Story, h: Heard): void {
  const s = sim.state;
  const n = npc(sim, h.id);
  if (!n) return;
  const rng = rngOf(sim, `talk:arrives:${st.id}:${personSeed(n)}`);
  if (st.aboutId !== YOU || !h.believes) return;
  if (st.kind === 'trap') return;
  if (st.kind === 'affair' && (n.bond === 'spouse' || n.bond === 'partner')) {
    if (partnerView(sim)?.affair?.npcId === st.otherId) { affairOut(sim, h.from && h.from !== YOU ? h.from : undefined); st.heat = Math.min(st.heat, 0.4); }
    return;
  }
  const secret = st.kind === 'yours' ? ordOf(sim).secrets.find((x) => x.id === st.secretId) : undefined;
  if (secret?.kind === 'adopted' && secret.otherId === n.id && !secret.told) {
    secret.told = true;
    const row = ordOf(sim).adopted.find((x) => x.npcId === n.id);
    if (row) row.told = true;
    bond(sim, n.id, { liking: -35, grudge: 6 });
    note(sim, `${n.firstName} has been told`, `Not by you. ${h.from && npc(sim, h.from) ? `${npc(sim, h.from)!.firstName} let it out` : 'Somebody let it out'}, over washing-up, as if everybody knew. ${n.firstName} asks you one question, and it is “How long?”`, { weight: 5, people: [n.id] });
    return;
  }
  const base = st.kind === 'yours' ? -5 : st.kind === 'family' ? 0 : KINDS[st.kind].liking;
  const moved = Math.round(base * (1 + h.v * 0.45) * (n.relation ? 0.5 : 1) * (n.relationship >= 60 ? 0.4 : 1));
  if (moved) { bond(sim, n.id, { liking: moved }); h.moved = moved; }
  if (n.isBoss && s.player.job && workBoss(sim)?.id === n.id && moved < -2) s.player.job.performance = clamp(s.player.job.performance + moved / 120, 0, 1);
  const crime = paths(sim).crime;
  if (crime.active && st.kind === 'police' && n.relationship < -20 && rng.chance(0.4)) crime.heat = clamp(crime.heat + 8, 0, 100);
  if (st.kind === 'yours' && secret?.kind === 'faked_claim' && n.relationship < 0 && rng.chance(0.25)) {
    const claim = ordOf(sim).claims.find((c) => c.kind === 'faked');
    if (claim) fraudCaught(sim, claim);
  }
}

/** News to you: a story you have not heard, or one of your own that has got out. */
const news = (st: Story): boolean => { const h = knows(st, YOU); return !h || (st.aboutId === YOU && !h.from && !st.backFrom && st.heard.some((x) => x.from && x.from !== YOU)); };
function reachesYou(sim: Sim, st: Story, n: Npc): Heard | undefined {
  const own = knows(st, YOU);
  if (!own) return tell(sim, st, n.id, YOU, rngOf(sim, `talk:reach:${st.id}`));
  st.backFrom = n.id;
  own.v = knows(st, n.id)?.v ?? own.v;
  return own;
}

const WAYS = ['over the washing-up', 'in the car, with the engine running', 'after looking behind both of you', 'as if it were nothing', 'in the queue at the post office', 'having promised somebody not to'];
/** They tell you something. Returns how it is put, for wherever it was said. */
function letSlip(sim: Sim, st: Story, n: Npc): string {
  const rng = rngOf(sim, `talk:slip:${st.id}`);
  const h = reachesYou(sim, st, n);
  if (!h) return '';
  if (st.kind === 'family') {
    const secret = ordOf(sim).secrets.find((x) => x.id === st.secretId);
    if (secret && !secret.known && secret.clues < 3) { st.heat = 0.1; return `${n.firstName} says, ${rng.pick(WAYS)}, “${wording(sim, st, h.v)}” Then ${he(n)} changes the subject, badly. That evening you go looking. ${clue(sim, secret)}`; }
  }
  const said = wording(sim, st, h.v);
  return `${n.firstName} says, ${rng.pick(WAYS)}: “${st.aboutId === YOU ? `People are saying ${said.replace(/^You /, 'you ')}` : said}”`;
}

/** An afternoon together, and what comes out of it. */
export function overheard(sim: Sim, npcId: string): string {
  const n = npc(sim, npcId);
  if (!n || !isAlive(n) || playerAge(sim) < 10) return '';
  const rng = rngOf(sim, `talk:visit:${personSeed(n)}`);
  const has = gossipOf(sim).stories.filter((st) => st.kind !== 'trap' && st.heat > 0.08 && knows(st, n.id) && news(st) && st.otherId !== n.id && alive(sim, st));
  const st = has.find((x) => x.aboutId === YOU) ?? has[0];
  if (!st || !rng.chance(clamp(0.3 + tongueOf(sim, n) * 0.4 + n.relationship / 250, 0.1, 0.95))) return '';
  return letSlip(sim, st, n);
}

/** How a person takes being told that you have been talking about them. */
function blowback(sim: Sim, st: Story): Card | undefined {
  const about = npc(sim, st.aboutId);
  const mine = st.heard.filter((h) => h.from === YOU && h.id !== YOU);
  if (!about || !isAlive(about) || !mine.length || pace(sim, `talk_blow:${st.id}`, 100000)) return undefined;
  const teller = npc(sim, mine[0]!.id);
  if (!teller) return undefined;
  const began = !knows(st, YOU)?.from;
  return deal(sim, 'talk:blowback', `${about.firstName} has traced it to you`, `“${wording(sim, st, knows(st, YOU)?.v ?? 0)}” ${about.firstName} says it back to you word for word, which is worse. ${teller.firstName} said where ${he(teller)} got it.`, [
    pick(`sorry_${st.id}`, 'Say you are sorry', 'Without the word “but”.'),
    pick(`deny_${st.id}`, 'Say it was not you', `${teller.firstName} will be asked.`),
    pick(`stand_${st.id}`, st.truth && !began ? 'Say it is true, though' : 'Say everybody was saying it'),
  ], { about: about.id, teller: teller.id });
}

const story = (sim: Sim, id: string): Story | undefined => gossipOf(sim).stories.find((st) => st.id === id);
/** Who tells you things: the closest first. */
const confidants = (sim: Sim, st?: Story): Npc[] => {
  const g = gossipView(sim);
  return peopleBy(sim).filter((n) => n.relationship >= 20 && ageOf(n, sim.state.day) >= (playerAge(sim) >= 18 ? 16 : 9) && n.bond !== 'spouse' && n.bond !== 'partner' && !g.talkers.includes(n.id) && (!st || (n.id !== st.aboutId && n.id !== st.otherId && !st.heard.some((h) => h.id === n.id && (h.from === YOU || st.traced?.includes(n.id)))))).sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id));
};
const startedBy = (st: Story): string | undefined => { const last = st.traced?.at(-1); return last && !knows(st, last)?.from ? last : undefined; };
/** Things you have never said to anybody. */
function unsaid(sim: Sim): { key: string; label: string; make: (first: string) => Story | undefined }[] {
  const o = ordView(sim.state);
  const g = gossipView(sim);
  const affair = partnerView(sim)?.affair;
  const key = affair ? `affair:${affair.npcId}:${affair.since}` : '';
  return [
    ...(affair && !g.seeded.includes(key) ? [{ key: 'affair', label: `${npc(sim, affair.npcId)?.firstName ?? 'the other one'}`, make: (first: string) => startStory(sim, { kind: 'affair', aboutId: YOU, otherId: affair.npcId, truth: true, first: [YOU], key }) && passTo(sim, gossipOf(sim).stories.at(-1)!, first) }] : []),
    ...o.secrets.filter((x) => x.mine && !x.told && !g.seeded.includes(`mine:${x.id}`)).map((x) => ({ key: x.id, label: { adopted: 'the adoption', cult: 'the people in matching clothes', bankrupt: 'the bankruptcy', faked_claim: 'your bad back', new_name: 'your old name', illness: 'the letter from the clinic' }[x.kind as string] ?? 'the past', make: (first: string) => startStory(sim, { kind: 'yours', aboutId: YOU, truth: true, first: [YOU], secretId: x.id, key: `mine:${x.id}` }) && passTo(sim, gossipOf(sim).stories.at(-1)!, first) })),
  ];
}
function passTo(sim: Sim, st: Story, id: string): Story {
  const h = tell(sim, st, YOU, id, rngOf(sim, `talk:pass:${st.id}`));
  if (h && st.aboutId === YOU) h.believes = true;
  return st;
}

function storyTopic(sim: Sim, st: Story): Topic {
  const s = sim.state;
  const h = knows(st, YOU)!;
  const teller = npc(sim, h.from ?? st.backFrom);
  const traced = (st.traced ?? []).filter((id) => id !== YOU && npc(sim, id));
  const told = st.heard.filter((x) => x.from === YOU).map((x) => npc(sim, x.id)).filter((n): n is Npc => Boolean(n));
  const about = npc(sim, st.aboutId);
  const cold = st.heat <= 0.12;
  const began = startedBy(st);
  const lines = [
    `“${wording(sim, st, h.v)}”`,
    ...(told.length ? [`You told ${told.map((n) => n.firstName).join(' and ')}.`] : []),
    ...(teller ? [`${h.from ? `${teller.firstName} told you.` : `It came back to you from ${teller.firstName}.`}${traced.length > 1 ? ` ${traced.slice(1).map((id, i) => `${npc(sim, traced[i]!)!.firstName} had it from ${npc(sim, id)!.firstName}.`).join(' ')}` : ''}${began && began !== teller.id ? ' That is where it begins.' : ''}`] : []),
    ...(st.checked ? [st.truth ? 'It is true.' : 'It is not true.'] : []),
    ...(cold ? ['People have moved on to something else.'] : st.answered === 'denied' ? ['You have said it is not so.'] : st.answered === 'owned' ? ['You have said it is so. It is less fun to pass on now.'] : []),
  ];
  const deeds: Deed[] = [];
  if (st.aboutId === YOU) {
    const end = traced.at(-1) ?? h.from ?? st.backFrom;
    const ask = npc(sim, end);
    if (!cold && !st.answered) {
      if (st.truth) deeds.push({ id: `talk:own:${st.id}`, label: 'Say it is true', hint: 'Out loud, before lunch. It stops being a secret, and starts being old.' });
      deeds.push({ id: `talk:deny:${st.id}`, label: 'Say it is not true', hint: st.truth ? 'It is, though.' : 'To everybody you can get to.' });
    }
    if (ask && isAlive(ask) && !began) deeds.push({ id: `talk:trace:${st.id}`, label: `Ask ${ask.firstName} who told ${him(ask)}`, hint: 'It came from somewhere.', reason: tooSoon(sim, `talk_trace:${st.id}`, MONTH) });
    const by = npc(sim, began);
    if (by && isAlive(by) && s.paced?.[`talk_face:${st.id}`] === undefined) {
      deeds.push({ id: `talk:face:${st.id}`, label: `Have it out with ${by.firstName}`, hint: `It began with ${him(by)}.` });
      if (!st.truth && gradeOf(st) >= 2 && playerAge(sim) >= 18) deeds.push({ id: `talk:sue:${st.id}`, label: `Take ${by.firstName} to court for it`, hint: 'It was a lie, and other people heard it. It would go in Claims & courts.' });
    }
  } else if (about) {
    if (!st.checked && st.kind !== 'family') deeds.push({ id: `talk:check:${st.id}`, label: 'Find out if it is true', hint: 'Look, and listen, and do not ask anybody twice.', reason: tooSoon(sim, `talk_check:${st.id}`, MONTH) });
    if (!cold) for (const n of confidants(sim, st).slice(0, 2)) deeds.push({ id: `talk:pass:${st.id}:${n.id}`, label: `Tell ${n.firstName}`, hint: 'People like to be told. It may come back with your name on it.', reason: tooSoon(sim, 'talk_pass', 14) });
    if (st.kind !== 'family' && s.paced?.[`talk_warn:${st.id}`] === undefined && circle(sim).has(about.id)) deeds.push({ id: `talk:warn:${st.id}`, label: `Tell ${about.firstName} what is being said`, hint: 'Somebody should.' });
    if (st.kind === 'theft' && st.checked && st.truth && s.player.job && workBoss(sim)?.id === about.id && !ordView(s).work.found) deeds.push({ id: `talk:evidence:${st.id}`, label: 'Keep a copy of the accounts', hint: 'Then it is not gossip. It goes with your work.' });
  }
  return { id: 'talk', key: st.id, title: heading(sim, st), ...(cold ? { meta: 'Old news' } : gradeOf(st) === 3 ? { meta: 'Serious' } : {}), lines, people: [...(about ? [about.id] : []), ...(npc(sim, st.otherId) ? [st.otherId!] : []), ...(began ? [began] : [])].slice(0, 3), deeds };
}

/** Everything on the page: what is in the air, and then each story. */
export function talkTopics(sim: Sim): Topic[] {
  const s = sim.state;
  if (s.ended || playerAge(sim) < 10) return [];
  const g = gossipView(sim);
  const adult = playerAge(sim) >= 18;
  const seen = mineToSee(sim);
  const behind = g.stories.filter((st) => st.aboutId === YOU && st.kind !== 'trap' && news(st) && st.heat > 0.15 && st.heard.length >= 4);
  const lines: string[] = [];
  const deeds: Deed[] = [];
  if (behind.length) {
    const close = confidants(sim)[0];
    lines.push(behind[0]!.heard.some((h) => npc(sim, h.id)?.context === 'work') && s.player.job ? 'Two conversations have stopped when you walked in.' : 'Somebody crossed the road, and waved too late.');
    if (close) deeds.push({ id: `talk:what:${close.id}`, label: `Ask ${close.firstName} what is going on`, hint: 'There is something.', primary: true, reason: tooSoon(sim, 'talk_what', MONTH) });
  } else lines.push(seen.length ? 'Nobody is saying anything else that you know of.' : 'Nobody has told you anything. Spend an afternoon with somebody; that is when it comes out.');
  const trap = g.stories.find((st) => st.kind === 'trap' && st.heat > 0.05 && !knows(st, YOU));
  if (trap) { const three = trap.heard.filter((h) => h.from === YOU); lines.push(`You have told three people you are moving: ${three.map((h) => `${npc(sim, h.id)?.firstName ?? 'one'} thinks it is ${trap.places![h.v]}`).join(', ')}. Now you wait.`); }
  const caught = g.talkers.map((id) => npc(sim, id)).filter((n): n is Npc => Boolean(n && isAlive(n)));
  if (caught.length) lines.push(`You do not tell ${caught.map((n) => n.firstName).join(' or ')} anything any more.`);
  const friends = confidants(sim);
  for (const x of adult ? unsaid(sim).slice(0, 2) : []) if (friends[0]) deeds.push({ id: `talk:confide:${x.key}:${friends[0].id}`, label: `Tell ${friends[0].firstName} about ${x.label}`, hint: 'You have to tell somebody. Then there are two of you.' });
  if (!trap && friends.length >= 3 && seen.some((st) => st.aboutId === YOU)) deeds.push({ id: 'talk:trap:', label: 'Tell three people three different things', hint: `Somebody talks. See which one comes back: ${friends.slice(0, 3).map((n) => n.firstName).join(', ')}.`, reason: tooSoon(sim, 'talk_trap', 365) });
  const foe = adult ? peopleBy(sim).filter((n) => !n.relation && ageOf(n, s.day) >= 18 && (n.relationship <= -15 || n.grudge >= 10 || n.nemesis)).sort((a, b) => a.relationship - b.relationship || a.id.localeCompare(b.id))[0] : undefined;
  if (foe && friends[0] && !g.seeded.includes(`plant:${foe.id}`)) deeds.push({ id: `talk:plant:${foe.id}`, label: `Start a story about ${foe.firstName}`, hint: `It would not be true. ${friends[0].firstName} would hear it first.` });
  return [{ id: 'talk', key: 'air', title: 'In the air', lines, deeds }, ...seen.slice(0, 6).map((st) => storyTopic(sim, st))];
}

/** What you know a person has heard and passed on, for their file. */
export function talkAbout(sim: Sim, id: string): string[] {
  const g = gossipView(sim);
  const n = npc(sim, id);
  if (!n) return [];
  return [
    ...(g.talkers.includes(id) ? [`Told somebody something you told only ${him(n)}.`] : []),
    ...mineToSee(sim).flatMap((st) => {
      const says = wording(sim, st, knows(st, YOU)!.v);
      if (st.aboutId === id) return [`People say: “${says}”${st.checked ? (st.truth ? ' It is true.' : ' It is not true.') : ''}`];
      if (startedBy(st) === id) return [`Began it: “${says}”`];
      if (knows(st, YOU)!.from === id) return [`Told you: “${says}”`];
      if (st.traced?.includes(id)) return [`Passed it on: “${says}”`];
      return knows(st, id)?.from === YOU ? [`You told ${him(n)}: “${says}”`] : [];
    }),
  ].slice(0, 5);
}

const undo = (sim: Sim, st: Story, share: number): void => { for (const h of st.heard) if (h.moved) { bond(sim, h.id, { liking: -Math.round(h.moved * share) }); h.moved = Math.round(h.moved * (1 - share)); } };

export const talk: Chapter = {
  id: 'talk',
  topic(sim) { const all = talkTopics(sim); return all.length ? { ...all[0]!, deeds: all.flatMap((t) => t.deeds) } : undefined; },
  act(sim, what, arg) {
    const s = sim.state;
    const g = gossipOf(sim);
    const [id = '', to = ''] = arg.split(':');
    const rng = rngOf(sim, `talk:${what}:${arg}`);
    if (what === 'what') {
      if (pace(sim, 'talk_what', MONTH)) return 'You have asked.';
      const n = npc(sim, id);
      const st = g.stories.find((x) => x.aboutId === YOU && x.kind !== 'trap' && news(x) && x.heat > 0.15 && x.heard.length >= 4);
      if (!n || !st) return 'Nothing, it turns out.';
      if (!knows(st, n.id)) { const from = st.heard.filter((h) => npc(sim, h.id) && isAlive(npc(sim, h.id)!)).at(-1); if (from) tell(sim, st, from.id, n.id, rng); }
      return knows(st, n.id) ? letSlip(sim, st, n) : `${n.firstName} says it is nothing, and will not say what kind of nothing.`;
    }
    if (what === 'confide') {
      const x = unsaid(sim).find((y) => y.key === id);
      const n = npc(sim, to);
      if (!x || !n) return 'The moment goes.';
      x.make(n.id);
      bond(sim, n.id, { liking: 8 });
      feel(sim, { stress: -12 });
      return `You tell ${n.firstName} about ${x.label}. ${rng.pick([`${n.firstName} does not say anything for a bit, and then puts the kettle on.`, `“I wondered,” ${he(n)} says. You feel lighter by about a stone.`, `${n.firstName} says ${he(n)} will not tell a soul. People do say that.`])}`;
    }
    if (what === 'trap') {
      if (pace(sim, 'talk_trap', 365)) return 'They would notice.';
      const three = confidants(sim).slice(0, 3);
      const at = rng.int(0, PLACES.length - 1);
      const places = [0, 1, 2].map((i) => PLACES[(at + i * 3) % PLACES.length]!);
      const st = startStory(sim, { kind: 'trap', aboutId: YOU, truth: false, first: [three[0]?.id], places });
      if (!st) return 'You cannot think of three.';
      st.heard = three.map((n, v) => ({ id: n.id, from: YOU, day: s.day, v, believes: true }));
      return `You tell ${three.map((n, i) => `${n.firstName} you are moving to ${places[i]}`).join(', ')}, and ask each of them not to say anything.`;
    }
    if (what === 'plant') {
      const foe = npc(sim, id); const n = confidants(sim)[0];
      if (!foe || !n) return 'There is nobody to tell.';
      const kind = rng.pick<StoryKind>(foe.context === 'work' ? ['theft', 'drink'] : ['debts', 'drink', 'police']);
      const st = startStory(sim, { kind, aboutId: foe.id, truth: false, first: [YOU], key: `plant:${foe.id}` });
      if (!st) return 'You think better of it.';
      st.checked = true;
      passTo(sim, st, n.id);
      feel(sim, { stress: 4 });
      return `“You did not hear this from me,” you say. “${wording(sim, st, 0)}” ${n.firstName}’s eyebrows go up. It was very easy.`;
    }
    const st = story(sim, id);
    if (!st) return 'Nobody is talking about that any more.';
    const about = npc(sim, st.aboutId);
    if (what === 'own') {
      st.answered = 'owned';
      feel(sim, { stress: -4, happiness: -2 });
      if (st.kind === 'affair' && partnerView(sim)?.affair?.npcId === st.otherId) { affairOut(sim, undefined, true); return 'You start at home, that night, before anybody else can. It is the worst conversation you have ever had, and it is yours.'; }
      undo(sim, st, 0.4);
      return rng.pick(['You say so at the start of a conversation about something else. Somebody drops a biscuit. By Friday they have moved on.', '“Yes,” you say. “What else?” It turns out nobody had prepared anything else.']);
    }
    if (what === 'deny') {
      st.answered = 'denied';
      const good = rng.chance(clamp((st.truth ? 0.38 : 0.72) + knack(sim, 'charisma') * 0.2, 0.08, 0.95));
      if (good) { undo(sim, st, 0.7); st.heat *= 0.5; for (const h of st.heard) if (h.id !== st.otherId && rng.chance(0.6)) h.believes = false; return 'You say it is nonsense, once, and then talk about the weather. It is the weather that does it.'; }
      st.heat = Math.min(1, st.heat + 0.25);
      feel(sim, { stress: 5 });
      return st.truth ? 'You deny it for slightly too long. You can see them deciding.' : 'You deny it for slightly too long. It was not true before you started.';
    }
    if (what === 'trace') {
      if (pace(sim, `talk_trace:${st.id}`, MONTH)) return 'Give it a week or two.';
      st.traced ??= [knows(st, YOU)?.from ?? st.backFrom].filter((x): x is string => Boolean(x));
      const at = npc(sim, st.traced.at(-1));
      const from = at && knows(st, at.id)?.from;
      if (!at) return 'Nobody remembers.';
      if (!rng.chance(clamp(0.5 + at.relationship / 130 + knack(sim, 'empathy') * 0.15, 0.12, 0.96))) return `${at.firstName} says ${he(at)} cannot remember, and goes pink.`;
      if (from === YOU) { if (!g.talkers.includes(at.id)) g.talkers.push(at.id); return `${at.firstName} looks at the floor. “You told me,” ${he(at)} says. “And I told somebody. I am sorry.”`; }
      const next = npc(sim, from);
      if (!next) return `“I did not hear it from anybody,” says ${at.firstName}. ${st.truth ? `${cap(he(at))} saw it.` : 'It begins there.'}`;
      st.traced.push(next.id);
      return `“${next.firstName} ${next.surname} told me,” says ${at.firstName}, and looks relieved to have said it.${knows(st, next.id)?.from ? '' : ` ${next.firstName} did not get it from anybody.`}`;
    }
    if (what === 'face') {
      const by = npc(sim, startedBy(st));
      if (!by || pace(sim, `talk_face:${st.id}`, 100000)) return 'You have said what you had to say.';
      st.heat *= 0.5;
      if (rng.chance(clamp(0.45 + by.relationship / 200 + knack(sim, 'charisma') * 0.2, 0.08, 0.9))) { undo(sim, st, 0.5); bond(sim, by.id, { liking: 8, favour: 4 }); feel(sim, { stress: -5 }); return `${by.firstName} goes white, and then red. ${st.truth ? 'It was not for ' + him(by) + ' to say, and ' + he(by) + ' knows it.' : 'By the weekend ' + he(by) + ' has told people it was not true, in ' + his(by) + ' own words.'}`; }
      bond(sim, by.id, { liking: -15, grudge: 5 });
      feel(sim, { stress: 6 });
      return `“I only said what everybody was thinking,” says ${by.firstName}. Now everybody is thinking about this conversation.`;
    }
    if (what === 'sue') {
      const by = npc(sim, startedBy(st));
      if (!by || pace(sim, `talk_face:${st.id}`, 100000)) return 'It is with the lawyers.';
      const heard = st.heard.filter((h) => h.id !== YOU).length;
      const witness = (st.traced ?? []).map((x) => npc(sim, x)).find((n) => n && n.id !== by.id && isAlive(n));
      openClaim(sim, { kind: 'libel', against: fullName(by), npcId: by.id, story: `${fullName(by)} told people: “${wording(sim, st, 0, true)}” It was not true.`, worth: clamp(gradeOf(st) * 3 + heard, 4, 30), merit: rng.int(60, 90), proof: 20 + (st.traced?.length ?? 0) * 8, ...(witness ? { witnessId: witness.id } : {}) });
      bond(sim, by.id, { liking: -20, grudge: 6 });
      return `It is in Claims & courts now. ${witness ? `${witness.firstName} heard it, and could say so.` : 'You will need somebody who heard it.'}`;
    }
    if (what === 'check') {
      if (pace(sim, `talk_check:${st.id}`, MONTH)) return 'Not yet. It would look odd.';
      if (!about) return '';
      if (!rng.chance(clamp(0.6 + knack(sim, 'analytical') * 0.25, 0.2, 0.95))) return `You keep half an eye on ${about.firstName} for a fortnight, and learn that ${he(about)} hums.`;
      st.checked = true;
      const ill = st.truth && st.kind === 'ill' ? learnFromTalk(sim, about.id) : undefined;
      if (ill) return `It is true, and it has a name, and the name is ${ILL_WORD(ill, sim)}. ${about.firstName} has not told anybody. Now ${he(about)} has not told you.`;
      return st.truth ? `It is true. You wish, slightly, that you had not looked. ${about.firstName} does not know you know.` : `There is nothing in it. Somebody saw ${about.firstName} once, from a bus, and did the rest themselves.`;
    }
    if (what === 'pass') {
      if (pace(sim, 'talk_pass', 14)) return 'You told somebody something this week.';
      const n = npc(sim, to);
      if (!n) return '';
      if (knows(st, n.id)) { bond(sim, n.id, { liking: 1 }); return `${n.firstName} had heard. You compare versions. ${n.firstName}’s is better.`; }
      passTo(sim, st, n.id);
      bond(sim, n.id, { liking: 4 });
      return `“No,” says ${n.firstName}, happily. “Go on.”`;
    }
    if (what === 'warn') {
      if (!about || pace(sim, `talk_warn:${st.id}`, 100000)) return 'You have told them.';
      const kindly = rng.chance(clamp(0.7 + about.relationship / 250 + knack(sim, 'empathy') * 0.15, 0.2, 0.96));
      if (kindly) { bond(sim, about.id, { liking: 12, favour: 6 }); st.heat *= st.truth ? 0.8 : 0.45; if (st.truth) st.checked = true; return st.truth ? `${about.firstName} sits down. “Who else knows?” ${he(about)} says, so that is that settled. ${cap(he(about))} will not forget who came to say it.` : `${about.firstName} laughs, and then does not. “Who said that?” You are thanked, stiffly, and meant.`; }
      bond(sim, about.id, { liking: -8 });
      return `${about.firstName} hears you out with ${his(about)} arms folded. “And you believed it,” ${he(about)} says. You had only come to help.`;
    }
    if (what === 'evidence' && about) { ordOf(sim).work.found = { what: 'the money that goes missing from the accounts', day: s.day, bossId: about.id }; return 'You stay late, and photograph eleven pages. It is not gossip any more. It is with your work, for when you decide.'; }
    return '';
  },
  month(sim) {
    const g = gossipOf(sim);
    if (playerAge(sim) < 10) return undefined;
    if (!inPrison(sim)) { notice(sim); othersTalk(sim); enemiesTalk(sim); }
    const rng = rngOf(sim, 'talk:month');
    spread(sim, g, rng, (st, h) => arrives(sim, st, h));
    // It is over when nobody wants to tell it; what you were told is remembered a while longer.
    g.stories = g.stories.filter((st) => alive(sim, st) && (st.heat > 0.08 || (st.kind !== 'trap' && knows(st, YOU) && yearsBetween(st.day, sim.state.day) < 3)));
    if (sim.state.queue.some((c) => c.choices.length && !c.outcome)) return undefined;
    const rings = circle(sim);
    const trap = g.stories.find((st) => st.kind === 'trap' && !knows(st, YOU));
    if (trap) {
      const back = trap.heard.find((h) => h.from && h.from !== YOU && (npc(sim, h.id)?.relationship ?? -99) > -30);
      const teller = npc(sim, back?.id);
      const leak = back && npc(sim, trail(trap, back.id).filter((x) => x !== YOU).at(-1));
      if (back && teller && leak && rng.chance(0.5)) {
        trap.heard.push({ id: YOU, from: teller.id, day: sim.state.day, v: back.v, believes: false });
        trap.heat = 0;
        return deal(sim, 'talk:trap', 'It came back', `“So,” says ${teller.firstName}, “${trap.places![back.v]}!” You only told one person ${trap.places![back.v]}. You told ${leak.firstName}.`, [
          pick(`face_${leak.id}`, `Tell ${leak.firstName} how you know`), pick(`cut_${leak.id}`, `Never tell ${leak.firstName} anything again`, 'And never say why.'), pick(`let_${leak.id}`, 'Let it go', 'Everybody tells somebody.'),
        ], { leak: leak.id, teller: teller.id });
      }
    }
    for (const st of g.stories) {
      if (st.aboutId === YOU || !st.heard.some((h) => h.from === YOU) || st.heat <= 0.08) continue;
      if (st.heard.length >= 5 && rings.has(st.aboutId) && rng.chance(0.05)) { const c = blowback(sim, st); if (c) return c; }
    }
    // The people who like you are the ones who tell you, and it costs them something to do it.
    const said = g.stories.find((st) => st.aboutId === YOU && st.kind !== 'trap' && gradeOf(st) >= 2 && news(st) && st.heard.length >= 3);
    if (said && !tooSoon(sim, 'talk_told', 300)) {
      const kind = said.heard.map((h) => npc(sim, h.id)).filter((n): n is Npc => Boolean(n && isAlive(n) && rings.has(n.id) && n.id !== said.otherId && n.relationship >= 30)).sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id))[0];
      if (kind && rng.chance(0.18)) {
        pace(sim, 'talk_told', 300);
        const h = reachesYou(sim, said, kind);
        if (h) return deal(sim, 'talk:you', 'There is something you should know', `${kind.firstName} has come over to say it, and says it to the fridge. “People are saying it. I thought you would want to hear it from me. ‘${wording(sim, said, h.v)}’”`, [
          ...(said.truth ? [pick(`own_${said.id}`, 'Say it is true', 'It has to stop being a secret some time.')] : []),
          pick(`deny_${said.id}`, 'Say it is not true', said.truth ? 'It is, though.' : 'Because it is not.'),
          pick(`who_${said.id}`, `Ask who told ${him(kind)}`), pick(`leave_${said.id}`, 'Say thank you, and leave it', 'It is on People, if you change your mind.'),
        ], { teller: kind.id });
      }
    }
    return undefined;
  },
  chance(sim) {
    const rng = rngOf(sim, 'talk:chance');
    if (playerAge(sim) < 12 || !yearly(rng, 0.3)) return undefined;
    const g = gossipOf(sim);
    const rings = circle(sim);
    const st = g.stories.find((x) => x.aboutId !== YOU && x.kind !== 'family' && x.heat > 0.2 && !knows(x, YOU) && alive(sim, x));
    const teller = st?.heard.map((h) => npc(sim, h.id)).find((n) => n && isAlive(n) && rings.has(n.id) && n.relationship > -10 && n.id !== st.otherId);
    if (!st || !teller) return undefined;
    const said = letSlip(sim, st, teller);
    const about = npc(sim, st.aboutId)!;
    return deal(sim, 'talk:other', 'You did not hear this from me', said, [
      pick(`more_${st.id}`, 'Lean in', 'Ask what else.'), pick(`warn_${st.id}`, `Tell ${about.firstName}`, 'Somebody should.'), pick(`stop_${st.id}`, 'Say you would rather not know', 'It stops with you.'),
    ], { teller: teller.id, about: about.id });
  },
  answer(sim, what, choice, card) {
    const at = choice.indexOf('_');
    const verb = choice.slice(0, at); const id = choice.slice(at + 1);
    const g = gossipOf(sim);
    const rng = rngOf(sim, `talk:answer:${choice}`);
    const teller = npc(sim, card.roles.teller);
    if (what === 'trap') {
      const n = npc(sim, id);
      if (!n) return { text: '' };
      if (verb === 'let') { bond(sim, n.id, { liking: 2 }); return { text: `You tell ${teller?.firstName ?? 'them'} it fell through. ${n.firstName} asks how the packing is going.` }; }
      if (!g.talkers.includes(n.id)) g.talkers.push(n.id);
      if (verb === 'cut') return { text: `You are exactly as friendly as before. ${n.firstName} will hear about the weather, and the bus, and nothing else, for the rest of ${his(n)} life.` };
      const sorry = rng.chance(clamp(0.55 + n.relationship / 200, 0.1, 0.95));
      bond(sim, n.id, sorry ? { liking: -4, favour: 6 } : { liking: -16, grudge: 5 });
      return { text: sorry ? `You explain about the three countries. ${n.firstName} puts ${his(n)} face in ${his(n)} hands, and then, a little, admires it.` : `“You tested me,” says ${n.firstName}. It is a fair point, and you both know who failed.` };
    }
    const st = story(sim, id);
    if (!st) return { text: 'By then they are talking about something else.' };
    if (what === 'you') {
      if (verb === 'own' || verb === 'deny') return { text: talk.act!(sim, verb, st.id) };
      if (verb === 'who') return { text: `${talk.act!(sim, 'trace', st.id)} It is on the People page, if you want to go further back.` };
      if (teller) bond(sim, teller.id, { liking: 6, favour: 2 });
      return { text: `You say thank you, and mean it. ${teller?.firstName ?? 'Your friend'} stays for a cup of tea and does not look at you much.` };
    }
    if (what === 'other') {
      if (verb === 'warn') return { text: talk.act!(sim, 'warn', st.id) };
      if (verb === 'stop') { feel(sim, { stress: -1 }); if (teller) bond(sim, teller.id, { liking: -3 }); st.heat *= 0.85; return { text: `${teller?.firstName ?? 'They'} looks at you as if you had closed a window.` }; }
      if (teller) bond(sim, teller.id, { liking: 5 });
      const h = knows(st, YOU);
      if (h && h.v < 2 && rng.chance(0.4)) { h.v++; return { text: `“Well,” says ${teller?.firstName ?? 'your friend'}, and pulls a chair in. “${wording(sim, st, h.v)}”` }; }
      return { text: `That is all ${teller?.firstName ?? 'anybody'} has. You both look at it for a while.` };
    }
    if (what === 'blowback') {
      const about = npc(sim, st.aboutId);
      if (!about) return { text: '' };
      const began = !knows(st, YOU)?.from;
      if (verb === 'sorry') { bond(sim, about.id, { liking: began ? -20 : -6, grudge: began ? 5 : 0 }); st.heat *= 0.5; return { text: began ? `${about.firstName} listens to all of it. “Why?” ${he(about)} says, and you have not got anything.` : `${about.firstName} nods. It is not all right, but it is a start.` }; }
      if (verb === 'deny') {
        const works = rng.chance(clamp(0.3 + knack(sim, 'charisma') * 0.25, 0.05, 0.7));
        bond(sim, about.id, works ? { liking: -3 } : { liking: -26, grudge: 8 });
        if (teller) bond(sim, teller.id, { liking: works ? -12 : -6 });
        if (!works && began) sued(sim, st, about);
        return { text: works ? `${about.firstName} looks at you for a long moment, and goes to find ${teller?.firstName ?? 'somebody else'}.` : `${about.firstName} takes out a phone, or a piece of paper, or just ${his(about)} memory, and tells you the day, and the place, and what you were wearing.` };
      }
      bond(sim, about.id, { liking: -18, grudge: 6 });
      if (began) sued(sim, st, about);
      return { text: `“That is what people say,” says ${about.firstName}, “when it was them.”` };
    }
    return { text: '' };
  },
};

/** A lie with your name on it is worth money to somebody. */
function sued(sim: Sim, st: Story, about: Npc): void {
  const o = ordOf(sim);
  if (st.truth || o.suit || playerAge(sim) < 18 || gradeOf(st) < 2) return;
  o.suit = { by: fullName(about), npcId: about.id, about: 'what you said about them', worth: 6 + st.heard.length, merit: 78 };
  sim.state.queue.push(suedCard(sim, `${o.suit.by} has five people who will say what you said, and one of them is ${rngOf(sim, 'talk:sued').pick(['very well spoken', 'a vicar', 'your friend'])}. It comes to ${price(sim, o.suit.worth)}.`));
}
