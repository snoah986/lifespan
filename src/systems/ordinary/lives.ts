/**
 * Other people's lives (milestone 2 of docs/LIVING_CITY.md). The people you know have troubles and hopes of their own,
 * up to three at once, that go on whether or not you do anything; and they know each other. Being good to somebody is
 * noticed by their friends, and by the people who cannot stand them. The stories are in data/lives.ts.
 */
import { ageOf, fullName, isAlive, type Sim } from '../../engine/sim';
import type { Card, CardChoice, GameState, Npc } from '../../engine/state';
import { LIVES, type LifeStory, type LifeWay } from '../../data/lives';
import { circle } from '../../npc/gossip';
import { pace, tooSoon } from '../../engine/pace';
import { adult, bond, cap, charge, deal, family, feel, give, he, him, his, knack, note, ordOf, ordView, paid, pick, price, rngOf, yearly, type Chapter, type Deed, type Topic } from './kit';
import type { LifeRun, LivesState, Tie } from './types';

export const AT_ONCE = 3;
const REST = 45;
const AGAIN = 12 * 365;
const TIES = 16;

const fresh = (): LivesState => ({ running: [], told: {}, had: {}, ties: [], away: {} });
const view = (s: GameState): LivesState => ordView(s).lives ?? fresh();
const of = (sim: Sim): LivesState => (ordOf(sim).lives ??= fresh());
const story = (id: string): LifeStory | undefined => LIVES.find((x) => x.id === id);

/** Put the people into a line. */
export function tell(text: string, n: Npc, m?: Npc): string {
  const words: Record<string, string> = { n: n.firstName, full: fullName(n), m: m?.firstName ?? '', he: he(n), him: him(n), his: his(n), He: cap(he(n)), Him: cap(him(n)), His: cap(his(n)) };
  return text.replace(/\{(\w+)\}/g, (all, k: string) => words[k] ?? all);
}

export const tiesOf = (s: GameState, id: string): Tie[] => view(s).ties.filter((t) => t.a === id || t.b === id);
const between = (l: LivesState, a: string, b: string): Tie | undefined => l.ties.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
/** Living people, still about, whose tie can be drawn. */
export function web(s: GameState): Tie[] {
  const l = view(s);
  const here = (id: string): boolean => Boolean(s.npcs[id] && isAlive(s.npcs[id]!) && !l.away[id]);
  return l.ties.filter((t) => here(t.a) && here(t.b));
}

function setTie(sim: Sim, a: string, b: string, kind: Tie['kind'], why: string): void {
  const l = of(sim);
  const old = between(l, a, b);
  if (old) Object.assign(old, { kind, why, since: sim.state.day });
  else l.ties.push({ a, b, kind, why, since: sim.state.day });
  if (l.ties.length > TIES) l.ties.shift();
}

/** What you do for one person is heard about by the people who love them, and the people who do not. */
export function noticed(sim: Sim, id: string, liking: number): void {
  if (Math.abs(liking) < 10) return;
  for (const t of tiesOf(sim.state, id)) bond(sim, t.a === id ? t.b : t.a, { liking: Math.round(t.kind === 'feud' ? -liking / 4 : liking / 3) });
}

const isPartner = (n: Npc): boolean => n.bond === 'spouse' || n.bond === 'partner';
/** Grown people you see something of. */
function about(sim: Sim): { n: Npc; rings: Set<string> }[] {
  const l = view(sim.state);
  return [...circle(sim)].map(([id, rings]) => ({ n: sim.state.npcs[id]!, rings: rings as Set<string> })).filter((x) => ageOf(x.n, sim.state.day) >= 18 && !l.away[x.n.id]);
}
function suits(x: { n: Npc; rings: Set<string> }, who: LifeStory['who']): boolean {
  if (isPartner(x.n) || x.n.isBoss || x.n.bond === 'ex_partner') return false;
  if (who === 'friend') return !x.n.relation && x.rings.has('friends');
  if (who === 'sibling') return x.n.relation === 'sibling';
  if (who === 'family') return ['mother', 'father', 'grandparent', 'sibling'].includes(x.n.relation ?? '');
  if (who === 'colleague') return !x.n.relation && x.rings.has('work');
  return Boolean(x.n.relation) || x.rings.has('friends') || x.rings.has('work');
}

/** Begin somebody's story, if there is anybody it could be about. */
export function begin(sim: Sim, id: string, npcId?: string): LifeRun | undefined {
  const x = story(id);
  const l = of(sim);
  if (!x || l.running.length >= AT_ONCE || l.running.some((r) => r.story === id)) return undefined;
  if (x.needs === 'mother' && !family(sim, 'mother').length) return undefined;
  const rng = rngOf(sim, `life:${id}`);
  const day = sim.state.day;
  const all = about(sim);
  const busy = new Set(l.running.flatMap((r) => [r.npcId, r.otherId]));
  const free = all.filter((c) => !busy.has(c.n.id) && suits(c, x.who) && ageOf(c.n, day) >= x.ages[0] && ageOf(c.n, day) <= x.ages[1] && (l.had[c.n.id] === undefined || day - l.had[c.n.id]! > AGAIN));
  const one = npcId ? free.find((c) => c.n.id === npcId) : free.length ? rng.pick(free) : undefined;
  if (!one) return undefined;
  const run: LifeRun = { id: `${id}_${day}`, story: id, npcId: one.n.id, part: 0, next: day, push: 0, spent: 0 };
  if (x.pair) {
    const others = all.filter((c) => c.n.id !== one.n.id && !busy.has(c.n.id) && !isPartner(c.n) && !c.n.relation && c.rings.has('friends'));
    const close = others.filter((c) => between(l, c.n.id, one.n.id)?.kind === 'close');
    if (!others.length) return undefined;
    run.otherId = rng.pick(close.length ? close : others).n.id;
    setTie(sim, run.npcId, run.otherId, 'feud', 'It was about a chair.');
  }
  l.running.push(run);
  l.told[id] = day;
  l.had[one.n.id] = day;
  l.last = day;
  return run;
}

const cast = (sim: Sim, r: LifeRun): { n?: Npc; m?: Npc } => ({ n: sim.state.npcs[r.npcId], m: r.otherId ? sim.state.npcs[r.otherId] : undefined });

function askCard(sim: Sim, r: LifeRun): Card | undefined {
  const x = story(r.story);
  const { n, m } = cast(sim, r);
  const part = x?.parts[r.part];
  if (!x || !n || !part) return undefined;
  r.asked = true;
  return deal(sim, `lives:part:${r.id}`, tell(x.title, n, m), tell(part.line, n, m), [
    ...part.ways.map((w) => (w.cost ? paid(sim, w.id, tell(w.label, n, m), w.cost, tell(w.hint, n, m)) : pick(w.id, tell(w.label, n, m), tell(w.hint, n, m)))),
    ...(part.ways.length < 3 ? [pick('none', 'Stay out of it', 'It is not your life.')] : []),
  ], { [n.relation ?? (x.who === 'colleague' ? 'colleague' : 'friend')]: n.id, ...(m ? { friend_too: m.id } : {}) });
}

function take(sim: Sim, r: LifeRun, w: LifeWay | undefined): string {
  const { n, m } = cast(sim, r);
  if (!n) return '';
  const wait = rngOf(sim, `wait:${r.id}`).int(80, 170);
  r.part++;
  r.next = sim.state.day + wait;
  delete r.asked;
  if (!w) { r.push -= 4; return `You leave ${n.firstName} to it. It goes on without you, as most things do.`; }
  if (w.cost) { charge(sim, w.cost); r.spent += w.cost; }
  r.push += w.push;
  feel(sim, { stress: w.stress, happiness: w.happy });
  bond(sim, n.id, { liking: w.liking });
  noticed(sim, n.id, w.liking ?? 0);
  if (m) bond(sim, m.id, { liking: w.otherLiking });
  return tell(w.text, n, m);
}

/** What there is left to do about it. */
function endings(n: Npc, well: boolean): CardChoice[] {
  if (!isAlive(n)) return [pick('speak', 'Say something at the funeral', 'You have written it on your hand.'), pick('back', 'Sit at the back', 'Near the door.')];
  return well ? [pick('round', `Go round with a bottle`, 'And stay too late.'), pick('home', 'Be glad, from here')] : [pick('write', `Write to ${n.firstName}`, 'You will never know if it was read.'), pick('home', 'Leave it')];
}
const LEFT: Record<string, (n: Npc) => string> = {
  speak: (n) => `You get as far as the second line. Then you tell them about the time ${n.firstName} got locked in the library, and the whole room laughs, and it is all right.`,
  back: () => 'There are more people than you had expected. Every one of them seems to have known somebody slightly different.',
  round: (n) => `You stay too late. ${n.firstName} walks you half of the way home, and then you walk ${him(n)} half of the way back.`,
  write: (n) => `It takes three goes. The one that you post is the shortest. ${n.firstName}, it says, I was thinking about you.`,
  home: () => 'You think about it, on and off, for the rest of the week.',
};

/** How it turned out. Mostly their doing; partly yours. */
export function finish(sim: Sim, r: LifeRun, well = rngOf(sim, `end:${r.id}`).chance(Math.max(0.05, Math.min(0.95, 0.36 + r.push / 100)))): Card | undefined {
  const l = of(sim);
  const x = story(r.story);
  const { n, m } = cast(sim, r);
  l.running = l.running.filter((q) => q !== r);
  if (!x || !n) return undefined;
  const end = well ? x.good : x.bad;
  const s = sim.state;
  bond(sim, n.id, { liking: end.liking, favour: r.push > 10 ? end.favour : undefined, grudge: r.push < -10 ? end.grudge : undefined });
  if (m) { bond(sim, m.id, { liking: end.otherLiking }); setTie(sim, n.id, m.id, well ? 'close' : 'feud', well ? 'They made it up.' : 'It was never really about the chair.'); }
  noticed(sim, n.id, r.push > 20 ? 18 : r.push < -20 ? -18 : 0);
  feel(sim, { happiness: end.happy, stress: end.stress });
  if (end.job) n.occupation = end.job;
  let text = tell(end.text, n, m);
  if (end.gift && r.spent) { give(sim, r.spent * end.gift); text += ` ${cap(he(n))} has paid you back, with some over: ${price(sim, r.spent * end.gift)}.`; }
  if (end.after === 'dies') {
    n.deathDay = s.day;
    n.deathCause = x.id === 'drink' ? 'of liver disease' : 'after an illness';
    n.tier = 'frozen';
    (l.mourn ??= []).push(n.id);
  }
  if (end.after === 'closer' && n.bond === 'acquaintance') n.bond = 'friend';
  if (end.after === 'leaves' || end.after === 'gone_quiet') { l.away[n.id] = { why: 'far' }; n.tier = 'background'; }
  if (end.after === 'jail') l.away[n.id] = { why: 'prison', until: s.day + rngOf(sim, `jail:${n.id}`).int(400, 900) };
  note(sim, tell(x.title, n, m), text, { weight: end.after === 'dies' ? 4 : 3, people: [n.id, ...(m ? [m.id] : [])] });
  return deal(sim, 'lives:end', tell(x.title, n, m), text, endings(n, well), { friend: n.id, ...(m ? { friend_too: m.id } : {}) });
}

export const mournLater = (sim: Sim, id: string): void => { (of(sim).mourn ??= []).push(id); };
/** People who died in their own stories since last asked, for the game to grieve. */
export function takeDeaths(sim: Sim): string[] {
  const l = sim.state.ordinary?.lives;
  const out = l?.mourn ?? [];
  if (l) delete l.mourn;
  return out;
}
export const whyAway = (s: GameState, id: string): string | undefined => {
  const a = s.ordinary?.lives?.away[id];
  return a && (a.why === 'prison' ? 'They are in prison.' : 'They live a long way off now.');
};

const FEUDS = ['It was about money, a small amount.', 'It was something said at a wedding.', 'It was a borrowed ladder.', 'It was a joke, and only one of them made it.'];
const FRIENDS = ['They met at yours, and stayed on after you had gone to bed.', 'They like the same terrible music.', 'They got stuck in a lift.', 'They walk home the same way.'];
const PAIRS = ['They think that nobody has noticed.', 'They told everybody at once, by accident.', 'It began over a crossword.'];

/** The people you know get to know each other, or stop. */
function mingle(sim: Sim): void {
  const l = of(sim);
  l.ties = l.ties.filter((t) => [t.a, t.b].every((id) => sim.state.npcs[id] && isAlive(sim.state.npcs[id]!)));
  const rng = rngOf(sim, 'mingle');
  if (!yearly(rng, 0.7)) return;
  const all = about(sim).filter((x) => !isPartner(x.n) && !x.n.relation);
  if (all.length < 2) return;
  const a = rng.pick(all);
  const rest = all.filter((x) => x !== a && [...x.rings].some((r) => a.rings.has(r)));
  if (!rest.length) return;
  const b = rng.pick(rest);
  const had = between(l, a.n.id, b.n.id);
  if (l.running.some((r) => r.otherId && had)) return;
  const names = `${a.n.firstName} and ${b.n.firstName}`;
  const taken = (id: string): boolean => l.ties.some((t) => t.kind === 'couple' && (t.a === id || t.b === id));
  const matched = a.n.sex !== b.n.sex && Math.abs(ageOf(a.n, sim.state.day) - ageOf(b.n, sim.state.day)) <= 10 && !taken(a.n.id) && !taken(b.n.id);
  const kind: Tie['kind'] = had?.kind === 'couple' ? 'feud' : matched && rng.chance(0.35) ? 'couple' : rng.chance(had?.kind === 'close' ? 0.5 : 0.25) ? 'feud' : 'close';
  if (had?.kind === kind) return;
  const why = rng.pick(kind === 'feud' ? FEUDS : kind === 'couple' ? PAIRS : FRIENDS);
  setTie(sim, a.n.id, b.n.id, kind, why);
  note(sim, kind === 'feud' ? `${names} have fallen out` : kind === 'couple' ? `${names} are seeing each other` : `${names} have become friends`, why, { weight: 1, people: [a.n.id, b.n.id] });
}

const KIND: Record<Tie['kind'], string> = { close: 'are friends', feud: 'are not speaking', couple: 'are together' };

export const lives: Chapter = {
  id: 'lives',
  topic(sim): Topic | undefined {
    if (!adult(sim)) return undefined;
    const s = sim.state;
    const l = view(s);
    const deeds: Deed[] = [];
    const rows = l.running.flatMap((r) => {
      const x = story(r.story);
      const { n, m } = cast(sim, r);
      if (!x || !n) return [];
      const last = x.parts[Math.max(0, r.part - (r.asked ? 0 : 1))]!;
      if (r.part > 0 && !r.asked) deeds.push({ id: `lives:look:${r.id}`, label: `See how ${n.firstName} is getting on`, hint: 'Nobody has asked you to.', reason: tooSoon(sim, `life_look:${n.id}`, 60) });
      return [{ id: n.id, who: tell(x.title, n, m), name: fullName(n), text: tell(last.line, n, m) }];
    });
    const drawn = web(s);
    const feud = drawn.find((t) => t.kind === 'feud');
    if (feud) deeds.push({ id: `lives:peace:${feud.a}:${feud.b}`, label: `Get ${s.npcs[feud.a]!.firstName} and ${s.npcs[feud.b]!.firstName} into one room`, hint: 'It could go either way.', reason: tooSoon(sim, 'lives_peace', 120) });
    const friends = about(sim).filter((x) => suits(x, 'friend')).map((x) => x.n).sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id));
    const two = friends.flatMap((a, i) => friends.slice(i + 1).map((b) => [a, b] as const)).find(([a, b]) => !between(l, a.id, b.id));
    if (two) deeds.push({ id: `lives:introduce:${two[0].id}:${two[1].id}`, label: `Have ${two[0].firstName} and ${two[1].firstName} round on the same night`, hint: `They do not know each other. ${price(sim, 0.1)} for supper.`, reason: tooSoon(sim, 'lives_introduce', 120) ?? (s.player.money.units < 0n ? 'You cannot stretch to supper for three.' : undefined) });
    if (!rows.length && !drawn.length && !deeds.length) return undefined;
    return { id: 'lives', title: 'What is going on with them', lines: rows.length ? [] : ['Everybody is all right, as far as anybody has told you.'], rows, deeds };
  },
  act(sim, what, arg) {
    const s = sim.state;
    const rng = rngOf(sim, `lives:${what}:${arg}`);
    if (what === 'look') {
      const r = of(sim).running.find((q) => q.id === arg);
      const n = r && s.npcs[r.npcId];
      if (!r || !n) return '';
      const wait = pace(sim, `life_look:${n.id}`, 60);
      if (wait) return wait;
      r.push += 5;
      bond(sim, n.id, { liking: 4 });
      return rng.pick([`${n.firstName} says, “Fine, fine,” and then does not let you leave for two hours.`, `You take ${n.firstName} a cake. Neither of you mentions why.`, `${n.firstName} is asleep in a chair. You do the washing-up, and let yourself out.`]);
    }
    const [a, b] = arg.split(':').map((id) => s.npcs[id]);
    if (!a || !b) return '';
    if (what === 'peace') {
      const wait = pace(sim, 'lives_peace', 120);
      if (wait) return wait;
      if (rng.chance(0.42 + knack(sim, 'charisma') * 0.2 + (a.relationship + b.relationship) / 500)) {
        setTie(sim, a.id, b.id, 'close', 'You got them into one room.');
        for (const n of [a, b]) bond(sim, n.id, { liking: 9, favour: 3 });
        for (const r of of(sim).running) if (r.otherId && [a.id, b.id].includes(r.npcId)) r.push += 25;
        return `Twenty minutes of nothing, and then ${a.firstName} says something about the wallpaper, and ${b.firstName} laughs, and is furious about it.`;
      }
      for (const n of [a, b]) bond(sim, n.id, { liking: -6 });
      return `${a.firstName} sees ${b.firstName}’s coat in the hall, and puts ${his(a)} own back on. They are both cross with you, so there is that much they agree on.`;
    }
    if (what === 'introduce') {
      const wait = pace(sim, 'lives_introduce', 120);
      if (wait) return wait;
      charge(sim, 0.1);
      const well = rng.chance(0.75);
      setTie(sim, a.id, b.id, well ? 'close' : 'feud', well ? 'They met at your table.' : 'They met at your table, and disagreed about the potatoes.');
      return well ? `By ten o’clock ${a.firstName} and ${b.firstName} are finishing each other’s stories. You clear the plates. Nobody notices.` : `${a.firstName} says something about potatoes. ${b.firstName} has strong views about potatoes.`;
    }
    return '';
  },
  month(sim) {
    const l = of(sim);
    const s = sim.state;
    for (const [id, a] of Object.entries(l.away)) if (a.until !== undefined && s.day >= a.until) {
      delete l.away[id];
      const n = s.npcs[id];
      if (n && isAlive(n)) note(sim, `${n.firstName} is out`, `${n.firstName} is standing at the gate with everything in a clear plastic bag, looking up.`, { weight: 2, people: [id] });
    }
    // Their story stops if they are gone, or if you have left the place where you knew them.
    const known = new Set(circle(sim).keys());
    l.running = l.running.filter((r) => { const { n, m } = cast(sim, r); return n && isAlive(n) && (!r.otherId || (m && isAlive(m))) && (story(r.story)?.who !== 'colleague' || known.has(r.npcId)); });
    if (!adult(sim)) return undefined;
    mingle(sim);
    const waiting = (r: LifeRun): boolean => s.queue.some((q) => q.eventId.endsWith(`lives:part:${r.id}`) && !q.outcome);
    for (const r of l.running) if (r.asked && !waiting(r)) take(sim, r, undefined);
    if (l.spoke !== undefined && s.day - l.spoke < REST) return undefined;
    const due = l.running.filter((r) => !r.asked && r.next <= s.day).sort((a, b) => a.next - b.next)[0];
    const card = due && (due.part >= (story(due.story)?.parts.length ?? 0) ? finish(sim, due) : askCard(sim, due));
    if (card) { l.spoke = s.day; return card; }
    const rng = rngOf(sim, 'lives');
    if (l.running.length < AT_ONCE && yearly(rng, 0.95)) {
      const open = LIVES.filter((x) => (l.told[x.id] === undefined || s.day - l.told[x.id]! > AGAIN) && rng.chance(Math.min(1, x.odds * 2)));
      const r = open.length ? begin(sim, rng.pick(open).id) : undefined;
      const first = r && askCard(sim, r);
      if (first) { l.spoke = s.day; return first; }
    }
    return undefined;
  },
  answer(sim, what, choice, card) {
    if (what !== 'part') {
      const n = sim.state.npcs[card.roles.friend ?? ''];
      if (!n) return { text: '' };
      if (choice === 'round' || choice === 'write') bond(sim, n.id, { liking: 6 });
      if (choice === 'speak') feel(sim, { happiness: 4 });
      return { text: LEFT[choice]?.(n) ?? '' };
    }
    const id = card.eventId.split('lives:part:')[1];
    const r = of(sim).running.find((q) => q.id === id);
    if (!r) return { text: 'It has settled itself, one way or the other.' };
    return { text: take(sim, r, story(r.story)?.parts[r.part]?.ways.find((w) => w.id === choice)) };
  },
};

/** What your child already knows: who is friends with whom, and who has gone. */
export function inheritLives(state: GameState, heirId: string): LivesState | undefined {
  const old = state.ordinary?.lives;
  return old && { ...fresh(), ties: old.ties.filter((t) => t.a !== heirId && t.b !== heirId), away: { ...old.away } };
}
export const tieWords = (t: Tie): string => KIND[t.kind];
